// The approved portrait is rendered as a single surface. All times are milliseconds.
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d', {alpha:false});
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
window.setVisible = value => { visible=value===true; schedule(); };
window.addEventListener('message', e=>{
  if(e.origin!==location.origin || e.source!==parent || typeof e.data!=='string') return;
  try {
    const [command,value]=JSON.parse(e.data);
    if(command==='setMode') window.setMode(value);
    if(command==='setVisible') window.setVisible(value);
  } catch {}
});
document.addEventListener('visibilitychange',schedule);
if ('IntersectionObserver' in window) new IntersectionObserver(entries=>{
  inView=entries[0].isIntersecting; schedule();
}).observe(canvas);
function render(t) {
  raf=requestAnimationFrame(render);
  const elapsed=last?t-last:interval;
  if(elapsed+1<interval) return;
  const start=performance.now(), dt=Math.min(80,elapsed);
  last=t; clock+=dt;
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
  const p=(clock-postureStart)/100, k=postureIndex+Math.floor(p);
  const sample=capturedPosture[k], next=capturedPosture[k+1];
  const shoulder=(sample[2]+(next[2]-sample[2])*smooth(p%1)-capturedPosture[postureIndex][2])* .36;
  ctx.setTransform(1,0,0,1,0,0);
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
    ctx.drawImage(pose,0,y,512,step,0,y,512,step+.55);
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
    const image=new Image(); image.src=name+'.webp'; await image.decode(); images.set(name,image);
  }));
  ready=true; schedule(); notify('ready');
}
start().catch(e=>notify('error:'+e.message));
