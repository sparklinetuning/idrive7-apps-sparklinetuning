'use strict';
// Read-only, fixed BMW DID and SAE J1979 PID allowlist. No diagnostic sessions, writes,
// security access, ECU resets, fault clearing, or arbitrary DID scanning.
// Reference: upstream kit/runtime/readonly-diag.js and M Vitals app.json;
// SAE PID layouts: https://www.dashlogic.com/docs/technical/obdii_pids
const ECU=0x12, PSI_PER_KPA=0.1450377377;
const jobs=[];
// BMW data definitions from Live Data's DME8FF_R catalog and M Vitals config.dme.
// Like Live Data's closest-family fallback, these are candidates, not a proof of ECU variant.
const BMW={};
const TWIN_INDEXES=new Set(['0F1A10','0F1A20','0F242C','0F242E','0F2460','0F26B8','0F26BC','0F2E00']);
function define(id,key,n,k,offset,lo,hi,signed=false){BMW[id]={key,n,k,offset,lo,hi,signed};}
define(0x4201,'baroKpa',2,0.00390625,0,50,115);
define(0x4ab0,'targetAbsKpa',2,0.00390625,0,20,400);
define(0x580b,'boostAbsKpa',2,0.00390625,0,20,400);
define(0x4205,'boostAbsKpa',2,0.0078125,0,20,512);
define(0x57c1,'boostAbsKpa',2,0.0078125,0,20,512);
define(0x580f,'iatC',1,0.75,-48,-40,150);
define(0x5658,'hpfpActualPsi',2,0.002*1000*PSI_PER_KPA,0,0,10000);
define(0x58ef,'hpfpActualPsi',2,0.0005*1000*PSI_PER_KPA,0,0,10000);
define(0x56c1,'hpfpTargetPsi',2,0.002*1000*PSI_PER_KPA,0,0,10000);
define(0x5837,'hpfpTargetPsi',2,0.0005*1000*PSI_PER_KPA,0,0,10000);
define(0x58f3,'lpfpPsi',2,0.1*PSI_PER_KPA,0,0,250);
define(0x5463,'lpfpPsi',2,0.1*PSI_PER_KPA,0,0,250,true);
define(0x5889,'lambdaActual',2,1/4096,0,0.25,2);
define(0x5640,'lambdaActual',2,0.00024414,0,0.25,2);
define(0x5816,'lambdaTarget',2,1/4096,0,0.25,2);
define(0x5927,'wastegatePosition',1,0.390625,0,0,100);
define(0x4aab,'wgdc',2,0.001525878906,0,0,100);
define(0x5512,'ambientC',1,0.5,-40,-40,85);
define(0x4300,'coolantC',2,0.1,-273.14,-40,160,true);
define(0x4402,'oilC',2,0.75,-48,-40,170);
define(0x4807,'rpm',2,0.5,0,0,12000,true);
define(0x5891,'torqueNm',2,0.5,0,-1000,2500,true);
define(0x4a36,'knockDetected',1,1,0,0,1);
define(0x554c,'meanKnockRetard',1,0.375,0,-45,45,true);
define(0x554a,'knockAdaptation',2,0.1,0,-45,45,true);
define(0x550d,'ethanolPct',1,0.39215686,0,0,100);
[0x4a49,0x4a4a,0x4a4c,0x4a4d,0x4a4e,0x4a4f].forEach((id,i)=>define(id,'ignition'+(i+1),2,0.1,0,-64,64,true));
function task(name,ids,period,ttl,extra){return Object.assign({name,ids,period,ttl},extra||{});}
// Split setpoints from actual values so a missing setpoint does not hide actual data.
jobs.push(task('baro',[0x4201,0x33],15000,45000),task('boostActual',[0x580b,0x4205,0x57c1,0x70],800,9000,{field:'boostAbsKpa'}),task('boostTarget',[0x4ab0,0x70],800,9000,{field:'targetAbsKpa'}),task('iat',[0x580f,0x0f,0x77],3000,18000),task('railActual',[0x5658,0x58ef,0x6d,0x23],1500,12000,{field:'hpfpActualPsi'}),task('railTarget',[0x56c1,0x5837,0x6d],1500,12000,{field:'hpfpTargetPsi'}),task('fuel',[0x58f3,0x5463,0x0a],4000,20000),task('lambda',[0x5889,0x5640,0x24,0x34],1500,12000),task('lambdaTarget',[0x5816,0x44],1500,12000),task('wastegate',[0x5927,0x72],2000,15000),task('wgdc',[0x4aab],3000,18000),task('ambient',[0x5512,0x46],15000,45000,{fallbackSignal:'ambientC'}),task('coolant',[0x4300,0x05],8000,30000,{fallbackSignal:'coolantC'}),task('oil',[0x4402,0x5c],8000,30000,{fallbackSignal:'oilC'}),task('rpm',[0x4807,0x0c],1500,8000,{fallbackSignal:'rpm'}),task('torque',[0x5891],2000,10000,{fallbackSignal:'torqueNm'}),task('knock',[0x4a36],1200,10000),task('meanKnock',[0x554c],1800,12000),task('knockAdaptation',[0x554a],4000,20000),task('ethanol',[0x550d,0x52],10000,45000));
[0x4a49,0x4a4a,0x4a4c,0x4a4d,0x4a4e,0x4a4f].forEach((id,i)=>jobs.push(task('ignition'+(i+1),[id],1500,14000,{cyl:i+1})));
[0x4a49,0x4a4a,0x4a4c,0x4a4d].forEach((id,i)=>jobs.push(task('ignition'+(i+5)+'Bank2',[id],1500,14000,{cyl:i+5,slave:true,field:'ignition'+(i+1)})));
const allow=new Set([].concat.apply([],jobs.map(j=>j.ids)));
function decodeBMW(id,b){const c=BMW[id];if(!c||!b||b.length!==c.n)return null;let raw=0;for(const x of b)raw=raw*256+x;
 if(!c.signed&&raw===Math.pow(256,c.n)-1)return null;
 if(c.signed&&raw>=Math.pow(256,c.n)/2)raw-=Math.pow(256,c.n);
 const v=range(raw*c.k+c.offset,c.lo,c.hi);return v===null?null:{[c.key]:v};}

const range=(v,lo,hi)=>typeof v==='number'&&isFinite(v)&&v>=lo&&v<=hi?v:null;
const u16=(a,i)=>a[i]*256+a[i+1];
function payload(reply,pid,sid){
 if(!reply||typeof reply.length!=='number')return null;
 const a=Array.from(reply);if(!a.every(x=>Number.isInteger(x)&&x>=0&&x<=255))return null;
 if(sid===0x22&&a[0]===0x62&&a[1]===(pid>255?pid>>8:0xf4)&&a[2]===(pid&255))return a.slice(3);
 if(sid===1&&a[0]===0x41&&a[1]===pid)return a.slice(2);
 return null;
}
function decode(pid,b){
 if(!b||!allow.has(pid))return null;
 if(pid>255)return decodeBMW(pid,b);
 const flag=i=>(b[0]&(1<<i))!==0;
 switch(pid){
 case 0x05:return b.length===1?{coolantC:range(b[0]-40,-40,160)}:null;
 case 0x5c:return b.length===1?{oilC:range(b[0]-40,-40,170)}:null;
 case 0x0c:return b.length===2?{rpm:range(u16(b,0)/4,0,12000)}:null;
 case 0x52:return b.length===1?{ethanolPct:b[0]*100/255}:null;
 case 0x77:return b.length>=2&&(b[0]&1)?{iatC:range(b[1]-40,-40,150)}:null;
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
const hasValue=o=>o&&Object.keys(o).some(k=>typeof o[k]==='number'&&isFinite(o[k]));
const hex=n=>n.toString(16).toUpperCase().padStart(2,'0');
class Bridge{
 constructor(ctx,opts){
  this.ctx=ctx;this.log=ctx.log||{info(){},warn(){},error(){}};this.clock=opts&&opts.clock||Date.now;
  this.values={};this.sources={};this.signals={};this.enabled=false;this.busy=false;this.link=null;this.epoch=0;this.next=0;this.lastFrame=0;this.lastState='DIAGNOSTICS OFF';this.misses=0;this.replyCount=0;
  this.tasks=jobs.map(j=>Object.assign({},j,{due:0,pick:null}));this.cylinders=6;this.pressUnit=null;this.dmeIndex=null;this.twin=false;this.identDue=0;this.slaveMisses=0;
  this.factory=opts&&opts.factory||(()=>{const R=require('./kit/readonly-diag').ReadOnlyDiag;return new R(ctx.signals,this.log,{gapMs:100,silentAfter:5});});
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
   watch('de.bmw.infotainment.vehicle.Vehicle',{statusNewCurrentUnitsStatusExt:v=>{const x=v&&v.unitOfMeasurementAirPressure;const unit=({1:'BAR',2:'KPA',3:'PSI',BAR:'BAR',KPA:'KPA',PSI:'PSI'})[x]||null;if(unit!==this.pressUnit){this.pressUnit=unit;delete this.signals.boostFesBar;}}}),
   watch('de.bmw.infotainment.drivingexcitement.FES',{statusSwitchDriveDynamicSport2:v=>{const n=v&&v.displayBoostPressure;const k=this.pressUnit==='PSI'?0.1/14.5038:this.pressUnit?0.01:null;p('boostFesBar',raw(n,255)&&k!==null?range(n*k,0,4):null,3500,'FES sport display (approx)');},statusActualValueTorque2:v=>{const n=v&&v.actualValueTorqueCrankshaft;p('torqueNm',raw(n,4095)?Math.max(0,n*.5-1023.5):null,10000,'FES torque');}}),
   watch('de.bmw.infrastructure.EnvironmentalInformation',{ExteriorTemperature:v=>{const n=v&&v.temperatureExterior;p('ambientC',raw(n,255)?range(n*.5-40,-40,85):null,60000,'ExteriorTemperature');}})
  ]);
 }
 setEnabled(on){
  if(this.enabled===on)return;this.enabled=on;this.epoch++;this.values={};this.sources={};this.misses=0;this.replyCount=0;this.next=0;this.dmeIndex=null;this.twin=false;this.identDue=0;this.slaveMisses=0;this.tasks.forEach(j=>{j.due=0;j.pick=null;j.tryIndex=0;});
  if(this.link&&typeof this.link.cancel==='function')this.link.cancel();
  if(on&&this.link&&typeof this.link.wake==='function')this.link.wake();
  this.lastState=on?'WAITING FOR DME':'DIAGNOSTICS OFF';
 }
 async request(pid,sid,ecu=ECU){
  if(!allow.has(pid))throw Error('PID not allowed');
  const accept=r=>!!payload(r,pid,sid)||!!(r&&r[0]===0x7f&&r[1]===sid);
  const reply=await this.link.physical(ecu,sid,sid===0x22?[pid>255?pid>>8:0xf4,pid&255]:[pid],1200,accept);
  return {reply,decoded:decode(pid,payload(reply,pid,sid))};
 }
 async tick(on,cylinders){
  const count=[4,6,8].includes(cylinders)?cylinders:6;
  if(count!==this.cylinders){this.cylinders=count;for(const j of this.tasks.filter(j=>j.cyl)){delete this.values[j.name];j.due=0;}}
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
   // Identify DME topology using the same read-only F150 query as Live Data / twin_dme.
   if(!this.dmeIndex&&now>=this.identDue&&this.misses===0){
    this.identDue=now+30000;
    const r=await this.link.physical(ECU,0x22,[0xf1,0x50],1500,u=>!!u&&u[0]===0x62&&u[1]===0xf1&&u[2]===0x50);
    if(epoch!==this.epoch||!this.enabled)return;
    if(r&&r.length>=6&&r[0]===0x62&&r[1]===0xf1&&r[2]===0x50){this.dmeIndex=[r[3],r[4],r[5]].map(hex).join('');this.twin=TWIN_INDEXES.has(this.dmeIndex);}
    // An unsupported identity read must not prevent generic live values.
    if(r&&this.link.wake)this.link.wake(ECU);
    if(!r)this.misses++;
    this.next=this.clock()+100;return;
   }
   const j=this.tasks.filter(x=>x.due<=now&&(!x.slave||(this.twin&&this.cylinders===8&&this.slaveMisses<5))&&(!x.cyl||(x.slave?this.cylinders===8:x.cyl<=((this.twin||this.cylinders===8)?4:this.cylinders)))&&(!x.fallbackSignal||!this.freshSignal(x.fallbackSignal,now))).sort((a,b)=>a.due-b.due)[0];if(!j)return;
   // Only one physical request per tick. Fallback variants are tried on later ticks.
   const tries=[];j.ids.forEach(pid=>{tries.push([pid,0x22]);if(pid<=255)tries.push([pid,1]);});
   const index=j.pick===null?(j.tryIndex||0):j.pick;const pair=tries[index]||tries[0];
   const result=await this.request(pair[0],pair[1],j.slave?0x13:ECU);
   if(epoch!==this.epoch||!this.enabled||this.clock()-this.lastFrame>2000)return;
   const t=this.clock();this.next=t+100;
   if(!result.reply&&j.slave){this.slaveMisses++;j.due=t+3000;return;}
   if(!result.reply){this.misses++;j.due=t+3000;this.lastState=this.misses>=5?'NO DME REPLY - TOGGLE TO RETRY':'WAITING FOR DME REPLY';return;}
   if(j.slave)this.slaveMisses=0;else this.misses=0;this.replyCount++;
   // NRC busy is not evidence of unsupported data. Do not cycle alternatives on it.
   if(result.reply[0]===0x7f&&[0x21,0x78].includes(result.reply[2])){j.due=t+3000;this.lastState='DME BUSY';return;}
   if(result.decoded&&j.field)result.decoded={[j.field]:result.decoded[j.field]===undefined?null:result.decoded[j.field]};
   if(j.slave&&result.decoded)result.decoded={['ignition'+j.cyl]:result.decoded[j.field]};
   if(hasValue(result.decoded)){
    j.pick=index;j.tryIndex=0;j.due=t+j.period;
    this.values[j.name]={data:result.decoded,at:t,ttl:j.ttl,source:(j.slave?'13:':'12:')+(pair[1]===0x22?'22 '+(pair[0]>255?hex(pair[0]):'F4'+hex(pair[0])):'01 '+hex(pair[0]))};
    this.lastState='DME RESPONDING';
   }else{
    delete this.values[j.name];j.pick=null;j.tryIndex=index+1;
    if(j.tryIndex>=tries.length){j.tryIndex=0;j.due=t+60000;}else j.due=t+1000;
    this.lastState='DME RESPONDING';
   }
  }catch(e){this.lastState='DIAGNOSTIC KIT UNAVAILABLE';this.next=this.clock()+15000;try{this.log.warn('SparkLine read-only link: '+e.message);}catch(_){} }
  finally{this.busy=false;}
 }
 freshSignal(k,now){const r=this.signals[k];return !!(r&&r.value!==null&&now-r.at<=r.ttl);}
 get(){
  const now=this.clock(),out={},src={},age={};
  Object.keys(this.signals).forEach(k=>{const r=this.signals[k];if(now-r.at<=r.ttl&&r.value!==null){out[k]=r.value;src[k]=r.source;age[k]=now-r.at;}});
  if(this.enabled){Object.keys(this.values).forEach(k=>{const r=this.values[k];if(now-r.at<=r.ttl)Object.keys(r.data).forEach(n=>{if(r.data[n]!==null&&!this.freshSignal(n,now)){out[n]=r.data[n];src[n]=r.source;age[n]=now-r.at;}});});}
  // No standard-atmosphere default: target and actual are gauge pressure only with a fresh barometer.
  if(typeof out.baroKpa==='number'){
   if(typeof out.boostAbsKpa==='number'){out.boostActualBar=(out.boostAbsKpa-out.baroKpa)/100;src.boostActualBar=src.boostAbsKpa+' + '+src.baroKpa;age.boostActualBar=Math.max(age.boostAbsKpa,age.baroKpa);}
   if(typeof out.targetAbsKpa==='number'){out.boostTargetBar=(out.targetAbsKpa-out.baroKpa)/100;src.boostTargetBar=src.targetAbsKpa+' + '+src.baroKpa;age.boostTargetBar=Math.max(age.targetAbsKpa,age.baroKpa);}
  }
  if(typeof out.boostActualBar!=='number'&&typeof out.boostFesBar==='number'){out.boostActualBar=out.boostFesBar;src.boostActualBar=src.boostFesBar;age.boostActualBar=age.boostFesBar;out.boostApproximate=true;}
  if(typeof out.torqueNm==='number')out.torqueNm=Math.max(0,out.torqueNm);
  out.ignitionAngles=Array.from({length:this.cylinders},(_,i)=>typeof out['ignition'+(i+1)]==='number'?out['ignition'+(i+1)]:null);
  if(this.cylinders===8&&!this.twin)out.ignitionAngles.fill(null,4);
  if(this.twin&&this.cylinders!==8)out.ignitionAngles.fill(null,4);
  out.dmeIndex=this.dmeIndex;out.twinDme=this.twin;
  out.verifiedIat=typeof out.iatC==='number';out.verifiedAmbient=typeof out.ambientC==='number';
  out.verifiedCorrections=false;out.corrections=[]; // deliberately no guessed manufacturer-specific identifiers
  out.sources=src;out.ageMs=age;out.status=this.lastState;out.channelCount=Object.keys(src).length;
  return out;
 }
}
module.exports={Bridge,decode,payload,jobs,BMW};
