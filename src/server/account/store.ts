import {emptyAccount,parseAccount,type AccountData,type AccountView} from '../../account/runner-account-contract.js';
type Bound={first<T>():Promise<T|null>;run():Promise<{meta:{changes:number}}>};
export type Database={prepare(sql:string):{bind(...params:unknown[]):Bound};batch?(statements:Bound[]):Promise<{meta:{changes:number}}[]>};
export type Session={account_id:string;created_at:number;expires_at:number};
export type Pending={browser_hash:string;nonce:string;verifier:string;return_path:string;expires_at:number};
export class AccountStore {
 constructor(private db:Database){}
 private q(sql:string,...p:unknown[]){return this.db.prepare(sql).bind(...p);}
 async userWithResult(subjectHash:string,uuid:string,now:number){
  const insert=await this.q('INSERT INTO runner_accounts(account_id,subject_hash,payload,created_at,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(subject_hash) DO NOTHING',uuid,subjectHash,JSON.stringify(emptyAccount()),now,now).run();
  const x=await this.q('SELECT account_id FROM runner_accounts WHERE subject_hash=?',subjectHash).first<{account_id:string}>();if(!x)throw Error('account unavailable');return {accountId:x.account_id,created:insert.meta.changes===1};
 }
 async findUser(subjectHash:string){return (await this.q('SELECT account_id FROM runner_accounts WHERE subject_hash=?',subjectHash).first<{account_id:string}>())?.account_id??null;}
 async user(subjectHash:string,uuid:string,now:number){return (await this.userWithResult(subjectHash,uuid,now)).accountId;}
 async session(hash:string,owner:string,now:number,expires:number){
  await this.q('INSERT INTO runner_sessions(token_hash,account_id,created_at,expires_at) VALUES(?,?,?,?)',hash,owner,now,expires).run();
 }
 async lookup(hash:string,now:number){return this.q('SELECT s.account_id,s.created_at,s.expires_at FROM runner_sessions s JOIN runner_accounts a ON a.account_id=s.account_id WHERE s.token_hash=? AND s.expires_at>?',hash,now).first<Session>();}
 async logout(hash:string){await this.q('DELETE FROM runner_sessions WHERE token_hash=?',hash).run();}
 // D1 changes can include cascaded session deletions; verify the exact returned account instead.
 async delete(owner:string,sessionHash?:string,now?:number){const r=await (sessionHash?this.q('DELETE FROM runner_accounts WHERE account_id=? AND EXISTS(SELECT 1 FROM runner_sessions WHERE token_hash=? AND account_id=? AND expires_at>?) RETURNING account_id',owner,sessionHash,owner,now):this.q('DELETE FROM runner_accounts WHERE account_id=? RETURNING account_id',owner)).first<{account_id:string}>();return r?.account_id===owner;}
 async read(owner:string):Promise<AccountView|null>{
  const x=await this.q('SELECT revision,payload FROM runner_accounts WHERE account_id=?',owner).first<{revision:number;payload:string}>();if(!x)return null;
  const data=parseAccount(JSON.parse(x.payload));if(!data)throw Error('account data corrupt');return {...data,revision:x.revision};
 }
 async update(owner:string,revision:number,data:AccountData,now:number,activeSessionHash?:string){
  const valid=parseAccount(data);if(!valid)throw Error('invalid data');
  const base='UPDATE runner_accounts SET payload=?,revision=revision+1,updated_at=? WHERE account_id=? AND revision=?';
  const r=await (activeSessionHash?this.q(base+' AND EXISTS(SELECT 1 FROM runner_sessions WHERE token_hash=? AND account_id=? AND expires_at>?)',JSON.stringify(valid),now,owner,revision,activeSessionHash,owner,now):this.q(base,JSON.stringify(valid),now,owner,revision)).run();
  return r.meta.changes===1;
 }
 async pending(state:string,p:Pending,now:number){
  await this.q('DELETE FROM runner_oauth_pending WHERE expires_at<=?',now).run();
  await this.q('DELETE FROM runner_sessions WHERE expires_at<=?',now).run();
  // At most a small number of unconsumed requests per browser; bounded global pending.
  await this.q('DELETE FROM runner_oauth_pending WHERE browser_hash=?',p.browser_hash).run();
  const r=await this.q('INSERT INTO runner_oauth_pending(state_hash,browser_hash,nonce,verifier,return_path,expires_at) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM runner_oauth_pending)<500',state,p.browser_hash,p.nonce,p.verifier,p.return_path,p.expires_at).run();if(r.meta.changes!==1)throw Error('pending limit');
 }
 async consume(state:string,browser:string,now:number){return this.q('DELETE FROM runner_oauth_pending WHERE state_hash=? AND browser_hash=? AND expires_at>? RETURNING browser_hash,nonce,verifier,return_path,expires_at',state,browser,now).first<Pending>();}
}
