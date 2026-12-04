'use strict';
// SparkLine 0.4 - native MGU drawing, read-only, explicit demo.
const fs=require('fs'),path=require('path'),mgu=require('./kit/mgu'),Car=require('./kit/car'),L=require('./logic'),bridge=require('./engine_bridge');
const W=1600,H=520;
const C={bg:'#080d13',panel:'#111c27',edge:'#344654',white:'#f4f8ff',muted:'#a0b4c5',dim:'#698091',cyan:'#31d9fa',blue:'#1778d7',red:'#ff3656',green:'#53dca3',track:'#243747',amber:'#ffc76a'};
const P=['Dashboard','Fuel & Turbo','Logs','Settings'];
const valid=L.isNum,clamp=L.clamp;
const f=(v,d=0)=>valid(v)?v.toFixed(d):'--';
const fmtTemp=v=>valid(v)?f(v)+'°C':'--';
const psi=14.5037738;
function text(c,s,x,y,z=20,col=C.white,font='label',align='left'){c.text(String(s),x,y,z,col,{font,align});}
function line(c,x,y,X,Y,col=C.edge,w=1){c.line(x,y,X,Y,w,col);}
function card(c,x,y,w,h,accent){
 c.roundRect(x,y,w,h,13,'#101923');
 if(c.card)c.card(x,y,w,h,13,[[0,'#182633'],[.45,'#111b25'],[1,'#0c131c']]);
 c.strokeRoundRect(x,y,w,h,13,1.3,accent||C.edge);
}
function button(c,x,y,w,h,label,on,fn,key){
 c.roundRect(x,y,w,h,9,on?'#4a1423':'#121f2a');
 if(c.card)c.card(x,y,w,h,9,on?[[0,'#662133'],[1,'#28101a']]:[[0,'#1b2d3a'],[1,'#0d161e']]);
 c.strokeRoundRect(x,y,w,h,9,1.3,on?C.red:'#405563');
 text(c,label,x+w/2,y+h/2+8,21,on?C.white:C.muted,'bold','center');
 if(fn&&c.target)c.target(x,y,w,h,fn,key);
}
function meter(c,x,y,w,v,max,col=C.cyan){
 c.roundRect(x,y,w,7,3,C.track);
 if(valid(v)&&v>0){const a=clamp(v/max,0,1)*w;if(a>0)c.roundRect(x,y,a,7,3,col);}
}
function metric(c,x,y,w,h,label,val,unit,raw,max,col=C.cyan){
 card(c,x,y,w,h);text(c,label,x+16,y+23,17,C.muted,'bold');
 text(c,val,x+16,y+65,42,C.white,'num');text(c,unit,x+w-16,y+65,17,col,'label','right');
 if(max)meter(c,x+16,y+h-14,w-32,raw,max,col);
}
function header(c,page,demo){
 c.clear(C.bg);
 // Leave room for native HMI header overlay (v0.3 clipped the custom title).
 c.fillRect(0,0,W,45,C.bg);
 for(let i=0;i<3;i++)c.quad([[31+i*12,51],[42+i*12,51],[32+i*12,72],[21+i*12,72]],C.red);
 text(c,'SPARKLINE',65,71,25,C.white,'bold');text(c,'PERFORMANCE',245,71,25,C.red,'bold');
 text(c,P[page].toUpperCase(),800,71,21,C.white,'bold','center');
 c.roundRect(1190,49,344,27,8,demo?'#3e2c13':'#13242b');
 c.circle(1206,62,4,demo?C.amber:C.cyan);
 text(c,demo?'DEMO - SIMULATED':'BMW MGU / READ ONLY',1365,69,16,demo?C.amber:C.muted,'bold','center');
 line(c,25,82,1535,82,'#30424f');
}
function icon(c,i,x,y,col){
 if(i===0){c.arc(x,y+3,11,13,-130,130,col);line(c,x,y+3,x+7,y-5,col,2);c.circle(x,y+3,2.5,col);}
 if(i===1){c.arc(x,y,10,13,0,360,col);for(let k=0;k<5;k++){const a=k*2*Math.PI/5;line(c,x,y,x+Math.cos(a)*9,y+Math.sin(a)*9,col,1.8);}c.circle(x,y,3,col);}
 if(i===2){line(c,x-12,y+10,x-12,y-10,col,2);line(c,x-12,y+10,x+13,y+10,col,2);line(c,x-9,y+4,x-2,y-3,col,2);line(c,x-2,y-3,x+4,y+1,col,2);line(c,x+4,y+1,x+12,y-9,col,2);}
 if(i===3){c.arc(x,y,8,11,0,360,col);for(let j=0;j<8;j++){const a=j*Math.PI/4;line(c,x+Math.sin(a)*10,y-Math.cos(a)*10,x+Math.sin(a)*14,y-Math.cos(a)*14,col,2.5);}}
}
function nav(c,page,select){
 line(c,25,459,1535,459,'#394a57');
 for(let i=0;i<4;i++){const x=25+i*379,w=372,y=466,h=43,on=page===i;
  c.roundRect(x,y,w,h,9,on?'#431322':'#111c27');
  if(c.card)c.card(x,y,w,h,9,on?[[0,'#672438'],[1,'#290e1a']]:[[0,'#1b2835'],[1,'#0c141e']]);
  c.strokeRoundRect(x,y,w,h,9,1.4,on?C.red:C.edge);if(on)c.fillRect(x+20,y+1,w-40,2,C.red);
  icon(c,i,x+31,y+22,on?C.white:C.muted);text(c,P[i],x+w/2+12,y+29,21,on?C.white:C.muted,'bold','center');
  if(c.target)c.target(x,y,w,h,()=>select(i),'nav-'+i);
 }
}
function polar(x,y,r,a){a*=Math.PI/180;return [x+Math.sin(a)*r,y-Math.cos(a)*r];}
function radialLine(c,x,y,r0,r1,a,col,w){const p=polar(x,y,r0,a),q=polar(x,y,r1,a);line(c,p[0],p[1],q[0],q[1],col,w);}
function displayBoost(v,s){return valid(v)?v*(s.units==='bar'?1:psi):null;}
function boostDial(c,x,y,r,v,target,peak,s,anim){
 const unit=s.units==='bar'?'bar':'PSI',maxBar=3.0,frac=valid(v)?clamp(anim/maxBar,0,1):0;
 const a0=-135,a1=135,ae=a0+270*frac;
 // MGU arcs: INNER radius, OUTER radius, DEGREES clockwise from 12 o'clock.
 c.arc(x,y,r-23,r-5,a0,a1,'#142331',{round:true});
 c.arc(x,y,r+2,r+4,a0,a1,'#7791a2');
 c.arc(x,y,r-30,r-28,a0,a1,'#2c475a');
 c.arc(x,y,r-23,r-5,103,135,'#4b2433',{round:true});
 for(let i=0;i<=18;i++){const a=a0+i*15,major=i%3===0;radialLine(c,x,y,r-35-(major?7:0),r-32,a,major?'#9db2c4':'#50697d',major?2:1);}
 if(valid(v)&&frac>.002){
  c.arc(x,y,r-27,r+1,a0,ae,'#123b52',{round:true});
  c.arc(x,y,r-23,r-5,a0,ae,C.cyan,{round:true,ramp:['#1762dc','#1cb7f3','#63efff'],rampFrom:a0,rampTo:a1});
  radialLine(c,x,y,r-27,r+5,ae,'#e8fbff',3);
 }
 if(valid(target))radialLine(c,x,y,r+6,r+15,a0+270*clamp(target/maxBar,0,1),C.white,2.5);
 if(valid(peak))radialLine(c,x,y,r+6,r+15,a0+270*clamp(peak/maxBar,0,1),C.red,3);
 text(c,'BOOST',x,y-43,20,C.muted,'bold','center');
 text(c,f(displayBoost(v,s),1),x,y+30,78,C.white,'num','center');
 text(c,unit,x,y+55,22,C.cyan,'bold','center');
 text(c,'0',x-r*.80,y+r*.69,16,C.dim,'label','center');text(c,s.units==='bar'?'3':'43.5',x+r*.80,y+r*.69,16,C.dim,'label','center');
}
function tiny(c,x,y,label,val,col=C.white){text(c,label,x,y,16,C.muted,'bold');text(c,val,x,y+29,26,col,'num');}
function cylinders(c,v,s,demo){
 text(c,'IGNITION CORRECTION / CYLINDER',26,368,18,C.muted,'bold');
 text(c,demo?'SIMULATED':v.verifiedCorrections?'VERIFIED DATA':'CHANNEL NOT VERIFIED',1533,368,16,demo?C.amber:C.dim,'bold','right');
 const n=s.cylinders,w=(1510-(n-1)*9)/n;
 for(let i=0;i<n;i++){
  const x=25+i*(w+9),y=379,a=v.verifiedCorrections?v.corrections[i]:null,warn=L.correctionStatus(a,s.knockThreshold)==='alert';
  const blink=warn&&s.flash==='on'&&Math.floor(Date.now()/500)%2===0;
  card(c,x,y,w,69,warn?C.red:null);
  if(warn)c.roundRect(x+2,y+2,w-4,65,11,blink?'#671b2b':'#32131e');
  if(warn)c.strokeRoundRect(x+1,y+1,w-2,67,12,2,C.red);
  text(c,'CYL '+(i+1),x+w/2,y+22,17,warn?C.red:C.muted,'bold','center');
  text(c,valid(a)?f(a,1)+'°':'--',x+w/2,y+57,34,warn?C.red:C.white,'num','center');
 }
}
function dashboard(c,v,p,s,demo,anim){
 const hp=L.computePowerHp(v.torqueNm,v.rpm);
 metric(c,25,91,352,126,'ENGINE SPEED',valid(v.rpm)?String(Math.round(v.rpm)):'--','RPM',v.rpm,8000,C.red);
 metric(c,25,225,352,123,'POWER (EST.)',f(s.power==='kw'&&valid(hp)?hp*.745699872:hp),s.power==='kw'?'kW':'HP',hp,850,C.red);
 card(c,386,91,788,257);
 boostDial(c,780,222,119,v.boostActualBar,v.boostTargetBar,p.boost,s,anim);
 tiny(c,405,137,'TARGET',f(displayBoost(v.boostTargetBar,s),1),C.white);
 tiny(c,405,218,'PEAK ACTUAL',f(displayBoost(p.boost,s),1),C.cyan);
 tiny(c,1012,137,'PEAK TARGET',f(displayBoost(p.target,s),1));
 const delta=valid(v.boostActualBar)&&valid(v.boostTargetBar)?displayBoost(v.boostActualBar-v.boostTargetBar,s):null;
 tiny(c,1012,218,'ACT - TGT',valid(delta)?(delta>0?'+':'')+f(delta,1):'--',C.cyan);
 text(c,'TARGET  |  PEAK',780,339,15,C.dim,'bold','center');
 metric(c,1183,91,352,126,'TORQUE',f(s.torque==='lbft'&&valid(v.torqueNm)?v.torqueNm*.737562:v.torqueNm),s.torque==='lbft'?'lb-ft':'Nm',v.torqueNm,1100,C.blue);
 card(c,1183,225,352,123);
 tiny(c,1199,251,'INTAKE AIR',fmtTemp(v.iatC),valid(v.iatC)&&v.iatC>=s.iatWarningC?C.red:C.white);
 tiny(c,1370,251,'AMBIENT',fmtTemp(v.ambientC));
 const d=L.intakeDeltaC(v.iatC,v.ambientC);text(c,'DELTA  '+(valid(d)?(d>0?'+':'')+fmtTemp(d):'--'),1200,330,20,C.cyan,'bold');
 cylinders(c,v,s,demo);
}
function turbine(c,x,y,r){
 c.arc(x,y,r-7,r+2,0,360,'#354b5c');c.arc(x,y,r-5,r-1,0,360,'#738c9f');c.circle(x,y,r-10,'#08121a');
 for(let i=0;i<7;i++){const a=i*360/7;const p=polar(x,y,r-12,a),q=polar(x,y,r*.36,a+38),u=polar(x,y,r-12,a+18);c.quad([[x,y],p,u,q],i%2?'#1e6283':'#327f9d');}
 c.circle(x,y,6,'#81cee3');c.arc(x,y,r+4,r+6,-55,130,'#1d799b');
}
function fuel(c,v,p,s,anim){
 const x=25,w=347,h=91;
 metric(c,x,91,w,h,'WGDC',f(v.wgdc),'%',v.wgdc,100,C.red);
 metric(c,x,190,w,h,'HPFP ACTUAL',f(v.hpfpActualPsi),'PSI',v.hpfpActualPsi,5500,C.red);
 metric(c,x,289,w,h,'HPFP TARGET',f(v.hpfpTargetPsi),'PSI',v.hpfpTargetPsi,5500,C.cyan);
 metric(c,1188,91,w,h,'LPFP',f(v.lpfpPsi),'PSI',v.lpfpPsi,120,C.red);
 metric(c,1188,190,w,h,'LAMBDA ACTUAL',f(v.lambdaActual,2),'',v.lambdaActual,1.2,C.red);
 metric(c,1188,289,w,h,'LAMBDA TARGET',f(v.lambdaTarget,2),'',v.lambdaTarget,1.2,C.cyan);
 card(c,382,91,796,289);boostDial(c,780,218,119,v.boostActualBar,v.boostTargetBar,p.boost,s,anim);
 turbine(c,496,247,37);turbine(c,1064,247,37);text(c,'COMPRESSOR',496,303,16,C.dim,'bold','center');text(c,'COMPRESSOR',1064,303,16,C.dim,'bold','center');
 // Decorative turbo graphics, not a claim about vehicle configuration.
 text(c,'TURBO GRAPHICS - ILLUSTRATIVE',780,322,15,C.dim,'label','center');
 text(c,'TARGET '+f(displayBoost(v.boostTargetBar,s),1),404,360,20,C.muted,'bold');text(c,'PEAK '+f(displayBoost(p.boost,s),1),1157,360,20,C.cyan,'bold','right');
 const d=L.intakeDeltaC(v.iatC,v.ambientC);
 [['IAT',fmtTemp(v.iatC)],['AMBIENT',fmtTemp(v.ambientC)],['CHARGE TEMP DELTA',valid(d)?(d>0?'+':'')+fmtTemp(d):'--']].forEach((a,i)=>{const X=25+i*506;card(c,X,391,498,58);text(c,a[0],X+16,425,17,C.muted,'bold');text(c,a[1],X+480,430,31,i===0&&valid(v.iatC)&&v.iatC>=s.iatWarningC?C.red:C.white,'num','right');});
}
function graph(c,series,key,x,y,w,h,lo,hi,col){let prev=null;for(let i=0;i<series.length;i++){let v=series[i][key];if(!valid(v)){prev=null;continue;}const xx=x+i*w/Math.max(1,series.length-1),yy=y+h*(1-clamp((v-lo)/(hi-lo),0,1));if(prev)line(c,prev[0],prev[1],xx,yy,col,2.8);prev=[xx,yy];}}
function logs(c,series,v,p,s,state,actions){
 card(c,25,91,1100,198);card(c,1135,91,400,198);
 text(c,'LIVE TELEMETRY / NORMALIZED SCALES',44,117,17,C.muted,'bold');
 const gx=65,gy=131,gw=1033,gh=126;
 for(let i=0;i<=4;i++)line(c,gx,gy+i*gh/4,gx+gw,gy+i*gh/4,'#273b4b');
 for(let i=0;i<=8;i++)line(c,gx+i*gw/8,gy,gx+i*gw/8,gy+gh,'#203140');
 graph(c,series,'boostActualBar',gx,gy,gw,gh,0,3,C.cyan);graph(c,series,'iatC',gx,gy,gw,gh,0,100,C.white);graph(c,series,'hpfpActualPsi',gx,gy,gw,gh,0,5500,C.red);graph(c,series,'worst',gx,gy,gw,gh,-6,0,'#a98aff');
 text(c,'-'+f(series.length>1?(series[series.length-1].time-series[0].time)/1000:0,0)+' s',gx,280,15,C.dim);text(c,'NOW',gx+gw,280,15,C.dim,'label','right');
 [['BOOST  0-3 bar',C.cyan],['IAT  0-100 C',C.white],['HPFP  0-5500 psi',C.red],['CORRECTION  -6 to 0 deg','#a98aff']].forEach((a,i)=>{line(c,1155,120+i*30,1181,120+i*30,a[1],4);text(c,a[0],1194,126+i*30,17,a[1]);});
 text(c,'PEAK  '+f(displayBoost(p.boost,s),1)+' '+s.units,1155,265,20,C.cyan,'bold');
 const stats=[['MAX RPM',f(p.rpm)],['MAX POWER',f(s.power==='kw'&&valid(p.hp)?p.hp*.7457:p.hp)+' '+(s.power==='kw'?'kW':'HP')],['MAX TORQUE',f(s.torque==='lbft'&&valid(p.torque)?p.torque*.737562:p.torque)+' '+(s.torque==='lbft'?'lb-ft':'Nm')],['IAT PEAK',fmtTemp(p.iat)]];
 card(c,25,299,1510,65);stats.forEach((a,i)=>{let x=45+i*375;text(c,a[0],x,321,16,C.muted,'bold');text(c,a[1],x,351,29,C.white,'num');if(i)line(c,x-14,311,x-14,352,C.edge);});
 button(c,25,374,215,43,state.recording?'Stop log':'Start log',state.recording,actions.toggle,'log-toggle');
 button(c,249,374,215,43,'Reset peaks',false,actions.reset,'log-reset');
 button(c,473,374,215,43,'Clear graph',false,actions.clear,'log-clear');
 text(c,state.recording?'RECORDING CSV':'CSV LOGGER / MANUAL',711,393,18,state.recording?C.red:C.cyan,'bold');
 text(c,state.status,711,415,16,C.muted);
 text(c,state.file?'Last file: '+state.file:'Logs stored locally in the app data folder.',26,444,16,C.dim);
}
function settings(c,s,demo,actions){
 const row=(x,y,w,label,val,key)=>{text(c,label,x+15,y+24,19,C.muted);c.roundRect(x+w-164,y+3,150,29,8,'#142f3c');c.strokeRoundRect(x+w-164,y+3,150,29,8,1,C.cyan);text(c,val,x+w-89,y+24,17,C.cyan,'bold','center');if(c.target)c.target(x,y,w,35,()=>actions.cycle(key),'set-'+key);};
 const group=(x,y,w,h,title)=>{card(c,x,y,w,h);text(c,title,x+15,y+26,20,C.white,'bold');line(c,x+15,y+35,x+w-15,y+35,C.edge);};
 group(25,91,748,161,'UNITS & DISPLAY');row(38,130,722,'Boost units',s.units==='bar'?'bar':'PSI','units');row(38,168,722,'Power',s.power==='kw'?'kW':'HP','power');row(38,206,722,'Torque',s.torque==='lbft'?'lb-ft':'Nm','torque');
 group(783,91,752,161,'ALERTS');row(796,130,726,'Ignition correction',s.knockThreshold+'°','knockThreshold');row(796,168,726,'IAT display threshold',s.iatWarningC+'°C','iatWarningC');row(796,206,726,'Red pulse on alert',s.flash==='on'?'ON':'OFF','flash');
 group(25,262,748,142,'VEHICLE & DEMO');row(38,301,722,'Cylinder layout',s.cylinders+' CYL','cylinders');row(38,339,722,'Demo data',demo?'ON':'OFF','demo');text(c,'Manual cylinder selection / generic BMW profile',40,392,16,C.dim);
 group(783,262,752,142,'LOGGING & INTEGRATION');row(796,301,726,'Sample rate',s.logHz+' Hz','logHz');text(c,'MHD / BM3: not connected',800,365,18,C.muted);text(c,'Read-only data bridge - no DME write controls',800,392,16,C.dim);
 text(c,'Tap a value to cycle it. Native Settings remains available.',26,435,17,C.dim);
 button(c,1245,413,290,38,'Reset peaks',false,actions.reset,'settings-reset');
}
function sampleView(d,source,demo,s){
 if(demo){const t=Date.now()/1000,k=(Math.sin(t*.48)+1)/2;return L.normalize({rpm:Math.round(2200+k*4000),torqueNm:Math.round(180+k*530),boostActualBar:.15+k*1.48,boostTargetBar:.30+k*1.33,verifiedCorrections:true,corrections:Array.from({length:s.cylinders},(_,i)=>i===2&&k>.76?-3.7:-.2-(i%3)*.15),iatC:31+k*14,ambientC:25,verifiedIat:true,verifiedAmbient:true,wgdc:45+k*31,hpfpActualPsi:2400+k*1350,hpfpTargetPsi:2650+k*1200,lpfpPsi:73,lambdaActual:1-k*.12,lambdaTarget:1-k*.13});}
 return L.normalize(Object.assign({},source,{rpm:valid(source.rpm)?source.rpm:(d.demo===true?null:d.rpm),torqueNm:valid(source.torqueNm)?source.torqueNm:(d.demo===true?null:d.torque)}));
}
function emptyPeaks(){return {rpm:null,boost:null,target:null,hp:null,torque:null,iat:null};}
const options={units:['psi','bar'],power:['hp','kw'],torque:['nm','lbft'],knockThreshold:[1,1.5,2,2.5,3,4,5,6],iatWarningC:[40,45,50,55,60,65,70,75],flash:['on','off'],cylinders:['4','6','8'],demo:['off','on'],logHz:[1,2,5]};
mgu.run({async start(ctx){
 const car=new Car(ctx,['rpm','torque']);let page=0,peaks=emptyPeaks(),series=[],lastSample=0,mode=null,anim=0,lastFrame=0;
 const state={recording:false,status:'Ready / manual recording',file:'',count:0,fullPath:null};
 const select=i=>{page=(i+4)%4;};
 const readSettings=()=>({units:ctx.settings.get('units')||'psi',power:ctx.settings.get('power')||'hp',torque:ctx.settings.get('torque')||'nm',knockThreshold:Number(ctx.settings.get('knockThreshold'))||3,iatWarningC:Number(ctx.settings.get('iatWarningC'))||55,cylinders:[4,6,8].indexOf(Number(ctx.settings.get('cylinders')))>=0?Number(ctx.settings.get('cylinders')):6,flash:ctx.settings.get('flash')||'on',logHz:[1,2,5].indexOf(Number(ctx.settings.get('logHz')))>=0?Number(ctx.settings.get('logHz')):1});
 const reset=()=>{peaks=emptyPeaks();};
 const stop=()=>{state.recording=false;state.status='Stopped / '+state.count+' samples saved';};
 const toggle=()=>{if(state.recording){stop();return;}try{const demo=ctx.settings.get('demo')==='on',dir=path.join(ctx.dataDir,'logs');if(!fs.existsSync(dir))fs.mkdirSync(dir);const file='SparkLine_'+(demo?'DEMO':'LIVE')+'_'+Date.now()+'.csv';state.fullPath=path.join(dir,file);fs.writeFileSync(state.fullPath,'timestamp,mode,rpm,torque_nm,boost_bar,target_bar,iat_c,ambient_c,wgdc,hpfp_actual_psi,hpfp_target_psi,lpfp_psi,lambda_actual,lambda_target,c1,c2,c3,c4,c5,c6,c7,c8\n');state.file=file;state.count=0;state.recording=true;state.status='Recording / 0 samples';}catch(e){state.status='Cannot start CSV';state.recording=false;}};
 const actions={toggle,reset,clear:()=>{series=[];},cycle:k=>{const a=options[k];if(!a||typeof ctx.settings.set!=='function')return;const old=ctx.settings.get(k),i=a.findIndex(x=>String(x)===String(old));ctx.settings.set(k,a[(i+1)%a.length],'user');}};
 ctx.ui.onClick('BTN_PAGE',()=>select(page+1));ctx.ui.onClick('BTN_PREV',()=>select(page-1));ctx.ui.onClick('BTN_ACTION',()=>page===2?toggle():reset());
 ctx.loop('MAIN',8,()=>{
  const s=readSettings(),demo=ctx.settings.get('demo')==='on',now=Date.now();
  if(mode!==demo){if(mode!==null&&state.recording)stop();mode=demo;reset();series=[];anim=0;lastSample=0;}
  const v=sampleView(car.data(),bridge.get()||{},demo,s);
  const hp=L.computePowerHp(v.torqueNm,v.rpm);[['rpm',v.rpm],['boost',v.boostActualBar],['target',v.boostTargetBar],['hp',hp],['torque',v.torqueNm],['iat',v.iatC]].forEach(a=>{if(valid(a[1]))peaks[a[0]]=valid(peaks[a[0]])?Math.max(peaks[a[0]],a[1]):a[1];});
  const dt=lastFrame?clamp((now-lastFrame)/1000,.001,.25):.1;lastFrame=now;anim=valid(v.boostActualBar)?anim+(v.boostActualBar-anim)*(1-Math.exp(-dt*12)):0;
  if(now-lastSample>=1000/s.logHz){lastSample=now;const corr=v.verifiedCorrections?v.corrections.filter(valid):[];series.push(Object.assign({time:now,worst:corr.length?Math.min.apply(null,corr):null},v));if(series.length>150)series.shift();
   if(state.recording){try{const a=[new Date(now).toISOString(),demo?'DEMO':'LIVE',v.rpm,v.torqueNm,v.boostActualBar,v.boostTargetBar,v.iatC,v.ambientC,v.wgdc,v.hpfpActualPsi,v.hpfpTargetPsi,v.lpfpPsi,v.lambdaActual,v.lambdaTarget];for(let i=0;i<8;i++)a.push(v.verifiedCorrections?v.corrections[i]:null);fs.appendFileSync(state.fullPath,a.map(x=>x==null?'':x).join(',')+'\n');state.count++;state.status='Recording / '+state.count+' samples';}catch(e){state.recording=false;state.status='CSV write failed';}}
  }
  const c=ctx.canvas(W,H);header(c,page,demo);if(page===0)dashboard(c,v,peaks,s,demo,anim);if(page===1)fuel(c,v,peaks,s,anim);if(page===2)logs(c,series,v,peaks,s,state,actions);if(page===3)settings(c,s,demo,actions);nav(c,page,select);return ctx.ui.image('MAIN_GFX',c);
 });
}});
