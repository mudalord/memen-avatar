const fs=require('fs'),ort=require('onnxruntime-node'),sharp=require('sharp');
const T=(a,d)=>new ort.Tensor('float32',Float32Array.from(a),d);
async function main(){
 const input=process.env.USERPROFILE+'/Downloads/MemenStudioAgent_FlutterFlow_Piloto_vD6s/memen_agent.png';
 const raw=await sharp(input).resize(256,256).removeAlpha().raw().toBuffer();
 const inputTensor=T(Array.from({length:raw.length},(_,i)=>raw[(i%65536)*3+Math.floor(i/65536)]/255),[1,3,256,256]);
 const models={};for(const name of ['feature_extractor','motion_extractor','generator','eye_retargeter','lip_retargeter'])models[name]=await ort.InferenceSession.create('live_portrait_'+name+'.onnx',{intraOpNumThreads:4,interOpNumThreads:1});
 const feat=(await models.feature_extractor.run({input:inputTensor})).feature_volume;
 const motion=await models.motion_extractor.run({input:inputTensor});
 const m=Object.fromEntries(Object.entries(motion).map(([k,v])=>[k,v.data]));
 function transform(pitch,yaw,roll){const rad=Math.PI/180;
  const [a,b,c]=[pitch,yaw,roll].map((d,i)=>(d+m[['pitch','yaw','roll'][i]][0])*rad);
  const p=[];for(let i=0;i<63;i+=3){const [x,y,z]=m.motion_points.slice(i,i+3);
   const y1=y*Math.cos(a)-z*Math.sin(a),z1=y*Math.sin(a)+z*Math.cos(a);
   const x2=x*Math.cos(b)+z1*Math.sin(b),z2=-x*Math.sin(b)+z1*Math.cos(b);
   [x2*Math.cos(c)-y1*Math.sin(c),x2*Math.sin(c)+y1*Math.cos(c),z2].forEach((v,j)=>p.push((v+m.expression[i+j])*m.scale[0]+m.translation[j]));}
  return p;}
 const original=transform(0,0,0),target=T(original,[1,21,3]);
 async function retarget(model,params){const x=original.concat(params);return (await models[model].run({input:T(x,[1,x.length])})).output.data;}
 const closed=await retarget('eye_retargeter',[.28,.28,0]);const open=await retarget('lip_retargeter',[.02,.42]);
 const actions={neutral:{},blink:{blink:1},breath:{pitch:.6},attention:{gaze:.6},listen:{pitch:3,roll:2},think:{brow:.7,yaw:-1.5},write:{down:.7,pitch:2},finish:{smile:.75},aa:{mouth:1},O:{mouth:.68,round:1},U:{mouth:.30,round:.9},I:{mouth:.33,wide:.7},E:{mouth:.49,wide:.8},FF:{mouth:.15,wide:.3},DD:{mouth:.25},SS:{mouth:.2,wide:.8}};
 for(const [name,act] of Object.entries(actions)){
 let frame=transform(act.pitch||0,act.yaw||0,act.roll||0);
 frame=frame.map((v,i)=>v+(act.blink||0)*closed[i]+(act.mouth||0)*open[i]);
 const adjust=(i,k,v)=>frame[3*i+k]+=v;
 for(const i of [11,15]){adjust(i,0,(act.gaze||0)*.014);adjust(i,1,(act.down||0)*.014);}
 adjust(1,1,(act.brow||0)*.012);adjust(2,1,(act.brow||0)*.008);
 adjust(20,1,-(act.smile||0)*.016);adjust(14,1,-(act.smile||0)*.027);adjust(17,1,(act.smile||0)*.009);
 adjust(19,2,(act.round||0)*.021);adjust(19,1,-(act.round||0)*.013);
 adjust(20,0,(act.wide||0)*.013);adjust(14,0,-(act.wide||0)*.013);
 const result=Object.values(await models.generator.run({feature_volume:feat,target,source:T(frame,[1,21,3])}))[0];
 const [,ch,h,w]=result.dims;const buf=Buffer.alloc(w*h*3);
 for(let i=0;i<w*h;i++)for(let c=0;c<3;c++)buf[i*3+c]=Math.round(255*Math.max(0,Math.min(1,result.data[c*h*w+i])));
 await sharp(buf,{raw:{width:w,height:h,channels:3}}).webp({quality:94}).toFile('portrait-frames/'+name+'.webp');console.log(name,w,h);
 }
}
main().catch(e=>{console.error(e);process.exitCode=1})
