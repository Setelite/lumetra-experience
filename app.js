"use strict";
document.documentElement.classList.add("js");
const $=s=>document.querySelector(s), scene=$("#scene"), sequence=$("#story"), canvas=$("#motion"),ctx=canvas.getContext("2d",{alpha:false}),visual=$("#visual"),intro=$("#intro"),outro=$("#outro"),cue=$("#cue"),progress=$(".progress i"), stage=$("#stage-label"), header=$("#header");
const small=matchMedia("(max-width:760px)"), reduced=matchMedia("(prefers-reduced-motion: reduce)");
const configs={desktop:{n:121,w:1916,h:1080,cols:2,per:4,max:4},mobile:{n:73,w:920,h:930,cols:2,per:8,max:3}};
let mode=small.matches?"mobile":"desktop", cfg=configs[mode], cache=new Map(), pending=new Map(), failures=new Set(), epoch=0, frame=0, drawn=-1, scheduled=false, resizeNeeded=true,lastP=0, active=0;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
function wanted(number){return Math.floor(number/cfg.per)}
function requestAtlas(index){
  const count=Math.ceil(cfg.n/cfg.per);
  if(index<0||index>=count||cache.has(index)||pending.has(index)||failures.has(index)||pending.size>=(mode==="mobile"?2:3))return;
  const token=epoch, img=new Image(); pending.set(index,img);
  img.onload=()=>{if(token!==epoch)return;pending.delete(index);cache.set(index,img);evict();schedule()};
  img.onerror=()=>{if(token!==epoch)return;pending.delete(index);failures.add(index);schedule()};
  img.src="assets/"+mode+"/atlas-"+String(index).padStart(2,"0")+".webp";
}
function evict(){
  const target=wanted(frame);
  const keys=[...cache.keys()].sort((a,b)=>Math.abs(b-target)-Math.abs(a-target));
  while(cache.size>cfg.max){const k=keys.shift();if(k===undefined)break;cache.delete(k)}
}
function prefetch(){
  const k=wanted(frame), fwd=active>=0;
  requestAtlas(k);requestAtlas(k+(fwd?1:-1));requestAtlas(k+(fwd?-1:1));if(mode==="desktop")requestAtlas(k+(fwd?2:-2));
}
// Smooth color extension is sampled from the photographic background; no pixels
// are stretched into bars. The original image is untouched except at empty edges.
const blendCanvas=document.createElement("canvas"),
      blend=blendCanvas.getContext("2d"),
      sampler=document.createElement("canvas"),
      sample=sampler.getContext("2d",{willReadFrequently:true});
function edgeGradient(context,image,sx,sy,w,h,side,x,y,iw,ih){
  const vertical=side==="left"||side==="right", N=16, B=12;
  sampler.width=vertical?B:N; sampler.height=vertical?N:B;
  const inset=Math.round((vertical?w:h)*.025),band=Math.round((vertical?w:h)*.045);
  let xx=sx,yy=sy,sw=w,sh=h;
  if(vertical){sw=band;xx=side==="left"?sx+inset:sx+w-inset-band}
  else{sh=band;yy=side==="top"?sy+inset:sy+h-inset-band}
  sample.imageSmoothingEnabled=true;sample.imageSmoothingQuality="high";
  sample.drawImage(image,xx,yy,sw,sh,0,0,sampler.width,sampler.height);
  const pixels=sample.getImageData(0,0,sampler.width,sampler.height).data;
  const grad=vertical?context.createLinearGradient(0,y,0,y+ih):context.createLinearGradient(x,0,x+iw,0);
  for(let i=0;i<N;i++){
    let r=0,g=0,b=0;
    for(let j=0;j<B;j++){
      const k=4*(vertical?i*B+j:j*N+i);r+=pixels[k];g+=pixels[k+1];b+=pixels[k+2];
    }
    grad.addColorStop(i/(N-1),"rgb("+Math.round(r/B)+","+Math.round(g/B)+","+Math.round(b/B)+")");
  }
  return grad;
}
function sceneGeometry(w,h,W,H,layout){
  const cover=Math.max(W/w,H/h),contain=Math.min(W/w,H/h);
  const scale=layout==="mobile"?contain:Math.min(cover,H/(h*.90));
  return {scale,iw:w*scale,ih:h*scale,x:(W-w*scale)*.5,y:(H-h*scale)*.5};
}
function renderScene(context,image,sx,sy,w,h,W,H,layout){
  context.imageSmoothingEnabled=true;context.imageSmoothingQuality="high";
  const {iw,ih,x,y}=sceneGeometry(w,h,W,H,layout);
  const horizontal=x>.5,vertical=y>.5;
  if(!horizontal&&!vertical){
    context.drawImage(image,sx,sy,w,h,x,y,iw,ih);return;
  }
  if(horizontal){
    context.fillStyle=edgeGradient(context,image,sx,sy,w,h,"left",x,y,iw,ih);
    context.fillRect(0,0,Math.ceil(W/2),H);
    context.fillStyle=edgeGradient(context,image,sx,sy,w,h,"right",x,y,iw,ih);
    context.fillRect(Math.floor(W/2),0,W-Math.floor(W/2),H);
  }else{
    context.fillStyle=edgeGradient(context,image,sx,sy,w,h,"top",x,y,iw,ih);
    context.fillRect(0,0,W,Math.ceil(H/2));
    context.fillStyle=edgeGradient(context,image,sx,sy,w,h,"bottom",x,y,iw,ih);
    context.fillRect(0,Math.floor(H/2),W,H-Math.floor(H/2));
  }
  if(blendCanvas.width!==W||blendCanvas.height!==H){blendCanvas.width=W;blendCanvas.height=H}
  blend.globalCompositeOperation="source-over";blend.clearRect(0,0,W,H);
  blend.imageSmoothingEnabled=true;blend.imageSmoothingQuality="high";
  blend.drawImage(image,sx,sy,w,h,x,y,iw,ih);
  blend.globalCompositeOperation="destination-in";
  const feather=horizontal?iw*.085:ih*.035;
  const mask=horizontal?blend.createLinearGradient(x,0,x+iw,0):blend.createLinearGradient(0,y,0,y+ih);
  const f=feather/(horizontal?iw:ih);
  mask.addColorStop(0,"rgba(0,0,0,0)");mask.addColorStop(f,"rgba(0,0,0,1)");
  mask.addColorStop(1-f,"rgba(0,0,0,1)");mask.addColorStop(1,"rgba(0,0,0,0)");
  blend.fillStyle=mask;blend.fillRect(0,0,W,H);
  blend.globalCompositeOperation="source-over";
  context.drawImage(blendCanvas,0,0);
}
const BOX={x:908,y:142,w:710,h:678};
const RING_PATH="M 1463 153 C 1515 149 1556 166 1576 196 C 1600 231 1589 273 1569 310 C 1562 323 1554 333 1556 341 C 1576 356 1598 373 1603 407 C 1613 452 1587 499 1553 538 C 1508 590 1455 626 1395 667 C 1325 718 1240 770 1165 799 C 1134 810 1107 812 1083 804 C 1053 795 1034 765 1034 736 C 1033 724 1034 718 1037 711 C 1006 696 985 674 973 646 C 966 627 963 615 965 602 C 935 580 919 554 919 528 C 920 502 936 478 956 458 L 979 435 C 976 409 975 381 991 354 C 1008 327 1035 316 1068 313 C 1114 311 1163 323 1209 328 C 1197 315 1190 302 1190 285 C 1190 269 1208 255 1234 245 L 1317 205 C 1361 182 1404 160 1463 153 Z M 1497 405 C 1499 438 1485 461 1462 487 C 1429 525 1386 549 1339 568 C 1303 583 1268 591 1234 598 C 1176 608 1117 626 1078 656 C 1051 646 1034 621 1028 595 C 1020 560 1032 520 1051 490 C 1076 452 1112 425 1153 405 C 1192 386 1228 379 1268 379 C 1345 379 1430 391 1497 405 Z";

// The same high-resolution final frame powers both the fixed flight layer and
// the stationary destination. The even-odd clip preserves the ring's open center.
const collection=$("#collection"),target=$("#ring-target"),flight=$("#flight-ring"),landed=$("#landed-ring"),landingShadow=$(".ring-shadow");
const finalStill=new Image();let flightReady=false;
finalStill.onload=()=>{
  try{
    for(const c of [flight,landed]){
      const g=c.getContext("2d");g.clearRect(0,0,c.width,c.height);g.save();
      g.translate(-BOX.x,-BOX.y);g.clip(new Path2D(RING_PATH),"evenodd");g.drawImage(finalStill,0,0);g.restore();
    }
    flightReady=true;document.documentElement.classList.add("ring-ready");
  }catch(e){flightReady=false}
  resizeNeeded=true;schedule();
};
finalStill.src="assets/ring.webp";
function smooth(t){return t*t*(3-2*t)}
// Work in viewport coordinates while the hero scrolls out and the collection
// scrolls in. Hand off at the instant the destination center reaches the ring.
function moveRing(p){
  const H=scene.offsetHeight;
  const rect=visual.getBoundingClientRect(),dest=target.getBoundingClientRect(),section=collection.getBoundingClientRect();
  const geom=sceneGeometry(cfg.w,cfg.h,canvas.width,canvas.height,mode);
  const pixelX=rect.width/canvas.width,pixelY=rect.height/canvas.height;
  const originX=mode==="mobile"?790:0,originY=mode==="mobile"?35:0;
  const start={cx:rect.left+(geom.x+(BOX.x-originX+BOX.w/2)*geom.scale)*pixelX,
    cy:visual.offsetTop+(geom.y+(BOX.y-originY+BOX.h/2)*geom.scale)*pixelY,
    scale:geom.scale*pixelX};
  const landingScale=dest.width/BOX.w;
  const landingY=Math.max(start.cy+H*.12,H-dest.height/2-24);
  const destinationOffset=dest.top-section.top+dest.height/2;
  const totalTravel=Math.max(1,H+destinationOffset-landingY);
  const scrolled=Math.max(0,H-sequence.getBoundingClientRect().bottom);
  const t=clamp(scrolled/totalTravel);
  const enabled=flightReady&&!reduced.matches;
  // The last frame is exactly aligned with the cutout; the cutout stays
  // fully opaque and stationary during the background-only handoff.
  const detached=enabled&&p>=.94;
  const followsDestination=dest.top<H+48&&dest.top+dest.height>-48;
  const inFlight=detached&&(t<1||followsDestination);
  document.documentElement.classList.toggle("ring-in-flight",inFlight);
  document.documentElement.classList.toggle("ring-before-flight",enabled&&!detached);
  flight.classList.toggle("active",inFlight);
  visual.style.opacity=detached?String(1-clamp((p-.94)/.06)):"1";
  landingShadow.style.opacity=enabled&&!detached?"0":String(.8*smooth(clamp((t-.7)/.3)));
  if(!inFlight)return;
  const q=smooth(t);
  // After reaching the destination, keep the same canvas visible and follow
  // the real block coordinates. No replacement or crossfade of the ring.
  const pos=t>=1?{cx:dest.left+dest.width/2,cy:dest.top+dest.height/2,scale:landingScale}:
    {cx:start.cx+(dest.left+dest.width/2-start.cx)*q,
     cy:start.cy+(landingY-start.cy)*q,
     scale:start.scale+(landingScale-start.scale)*q};
  flight.style.transform="translate3d("+(pos.cx-BOX.w/2)+"px,"+(pos.cy-BOX.h/2)+"px,0) scale("+pos.scale+")";
}
function drawFrame(){
  if(!ctx)return;
  if(frame===cfg.n-1&&finalStill.complete&&finalStill.naturalWidth){
    if(drawn!==frame||resizeNeeded){
      const ox=mode==="mobile"?790:0,oy=mode==="mobile"?35:0;
      renderScene(ctx,finalStill,ox,oy,cfg.w,cfg.h,canvas.width,canvas.height,mode);
      drawn=frame;resizeNeeded=false;canvas.classList.add("ready");canvas.dataset.frame=String(frame);
    }
    return;
  }
  if(!cache.size)return;
  const k=wanted(frame);
  let actual=frame;
  if(!cache.has(k)){
    const close=[...cache.keys()].sort((a,b)=>Math.abs(a-k)-Math.abs(b-k))[0];
    actual=clamp(frame,close*cfg.per,Math.min(cfg.n-1,(close+1)*cfg.per-1));
  }
  if(actual===drawn&&!resizeNeeded)return;
  const atlas=cache.get(wanted(actual));if(!atlas)return;
  const tile=actual%cfg.per, sx=(tile%cfg.cols)*cfg.w, sy=Math.floor(tile/cfg.cols)*cfg.h;
  renderScene(ctx,atlas,sx,sy,cfg.w,cfg.h,canvas.width,canvas.height,mode);
  drawn=actual;resizeNeeded=false; canvas.classList.add("ready");canvas.dataset.frame=String(actual);
}
function update(){
  scheduled=false;
  const range=Math.max(1,sequence.offsetHeight-scene.offsetHeight);
  const p=reduced.matches?1:clamp(-sequence.getBoundingClientRect().top/range);
  active=p-lastP||active;lastP=p;
  const motionP=flightReady&&!reduced.matches?clamp(p/.94):p;
  frame=Math.round(motionP*(cfg.n-1));
  const travel=clamp((scene.offsetHeight-sequence.getBoundingClientRect().bottom)/Math.max(1,scene.offsetHeight));
  const first=1-clamp((p-.08)/.32), final=clamp((p-.62)/.27)*(1-clamp(travel/.36));
  intro.style.opacity=first;intro.setAttribute("aria-hidden",first<.05?"true":"false");
  outro.style.opacity=final;outro.style.pointerEvents=final>.95?"auto":"none";outro.inert=final<=.95;outro.setAttribute("aria-hidden",final<=.95?"true":"false");
  cue.style.opacity=1-clamp(p*4);progress.style.transform="scaleX("+p+")";stage.textContent=p<.5?"01 / 02":"02 / 02";
  header.classList.toggle("scrolled",sequence.getBoundingClientRect().bottom<scene.offsetHeight*.45);
  if(p<.94||!flightReady)prefetch();
  else if(!finalStill.complete)requestAtlas(wanted(frame));
  evict();drawFrame();moveRing(p);
}
function schedule(){if(!scheduled){scheduled=true;requestAnimationFrame(update)}}
function resize(){
  const next=small.matches?"mobile":"desktop";
  if(next!==mode){mode=next;cfg=configs[mode];epoch++;cache.clear();pending.clear();failures.clear();drawn=-1;canvas.classList.remove("ready")}
  const rect=visual.getBoundingClientRect(), dpr=Math.min(devicePixelRatio||1,2.5,3840/Math.max(rect.width,1),2160/Math.max(rect.height,1));
  const w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;resizeNeeded=true}
  schedule()
}
window.addEventListener("scroll",schedule,{passive:true});window.addEventListener("resize",resize,{passive:true});small.addEventListener("change",resize);reduced.addEventListener("change",schedule);resize();
if("IntersectionObserver" in window){const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add("visible");observer.unobserve(entry.target)}}),{threshold:.08});document.querySelectorAll(".reveal").forEach(el=>observer.observe(el))}else document.querySelectorAll(".reveal").forEach(el=>el.classList.add("visible"));
document.querySelectorAll(".view-tabs button").forEach(btn=>btn.addEventListener("click",()=>{$("#piece-image").dataset.view=btn.dataset.view;document.querySelectorAll(".view-tabs button").forEach(b=>b.setAttribute("aria-pressed",String(b===btn)))}));
const dialog=$("#size-dialog"), confirm=$("#size-confirm"),status=$("#size-status");let size="";
$("#size-open").addEventListener("click",()=>dialog.showModal());$("#size-close").addEventListener("click",()=>dialog.close());
dialog.addEventListener("click",e=>{if(e.target===dialog)dialog.close()});
document.querySelectorAll(".sizes button").forEach(b=>{b.setAttribute("aria-pressed","false");b.addEventListener("click",()=>{size=b.dataset.size;document.querySelectorAll(".sizes button").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));confirm.disabled=false;status.textContent="Демонстрация выбора. Реальная покупка недоступна."})});
confirm.addEventListener("click",()=>{if(size)status.textContent="Выбран размер "+size.replace(".",",")+" мм. Это демонстрация — заявка не отправлена."});
