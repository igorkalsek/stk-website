// Scheduled-only maintenance. Deployment and exact binding require separately approved operator action.
// A scheduled-only worker, no fetch handler, public route, credentials or arbitrary SQL.
import type {Database} from '../account/store.js';
import {maintainEmailLogin} from '../account/email-maintenance.js';
import {FeedbackStore} from './store.js';
type Env={STK_FEEDBACK_MAINTENANCE_DB:Database};
export async function maintainOnce(env:Env,now:number) {
 if(!env.STK_FEEDBACK_MAINTENANCE_DB||!Number.isSafeInteger(now)||now<1)throw Error('FEEDBACK_MAINTENANCE_CONFIGURATION');
 const result=await new FeedbackStore(env.STK_FEEDBACK_MAINTENANCE_DB,false,false).maintain(now);
 // No account IDs, response data or SQL values. Log only aggregate operational state.
 const emailLogin=await maintainEmailLogin(env.STK_FEEDBACK_MAINTENANCE_DB,now);
 return {kind:'STK_FEEDBACK_MAINTENANCE',checkedAt:now,...result,emailLogin};
}
export default {
 async scheduled(_event:unknown,env:Env) {
  try {
   const result=await maintainOnce(env,Math.floor(Date.now()/1000));
   console.log(JSON.stringify(result));
   if(result.status!=='READY'||result.emailLogin.status==='HOLD')throw Error('FEEDBACK_MAINTENANCE_HOLD');
  }catch{
   console.error(JSON.stringify({kind:'STK_FEEDBACK_MAINTENANCE_FAILED',checkedAt:Math.floor(Date.now()/1000)}));
   throw Error('FEEDBACK_MAINTENANCE_FAILED');
  }
 }
};
