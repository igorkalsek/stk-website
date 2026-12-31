import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { initializeStkAnalyticsClickTracking,trackStkEvent } from '../.cache/dist-test/lib/stkAnalytics.js';

test('both profile languages share explicit practical action markers, not generic event markers',()=>{
  const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
  const practical=read('src/components/RacePracticalInfo.astro');
  assert.match(practical,/<a[^>]*data-stk-practical-action="practical_transfer"[^>]*href=\{t.url\}/);
  assert.match(practical,/<a[^>]*href=\{link.url\}[^>]*data-stk-practical-action="practical_arrival"/);
  for(const path of ['src/pages/tek/[year]/[slug].astro','src/pages/en/races/[year]/[slug].astro']){
    const source=read(path);
    assert.match(source,/<RacePracticalInfo[^>]*section="transfer"/);
    assert.match(source,/<RacePracticalInfo[^>]*section="arrival"/);
  }
  assert.doesNotMatch(practical,/data-analytics-event-type|data-analytics-action-type|data-stk-event-/);
});

test('one anonymous fixed practical action per click, both languages and runner modes, with no tracking when opted out',async()=>{
  const originals=Object.fromEntries(['window','document','Element','HTMLElement','HTMLAnchorElement','navigator'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const pending=[];let clickHandler;let optedOut=false;let blockedStorage=false;
  class FakeAnchor{
    constructor(action,label){this.dataset=action===undefined?{}:{stkPracticalAction:action};this.href='https://organizer.example/registration/map?email=private';this.target='_blank';this.textContent=label;}
    hasAttribute(name){return name==='data-stk-practical-action'&&Object.hasOwn(this.dataset,'stkPracticalAction');}
    getAttribute(name){return name==='href'?this.href:null;}
    querySelector(){return null;}
    matches(){return false;}
    closest(selector){return selector==='a[href], button[data-analytics-event-type], button[data-analytics-action-type]'?this:null;}
  }
  globalThis.Element=globalThis.HTMLElement=globalThis.HTMLAnchorElement=FakeAnchor;
  globalThis.window={location:{},localStorage:{getItem(){if(blockedStorage)throw Error('blocked');return optedOut?'true':null;}},setTimeout(fn){fn();return 0;}};
  globalThis.document={cookie:'',referrer:'https://example.com/private',body:{},addEventListener(type,handler){if(type==='click')clickHandler=handler;}};
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'test',maxTouchPoints:0,sendBeacon(_url,blob){pending.push(blob.text().then(JSON.parse));return true;}}});
  const setPath=(language,hostname='tekaski-koledar.si')=>{
    const pathname=(language==='en'?'/en/races/':'/tek/')+'2027/r000022-private-race/';
    globalThis.window.location={hostname,pathname,origin:'https://'+hostname,href:'https://'+hostname+pathname+'?private=query',search:'?private=query'};
  };
  const click=(action,label)=>clickHandler({target:new FakeAnchor(action,label),preventDefault(){assert.fail('tracking must not stop navigation');}});
  try{
    setPath('sl');initializeStkAnalyticsClickTracking();assert.ok(clickHandler);
    for(const mode of ['guest','account'])for(const language of ['sl','en']){
      document.cookie=mode==='account'?'__Host-stk-runner-hint=1':'';
      setPath(language);
      click('practical_transfer',language==='en'?'Official terms':'Uradni pogoji');
      click('practical_arrival',language==='en'?'Registration map':'Prijava in zemljevid');
    }
    const bodies=await Promise.all(pending);assert.equal(bodies.length,8);
    for(let i=0;i<bodies.length;i++){
      const body=bodies[i];const en=Math.floor(i/2)%2===1;
      assert.deepEqual(Object.keys(body).filter(key=>key!=='release_id').sort(),['action_type','event_type','language','page_path','placement','user_agent_group']);
      assert.equal(body.event_type,'feature_interaction');assert.equal(body.page_path,en?'/en/races/':'/tek/');assert.equal(body.language,en?'en':'sl');assert.equal(body.placement,'unknown');
      assert.equal(body.action_type,i%2===0?'practical_transfer':'practical_arrival');
      assert.doesNotMatch(JSON.stringify(body),/private|r000022|organizer\.example|account|registration\/map/);
    }
    setPath('sl');trackStkEvent({event_type:'feature_interaction',action_type:'practical_transfer',page_path:'/private/',target_url:'https://private.example/',event_id:'R000022',event_year:'2027',notes:'private',runner_mode:'account'});
    assert.equal(pending.length,9);const injected=await pending[8];assert.equal(injected.page_path,'/tek/');assert.doesNotMatch(JSON.stringify(injected),/private|R000022|account/);
    optedOut=true;click('practical_transfer','Official terms');assert.equal(pending.length,9);
    optedOut=false;blockedStorage=true;click('practical_arrival','Registration map');assert.equal(pending.length,9);
    blockedStorage=false;setPath('en','preview.stk-website.pages.dev');click('practical_arrival','Registration map');assert.equal(pending.length,9);
    setPath('en');click('unknown','Official terms');assert.equal(pending.length,9);
    // Generic official links continue to go through the established analytics route.
    click(undefined,'Official terms');assert.equal(pending.length,10);
    const generic=await pending[9];assert.equal(generic.event_type,'external_link_clicked');assert.equal(generic.action_type,'official_site_click');
  }finally{for(const [key,descriptor] of Object.entries(originals)){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
});
