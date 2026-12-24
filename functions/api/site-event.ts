import { gateEnabled, gateAuthorized, gateStatus, gateVerify, type GateEnv } from '../../src/lib/analytics-session-server';
import { SI_STAT_REGION } from '../../src/lib/stk-geo-region-map';

type Cf = { country?: string; regionCode?: string };
type Env = GateEnv & { STK_GEO_ANALYTICS_ENABLED?: string };
type Context = { request: Request & { cf?: Cf }; env?: Env };
const UPSTREAM = 'https://script.google.com/macros/s/AKfycbwSm--BvE-xGB9ZMMjyXFZRh9wNeHUEpUeJyM6aJAUEsV-HIoarel4_bN1Tlf8gG-Z3/exec';
const MAX_BYTES = 20 * 1024;
const CANONICAL = new Set(['https://tekaski-koledar.si','https://www.tekaski-koledar.si']);
const TE = new TextEncoder();
const geoTypes = new Set(['event_detail_viewed','search_performed','my_races_viewed','season_viewed','achievement_viewed','race_saved','race_unsaved','calendar_add_clicked','my_races_bulk_ics_exported','season_plan_generated','season_plan_saved','first_stamp_added','repeat_stamp_added']);
const geoEvent = (p: Record<string, unknown>) => geoTypes.has(String(p.event_type)) ||
  (p.event_type==='external_link_clicked' && ['prijava','registration_click','official_notice_click'].includes(String(p.action_type)));

export function coarseGeo(cf?: Cf): { country: string; region: string } {
  const country = typeof cf?.country==='string' && /^[A-Z]{2}$/.test(cf.country) && !['XX','ZZ'].includes(cf.country) ? cf.country : '';
  const c = typeof cf?.regionCode==='string'?cf.regionCode:'';
  // Do not infer the region from city, coordinates, language or a selected UI filter.
  const region = country==='SI' && /^\d{3}$/.test(c) && Object.hasOwn(SI_STAT_REGION,c) ? SI_STAT_REGION[c] : '';
  return {country,region};
}
export function geoEnvelopeMessage(e: { t: number; nonce: string; country: string; region: string; body: string }): string {
  return JSON.stringify(['stk-geo-v1',e.t,e.nonce,e.country,e.region,e.body]);
}
export async function makeSignedGeoEnvelope(body: string, cf: Cf|undefined, key: string, now=Date.now(),nonce=crypto.randomUUID()) {
  const e={v:'stk-geo-v1', t:Math.floor(now/1000),nonce,...coarseGeo(cf),body};
  const hmac=await crypto.subtle.importKey('raw',TE.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const sig=await crypto.subtle.sign('HMAC',hmac,TE.encode(geoEnvelopeMessage(e)));
  const hex=Array.from(new Uint8Array(sig),n=>n.toString(16).padStart(2,'0')).join('');
  return JSON.stringify({...e,sig:hex});
}
const out=(ok:boolean,status:number) => new Response(JSON.stringify({ok}),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
async function boundedBody(request: Request) {
  const reader=request.body?.getReader();
  if(!reader) throw Error('body');
  const chunks:Uint8Array[]=[];let total=0;
  try {
    while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BYTES)throw Error('size');chunks.push(value);}
  } finally { await reader.cancel().catch(()=>{}); }
  const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
export async function onRequestGet({request,env}:Context) {
  return gateStatus(request,env);
}
export async function onRequestPost(context: Context) {
  const {request,env}=context;
  const origin=new URL(request.url).origin;
  // Only live canonical host. Preview/test hosts never write via this relay.
  if(!CANONICAL.has(origin))return out(false,403);
  const requestOrigin=request.headers.get('origin');
  if(requestOrigin!==origin && (requestOrigin!==null||request.headers.get('sec-fetch-site')!=='same-origin'))return out(false,403);
  if(!/^text\/plain(?:;|$)/i.test(request.headers.get('content-type')||''))return out(false,415);
  let body:string,p:Record<string,unknown>;
  try {
    body=await boundedBody(request);p=JSON.parse(body);
    if(p && typeof p==='object' && !Array.isArray(p) && Object.hasOwn(p,'analytics_gate')) {
      if(Object.keys(p).length!==1 || body.length>2200) return out(false,400);
      return gateVerify(request,env,p.analytics_gate);
    }
    if(!p||typeof p!=='object'||Array.isArray(p)||typeof p.event_type!=='string'||Object.hasOwn(p,'v'))return out(false,400);
  }catch{return out(false,400);}
  if(gateEnabled(env) && !(await gateAuthorized(request,env))) return out(false,403);
  // Old client/disabled/missing key/test referrer: original payload, no location.
  // Never send both signed and legacy payloads. An uncertain outcome is not retried.
  const key=env?.STK_GEO_HMAC_KEY;
  if(env?.STK_GEO_ANALYTICS_ENABLED==='true'&&key&&/^[a-f0-9]{64}$/.test(key)&&geoEvent(p)){
    try {
      const signed=await makeSignedGeoEnvelope(body,request.cf,key);
      if(TE.encode(signed).length<=MAX_BYTES)body=signed;
    } catch { /* No network yet; safe to preserve legacy event. */ }
  }
  try {
    const signal=AbortSignal.timeout(55000);
    // Apps Script ContentService redirects the result; only follow 302/303 as a GET.
    let response=await fetch(UPSTREAM,{method:'POST',headers:{'content-type':'text/plain;charset=utf-8'},body,redirect:'manual',signal});
    if(response.status===302||response.status===303){
      const location=response.headers.get('location');
      const target=location?new URL(location):null;
      if(!target||target.protocol!=='https:'||target.hostname!=='script.googleusercontent.com'||target.port||target.username||target.password)return out(false,502);
      response=await fetch(target,{method:'GET',redirect:'manual',signal});
    }
    if(!response.ok)return out(false,502);
    const result=await response.json() as {ok?:boolean};
    return result?.ok===true?out(true,200):out(false,502);
  } catch {return out(false,502);}
}
