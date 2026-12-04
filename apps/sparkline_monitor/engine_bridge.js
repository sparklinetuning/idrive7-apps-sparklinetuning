'use strict';
// Read-only, fixed SAE J1979 PID allowlist. No diagnostic sessions, writes,
// security access, ECU resets, fault clearing, or arbitrary DID scanning.
// Reference: upstream kit/runtime/readonly-diag.js and M Vitals app.json;
// SAE PID layouts: https://www.dashlogic.com/docs/technical/obdii_pids
const ECU=0x12, PSI_PER_KPA=0.1450377377;
const jobs=[
 {name:'baro',ids:[0x33],period:20000,ttl:45000},
 {name:'boost',ids:[0x70],period:1500,ttl:6000},
 {name:'iat',ids:[0x0f],period:3500,ttl:12000},
 {name:'rail',ids:[0x6d,0x23],period:2500,ttl:10000},
 {name:'fuel',ids:[0x0a],period:4500,ttl:15000},
 {name:'lambda',ids:[0x24,0x34],period:2500,ttl:10000},
 {name:'lambdaTarget',ids:[0x44],period:2500,ttl:10000},
 {name:'wastegate',ids:[0x72],period:2500,ttl:10000},
 {name:'ambient',ids:[0x46],period:15000,ttl:45000}
];
const allow=new Set([].concat.apply([],jobs.map(j=>j.ids)));
const range=(v,lo,hi)=>typeof v==='number'&&isFinite(v)&&v>=lo&&v<=hi?v:null;
const u16=(a,i)=>a[i]*256+a[i+1];
function payload(reply,pid,sid){
 if(!reply||typeof reply.length!=='number')return null;
 const a=Array.from(reply);if(!a.every(x=>Number.isInteger(x)&&x>=0&&x<=255))return null;
 if(sid===0x22&&a[0]===0x62&&a[1]===0xf4&&a[2]===pid)return a.slice(3);
 if(sid===1&&a[0]===0x41&&a[1]===pid)return a.slice(2);
 return null;
}
function decode(pid,b){
 if(!b||!allow.has(pid))return null;
 const flag=i=>(b[0]&(1<<i))!==0;
 switch(pid){
 case 0x33:return b.length===1?{baroKpa:range(b[0],50,115)}:null;
 case 0x0f:return b.length===1?{iatC:range(b[0]-40,-40,150)}:null;
 case 0x46:return b.length===1?{ambientC:range(b[0]-40,-40,85)}:null;
 case 0x70:{
  if(b.length!==10)return null;
  const fault=flag(2)&&(b[9]&3)===3;
  return {boostAbsKpa:flag(1)&&!fault?range(u16(b,3)/32,20,600):null,targetAbsKpa:flag(0)&&!fault?range(u16(b,1)/32,20,600):null};
 }
 case 0x6d:return b.length===11?{hpfpActualPsi:flag(1)?range(u16(b,3)*10*PSI_PER_KPA,0,10000):null,hpfpTargetPsi:flag(0)?range(u16(b,1)*10*PSI_PER_KPA,0,10000):null}:null;
 case 0x23:return b.length===2?{hpfpActualPsi:range(u16(b,0)*10*PSI_PER_KPA,0,10000),hpfpTargetPsi:null}:null;
 case 0x0a:return b.length===1?{lpfpPsi:range(b[0]*3*PSI_PER_KPA,0,120)}:null;
 case 0x24:case 0x34:return b.length===4?{lambdaActual:range(u16(b,0)/32768,0.25,1.99997)}:null;
 case 0x44:return b.length===2?{lambdaTarget:range(u16(b,0)/32768,0.25,1.99997)}:null;
 case 0x72:return b.length===5?{wastegatePosition:flag(1)?b[2]/2.55:null,wastegateTarget:flag(0)?b[1]/2.55:null}:null;
 default:return null;
 }
}
const hasValue=o=>o&&Object.keys(o).some(k=>o[k]!==null);
const hex=n=>n.toString(16).toUpperCase().padStart(2,'0');
class Bridge{
 constructor(ctx,opts){
  this.ctx=ctx;this.log=ctx.log||{info(){},warn(){},error(){}};this.clock=opts&&opts.clock||Date.now;
  this.values={};this.sources={};this.signals={};this.enabled=false;this.busy=false;this.link=null;this.epoch=0;this.next=0;this.lastFrame=0;this.lastState='DIAGNOSTICS OFF';this.misses=0;this.replyCount=0;
  this.tasks=jobs.map(j=>Object.assign({},j,{due:0,pick:null}));
  this.factory=opts&&opts.factory||(()=>{const R=require('./kit/readonly-diag').ReadOnlyDiag;return new R(ctx.signals,this.log,{gapMs:400,silentAfter:5});});
 }
 putSignal(k,v,ttl,source){this.signals[k]={value:v,at:this.clock(),ttl,source};}
 async watch(){
  const watch=(iface,handlers)=>Promise.resolve().then(()=>this.ctx.signals.watch(iface,'1',handlers,this.log)).catch(()=>{});
  const raw=(v,max)=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<max;
  const p=(k,v,ttl,src)=>this.putSignal(k,v,ttl,src);
  // Independent timestamps for each field; no stale Car helper values or automatic demo fallback.
  return Promise.all([
   watch('de.bmw.infotainment.vehicle.CDS',{
    statusEngineSpeed2:v=>{const n=v&&v.actualValueRPMEngineCrankshaft;p('rpm',raw(n,40000)?n/4:null,10000,'CDS RPM');},
    statusEngineTemperature:v=>{const a=v&&v.temperatureEngineDrive,b=v&&v.temperatureEngineOilDrive;p('coolantC',raw(a,255)?range(a-48,-40,160):null,60000,'CDS coolant');p('oilC',raw(b,255)?range(b-48,-40,170):null,60000,'CDS oil');}
   }),
   watch('de.bmw.infotainment.drivingexcitement.FES',{statusActualValueTorque2:v=>{const n=v&&v.actualValueTorqueCrankshaft;p('torqueNm',raw(n,4095)?Math.max(0,n*.5-1023.5):null,10000,'FES torque');}}),
   watch('de.bmw.infrastructure.EnvironmentalInformation',{ExteriorTemperature:v=>{const n=v&&v.temperatureExterior;p('ambientC',raw(n,255)?range(n*.5-40,-40,85):null,60000,'ExteriorTemperature');}})
  ]);
 }
 setEnabled(on){
  if(this.enabled===on)return;this.enabled=on;this.epoch++;this.values={};this.sources={};this.misses=0;this.replyCount=0;this.next=0;this.tasks.forEach(j=>{j.due=0;j.pick=null;j.tryIndex=0;});
  if(this.link&&typeof this.link.cancel==='function')this.link.cancel();
  if(on&&this.link&&typeof this.link.wake==='function')this.link.wake(ECU);
  this.lastState=on?'WAITING FOR DME':'DIAGNOSTICS OFF';
 }
 async request(pid,sid){
  if(!allow.has(pid))throw Error('PID not allowed');
  const accept=r=>!!payload(r,pid,sid)||!!(r&&r[0]===0x7f&&r[1]===sid);
  const reply=await this.link.physical(ECU,sid,sid===0x22?[0xf4,pid]:[pid],1200,accept);
  return {reply,decoded:decode(pid,payload(reply,pid,sid))};
 }
 async tick(on){
  const now=this.clock();
  // The caller runs only when the main screen is shown. No diagnostic timer continues off screen.
  if(this.lastFrame&&now-this.lastFrame>4000&&this.enabled){this.setEnabled(false);}
  this.lastFrame=now;this.setEnabled(!!on);
  if(!this.enabled||this.busy||now<this.next||this.misses>=5)return;
  this.busy=true;const epoch=this.epoch;
  try{
   if(!this.link){this.link=this.factory();try{await this.link.init();}catch(e){this.link=null;throw e;}}
   if(epoch!==this.epoch||!this.enabled||this.clock()-this.lastFrame>2000)return;
   if(!this.link.ready||!this.link.available){this.lastState='DME LINK UNAVAILABLE';this.next=this.clock()+5000;return;}
   const j=this.tasks.filter(x=>x.due<=now).sort((a,b)=>a.due-b.due)[0];if(!j)return;
   // Only one physical request per tick. Fallback variants are tried on later ticks.
   const tries=[];j.ids.forEach(pid=>{tries.push([pid,0x22]);tries.push([pid,1]);});
   const index=j.pick===null?(j.tryIndex||0):j.pick;const pair=tries[index]||tries[0];
   const result=await this.request(pair[0],pair[1]);
   if(epoch!==this.epoch||!this.enabled||this.clock()-this.lastFrame>2000)return;
   const t=this.clock();this.next=t+400;
   if(!result.reply){this.misses++;j.due=t+3000;this.lastState=this.misses>=5?'NO DME REPLY - TOGGLE TO RETRY':'WAITING FOR DME REPLY';return;}
   this.misses=0;this.replyCount++;
   // NRC busy is not evidence of unsupported data. Do not cycle alternatives on it.
   if(result.reply[0]===0x7f&&[0x21,0x78].includes(result.reply[2])){j.due=t+3000;this.lastState='DME BUSY';return;}
   if(hasValue(result.decoded)){
    j.pick=index;j.tryIndex=0;j.due=t+j.period;
    this.values[j.name]={data:result.decoded,at:t,ttl:j.ttl,source:pair[1]===0x22?'22 F4'+hex(pair[0]):'01 '+hex(pair[0])};
    this.lastState='DME RESPONDING';
   }else{
    delete this.values[j.name];j.pick=null;j.tryIndex=index+1;
    if(j.tryIndex>=tries.length){j.tryIndex=0;j.due=t+60000;}else j.due=t+1000;
    this.lastState='DME RESPONDING';
   }
  }catch(e){this.lastState='DIAGNOSTIC KIT UNAVAILABLE';this.next=this.clock()+15000;try{this.log.warn('SparkLine read-only link: '+e.message);}catch(_){} }
  finally{this.busy=false;}
 }
 get(){
  const now=this.clock(),out={},src={},age={};
  Object.keys(this.signals).forEach(k=>{const r=this.signals[k];if(now-r.at<=r.ttl&&r.value!==null){out[k]=r.value;src[k]=r.source;age[k]=now-r.at;}});
  if(this.enabled){Object.keys(this.values).forEach(k=>{const r=this.values[k];if(now-r.at<=r.ttl)Object.keys(r.data).forEach(n=>{if(r.data[n]!==null){out[n]=r.data[n];src[n]=r.source;age[n]=now-r.at;}});});}
  // No standard-atmosphere default: target and actual are gauge pressure only with a fresh barometer.
  if(typeof out.baroKpa==='number'){
   if(typeof out.boostAbsKpa==='number'){out.boostActualBar=(out.boostAbsKpa-out.baroKpa)/100;src.boostActualBar=src.boostAbsKpa+' + '+src.baroKpa;age.boostActualBar=age.boostAbsKpa;}
   if(typeof out.targetAbsKpa==='number'){out.boostTargetBar=(out.targetAbsKpa-out.baroKpa)/100;src.boostTargetBar=src.targetAbsKpa+' + '+src.baroKpa;age.boostTargetBar=age.targetAbsKpa;}
  }
  out.verifiedIat=typeof out.iatC==='number';out.verifiedAmbient=typeof out.ambientC==='number';
  out.verifiedCorrections=false;out.corrections=[]; // deliberately no guessed manufacturer-specific identifiers
  out.sources=src;out.ageMs=age;out.status=this.lastState;out.channelCount=Object.keys(src).length;
  return out;
 }
}
module.exports={Bridge,decode,payload,jobs};
