// The approved portrait is rendered as a single surface. All times are milliseconds.
const canvas = document.querySelector('canvas');
const parentOrigin=new URLSearchParams(location.search).get('parentOrigin')||location.origin;
const ctx = canvas.getContext('2d', {alpha:true});
const images = new Map();
const random = (a,b) => a + Math.random()*(b-a);
const clamp = x => Math.max(0, Math.min(1,x));
const smooth = x => { x=clamp(x); return x*x*(3-2*x); };
const modes = {
  esperando:['breath',.45], atencion:['attention',.65], escucha:['listen',.75],
  analizando:['think',.8], redactando:['write',.6], comprension:['nod',.92],
  resultados:['nod',.52], finalizando:['finish',.65], celebrando:['finish',.82],
  procesando:['write',.45], error:['think',.38]
};
let mode='esperando', track='breath', strength=0, visible=true, inView=true, ready=false;
let raf=0, last=0, clock=0, interval=1000/30, frameCost=0, nextBlink=random(3000,7000);
let blinkStart=-1000, blinkLength=160, nextLook=0, look=0, targetLook=0;
let nextPose=0, tilt=0, targetTilt=0, turn=0, targetTurn=0, shoulder=0;
let breathPhase=0, breathPeriod=4800, onset=0, postureStart=0, postureIndex=0;
let nextSmile=random(14000,26000), smileUntil=0;
let speechFrames=[], speechStarted=0, speechFrameIndex=0, speakingTip=false;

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
  const isMatte=index=>{
    const p=index*4, r=pixels[p], g=pixels[p+1], b=pixels[p+2];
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
  speechFrames=[]; speechFrameIndex=0; speechStarted=clock; speakingTip=false;
}

function presentSpeech(text, tip=false) {
  if (!visible || (!tip && speakingTip)) return;
  stopSpeech();
  const sounds=String(text||'').toLocaleLowerCase('es').normalize('NFC')
    .match(/ch|ll|rr|[a-zñáéíóúü]|[^a-zñáéíóúü]/gu) || [];
  if(!sounds.length)return;
  const closed=[0,0];
  const vowels={a:[.90,.24],e:[.51,.38],i:[.35,.48],o:[.56,-.35],u:[.38,-.5]};
  const frames=[{at:0,value:closed}];
  let elapsed=0;
  for(const sound of sounds){
    if(elapsed>=26000)break;
    if(/[.!?…\n]/.test(sound)){frames.push({at:elapsed+35,value:closed});elapsed+=270;frames.push({at:elapsed,value:closed});continue;}
    if(/[,;:]/.test(sound)){frames.push({at:elapsed+25,value:closed});elapsed+=145;frames.push({at:elapsed,value:closed});continue;}
    if(/\s/.test(sound)){elapsed+=34;frames.push({at:elapsed,value:closed});continue;}
    const plain=sound.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    const shape=vowels[plain]??(/[bmp]/.test(sound)?closed:
      sound==='f'?[.13,.18]:['ch','ll'].includes(sound)?[.28,-.14]:[.22,.12]);
    const duration=vowels[plain]?112:60;
    frames.push({at:elapsed+duration*.36,value:shape});
    frames.push({at:elapsed+duration*.82,value:shape});
    elapsed+=duration;
  }
  elapsed+=65;
  frames.push({at:elapsed,value:closed});
  if(elapsed<=0)return;
  speakingTip=tip;
  speechFrames=frames;
  speechStarted=clock;
  speechFrameIndex=0;
}

window.presentTextChunk=presentSpeech;
window.presentTip=text=>presentSpeech(text,true);
window.stopTextSpeech=()=>{if(!speakingTip)stopSpeech();};
function notify(msg) {
  if (window.MemenEvent?.postMessage) window.MemenEvent.postMessage(msg);
  else if (parent!==window) parent.postMessage('memenAvatar/'+msg,parentOrigin);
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
  if(e.origin!==parentOrigin || e.source!==parent || typeof e.data!=='string') return;
  try {
    const [command,value]=JSON.parse(e.data);
    if(command==='setMode') window.setMode(value);
    if(command==='setVisible') window.setVisible(value);
    if(command==='presentTextChunk') window.presentTextChunk(value);
    if(command==='presentTip') window.presentTip(value);
    if(command==='stopTextSpeech') window.stopTextSpeech();
  } catch {}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopSpeech();schedule();});
window.addEventListener('pagehide',stopSpeech);
function showBrowserTip(){
  if(parent===window || !location.hash) return;
  window.presentTip(decodeURIComponent(location.hash.slice(1)));
}
window.addEventListener('hashchange',showBrowserTip);
if ('IntersectionObserver' in window) new IntersectionObserver(entries=>{
  inView=entries[0].isIntersecting; schedule();
}).observe(canvas);
// Deform the approved portrait before applying head motion so the jaw and
// lips travel together. All coordinates refer to the 512 px source image.
const articulatedPortrait=document.createElement('canvas');
articulatedPortrait.width=canvas.width;
articulatedPortrait.height=canvas.height;
const face=articulatedPortrait.getContext('2d',{alpha:true});
const jawRows=[252,269,285,305,326,346,364,392];
const jawTravel=[0,0,11,22,32,30,18,0];

function jawWeight(x) {
  return 1-smooth((Math.abs(x-258)-43)/85);
}

function articulate(pose, opening, spread) {
  if(opening<=.01)return pose;
  face.clearRect(0,0,canvas.width,canvas.height);
  face.drawImage(pose,0,0);
  const left=130,right=386,step=8;
  const top=jawRows[0],bottom=jawRows.at(-1);
  face.clearRect(left,top,right-left,bottom-top);
  for(let x=left;x<right;x+=step){
    const weight=opening*jawWeight(x+step/2);
    for(let i=1;i<jawRows.length;i++){
      const sourceTop=jawRows[i-1],sourceBottom=jawRows[i];
      const movedTop=sourceTop+jawTravel[i-1]*weight;
      const movedBottom=sourceBottom+jawTravel[i]*weight;
      face.drawImage(pose,x,sourceTop,step,sourceBottom-sourceTop,
        x,movedTop,step,movedBottom-movedTop);
    }
  }

  // The same opening lowers the lip seam and the chin. The vowel shape
  // brings both corners in or out and lets them move vertically together.
  const center=260,half=34,width=2;
  for(let x=center-half;x<center+half;x+=width){
    const lateral=(x+width/2-center)/half;
    const edge=1-lateral*lateral;
    const openness=Math.pow(Math.max(0,edge),1.4);
    const corner=Math.abs(lateral)*smooth(1-Math.abs(lateral));
    const seam=269+3.2*edge;
    const cornerY=opening*(10-23*spread)*corner;
    const cornerX=opening*28*spread*lateral*corner;
    const upper=opening*openness*4.2;
    const lower=opening*openness*19;
    const upperEdge=seam-upper+cornerY;
    const lowerEdge=seam+lower+cornerY;
    const destX=x+cornerX;
    const lipTop=seam-17;
    const lipBottom=seam+27;
    const jawAtLipBottom=opening*jawWeight(x+width/2)*
      (jawTravel[2]+(lipBottom-jawRows[2])*(jawTravel[3]-jawTravel[2])/(jawRows[3]-jawRows[2]));
    face.globalAlpha=Math.min(1,edge*5);
    face.fillStyle='#291319';
    face.fillRect(destX,upperEdge,width+.65,lowerEdge-upperEdge+.4);
    face.drawImage(pose,x,lipTop,width,17,destX,lipTop,width+.65,upperEdge-lipTop);
    face.drawImage(pose,x,seam,width,27,destX,lowerEdge,width+.65,
      lipBottom+jawAtLipBottom-lowerEdge);
  }
  face.globalAlpha=1;
  return articulatedPortrait;
}

function render(t) {
  raf=requestAnimationFrame(render);
  const elapsed=last?t-last:interval;
  if(elapsed+1<interval) return;
  const start=performance.now(), dt=Math.min(80,elapsed);
  last=t; clock+=dt;
  while(speechFrameIndex<speechFrames.length && speechFrames[speechFrameIndex].at<=clock-speechStarted)speechFrameIndex++;
  let speech=0, spread=0;
  if(speechFrames.length&&speechFrameIndex>0){
    const a=speechFrames[speechFrameIndex-1],b=speechFrames[speechFrameIndex];
    if(b){
      const p=smooth((clock-speechStarted-a.at)/Math.max(1,b.at-a.at));
      speech=a.value[0]+(b.value[0]-a.value[0])*p;
      spread=a.value[1]+(b.value[1]-a.value[1])*p;
    }
    else stopSpeech();
  }
  const easing=1-Math.exp(-dt/330);
  if(clock>=nextLook) {
    const reflect=mode==='analizando'||mode==='procesando';
    const away=Math.random()<(reflect?.50:.18);
    targetLook=away?Math.sign(targetTurn||random(-1,1))*random(.35,reflect?.90:.66):random(-.14,.14);
    nextLook=clock+(away?random(490,1050):random(1750,4850));
  }
  if(clock>=nextPose) {
    const side=Math.random()<.5?-1:1;
    targetTilt=side*random(.20,mode==='esperando'?1.35:2.5);
    targetTurn=side*random(.4,2.1);
    nextPose=clock+random(2200,5200);
    postureStart=clock;
    postureIndex=Math.floor(random(0,capturedPosture.length-65));
  }
  if(clock>=nextBlink) {
    blinkStart=clock; blinkLength=random(135,195);
    nextBlink=clock+(Math.random()<.065?random(240,360):random(2750,7400));
  }
  if(clock>=nextSmile) {smileUntil=clock+1800; nextSmile=clock+random(18000,36000);}
  look+=(targetLook-look)*(1-Math.exp(-dt/115));
  tilt+=(targetTilt-tilt)*easing;
  turn+=(targetTurn-turn)*(1-Math.exp(-dt/530));
  breathPhase+=dt/breathPeriod;
  if(breathPhase>=1){breathPhase%=1; breathPeriod=random(3800,5700);}
  const lift=(1-Math.cos(2*Math.PI*breathPhase))/2;
  let [desired,level]=modes[mode];
  if(mode==='celebrando') level*=1-smooth((clock-onset-900)/1500);
  else if(speechFrames.length&&mode!=='escucha') {desired='attention';level=.33;}
  else if(mode==='esperando' && clock<smileUntil){
    desired='finish';level=.35*Math.sin(Math.PI*clamp((smileUntil-clock)/1800));
  }
  if(mode==='comprension') level*=Math.sin(Math.PI*clamp((clock-onset)/1250));
  if(mode==='escucha' && (clock-postureStart)<900) level*=.72+.28*Math.sin(Math.PI*(clock-postureStart)/900);
  if(desired==='breath') level*=lift;
  // Return through neutral when changing expression so faces never overlap.
  strength+=((track===desired?level:0)-strength)*easing;
  if(track!==desired && strength<.075){track=desired;strength=0;}
  const index=Math.round(strength*6), pose=images.get(index?track+index:'neutral');
  const blinkAge=(clock-blinkStart)/blinkLength;
  const blink=blinkAge<.35?smooth(blinkAge/.35):1-smooth((blinkAge-.35)/.65);
  const lid=Math.round(6*Math.max(0,blink));
  const lidImage=lid?images.get('blink'+lid):null;
  const surface=articulate(pose,speech,spread);
  const p=(clock-postureStart)/100, k=postureIndex+Math.floor(p);
  const sample=capturedPosture[k], next=capturedPosture[k+1];
  if(sample&&next){
    const posture=(sample[2]+(next[2]-sample[2])*smooth(p%1)-capturedPosture[postureIndex][2])*.36;
    shoulder+=(posture-shoulder)*(1-Math.exp(-dt/280));
  }
  ctx.setTransform(1,0,0,1,0,0);
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(surface,0,0);
  // Small displacements taper to zero at anatomical boundaries. The scanlines
  // sample each region once. Eyelids use the original artist-rendered frames.
  const step=interval>40?4:2;
  for(let y=28;y<500;y+=step){
    const head=smooth((y-28)/54)*(1-smooth((y-287)/68));
    const chest=smooth((y-302)/92)*(1-smooth((y-450)/50));
    const eyes=Math.exp(-Math.pow((y-190)/7,2));
    const brow=Math.exp(-Math.pow((y-174)/9,2));
    const mouth=Math.exp(-Math.pow((y-270)/11,2));
    const angle=tilt*Math.PI/180*head;
    ctx.setTransform(Math.cos(angle),Math.sin(angle),-Math.sin(angle),Math.cos(angle),
      256-256*Math.cos(angle)+287*Math.sin(angle)+head*turn+look*eyes*.85,
      287-256*Math.sin(angle)-287*Math.cos(angle)-lift*chest*1.4+shoulder*chest+
        brow*(mode==='error'?.46:mode==='analizando'?.32:0)*strength+
        mouth*(track==='finish'?-.35:.12)*strength);
    ctx.drawImage(surface,0,y,512,step,0,y,512,step+.55);
    if(lidImage && y>=177 && y<203) {
      ctx.drawImage(lidImage,180,y,152,step,180,y,152,step+.55);
    }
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
  ready=true; showBrowserTip(); schedule(); notify('ready');
}
start().catch(e=>notify('error:'+e.message));
