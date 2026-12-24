// Short-lived anonymous capability, never included in an analytics payload.
export type GateEnv = {
  PUBLIC_STK_ANALYTICS_GATE_ENABLED?: string;
  STK_GEO_HMAC_KEY?: string;
  STK_TURNSTILE_SECRET_KEY?: string;
};
const PREFIX = 'stk_analytics_gate';
const MAX_AGE = 1800;
const TE = new TextEncoder();
const canonical = new Set(['https://tekaski-koledar.si', 'https://www.tekaski-koledar.si']);
export const gateEnabled = (env?: GateEnv) => env?.PUBLIC_STK_ANALYTICS_GATE_ENABLED === 'true';
const configured = (env?: GateEnv) => /^[a-f0-9]{64}$/.test(env?.STK_GEO_HMAC_KEY || '') &&
  !!env?.STK_TURNSTILE_SECRET_KEY && !/^\dx0+AA$/.test(env.STK_TURNSTILE_SECRET_KEY);
const originOK = (request: Request) => {
  const origin = new URL(request.url).origin;
  return canonical.has(origin) && (request.headers.get('origin') === origin ||
      (request.headers.get('origin') === null && request.headers.get('sec-fetch-site') === 'same-origin'));
};
const key = (env: GateEnv) => crypto.subtle.importKey('raw', TE.encode(env.STK_GEO_HMAC_KEY!), {name:'HMAC', hash:'SHA-256'}, false, ['sign','verify']);
const message = (request: Request, expires: number) => TE.encode(JSON.stringify(['stk-analytics-gate-v1', new URL(request.url).hostname, expires]));
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), v => v.toString(16).padStart(2,'0')).join('');
export async function gateAuthorized(request: Request, env?: GateEnv, now = Date.now()) {
  if (!gateEnabled(env)) return true;
  if (!configured(env) || !originOK(request)) return false;
  const values = (request.headers.get('cookie') || '').split(';').map(v => v.trim()).filter(v => v.startsWith(PREFIX+'='));
  if (values.length !== 1) return false;
  const match = /^(\d{10})\.([a-f0-9]{64})$/.exec(values[0].slice(PREFIX.length+1));
  if (!match) return false;
  const expires = Number(match[1]), seconds = Math.floor(now/1000);
  if (expires <= seconds || expires > seconds + MAX_AGE) return false;
  try {
    const bytes = Uint8Array.from(match[2].match(/../g)!, v=>parseInt(v,16));
    return await crypto.subtle.verify('HMAC', await key(env!), bytes, message(request, expires));
  } catch { return false; }
}
const reply = (status: number, body: Record<string,boolean|number>, cookie?:string) => new Response(JSON.stringify(body), {status, headers: {
  'content-type':'application/json; charset=utf-8','cache-control':'no-store', ...(cookie?{'set-cookie':cookie}:{})
}});
export async function gateStatus(request: Request, env?: GateEnv) {
  if (!originOK(request)) return reply(403,{ok:false});
  if (!gateEnabled(env)) return reply(200,{enabled:false,verified:false});
  if (!configured(env)) return reply(503,{ok:false});
  const verified=await gateAuthorized(request,env);
  const match=/(?:^|;\s*)stk_analytics_gate=(\d{10})\./.exec(request.headers.get('cookie')||'');
  return reply(200,{enabled:true,verified,validForSeconds:verified&&match?Math.max(0,Number(match[1])-Math.floor(Date.now()/1000)):0});
}
export async function gateVerify(request: Request, env: GateEnv|undefined, token:unknown) {
  if (!gateEnabled(env) || !configured(env)) return reply(503,{ok:false});
  if (!originOK(request) || typeof token!=='string' || !token.trim() || token.length>2048) return reply(400,{ok:false});
  try {
    const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({secret:env!.STK_TURNSTILE_SECRET_KEY,response:token}),signal:AbortSignal.timeout(5000),redirect:'error'
    });
    if(!response.ok) return reply(503,{ok:false});
    const v=await response.json() as {success?:boolean;hostname?:string;action?:string;challenge_ts?:string};
    const age=Date.now()-Date.parse(v.challenge_ts || '');
    if(v.success!==true || v.hostname!==new URL(request.url).hostname || v.action!=='analytics-session' ||
        !Number.isFinite(age) || age < -30000 || age > 300000) return reply(403,{ok:false});
    const expires=Math.floor(Date.now()/1000)+MAX_AGE;
    const sig=hex(await crypto.subtle.sign('HMAC',await key(env!),message(request,expires)));
    return reply(200,{ok:true},`${PREFIX}=${expires}.${sig}; Max-Age=${MAX_AGE}; Path=/api/site-event; Secure; HttpOnly; SameSite=Strict`);
  }catch{return reply(503,{ok:false});}
}
