/** A deliberately local-only image export. No URL parameters, trackers or uploads. */
export type SeasonShareCard = {
  year: string; language: 'sl' | 'en'; runs: number; regions: number;
  distance: number | null; missing: number; achievement?: string;
};
export function drawSeasonShareCard(canvas: HTMLCanvasElement, data: SeasonShareCard) {
  canvas.width = canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Canvas unavailable');
  const en = data.language === 'en';
  const num = new Intl.NumberFormat(en ? 'en-GB' : 'sl-SI', {maximumFractionDigits:2});
  const bg = ctx.createLinearGradient(0,0,1080,1080); bg.addColorStop(0,'#103c49');bg.addColorStop(1,'#176e64');
  ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1080);
  ctx.strokeStyle='#ffffff24';ctx.lineWidth=2;
  for(let i=0;i<5;i++){ctx.beginPath();ctx.arc(1030,80,170+i*43,0,Math.PI*2);ctx.stroke();}
  const text=(value:string,x:number,y:number,size:number,color='#ffffff',weight=700,max=900)=>{
    ctx.fillStyle=color;ctx.font=weight+' '+size+'px system-ui, sans-serif';ctx.fillText(value,x,y,max);
  };
  text('STK  /  '+(en?'MY RACES':'MOJI TEKI'),72,108,32,'#d7f0e3',700);
  text(data.achievement ? (en?'ACHIEVEMENT UNLOCKED':'OSVOJEN DOSEŽEK') : (en?'SEASON SUMMARY':'MOJA TEKAŠKA SEZONA'),72,210,29,'#c7e6c8',700);
  text(data.achievement || data.year,72,320,data.achievement?92:118);
  if(data.achievement)text(data.year,72,390,36,'#d7f0e3',650);
  ctx.fillStyle='#f0a030';ctx.fillRect(72,438,100,8);
  const metrics=[
    {label:en?'Completed races':'Opravljeni teki',value:num.format(data.runs)},
    {label:en?'Known distance':'Znani kilometri',value:data.distance===null?'–':num.format(data.distance)+' km'},
    {label:en?'Regions visited':'Obiskane regije',value:num.format(data.regions)+' / 12'}
  ];
  metrics.forEach(({label,value},i)=>{
    const y=520+i*139;
    ctx.fillStyle='#ffffff12';
    ctx.beginPath();if(typeof ctx.roundRect==='function')ctx.roundRect(72,y-24,936,116,16);else ctx.rect(72,y-24,936,116);ctx.fill();
    text(label,98,y+20,29,'#cde9df',620,500);
    text(value,98,y+78,52,'#ffffff',750,880);
  });
  if(data.missing)text(en?`${data.missing} without a recorded distance`:`${data.missing} brez zabeležene razdalje`,72,970,24,'#cde9df',500);
  text('tekaski-koledar.si',72,1020,28,'#ffffff',650);
}
export function openSeasonShareCard(data: SeasonShareCard) {
  const en = data.language === 'en';
  const previous = document.activeElement as HTMLElement | null;
  document.querySelector('[data-season-share-dialog]')?.remove();
  const dialog = document.createElement('dialog');
  dialog.className='season-share-dialog';dialog.dataset.seasonShareDialog='';dialog.setAttribute('aria-labelledby','season-share-title');
  dialog.innerHTML=`<div class="season-share-dialog-head"><h2 id="season-share-title">${en?'Your share card':'Vaša kartica za deljenje'}</h2><button class="button button-small button-secondary-light" data-share-close type="button">${en?'Close':'Zapri'}</button></div><canvas data-season-share-image role="img"></canvas><p class="muted-note">${en?'Only the displayed figures are included. Nothing is posted automatically.':'Vključeni so samo prikazani podatki. Nič se ne objavi samodejno.'}</p><div class="season-share-actions"><button type="button" class="button button-primary" data-season-share-download disabled>${en?'Download image':'Prenesite sliko'}</button><button type="button" class="button button-secondary-light" data-season-share-native hidden disabled>${en?'Share image':'Delite sliko'}</button></div><p role="status" data-season-share-status></p>`;
  const canvas=dialog.querySelector<HTMLCanvasElement>('canvas')!;
  canvas.setAttribute('aria-label',(data.achievement || (en?'Season':'Sezona'))+' '+data.year+', '+data.runs+' '+(en?'completed races':'opravljeni teki')+', '+(data.distance===null?(en?'distance unknown':'neznana razdalja'):data.distance+' km')+', '+data.regions+' / 12 '+(en?'regions':'regij'));
  const close=dialog.querySelector<HTMLButtonElement>('[data-share-close]')!;
  const download=dialog.querySelector<HTMLButtonElement>('[data-season-share-download]')!;
  const native=dialog.querySelector<HTMLButtonElement>('[data-season-share-native]')!;
  const status=dialog.querySelector<HTMLElement>('[data-season-share-status]')!;
  let url:string|undefined;
  dialog.addEventListener('close',()=>{if(url)URL.revokeObjectURL(url);dialog.remove();previous?.focus({preventScroll:true});},{once:true});
  close.addEventListener('click',()=>dialog.close());
  document.body.append(dialog);dialog.showModal();
  try{
    drawSeasonShareCard(canvas,data);
    // Encoding occurs entirely in the browser. Synchronous preparation also
    // permits native sharing directly within the next explicit button gesture.
    const encoded=canvas.toDataURL('image/png').split(',')[1];
    if(!encoded)throw Error('PNG unavailable');
    const blob=new Blob([Uint8Array.from(atob(encoded),char=>char.charCodeAt(0))],{type:'image/png'});
    url=URL.createObjectURL(blob);
    const filename='STK-'+data.year+'-'+(data.achievement?'dosezek':'sezona')+'.png';
    const file=new File([blob],filename,{type:'image/png'});
    download.disabled=false;download.addEventListener('click',()=>{const a=document.createElement('a');a.href=url!;a.download=filename;a.click();});
    let shareSupported=false;try{shareSupported=typeof navigator.share==='function' && typeof navigator.canShare==='function' && navigator.canShare({files:[file]});}catch{}
    if(shareSupported){
      native.hidden=false;native.disabled=false;
      native.addEventListener('click',async()=>{try{await navigator.share({files:[file],title:'STK · '+data.year});}catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))status.textContent=en?'Sharing was unsuccessful. Download the image instead.':'Deljenje ni uspelo. Prenesite sliko.';}});
    }
  }catch{status.textContent=en?'The image could not be prepared.':'Slike ni bilo mogoče pripraviti.';}
}
