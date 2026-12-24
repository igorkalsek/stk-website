/** Local-only image export. The logo is a same-origin static asset; no personal data leaves the browser. */
import { SLOVENIA_STATISTICAL_REGIONS } from './utils-slovenia-map.js';
import { normalizeCanonicalSeasonRegionKey } from './utils-my-season.js';

export type SeasonShareCard = {
  year: string; language: 'sl' | 'en'; runs: number; visitedRegionKeys: string[];
  distance: number | null; missing: number; missingRegions: number; achievement?: string; achievedStamps: string[];
};
export function drawSeasonShareCard(canvas: HTMLCanvasElement, data: SeasonShareCard, logo?: HTMLImageElement) {
  canvas.width = canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Canvas unavailable');
  const en = data.language === 'en';
  const num = new Intl.NumberFormat(en ? 'en-GB' : 'sl-SI', {maximumFractionDigits:2});
  const visited = new Set(data.visitedRegionKeys.map(normalizeCanonicalSeasonRegionKey).filter(Boolean));
  const bg = ctx.createLinearGradient(0,0,1080,1080);
  bg.addColorStop(0,'#082f39'); bg.addColorStop(1,'#14594f');
  ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1080);
  ctx.strokeStyle='#ffffff13';ctx.lineWidth=2;
  for(let i=0;i<6;i++){ctx.beginPath();ctx.arc(1030,90,160+i*52,0,Math.PI*2);ctx.stroke();}
  const text=(value:string,x:number,y:number,size:number,color='#ffffff',weight=700,max=900)=>{
    ctx.fillStyle=color;ctx.font=weight+' '+size+'px system-ui, sans-serif';ctx.fillText(value,x,y,max);
  };
  const rounded=(x:number,y:number,w:number,h:number,r:number,fill:string)=>{
    ctx.fillStyle=fill;ctx.beginPath();if(typeof ctx.roundRect==='function')ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h);ctx.fill();
  };
  rounded(62,48,104,104,23,'#ffffff');
  if (logo) ctx.drawImage(logo,69,55,90,90);
  else text('STK',78,114,34,'#103c49',850,76);
  text('SLOVENSKI TEKAŠKI KOLEDAR',184,111,29,'#ddf0e5',750,740);
  text(data.year,868,111,46,'#ffb84f',850,145);
  if(data.achievement){
    text(en?'ACHIEVEMENT UNLOCKED':'OSVOJEN DOSEŽEK',65,190,30,'#eff8ee',800,950);
    text(data.achievement,65,251,59,'#ffbd60',850,950);
  } else text(en?'My running Slovenia':'Moja tekaška Slovenija',65,233,62,'#ffbd60',850,950);
  // Reuse the canonical twelve-region Eurostat geometry, not a fictional outline.
  rounded(64,276,952,427,24,'#edf5ee');
  ctx.save();ctx.translate(225,282);ctx.scale(1.4,1.4);ctx.lineJoin='round';
  for(const region of SLOVENIA_STATISTICAL_REGIONS){
    const active=visited.has(normalizeCanonicalSeasonRegionKey(region.key));
    const path=new Path2D(region.path);
    ctx.fillStyle=active?'#51ac72':'#d7e1d9';ctx.fill(path);
    ctx.strokeStyle=active?'#1f694b':'#9eada3';ctx.lineWidth=1.6;ctx.stroke(path);
    if(active){ctx.beginPath();ctx.arc(region.check[0],region.check[1],8,0,Math.PI*2);ctx.fillStyle='#135946';ctx.fill();
      ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(region.check[0]-3.4,region.check[1]);ctx.lineTo(region.check[0]-.9,region.check[1]+3);ctx.lineTo(region.check[0]+4.2,region.check[1]-3.4);ctx.stroke();}
  }
  ctx.restore();
  rounded(84,301,19,19,4,'#51ac72');
  text(en?'Visited':'Osvojeno',112,318,21,'#1b654e',750,126);
  text('© Eurostat / GISCO',781,680,16,'#466455',500,220);
  const metrics=[
    [num.format(data.runs),en?'Completed races':'Opravljeni teki'],
    [data.distance===null?'–':num.format(data.distance)+' km',en?'Known distance':'Znani kilometri'],
    [num.format(visited.size)+' / 12',data.missingRegions?(en?'Known regions visited':'Znane osvojene regije'):(en?'Regions visited':'Osvojene regije')]
  ];
  metrics.forEach(([value,label],i)=>{
    const x=64+i*322;rounded(x,724,308,122,16,'#ffffff14');
    text(value,x+17,786,48,'#ffffff',850,274);
    text(label,x+17,824,23,'#d7ebe1',650,274);
  });
  const stamps=data.achievedStamps;
  if(stamps.length){
    text(en?'ACHIEVEMENTS':'OSVOJENI ŽIGI',64,887,24,'#d1e8df',720);
    const gap=8, width=Math.min(150,(952-gap*(stamps.length-1))/stamps.length);
    stamps.forEach((name,i)=>{
      const x=64+i*(width+gap);
      rounded(x,902,width,52,15,name===data.achievement?'#ffb84f':'#e0efe0');
      ctx.beginPath();ctx.arc(x+25,928,17,0,Math.PI*2);ctx.fillStyle='#ffb84f';ctx.fill();ctx.strokeStyle='#ad700b';ctx.lineWidth=2;ctx.stroke();
      text('✓',x+15,935,22,'#103c49',850,24);
      text(name,x+49,935,23,'#103c49',750,width-55);
    });
  }
  const gaps=[data.missing?(en?`${data.missing} without a recorded distance`:`${data.missing} brez zabeležene razdalje`):'',data.missingRegions?(en?`${data.missingRegions} without a known region`:`${data.missingRegions} brez znane regije`):''].filter(Boolean);
  if(gaps.length)text(gaps.join(' · '),64,986,24,'#d5e9df',500,952);
  text('tekaski-koledar.si',64,1040,28,'#ffffff',720);
}
export function openSeasonShareCard(data: SeasonShareCard) {
  const en = data.language === 'en';
  const previous = document.activeElement as HTMLElement | null;
  document.querySelector<HTMLDialogElement>('[data-season-share-dialog]')?.close();
  const dialog = document.createElement('dialog');
  dialog.className='season-share-dialog';dialog.dataset.seasonShareDialog='';dialog.setAttribute('aria-labelledby','season-share-title');
  dialog.innerHTML=`<div class="season-share-dialog-head"><h2 id="season-share-title">${en?'Your share card':'Vaša kartica za deljenje'}</h2><button class="button button-small button-secondary-light" data-share-close type="button">${en?'Close':'Zapri'}</button></div><canvas width="1080" height="1080" data-season-share-image role="img"></canvas><p class="muted-note">${en?'Only the displayed figures are included. Nothing is posted automatically.':'Vključeni so samo prikazani podatki. Nič se ne objavi samodejno.'}</p><div class="season-share-actions"><button type="button" class="button button-primary" data-season-share-download disabled>${en?'Download image':'Prenesite sliko'}</button><button type="button" class="button button-secondary-light" data-season-share-native hidden disabled>${en?'Share image':'Delite sliko'}</button></div><p role="status" data-season-share-status></p>`;
  const canvas=dialog.querySelector<HTMLCanvasElement>('canvas')!;
  canvas.setAttribute('aria-label',(data.achievement || (en?'Season':'Sezona'))+' '+data.year+', '+data.runs+' '+(en?'completed races':'opravljeni teki')+', '+(data.distance===null?(en?'distance unknown':'neznana razdalja'):data.distance+' km')+', '+data.visitedRegionKeys.length+' / 12 '+(en?'regions':'regij')+(data.missingRegions ? ', '+data.missingRegions+' '+(en?'races without a known region':'tekov brez znane regije') : ''));
  const close=dialog.querySelector<HTMLButtonElement>('[data-share-close]')!;
  const download=dialog.querySelector<HTMLButtonElement>('[data-season-share-download]')!;
  const native=dialog.querySelector<HTMLButtonElement>('[data-season-share-native]')!;
  const status=dialog.querySelector<HTMLElement>('[data-season-share-status]')!;
  let url:string|undefined;
  dialog.addEventListener('close',()=>{if(url)URL.revokeObjectURL(url);dialog.remove();previous?.focus({preventScroll:true});},{once:true});
  close.addEventListener('click',()=>dialog.close());
  document.body.append(dialog);dialog.showModal();
  status.textContent=en?'Preparing the image…':'Pripravljamo sliko…';
  void (async () => { try{
    const logo = new Image();
    logo.src = '/stk-icon-192.png';
    await Promise.race([logo.decode().catch(() => undefined), new Promise(resolve => setTimeout(resolve, 3000))]);
    if (!dialog.open || !dialog.isConnected) return;
    drawSeasonShareCard(canvas,data,logo.complete && logo.naturalWidth ? logo : undefined);
    // Encoding occurs entirely in the browser. Synchronous preparation also
    // permits native sharing directly within the next explicit button gesture.
    const encoded=canvas.toDataURL('image/png').split(',')[1];
    if(!encoded)throw Error('PNG unavailable');
    const blob=new Blob([Uint8Array.from(atob(encoded),char=>char.charCodeAt(0))],{type:'image/png'});
    url=URL.createObjectURL(blob);
    const filename='STK-'+data.year+'-'+(data.achievement?'dosezek':'sezona')+'.png';
    const file=new File([blob],filename,{type:'image/png'});
    status.textContent='';download.disabled=false;download.addEventListener('click',()=>{const a=document.createElement('a');a.href=url!;a.download=filename;a.click();});
    let shareSupported=false;try{shareSupported=typeof navigator.share==='function' && typeof navigator.canShare==='function' && navigator.canShare({files:[file]});}catch{}
    if(shareSupported){
      native.hidden=false;native.disabled=false;
      native.addEventListener('click',async()=>{try{await navigator.share({files:[file],title:'STK · '+data.year});}catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))status.textContent=en?'Sharing was unsuccessful. Download the image instead.':'Deljenje ni uspelo. Prenesite sliko.';}});
    }
  }catch{status.textContent=en?'The image could not be prepared.':'Slike ni bilo mogoče pripraviti.';} })();
}
