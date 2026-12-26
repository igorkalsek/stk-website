import {createRemoteJWKSet,jwtVerify,type JWTVerifyGetKey} from 'jose';
export type Provider={authorize(input:{state:string;nonce:string;challenge:string;redirect:string}):string|Promise<string>;exchange(input:{code:string;verifier:string;nonce:string;redirect:string}):Promise<string>};
const jwks=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'),{timeoutDuration:5000});
export async function verifyGoogleToken(token:string,clientId:string,nonce:string,key:JWTVerifyGetKey=jwks){
 const {payload}=await jwtVerify(token,key,{issuer:['https://accounts.google.com','accounts.google.com'],audience:clientId,algorithms:['RS256'],requiredClaims:['sub','exp','iat','nonce'],maxTokenAge:'10m',clockTolerance:30});
 if(payload.nonce!==nonce||typeof payload.sub!=='string'||!payload.sub||payload.sub.length>255||(payload.azp!==undefined&&payload.azp!==clientId)||(Array.isArray(payload.aud)&&payload.aud.length>1&&payload.azp!==clientId))throw Error('invalid identity');
 return payload.sub;
}
export function googleProvider(clientId:string,secret:string):Provider{
 return {
  authorize({state,nonce,challenge,redirect}){
   const u=new URL('https://accounts.google.com/o/oauth2/v2/auth');u.search=new URLSearchParams({client_id:clientId,redirect_uri:redirect,response_type:'code',scope:'openid',state,nonce,code_challenge:challenge,code_challenge_method:'S256',prompt:'select_account'}).toString();return u.href;
  },
  async exchange({code,verifier,nonce,redirect}){
   const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,client_id:clientId,client_secret:secret,code_verifier:verifier,redirect_uri:redirect,grant_type:'authorization_code'}),signal:AbortSignal.timeout(10000),redirect:'error'});
   if(!r.ok)throw Error('sign-in unavailable');const x=await r.json() as {id_token?:unknown};if(typeof x.id_token!=='string')throw Error('missing identity');return verifyGoogleToken(x.id_token,clientId,nonce);
  }
 };
}
