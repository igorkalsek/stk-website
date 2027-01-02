import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
const origin='https://tekaski-koledar.si';
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const browser=await chromium.launch({channel:process.env.STK_TEST_CHROME==='1'?'chrome':undefined,headless:true});
const out=process.env.STK_TEST_SCREENSHOTS;if(out)await mkdir(out,{recursive:true});
try{for(const lang of ['sl','en'])for(const width of [390,1440]){
 let oldGap=null;
 for(const [label,root] of [...(process.env.STK_TEST_OLD_DIST?[['old',resolve(process.env.STK_TEST_OLD_DIST)]]:[]),['new',resolve(process.env.STK_TEST_DIST||'dist')]]){
  const c=await browser.newContext({viewport:{width,height:844},hasTouch:width<500,isMobile:width<500});const page=await c.newPage();
  await c.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin||u.pathname.startsWith('/api/'))return r.abort();try{const p=resolve(root,'.'+decodeURIComponent(u.pathname)+(u.pathname.endsWith('/')?'index.html':''));if(!p.startsWith(root+'/'))return r.abort();return r.fulfill({contentType:types[extname(p)]||'application/octet-stream',body:await readFile(p)});}catch{return r.fulfill({status:404});}});
  try{await page.goto(origin+(lang==='en'?'/en/races/2026/':'/tek/2026/')+'r000221-13-vojniski-krog-tek-za-vse-generacije/?guided=1&from_season=2026');await page.locator('.race-editorial-cover').waitFor();
   const dims=await page.evaluate(()=>{const header=document.querySelector('.site-header').getBoundingClientRect(),cover=document.querySelector('.race-editorial-cover').getBoundingClientRect(),back=document.querySelector('.race-editorial-utility .context-back-link').getBoundingClientRect();return {gap:cover.top-header.bottom,tap:back.height,overflow:document.documentElement.scrollWidth>innerWidth};});
   assert(dims.tap>=44&&!dims.overflow);
   if(label==='old')oldGap=dims.gap;
   else if(width<500){assert(dims.gap<=68,JSON.stringify(dims));if(oldGap!==null)assert(oldGap-dims.gap>=20);}
   else if(oldGap!==null)assert(Math.abs(oldGap-dims.gap)<=2);
   if(out)await page.screenshot({path:resolve(out,`${label}-${lang}-${width}-profile.png`)});
   console.log('PASS profile',label,lang,width,JSON.stringify(dims));
  }finally{await c.close();}
 }
}}finally{await browser.close();}
