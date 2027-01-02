// Operator CLI for the approved, exact D1 database. No authentication setup, scheduler,
// deployment, database creation or credential handling. Execute only after the owner has
// approved that exact target and the operator has independently verified the plan/permissions.
// The CLI's double ID and name guard is not an approval substitute.
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {maintainEmailLogin} from '../.cache/account-test/src/server/account/email-maintenance.js';
import {FeedbackStore} from '../.cache/account-test/src/server/feedback/store.js';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const lit=x=>{
 if(Number.isSafeInteger(x)&&x>=0)return String(x);
 if(typeof x==='string'&&uuid.test(x))return "'"+x+"'";
 throw Error('unexpected maintenance SQL parameter');
};
export function bindMaintenanceSql(sql,args){
 let i=0;const out=sql.replace(/\?/g,()=>lit(args[i++]));
 if(i!==args.length)throw Error('SQL bind count mismatch');
 return out;
}
export async function maintainWithWrangler({wrangler,config,databaseId,databaseName,approvedDatabaseId,now,remote=true,isolatedOnly=true}){
 if(!uuid.test(databaseId)||databaseId!==approvedDatabaseId||!databaseName||!Number.isSafeInteger(now)||now<1||!remote||isolatedOnly&&!/^stk-feedback-(?:closing|audit)-[a-z0-9-]+$/.test(databaseName))throw Error('explicit exact approved target required');
 const c=JSON.parse(await readFile(config,'utf8'));
 if(c.workers_dev!==false||c.preview_urls!==false||c.d1_databases?.length!==1||c.d1_databases[0].database_id!==databaseId||c.d1_databases[0].database_name!==databaseName||c.d1_databases[0].remote!==true)throw Error('isolated config mismatch');
 const command=(...args)=>{
  const x=spawnSync(process.execPath,[wrangler,...args,'--config',config],{encoding:'utf8',timeout:45000,maxBuffer:2*1024*1024,env:process.env});
  if(x.status!==0)throw Error('Wrangler command unavailable');
  return JSON.parse(x.stdout);
 };
 const list=command('d1','list','--json');
 if(!Array.isArray(list)||list.filter(x=>x.uuid===databaseId&&x.name===databaseName).length!==1)throw Error('database list mismatch');
 let queries=0,rowsRead=0,rowsWritten=0;
 const exec=(sql,args)=>{
  const result=command('d1','execute',databaseName,'--remote','--json','--command',bindMaintenanceSql(sql,args));
  if(!Array.isArray(result)||result.length!==1||!result[0].success)throw Error('D1 maintenance query failed');
  const r=result[0];queries++;rowsRead+=r.meta?.rows_read||0;rowsWritten+=r.meta?.rows_written||0;
  return r;
 };
 // All issued SQL originates in the bounded operator; never accepting arbitrary SQL or raw data.
 const db={prepare:sql=>({bind:(...args)=>({first:async()=>exec(sql,args).results?.[0]??null,run:async()=>exec(sql,args)})})};
 const result=await new FeedbackStore(db,false,false).maintain(now);
 const emailLogin=await maintainEmailLogin(db,now);
 return {...result,emailLogin,queries,rowsRead,rowsWritten};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 // For the isolated rehearsal only. Future operational execution needs explicit production approval.
 const [wrangler,config,databaseId,databaseName,approvedDatabaseId]=process.argv.slice(2);
 if(!wrangler||!config)throw Error('Usage: node scripts/feedback-maintenance-runner.mjs <wrangler.js> <isolated-config.json> <database UUID> <database name> <approved UUID>');
 const result=await maintainWithWrangler({wrangler,config,databaseId,databaseName,approvedDatabaseId,now:Math.floor(Date.now()/1000)});
 console.log(JSON.stringify(result));
 if(result.status!=='READY'||result.emailLogin.status==='HOLD')process.exitCode=2;
}
