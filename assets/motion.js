// The approved portrait is rendered as a single surface. All times are milliseconds.
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d', {alpha:true});
const images = new Map();
const random = (a,b) => a + Math.random()*(b-a);
const clamp = x => Math.max(0, Math.min(1,x));
const smooth = x => { x=clamp(x); return x*x*(3-2*x); };
const modes = {
  esperando:['breath',.45], atencion:['attention',.65], escucha:['listen',.75],
  analizando:['think',.8], redactando:['write',.6], comprension:['nod',.92],
  resultados:['finish',.75], finalizando:['finish',.65], error:['think',.38]
};
let mode='esperando', track='breath', strength=0, visible=true, inView=true, ready=false;
let raf=0, last=0, clock=0, interval=1000/30, frameCost=0, nextBlink=random(3000,7000);
let blinkStart=-1000, nextLook=0, look=0, targetLook=0, nextPose=0, tilt=0, targetTilt=0;
let breathPhase=0, breathPeriod=4800, onset=0, postureStart=0, postureIndex=0;
let nextSmile=random(14000,26000), smileUntil=0;
let speechFrames=[], speechStarted=0, speechFrameIndex=0;

// The approved portrait artwork has a navy matte baked into the WebP frames.
// Remove only the edge-connected navy region; all portrait RGB pixels remain intact.
function transparentBackdrop(source) {
  const layer=document.createElement('canvas');
  layer.width=source.naturalWidth||source.width;
  layer.height=source.naturalHeight||source.height;
  const layerContext=layer.getContext('2d',{willReadFrequently:true});
  layerContext.drawImage(source,0,0);
  const frame=layerContext.getImageData(0,0,layer.width,layer.height);
  const pixels=frame.data, width=layer.width, height=layer.height, count=width*height;
  const visited=new Uint8Array(count), queue=new Int32Array(count);
  // The shirt and background share similar navy tones. Detect the visible
  // shoulder edge near the expected silhouette before removing the matte.
  const edgeGuide=[[0,425],[32,405],[75,384],[110,368],[145,352],
    [156,341],[170,318],[342,318],[354,343],[365,352],[400,367],
    [435,384],[480,404],[511,424]];
  const shoulders=new Int32Array(width);
  const light=(x,y)=>{
    const p=(y*width+x)*4;
    return pixels[p]+pixels[p+1]*2+pixels[p+2];
  };
  for(let x=0,segment=1;x<width;x++){
    const scaled=x*511/Math.max(1,width-1);
    while(segment<edgeGuide.length-1&&scaled>edgeGuide[segment][0])segment++;
    const [x0,y0]=edgeGuide[segment-1], [x1,y1]=edgeGuide[segment];
    const guide=Math.round((y0+(y1-y0)*(scaled-x0)/(x1-x0))*height/512);
    let best=0, edge=guide;
    if(scaled<170||scaled>342){
      const radius=Math.max(3,Math.round(height*12/512));
      for(let y=guide-radius;y<=guide+radius;y++){
        const contrast=light(x,y+2)+light(x,y+1)-light(x,y-2)-light(x,y-3);
        const score=contrast-2*Math.abs(y-guide);
        if(score>best){best=score;edge=y;}
      }
    }
    shoulders[x]=edge;
  }
  const silhouette=shoulders.map((edge,x)=>[shoulders[Math.max(0,x-1)],
    edge,shoulders[Math.min(width-1,x+1)]].sort((a,b)=>a-b)[1]);
  const isMatte=index=>{
    const x=index%width, y=Math.floor(index/width);
    if(y>=silhouette[x])return false;
    const p=index*4, r=pixels[p], g=pixels[p+1], b=pixels[p+2];
    if(y>=height*.53)return r<=19 && g>=12 && g<=32 && b>=31 && b<=59 && b-g>=11;
    return r<=40 && g<=65 && b>=30 && b<=100 && b-r>=12 && g-r>=5;
  };
  let head=0, tail=0;
  const seed=index=>{if(index>=0&&!visited[index]&&isMatte(index)){visited[index]=1;queue[tail++]=index;}};
  for(let x=0;x<width;x++){seed(x);seed((height-1)*width+x);}
  for(let y=0;y<height;y++){seed(y*width);seed(y*width+width-1);}
  while(head<tail){
    const index=queue[head++], x=index%width;
    if(x>0)seed(index-1);
    if(x<width-1)seed(index+1);
    if(index>=width)seed(index-width);
    if(index+width<count)seed(index+width);
  }
  for(let i=0;i<count;i++)if(visited[i])pixels[i*4+3]=0;
  layerContext.putImageData(frame,0,0);
  return layer;
}

function stopSpeech() {
  speechFrames=[]; speechFrameIndex=0; speechStarted=clock;
}

function presentSpeech(text) {
  stopSpeech();
  const chars=Array.from(String(text||'').toLocaleLowerCase('es'));
  if(!chars.length)return;
  const frames=[{at:0,value:0}];
  let elapsed=0;
  const vowels={a:.88,e:.65,i:.39,o:.72,u:.49,á:.94,é:.72,í:.46,ó:.79,ú:.56,ü:.49};
  const unitMs=65;
  for(const [index,ch] of chars.entries()){
    if(elapsed>=26000)break;
    const next=chars[index+1];
    const closed=/[bmp]/.test(ch);
    const opening=vowels[ch]??(closed?0:/[fsz]/.test(ch)?.20:.29);
    // Adjacent sounds share a transition instead of returning to rest every letter.
    const transition=closed||/[bmp]/.test(next??'')?0:opening*.78;
    frames.push({at:elapsed+unitMs*.42,value:opening});
    elapsed+=unitMs;
    frames.push({at:elapsed,value:next?transition:0});
  }
  if(elapsed<=0)return;
  speechFrames=frames;
  speechStarted=clock;
  speechFrameIndex=0;
}

window.presentTextChunk=presentSpeech;
window.stopTextSpeech=stopSpeech;
function notify(msg) {
  if (window.MemenEvent?.postMessage) window.MemenEvent.postMessage(msg);
  else if (parent!==window) parent.postMessage('memenAvatar/'+msg,location.origin);
}
window.setMode = value => {
  if (Object.hasOwn(modes,value) && value!==mode) {
    mode=value; onset=clock; nextPose=clock; nextLook=clock;
  }
};
function schedule() {
  cancelAnimationFrame(raf);
  last=0;
  if (ready && visible && inView && !document.hidden) raf=requestAnimationFrame(render);
}
window.setVisible = value => {
  visible=value===true;
  if(!visible)stopSpeech();
  schedule();
};
window.addEventListener('message', e=>{
  if(e.origin!==location.origin || e.source!==parent || typeof e.data!=='string') return;
  try {
    const [command,value]=JSON.parse(e.data);
    if(command==='setMode') window.setMode(value);
    if(command==='setVisible') window.setVisible(value);
    if(command==='presentTextChunk') window.presentTextChunk(value);
    if(command==='stopTextSpeech') window.stopTextSpeech();
  } catch {}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopSpeech();schedule();});
window.addEventListener('pagehide',stopSpeech);
if ('IntersectionObserver' in window) new IntersectionObserver(entries=>{
  inView=entries[0].isIntersecting; schedule();
}).observe(canvas);
function render(t) {
  raf=requestAnimationFrame(render);
  const elapsed=last?t-last:interval;
  if(elapsed+1<interval) return;
  const start=performance.now(), dt=Math.min(80,elapsed);
  last=t; clock+=dt;
  while(speechFrameIndex<speechFrames.length && speechFrames[speechFrameIndex].at<=clock-speechStarted)speechFrameIndex++;
  let speech=0;
  if(speechFrames.length&&speechFrameIndex>0){
    const a=speechFrames[speechFrameIndex-1],b=speechFrames[speechFrameIndex];
    if(b){const span=Math.max(1,b.at-a.at),p=clamp((clock-speechStarted-a.at)/span);speech=a.value+(b.value-a.value)*smooth(p);}
    else stopSpeech();
  }
  const easing=1-Math.exp(-dt/330);
  if(clock>=nextLook) {
    targetLook=mode==='analizando'?random(.45,.95):random(-.55,.55);
    nextLook=clock+random(1200,3400);
  }
  if(clock>=nextPose) {
    targetTilt=(Math.random()<.5?-1:1)*random(1,mode==='esperando'?2:4);
    nextPose=clock+random(2200,5200);
    postureStart=clock;
    postureIndex=Math.floor(random(0,capturedPosture.length-65));
  }
  if(clock>=nextBlink) {blinkStart=clock; nextBlink=clock+random(3000,7000);}
  if(clock>=nextSmile) {smileUntil=clock+1800; nextSmile=clock+random(18000,36000);}
  look+=(targetLook-look)*(1-Math.exp(-dt/180)); tilt+=(targetTilt-tilt)*easing;
  breathPhase+=dt/breathPeriod;
  if(breathPhase>=1){breathPhase%=1; breathPeriod=random(3800,5700);}
  const lift=(1-Math.cos(2*Math.PI*breathPhase))/2;
  let [desired,level]=modes[mode];
  if(mode==='esperando' && clock<smileUntil) {desired='finish';level=.35;}
  if(mode==='comprension') level*=Math.sin(Math.PI*clamp((clock-onset)/1250));
  if(mode==='escucha' && (clock-postureStart)<900) level*=.72+.28*Math.sin(Math.PI*(clock-postureStart)/900);
  if(desired==='breath') level*=lift;
  // Return through neutral when changing expression so faces never overlap.
  strength+=((track===desired?level:0)-strength)*easing;
  if(track!==desired && strength<.075){track=desired;strength=0;}
  const index=Math.round(strength*6), pose=images.get(index?track+index:'neutral');
  const blinkAge=clock-blinkStart, blink=blinkAge<190?Math.sin(Math.PI*blinkAge/190):0;
  const lid=Math.round(6*Math.max(0,blink));
  const lidImage=lid?images.get('blink'+lid):null;
  let mouthTransform=null;
  const p=(clock-postureStart)/100, k=postureIndex+Math.floor(p);
  const sample=capturedPosture[k], next=capturedPosture[k+1];
  const shoulder=(sample[2]+(next[2]-sample[2])*smooth(p%1)-capturedPosture[postureIndex][2])* .36;
  ctx.setTransform(1,0,0,1,0,0);
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(pose,0,0);
  // Small displacements taper to zero at anatomical boundaries. The scanlines
  // sample each region once. Eyelids use the original artist-rendered frames.
  const step=interval>40?4:2;
  for(let y=28;y<500;y+=step){
    const head=smooth((y-28)/54)*(1-smooth((y-287)/68));
    const chest=smooth((y-302)/92)*(1-smooth((y-450)/50));
    const eyes=Math.exp(-Math.pow((y-190)/7,2));
    const brow=Math.exp(-Math.pow((y-174)/9,2));
    const mouth=Math.exp(-Math.pow((y-252)/11,2));
    const angle=tilt*Math.PI/180*head;
    ctx.setTransform(Math.cos(angle),Math.sin(angle),-Math.sin(angle),Math.cos(angle),
      256-256*Math.cos(angle)+287*Math.sin(angle)+look*eyes*.8,
      287-256*Math.sin(angle)-287*Math.cos(angle)-lift*chest*1.4+shoulder*chest+
        brow*(mode==='error'?.46:mode==='analizando'?.32:0)*strength+
        mouth*(track==='finish'?-.35:.12)*strength);
    if(y<=252&&y+step>252)mouthTransform=ctx.getTransform();
    ctx.drawImage(pose,0,y,512,step,0,y,512,step+.55);
    if(lidImage && y>=177 && y<203) {
      ctx.drawImage(lidImage,180,y,152,step,180,y,152,step+.55);
    }
  }
  if(speech>0.025&&mouthTransform){
    ctx.setTransform(mouthTransform);
    const open=Math.min(3.4,0.25+speech*3.15);
    ctx.globalAlpha=Math.min(.72,.18+speech*.5);
    ctx.fillStyle='#30171b';
    ctx.beginPath();
    ctx.ellipse(256,253,7.2,open,0,0,Math.PI*2);
    ctx.fill();
    ctx.globalAlpha=1;
  }
  ctx.resetTransform();
  frameCost=.94*frameCost+.06*(performance.now()-start);
  if(frameCost>18 || elapsed>55) interval=50;
  else if(frameCost<10 && elapsed<54) interval=1000/30;
}
async function start() {
  const tracks=['attention','listen','nod','think','write','finish','breath','blink'];
  const names=['neutral',...tracks.flatMap(k=>Array.from({length:6},(_,i)=>k+(i+1)))];
  for(let i=0;i<names.length;i+=4) await Promise.all(names.slice(i,i+4).map(async name=>{
    const image=new Image(); image.src=name+'.webp'; await image.decode(); images.set(name,transparentBackdrop(image));
  }));
  ready=true; schedule(); notify('ready');
}
start().catch(e=>notify('error:'+e.message));
