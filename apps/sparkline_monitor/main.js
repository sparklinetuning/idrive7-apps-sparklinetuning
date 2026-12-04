'use strict';
// SparkLine Performance v0.3 - custom four-page iDrive MGU UI.
// Read-only telemetry; user-facing demo mode is always explicitly marked.
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const Car = require('./kit/car');
const L = require('./logic');
const engine = require('./engine_bridge');
const W = 1600, H = 520;
const C = {bg:'#060a10',panel:'#101a27',panel2:'#0b121d',line:'#293647',white:'#f4f7fb',muted:'#98aabc',cyan:'#38c9f3',red:'#f43857',green:'#34dba0',blue:'#247fe9'};
const pages=['DASHBOARD','FUEL & TURBO','LOGS','SETTINGS'];
function valid(x){return L.isNum(x);}
function fmt(x,d){return valid(x)?x.toFixed(d||0):'--';}
function clamp(x,a,b){return Math.max(a,Math.min(b,x));}
function txt(c,s,x,y,size=22,color=C.white,opt){c.text(String(s),x,y,size,color,Object.assign({font:'label'},opt||{}));}
function panel(c,x,y,w,h,r=12){c.roundRect(x,y,w,h,r,C.panel);c.strokeRoundRect(x,y,w,h,r,C.line,1);}
function line(c,x,y,w,col=C.line,h=1){c.fillRect(x,y,w,h,col);}
function bar(c,x,y,w,value,max,col=C.cyan){c.roundRect(x,y,w,9,4,'#263445');if(valid(value)){let ww=clamp(w*value/max,0,w);if(ww>0)c.roundRect(x,y,ww,9,4,col);}}
function corner(c,x,y,w,h,title,value,unit,colour=C.cyan){panel(c,x,y,w,h);txt(c,title,x+18,y+28,17,C.muted,{font:'bold'});txt(c,value,x+18,y+h-19,48,C.white,{font:'num'});if(unit)txt(c,unit,x+w-17,y+h-20,18,colour,{align:'right'});}
function boost(c,x,y,r,v,target,peak,unit){
  const mul=unit==='PSI'?14.5037738:1,max=unit==='PSI'?43.5:3;
  const amount=valid(v)?v*mul:null,frac=valid(amount)?clamp(amount/max,0,1):0;
  c.arc(x,y,r,18,Math.PI*.73,Math.PI*2.27,'#233246');
  if(frac>0)c.arc(x,y,r,18,Math.PI*.73,Math.PI*(.73+1.54*frac),frac>.8?C.red:C.cyan);
  txt(c,'BOOST',x,y-64,21,C.muted,{font:'bold',align:'center'});
  txt(c,fmt(amount,1),x,y+17,85,C.white,{font:'num',align:'center'});
  txt(c,unit,x,y+51,23,C.cyan,{font:'bold',align:'center'});
  txt(c,'TARGET '+fmt(valid(target)?target*mul:null,1),x-184,y+118,20,C.muted,{font:'bold'});
  txt(c,'PEAK '+fmt(valid(peak)?peak*mul:null,1),x+184,y+118,20,C.muted,{font:'bold',align:'right'});
}
function header(c,t,page,demo){
  c.clear(C.bg);
  c.fillRect(0,0,1600,47,'#0c131d');
  c.fillRect(26,12,5,22,C.red);c.fillRect(36,12,5,22,C.red);c.fillRect(46,12,5,22,C.red);
  txt(c,'SPARKLINE',65,33,27,C.white,{font:'bold'});
  txt(c,'PERFORMANCE',247,33,26,C.red,{font:'bold'});
  txt(c,'UNIVERSAL BMW MGU',1528,28,18,C.muted,{font:'bold',align:'right'});
  if(demo){c.roundRect(780,12,110,25,8,'#48300a');txt(c,'DEMO DATA',835,30,15,'#ffcc60',{align:'center',font:'bold'});}
  line(c,24,47,1552);
  txt(c,page,32,79,22,C.white,{font:'bold'});
}
function nav(c,active,select){
  const names=['Dashboard','Fuel & Turbo','Logs','Settings'];
  for(let i=0;i<4;i++){
    const x=28+i*393,w=384;
    c.roundRect(x,470,w,44,10,i===active?'#441522':'#101a26');
    c.strokeRoundRect(x,470,w,44,10,i===active?C.red:C.line,1);
    txt(c,names[i],x+w/2,500,22,i===active?C.white:C.muted,{align:'center',font:i===active?'bold':'label'});
    if(c.target)c.target(x,470,w,44,()=>select(i),'spark-nav-'+i);
  }
}
function cylinderTiles(c,v,settings,demo){
  const n=Number(settings.cylinders)||6;
  txt(c,'IGNITION CORRECTION / CYLINDER',29,375,20,C.muted,{font:'bold'});
  txt(c,demo?'SIMULATED':(v.verifiedCorrections?'VERIFIED DME':'DME CHANNEL NOT VERIFIED'),1567,375,17,demo?C.cyan:C.muted,{align:'right'});
  const gap=9,x0=28,w=(1544-(n-1)*gap)/n;
  for(let i=0;i<n;i++){
    const x=x0+i*(w+gap), y=388, value=v.verifiedCorrections&&Array.isArray(v.corrections)?v.corrections[i]:null;
    const warn=valid(value)&&value<=-Number(settings.knockThreshold||3);
    const blink=((Math.floor(Date.now()/450)%2)===0);
    c.roundRect(x,y,w,67,8,warn&&blink?'#581320':C.panel);
    c.strokeRoundRect(x,y,w,67,8,warn?C.red:C.line,1);
    txt(c,'CYL '+(i+1),x+12,y+22,16,warn?C.red:C.muted,{font:'bold'});
    txt(c,valid(value)?value.toFixed(1)+'°':'--',x+w-12,y+52,31,warn?C.red:C.white,{font:'num',align:'right'});
  }
}
function dashboard(c,v,p,settings,demo){
  panel(c,28,92,357,265);panel(c,397,92,765,265);panel(c,1174,92,398,265);
  txt(c,'ENGINE SPEED',49,124,20,C.muted,{font:'bold'});
  txt(c,valid(v.rpm)?Math.round(v.rpm).toLocaleString('en-US'):'--',48,216,86,C.white,{font:'num'});
  txt(c,'RPM',338,218,22,C.muted,{align:'right'});
  bar(c,52,246,299,v.rpm,8000,C.red);
  txt(c,'PEAK '+fmt(p.rpm)+' RPM',52,294,18,C.muted);
  boost(c,780,221,113,v.boostActualBar,v.boostTargetBar,p.boost,settings.units==='bar'?'bar':'PSI');
  const hp=L.computePowerHp(v.torqueNm,v.rpm);
  txt(c,'POWER',1195,125,18,C.muted,{font:'bold'});
  txt(c,fmt(hp),1194,195,60,C.white,{font:'num'});txt(c,'HP EST.',1554,195,18,C.muted,{align:'right'});
  txt(c,'TORQUE',1195,232,19,C.muted,{font:'bold'});
  txt(c,fmt(v.torqueNm),1195,304,53,C.white,{font:'num'});txt(c,'Nm',1554,300,22,C.cyan,{align:'right'});
  const it=v.iatC,delta=L.intakeDeltaC(it,v.ambientC);
  txt(c,'IAT '+(valid(it)?Math.round(it)+'°C':'--'),1196,344,17,valid(it)&&it>=settings.iatWarningC?C.red:C.muted,{font:'bold'});
  txt(c,'AMBIENT '+fmt(v.ambientC)+'°C',1426,344,17,C.muted,{align:'right'});
  cylinderTiles(c,v,settings,demo);
}
function mini(c,x,y,w,h,title,value,unit,tag){
 panel(c,x,y,w,h);txt(c,title,x+17,y+26,17,C.muted,{font:'bold'});
 txt(c,value,x+17,y+78,53,C.white,{font:'num'});
 if(unit)txt(c,unit,x+w-15,y+75,18,tag||C.cyan,{align:'right'});
}
function fuel(c,v,p,settings){
 const unit=settings.units==='bar'?'bar':'PSI',fac=unit==='PSI'?14.5037738:1;
 const f=(x,d)=>fmt(valid(x)?x*fac:null,d);
 mini(c,28,95,350,112,'WGDC',fmt(v.wgdc,0),'%');
 mini(c,28,216,350,112,'HPFP ACTUAL',fmt(v.hpfpActualPsi,0),'PSI');
 mini(c,28,337,350,112,'HPFP TARGET',fmt(v.hpfpTargetPsi,0),'PSI');
 panel(c,389,95,822,354);
 boost(c,800,265,131,v.boostActualBar,v.boostTargetBar,p.boost,unit);
 mini(c,1222,95,350,112,'LPFP',fmt(v.lpfpPsi,0),'PSI');
 mini(c,1222,216,350,112,'LAMBDA ACTUAL',fmt(v.lambdaActual,2),'λ');
 mini(c,1222,337,350,112,'LAMBDA TARGET',fmt(v.lambdaTarget,2),'λ');
 txt(c,'IAT: '+fmt(v.iatC)+'°C    AMBIENT: '+fmt(v.ambientC)+'°C    DELTA: '+fmt(L.intakeDeltaC(v.iatC,v.ambientC))+'°C',806,441,18,C.muted,{align:'center'});
}
function plot(c,series,field,x,y,w,h,maxVal,col){
 if(!series.length)return;
 const vals=series.map(s=>s[field]).filter(valid);if(!vals.length)return;
 const hi=maxVal||Math.max(1,...vals);let prev=null;
 for(let i=0;i<series.length;i++){
  const val=series[i][field];if(!valid(val)){prev=null;continue;}
  const px=x+i*w/Math.max(1,series.length-1),py=y+h-(clamp(val/hi,0,1)*h);
  if(prev){const dx=px-prev[0],dy=py-prev[1],parts=Math.max(1,Math.ceil(Math.abs(dx)/5));for(let k=0;k<=parts;k++){const xx=prev[0]+dx*k/parts,yy=prev[1]+dy*k/parts;c.fillRect(xx,yy,Math.max(2,dx/parts+1),2,col);}}
  prev=[px,py];
 }
}
function logs(c,series,v,p,recording,status){
 panel(c,28,95,1108,262);panel(c,1148,95,424,262);
 txt(c,'LIVE TELEMETRY',52,126,19,C.white,{font:'bold'});
 for(let j=0;j<4;j++)line(c,62,165+j*48,1026,'#263142');
 plot(c,series,'boostActualBar',66,155,1000,176,3,C.cyan);
 plot(c,series,'iatC',66,155,1000,176,90,C.white);
 plot(c,series,'hpfpActualPsi',66,155,1000,176,5500,C.red);
 txt(c,'BOOST',1167,144,19,C.cyan,{font:'bold'});txt(c,'IAT',1167,181,19,C.white,{font:'bold'});txt(c,'HPFP',1167,218,19,C.red,{font:'bold'});
 txt(c,'PEAK BOOST   '+fmt(valid(p.boost)?p.boost*14.5037738:null,1)+' PSI',1167,274,20,C.white);
 txt(c,'MAX RPM   '+fmt(p.rpm)+' RPM',1167,310,20,C.white);
 panel(c,28,372,1544,85);
 txt(c,recording?'RECORDING':'LOGGER STOPPED',54,415,26,recording?C.red:C.white,{font:'bold'});
 txt(c,status,54,440,17,C.muted);
 c.roundRect(1080,387,205,55,10,recording?'#551724':'#0f4859');
 txt(c,recording?'STOP LOG':'START LOG',1182,423,21,C.white,{align:'center',font:'bold'});
 txt(c,'CSV -> data/logs/',1529,420,18,C.muted,{align:'right'});
}
function settingRow(c,x,y,w,label,value){panel(c,x,y,w,48,8);txt(c,label,x+14,y+31,18,C.white);txt(c,value,x+w-14,y+31,18,C.cyan,{font:'bold',align:'right'});}
function settingsPage(c,s,demo){
 txt(c,'UNITS & DISPLAY',30,120,20,C.cyan,{font:'bold'});txt(c,'ALERTS',811,120,20,C.cyan,{font:'bold'});
 settingRow(c,28,132,756,'Boost units',s.units==='bar'?'bar':'PSI');
 settingRow(c,28,186,756,'Cylinder layout',s.cylinders+' cylinders');
 settingRow(c,28,240,756,'Colour theme','SparkLine Dark');
 settingRow(c,28,294,756,'Demo mode',demo?'ON — SIMULATED':'OFF — LIVE ONLY');
 settingRow(c,807,132,765,'Ignition-correction alert',s.knockThreshold+'° retard');
 settingRow(c,807,186,765,'IAT warning',s.iatWarningC+'°C');
 settingRow(c,807,240,765,'Read-only DME bridge','Unverified values hidden');
 settingRow(c,807,294,765,'Vehicle profile','Generic MGU');
 panel(c,28,365,1544,87);
 txt(c,'Use the native Settings tab at the top to edit units, thresholds, cylinder count and demo mode.',50,403,21,C.white);
 txt(c,'Map switching and DME write operations are intentionally not included in this build.',50,434,18,C.muted);
}
function sampleView(d,source,demo,settings){
 const n=Number(settings.cylinders)||6;
 if(demo){
  const tm=Date.now()/1000,ph=(Math.sin(tm*.55)+1)/2;
  return L.normalize({rpm:Math.round(2600+ph*3500),torqueNm:Math.round(180+ph*530),boostActualBar:.2+ph*1.43,boostTargetBar:.45+ph*1.32,
   verifiedCorrections:true,corrections:Array.from({length:n},(_,i)=>i===2&&ph>.72?-3.7:-.2-(i%3)*.15),iatC:31+ph*14,ambientC:25,verifiedIat:true,verifiedAmbient:true,
   wgdc:45+ph*31,hpfpActualPsi:2400+ph*1350,hpfpTargetPsi:2650+ph*1200,lpfpPsi:73,lambdaActual:1-ph*.12,lambdaTarget:1-ph*.13});
 }
 return L.normalize(Object.assign({},source,{rpm:valid(source.rpm)?source.rpm:d.rpm,torqueNm:valid(source.torqueNm)?source.torqueNm:d.torque}));
}
mgu.run({async start(ctx){
 const car=new Car(ctx,['rpm','torque']);
 let page=0,peaks={rpm:null,boost:null},series=[],recording=false,lastLog=0,logCount=0,status='Manual recording only. Exported files are labeled DEMO if simulated.';
 const select=(i)=>{page=i;};
 const toggle=()=>{recording=!recording;if(recording){logCount=0;status='Recording every 1 second';}else status='Stopped ('+logCount+' samples)';};
 ctx.ui.onClick('BTN_PAGE',()=>select((page+1)%4));
 ctx.ui.onClick('BTN_PREV',()=>select((page+3)%4));
 ctx.ui.onClick('BTN_ACTION',()=>{if(page===2)toggle();else peaks={rpm:null,boost:null};});
 const loop=ctx.loop('MAIN',8,()=>{
   const settings={units:ctx.settings.get('units')||'psi',knockThreshold:Number(ctx.settings.get('knockThreshold'))||3,iatWarningC:Number(ctx.settings.get('iatWarningC'))||55,cylinders:Number(ctx.settings.get('cylinders'))||6};
   const demo=ctx.settings.get('demo')==='on';
   const v=sampleView(car.data(),engine.get()||{},demo,settings);
   if(valid(v.rpm))peaks.rpm=valid(peaks.rpm)?Math.max(peaks.rpm,v.rpm):v.rpm;
   if(valid(v.boostActualBar))peaks.boost=valid(peaks.boost)?Math.max(peaks.boost,v.boostActualBar):v.boostActualBar;
   const now=Date.now();if(now-lastLog>=1000){lastLog=now;series.push(Object.assign({time:now},v));if(series.length>120)series.shift();
     if(recording){try{
       const dir=path.join(ctx.dataDir,'logs');fs.mkdirSync(dir,{recursive:true});
       const file=path.join(dir,demo?'SparkLine_DEMO.csv':'SparkLine_live.csv');
       if(!fs.existsSync(file))fs.writeFileSync(file,'timestamp,mode,rpm,torque_nm,boost_bar,boost_target_bar,iat_c,hpfp_psi,lambda\n');
       const a=[new Date(now).toISOString(),demo?'DEMO':'LIVE',v.rpm,v.torqueNm,v.boostActualBar,v.boostTargetBar,v.iatC,v.hpfpActualPsi,v.lambdaActual].map(x=>valid(x)?x:(x||''));
       fs.appendFileSync(file,a.join(',')+'\n');logCount++;
     }catch(e){status='Write error: '+String(e.message||e);recording=false;}}
   }
   const cv=ctx.canvas(W,H).clear(C.bg);header(cv,ctx.theme(),pages[page],demo);
   if(page===0)dashboard(cv,v,peaks,settings,demo);
   if(page===1)fuel(cv,v,peaks,settings);
   if(page===2){logs(cv,series,v,peaks,recording,status);if(cv.target)cv.target(1080,387,205,55,toggle,'spark-log-toggle');}
   if(page===3)settingsPage(cv,settings,demo);
   nav(cv,page,select);
   return ctx.ui.image('MAIN_GFX',cv);
 });
 }});
