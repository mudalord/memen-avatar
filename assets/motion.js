// Local silent portrait player. Times are milliseconds on one monotonic clock.
const settings = {blinkInterval:[3000,7000],blinkDuration:[100,250],transition:[600,1200],
  breathCycle:[3800,5800],nodCooldown:18000,smileCooldown:20000};
const range=([lo,hi])=>lo+Math.random()*(hi-lo);
const smooth=x=>(x=Math.min(1,Math.max(0,x)),x*x*(3-2*x));
const poses={atencion:'attention',escucha:'listen',analizando:'think',redactando:'write',finalizando:'finish'};
const tracks=['attention','listen','nod','think','write','finish','breath','blink'];
const canvas=document.querySelector('canvas'), context=canvas.getContext('2d',{alpha:false});
const portrait=document.createElement('canvas'); portrait.width=portrait.height=512;
const buffer=portrait.getContext('2d',{alpha:false}), images={};
let mode='esperando',transitionStart=0,transitionDuration=900,from={},goal={};
let blinkStart=0,blinkDuration=180,breathStart=0,breathDuration=4500,nodStart=-Infinity,lastSmile=-Infinity;
function notify(msg){
 const bridge=window.MemenEvent;
 if(typeof bridge==='function')bridge(msg); else if(bridge?.postMessage)bridge.postMessage(msg);
 else if(parent!==window)parent.postMessage('memenAvatar/'+msg,location.origin);
}
function amounts(t){
 const elapsed=t-transitionStart, blend=smooth(elapsed/transitionDuration);
 // Hold for the recognition beat, then release even if the backend stays in that state.
 const release=1-smooth((elapsed-transitionDuration-950)/transitionDuration);
 return Object.fromEntries(tracks.map(k=>[k,(from[k]||0)*(1-blend)+(goal[k]||0)*blend*release]));
}
window.setMode=function(next){
 if(next===mode || (next!=='esperando' && !poses[next] && next!=='comprension'))return;
 const t=performance.now();from=amounts(t);mode=next;
 postureOffset=Math.floor(Math.random()*Math.max(1,capturedPosture.length-48));transitionStart=t;transitionDuration=range(settings.transition);goal={};
 if(poses[next] && (next!=='finalizando'||t-lastSmile>=settings.smileCooldown)){
   goal[poses[next]]=1;if(next==='finalizando')lastSmile=t;
 }
 if(next==='comprension' && t-nodStart>=settings.nodCooldown)nodStart=t;
};
window.addEventListener('message',e=>{
 if(e.origin!==location.origin || e.source!==parent || typeof e.data!=='string')return;
 try{const [command,value]=JSON.parse(e.data);if(command==='setMode')window.setMode(value);}catch{}
});
function drawTrack(key,value,opacity=1){
 const n=Math.min(6,Math.max(0,value*6)),lo=Math.floor(n),hi=Math.ceil(n);
 const lower=lo?images[key+lo]:images.neutral,upper=hi?images[key+hi]:images.neutral;
 // Interpolate between neighboring reconstructed frames.
 buffer.globalAlpha=opacity;buffer.drawImage(lower,0,0);
 if(hi!==lo){buffer.globalAlpha=opacity*(n-lo);buffer.drawImage(upper,0,0);}
 buffer.globalAlpha=1;
}
let request=0,lastDraw=-Infinity;
// Track relative motion from the recorded conversation. Resample a different
// continuous excerpt per interaction and ease it back to rest at both ends.
let postureOffset=0;
function posture(t){
 const age=t-transitionStart;
 if(mode==='esperando'||age<0||age>=4600)return [0,0,0,0];
 const pos=postureOffset+age/100,i=Math.floor(pos),f=smooth(pos-i);
 const weight=smooth(age/1100)*smooth((4600-age)/1100);
 return capturedPosture[i].map((v,k)=>
   (v+(capturedPosture[i+1][k]-v)*f-capturedPosture[postureOffset][k])*weight);
}
function render(t){
 if(t-lastDraw<32){request=requestAnimationFrame(render);return;}lastDraw=t;
 const [torso,neck,left,right]=posture(t);
 const levels=amounts(t), nodAge=t-nodStart;
 levels.listen=Math.min(1,levels.listen+Math.max(0,neck)*.17);
 if(nodAge>=0 && nodAge<1200) levels.nod=nodAge<490?smooth(nodAge/490):1-smooth((nodAge-490)/710);
 if(t>=breathStart+breathDuration){breathStart=t;breathDuration=range(settings.breathCycle);}
 const phase=(t-breathStart)/breathDuration;
 const lift=phase<.42?smooth(phase/.42):1-smooth((phase-.42)/.58);
 drawTrack('breath',lift*.75);
 // Layer the fading expression under the arriving one. Nods have priority.
 for(const key of Object.keys(poses).map(k=>poses[k]).concat('nod')){
   if(levels[key]>.002)drawTrack(key,levels[key],Math.min(1,levels[key]*2));
 }
 if(t>=blinkStart+blinkDuration){blinkStart+=range(settings.blinkInterval);if(blinkStart<t)blinkStart=t+range(settings.blinkInterval);blinkDuration=range(settings.blinkDuration);}
 if(t>=blinkStart){const p=(t-blinkStart)/blinkDuration;
   const closure=p<.39?smooth(p/.39):1-smooth((p-.39)/.61);
   // Only eyelids are replaced during a blink; keep neck and shoulders on the current track.
   buffer.save();buffer.beginPath();buffer.ellipse(256,190,102,39,0,0,Math.PI*2);buffer.clip();
   drawTrack('blink',closure,Math.min(1,closure*2));buffer.restore();
 }
 // Chest excursion tapers continuously into the neck; head and background framing stay steady.
 context.drawImage(portrait,0,0);
 for(let y=310;y<512;y+=2){
   const falloff=row=>smooth((row-310)/128)*smooth((512-row)/24);
   const offset=row=>(-lift*1.65+(left+right)*.52)*falloff(row);
   const shear=(torso*.004+(left-right)*.002)*falloff(y);
   context.setTransform(1,shear,0,1,0,-256*shear);
   const top=y+offset(y),bottom=y+2+offset(y+2);
   context.drawImage(portrait,0,y,512,2,0,top,512,bottom-top+.2);
 }
 context.resetTransform();request=requestAnimationFrame(render);
}
function resume(){cancelAnimationFrame(request);const t=performance.now();
 blinkStart=t+range(settings.blinkInterval);breathStart=t;request=requestAnimationFrame(render);}
async function start(){
 const files=['neutral',...tracks.flatMap(k=>Array.from({length:6},(_,i)=>k+(i+1)))];
 await Promise.all(files.map(async key=>{const image=new Image();image.src=key+'.webp';await image.decode();images[key]=image;}));
 resume();document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelAnimationFrame(request);else resume();});
 notify('ready');
}
start().catch(e=>notify('error:'+e.message));
