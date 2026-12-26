import {publicAccountRoute,type PublicAccountEnv} from '../../src/server/account/public-account.js';
export async function onRequest({request,env}:{request:Request;env:PublicAccountEnv}){return publicAccountRoute(request,env);}
