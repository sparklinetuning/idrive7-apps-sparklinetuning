'use strict';
// SparkLine Performance - native MGU drawing and read-only telemetry.
const fs=require('fs'),path=require('path'),mgu=require('./kit/mgu'),L=require('./logic'),Bridge=require('./engine_bridge').Bridge,brand=require('./brand');
const E30 = require('./e30');
const Screens = require('./screen_layout');
const { ClusterWidget } = require('./cluster_widget');
const W=1600;
const C={bg:'#080c10',panel:'#0c151c',edge:'#53616a',white:'#f5f7f9',muted:'#bac4cb',dim:'#86949e',cyan:'#36d8f2',blue:'#22a3c4',red:'#ff304b',green:'#53dca3',track:'#293239',amber:'#ffc76a',silver:'#c6ccd1'};
const MONITOR_BUTTON = {
 on: { fill: '#4a1423', stops: [[0,'#662133'],[1,'#28101a']], edge: C.red, ink: C.white },
 off: { fill: '#121f2a', stops: [[0,'#1b2d3a'],[1,'#0d161e']], edge: '#405563', ink: C.muted }
};
const E30_BUTTON = {
 on: { fill: '#211a14', stops: [[0,'#2a1f17'],[1,'#130e0a']], edge: '#86603e', ink: '#e4ba91' },
 off: { fill: '#101011', stops: [[0,'#181819'],[1,'#0c0c0d']], edge: '#3e4041', ink: '#d7d7d2' }
};
const P=['Dashboard','Fuel & Turbo','Logs','Settings','E30 Cluster'];
const E30_PAGE = 4;
const RENDER_TABS = P.map((name, i) => i === 3 ? 'Quick setup' : name);
const valid=L.isNum,clamp=L.clamp;
const f=(v,d=0)=>valid(v)?v.toFixed(d).replace(/^-0(\.0+)?$/,'0$1'):'--';
const fmtTemp=v=>valid(v)?f(v)+'°C':'--';
const psi=14.5037738;
function text(c,s,x,y,z=20,col=C.white,font='label',align='left'){c.text(String(s),x,y,z,col,{font,align});}
function line(c,x,y,X,Y,col=C.edge,w=1){c.line(x,y,X,Y,w,col);}
function card(c,x,y,w,h,accent){
 c.roundRect(x,y,w,h,13,'#0d141a');
 if(c.card)c.card(x,y,w,h,13,[[0,'#1c272e'],[.20,'#111a21'],[1,'#080e13']]);
 c.strokeRoundRect(x,y,w,h,13,1.3,accent||C.edge);
 line(c,x+16,y+1,x+w-16,y+1,accent||'#87939b',.8);
}
function button(c,x,y,w,h,label,on,fn,key,palette=MONITOR_BUTTON){
 const {fill,stops,edge,ink}=on?palette.on:palette.off;
 c.roundRect(x,y,w,h,9,fill);
 if(c.card)c.card(x,y,w,h,9,stops);
 c.strokeRoundRect(x,y,w,h,9,1.3,edge);
 text(c,label,x+w/2,y+h/2+8,21,ink,'bold','center');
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
function header(layout,page,demo,select){
 const { canvas:c, frame, mapX, mapWidth, id8 } = layout;
 c.clear(C.bg);
 // Deliberately restrained texture in the exposed margin; all native geometry.
 for(let x=25;x<1535;x+=18)line(c,x,452,x+7,445,'#11191e',.8);
 c.fillRect(0,0,W,82,C.bg);
 // Center the existing chrome wordmark in its own header slot; no added badge stripes.
 if(!brand.draw(frame,'logo',mapX(25),38,mapWidth(294),45))text(c,'SPARKLINE',172,66,29,C.white,'bold','center');
 if (c.chrome) c.chrome.tabs = { tabs: RENDER_TABS, sel: page, badges: [] };
 for(let i=0;i<P.length && !(id8 && c.chrome);i++){
  const x=334+i*174,w=168,y=46,h=32,on=page===i;
  if(on){c.roundRect(x,y,w,h,7,'#30151c');if(c.card)c.card(x,y,w,h,7,[[0,'#321921'],[1,'#120f13']]);line(c,x+15,y+h-1,x+w-15,y+h-1,C.red,2.5);}
  icon(c,i,x+21,y+17,on?C.white:C.muted);text(c,P[i],x+w/2+7,y+24,15.5,on?C.white:C.muted,'bold','center');
  if(c.target)c.target(x,y,w,h,()=>select(i),'nav-'+i);
 }
 c.roundRect(1211,47,324,29,8,demo?'#302414':'#132026');c.circle(1227,61,4,demo?C.amber:C.silver);
 text(c,demo?'DEMO / SIMULATED':'BMW MGU / READ ONLY',1380,68,16,demo?C.amber:C.muted,'bold','center');
 line(c,25,83,1535,83,'#53616a');
}
function icon(c,i,x,y,col){
 if(i===0){c.arc(x,y+3,11,13,-130,130,col);line(c,x,y+3,x+7,y-5,col,2);c.circle(x,y+3,2.5,col);}
 if(i===1){c.arc(x,y,10,13,0,360,col);for(let k=0;k<5;k++){const a=k*2*Math.PI/5;line(c,x,y,x+Math.cos(a)*9,y+Math.sin(a)*9,col,1.8);}c.circle(x,y,3,col);}
 if(i===2){line(c,x-12,y+10,x-12,y-10,col,2);line(c,x-12,y+10,x+13,y+10,col,2);line(c,x-9,y+4,x-2,y-3,col,2);line(c,x-2,y-3,x+4,y+1,col,2);line(c,x+4,y+1,x+12,y-9,col,2);}
 if(i===3){c.arc(x,y,8,11,0,360,col);for(let j=0;j<8;j++){const a=j*Math.PI/4;line(c,x+Math.sin(a)*10,y-Math.cos(a)*10,x+Math.sin(a)*14,y-Math.cos(a)*14,col,2.5);}}
}
function footer(c,page,demo,actions,version,platform){
 line(c,25,459,1535,459,'#3b464d');
 // A thin, restrained red highlight echoes the approved icon.
 line(c,25,459,175,459,C.red,2);
 text(c,'SPARKLINE  /  PERFORMANCE MONITOR',26,491,17,C.muted,'bold');
 text(c,demo?'SIMULATED DATA  /  NO VEHICLE CONNECTION':'READ ONLY  /  LIVE TELEMETRY',800,491,16,demo?C.amber:C.dim,'label','center');
 if(page===0||page===1)button(c,1280,468,255,35,'Reset peaks',false,actions.reset,'footer-reset');
 else text(c,version?'V'+version+'  /  '+platform:platform,1533,491,17,C.silver,'bold','right');
}
function polar(x,y,r,a){a*=Math.PI/180;return [x+Math.sin(a)*r,y-Math.cos(a)*r];}
function radialLine(c,x,y,r0,r1,a,col,w){const p=polar(x,y,r0,a),q=polar(x,y,r1,a);line(c,p[0],p[1],q[0],q[1],col,w);}
function displayBoost(v,s){return valid(v)?v*(s.units==='bar'?1:psi):null;}
function boostDial(c,x,y,r,v,target,peak,s,anim){
 const unit=s.units==='bar'?'bar':'PSI',maxBar=3.0,frac=valid(v)?clamp(anim/maxBar,0,1):0;
 const a0=-135,a1=135,ae=a0+270*frac;
 // MGU arcs: INNER radius, OUTER radius, DEGREES clockwise from 12 o'clock.
 c.arc(x,y,r-23,r-5,a0,a1,'#20282e',{round:true});
 c.arc(x,y,r+2,r+4,a0,a1,'#a5b2bb');
 c.arc(x,y,r+5,r+7,-127,25,'#366b80');
 c.arc(x,y,r-30,r-28,a0,a1,'#42515b');
 c.arc(x,y,r-23,r-5,103,135,'#54212b',{round:true});
 for(let i=0;i<=30;i++){const a=a0+i*9,major=i%5===0;radialLine(c,x,y,r-33-(major?7:0),r-30,a,major?'#c5d0d6':'#66737a',major?2:1);}
 if(valid(v)&&frac>.002){
  c.arc(x,y,r-27,r+1,a0,ae,'#123b52',{round:true});
  c.arc(x,y,r-23,r-5,a0,ae,C.cyan,{round:true,ramp:['#1762dc','#1cb7f3','#63efff'],rampFrom:a0,rampTo:a1});
  radialLine(c,x,y,r-27,r+5,ae,'#e8fbff',3);
 }
 if(valid(target))radialLine(c,x,y,r-24,r+7,a0+270*clamp(target/maxBar,0,1),C.white,2.5);
 if(valid(peak))radialLine(c,x,y,r+2,r+10,a0+270*clamp(peak/maxBar,0,1),C.red,3);
 text(c,'BOOST',x,y-40,20,C.muted,'bold','center');
 text(c,f(displayBoost(v,s),s.units==='bar'?2:1),x,y+29,70,C.white,'num','center');
 text(c,unit,x,y+55,22,C.cyan,'bold','center');
 for(let i=0;i<=6;i++){const a=a0+i*45,q=polar(x,y,(i===1||i===5)?r+13:r-41,a);if(i===0||i===6)continue;text(c,s.units==='bar'?f(i*.5,1):f(i*.5*psi,0),q[0],q[1]+5,12,C.muted,'label','center');}
}
function tiny(c,x,y,label,val,col=C.white){text(c,label,x,y,16,C.muted,'bold');text(c,val,x,y+29,26,col,'num');}
function cylinders(c,v,s,demo){
 text(c,'KNOCK RETARD BY CYLINDER',26,368,18,C.muted,'bold');
 const knock = [];
 if (valid(v.knockDetected)) knock.push(v.knockDetected === 1 ? 'KNOCK FLAG ON' : 'KNOCK FLAG OFF');
 if (valid(v.meanKnockRetard)) knock.push('ENGINE MEAN RETARD ' + f(v.meanKnockRetard, 1) + '°');
 if (demo) knock.push('SIMULATED');
 else if (!v.verifiedCorrections) knock.push('CYL RETARD N/A');
 const note = knock.join(' / ');
 const knockAlert = v.knockDetected === 1 ||
     (valid(v.meanKnockRetard) && Math.abs(v.meanKnockRetard) >= s.knockThreshold);
 text(c,note,1533,368,16,demo?C.amber:knockAlert?C.red:C.dim,'bold','right');
 const n=s.cylinders,w=(1510-(n-1)*9)/n;
 for(let i=0;i<n;i++){
  const x=25+i*(w+9),y=379;
  const retard=v.verifiedCorrections ? v.corrections[i] : null;
  const timing=v.ignitionAngles[i];
  const warn=L.correctionStatus(retard,s.knockThreshold)==='alert';
  const blink=warn&&s.flash==='on'&&Math.floor(Date.now()/500)%2===0;
  card(c,x,y,w,69,warn?C.red:null);
  if(warn)c.roundRect(x+2,y+2,w-4,65,11,blink?'#671b2b':'#32131e');
  text(c,'CYL '+(i+1),x+w/2,y+17,15,warn?C.red:C.muted,'bold','center');
  line(c,x+w/2,y+23,x+w/2,y+62,C.edge,0.8);
  text(c,'RETARD',x+w*.25,y+35,13,C.muted,'label','center');
  text(c,'ACTUAL TIMING',x+w*.75,y+35,13,C.muted,'label','center');
  text(c,valid(retard)?f(retard,1)+'°':'--',x+w*.25,y+59,26,warn?C.red:valid(retard)?C.white:C.dim,'num','center');
  text(c,valid(timing)?f(timing,1)+'°':'--',x+w*.75,y+59,26,valid(timing)?C.white:C.dim,'num','center');
 }
}
function dashboard(layout,v,p,s,demo,anim){
 const { canvas:c, frame, mapX }=layout;
 const hp=L.computePowerHp(v.torqueNm,v.rpm),d=L.intakeDeltaC(v.iatC,v.ambientC);
 card(c,25,91,352,148);text(c,'ENGINE SPEED',41,117,18,C.muted,'bold');
 text(c,valid(v.rpm)?String(Math.round(v.rpm)).replace(/\B(?=(\d{3})+(?!\d))/g,','):'--',41,175,57,C.white,'num');text(c,'RPM',359,175,18,C.muted,'label','right');
 meter(c,42,193,318,v.rpm,8000,C.red);text(c,'PEAK  '+f(p.rpm)+' RPM',42,224,17,C.muted,'bold');
 card(c,25,248,352,100);text(c,'INTAKE AIR',42,273,17,C.muted,'bold');text(c,fmtTemp(v.iatC),42,322,45,valid(v.iatC)&&v.iatC>=s.iatWarningC?C.red:C.white,'num');
 text(c,'AMB  '+fmtTemp(v.ambientC),359,287,15,C.muted,'label','right');text(c,valid(d)?'DELTA  '+(d>0?'+':'')+fmtTemp(d):'DELTA  --',359,324,16,C.cyan,'bold','right');
 card(c,386,91,788,257);boostDial(frame,mapX(780),230,116,v.boostActualBar,v.boostTargetBar,p.boost,s,anim);
 line(c,520,126,546,126,C.white,2);
 tiny(c,405,132,'TARGET',f(displayBoost(v.boostTargetBar,s),s.units==='bar'?2:1),C.white);
 line(c,543,225,569,225,C.red,2);
 tiny(c,405,231,'PEAK ACTUAL',f(displayBoost(p.boost,s),s.units==='bar'?2:1),C.cyan);
 tiny(c,1020,132,'PEAK TARGET',f(displayBoost(p.target,s),s.units==='bar'?2:1));
 const delta=displayBoost(v.boostDeltaBar,s);
 tiny(c,1020,231,'ACT - TGT',valid(delta)?(delta>0?'+':'')+f(delta,s.units==='bar'?2:1):'--',C.cyan);
 text(c,v.boostApproximate?'SPORT DISPLAY / APPROX.':s.units==='bar'?'PRESSURE / bar':'PRESSURE / PSI',780,341,14,C.dim,'bold','center');
 metric(c,1183,91,352,126,'POWER (EST.)',f(s.power==='kw'&&valid(hp)?hp*.745699872:hp),s.power==='kw'?'kW':'HP',hp,850,C.red);
 metric(c,1183,225,352,123,'TORQUE',f(s.torque==='lbft'&&valid(v.torqueNm)?v.torqueNm*.737562:v.torqueNm),s.torque==='lbft'?'lb-ft':'Nm',v.torqueNm,1100,C.cyan);
 cylinders(c,v,s,demo);
}
function turbine(c,x,y,r){
 c.arc(x,y,r-7,r+2,0,360,'#565d64');c.arc(x,y,r-5,r-1,0,360,'#b5bac0');c.circle(x,y,r-10,'#08121a');
 for(let i=0;i<7;i++){const a=i*360/7;const p=polar(x,y,r-12,a),q=polar(x,y,r*.36,a+38),u=polar(x,y,r-12,a+18);c.quad([[x,y],p,u,q],i%2?'#991323':'#ef263c');}
 c.circle(x,y,6,'#c6ccd1');c.arc(x,y,r+4,r+6,-55,130,'#a82132');
}
function fuel(layout,v,p,s,anim){
 const { canvas:c, frame, mapX, mapWidth }=layout;
 const x=25,w=347,h=91;
 const showDuty = !valid(v.wastegatePosition) && valid(v.wgdc);
 const wastegate = showDuty ? v.wgdc : v.wastegatePosition;
 metric(c,x,91,w,h,showDuty?'WASTEGATE A DUTY':'WASTEGATE A POS.',f(wastegate),'%',wastegate,100,C.red);
 metric(c,x,190,w,h,'RAIL A ACTUAL',f(v.hpfpActualPsi),'PSI',v.hpfpActualPsi,5500,C.red);
 metric(c,x,289,w,h,'RAIL A TARGET',f(v.hpfpTargetPsi),'PSI',v.hpfpTargetPsi,5500,C.cyan);
 metric(c,1188,91,w,h,'FUEL PRESSURE',f(v.lpfpPsi),'PSI',v.lpfpPsi,120,C.red);
 metric(c,1188,190,w,h,'LAMBDA ACTUAL',f(v.lambdaActual,2),'',v.lambdaActual,1.2,C.red);
 metric(c,1188,289,w,h,'LAMBDA TARGET',f(v.lambdaTarget,2),'',v.lambdaTarget,1.2,C.cyan);
 card(c,382,91,796,289);
 // The artwork is drawn directly via native rectangles, not a bitmap handle.
 turbine(frame,mapX(780),181,49); // visible even if a renderer silently drops the cached art
 brand.draw(frame,'turbo',mapX(694),97,mapWidth(172),168);
 // Keep the artwork above the label, with a clear gap even at larger font ascents.
 text(c,'BOOST',780,294,20,C.white,'bold','center');text(c,f(displayBoost(v.boostActualBar,s),s.units==='bar'?2:1),780,342,58,C.white,'num','center');text(c,s.units==='bar'?'bar':'PSI',780,367,18,C.cyan,'bold','center');
 text(c,'TURBO / ILLUSTRATION',400,119,14,C.dim,'label');
 const bdelta=displayBoost(v.boostDeltaBar,s);
 tiny(c,402,208,'BOOST DELTA',valid(bdelta)?(bdelta>0?'+':'')+f(bdelta,s.units==='bar'?2:1):'--',C.cyan);
 tiny(c,1005,208,'PEAK TARGET',f(displayBoost(p.target,s),s.units==='bar'?2:1),C.white);
 text(c,'TARGET '+f(displayBoost(v.boostTargetBar,s),s.units==='bar'?2:1),404,360,20,C.muted,'bold');text(c,'PEAK '+f(displayBoost(p.boost,s),s.units==='bar'?2:1),1157,360,20,C.cyan,'bold','right');
 const d=L.intakeDeltaC(v.iatC,v.ambientC);
 [['IAT',fmtTemp(v.iatC)],['AMBIENT',fmtTemp(v.ambientC)],['DELTA',valid(d)?(d>0?'+':'')+fmtTemp(d):'--'],['COOLANT',fmtTemp(v.coolantC)],['OIL',fmtTemp(v.oilC)]].forEach((a,i)=>{const X=25+i*304;card(c,X,391,294,58);text(c,a[0],X+12,425,17,C.muted,'bold');text(c,a[1],X+282,430,28,i===0&&valid(v.iatC)&&v.iatC>=s.iatWarningC?C.red:C.white,'num','right');});
}
function graph(c,series,key,x,y,w,h,lo,hi,col){let prev=null;for(let i=0;i<series.length;i++){let v=series[i][key];if(!valid(v)){prev=null;continue;}const xx=x+w*(series.length>1?(series[i].time-series[0].time)/Math.max(1,series[series.length-1].time-series[0].time):0),yy=y+h*(1-clamp((v-lo)/(hi-lo),0,1));if(prev)line(c,prev[0],prev[1],xx,yy,col,2.8);prev=[xx,yy];}}
function logs(c,series,v,p,s,state,actions){
 card(c,25,91,1100,198);card(c,1135,91,400,198);
 text(c,'LIVE TELEMETRY / NORMALIZED SCALES',44,117,17,C.muted,'bold');
 const gx=65,gy=131,gw=1033,gh=126;
 for(let i=0;i<=4;i++)line(c,gx,gy+i*gh/4,gx+gw,gy+i*gh/4,'#303b43');
 for(let i=0;i<=8;i++)line(c,gx+i*gw/8,gy,gx+i*gw/8,gy+gh,'#232d33');
 graph(c,series,'boostActualBar',gx,gy,gw,gh,0,3,C.cyan);graph(c,series,'iatC',gx,gy,gw,gh,0,100,C.white);graph(c,series,'hpfpActualPsi',gx,gy,gw,gh,0,5500,C.red);graph(c,series,'worst',gx,gy,gw,gh,-6,0,'#a98aff');
 text(c,'-'+f(series.length>1?(series[series.length-1].time-series[0].time)/1000:0,0)+' s',gx,280,15,C.dim);text(c,'NOW',gx+gw,280,15,C.dim,'label','right');
 [['BOOST  0-3 bar',C.cyan],['IAT  0-100 C',C.white],['RAIL  0-5500 psi',C.red],[v.verifiedCorrections?'CORRECTION  -6 to 0 deg':'MEAN RETARD  -6 to 0 deg','#a98aff']].forEach((a,i)=>{line(c,1155,120+i*30,1181,120+i*30,a[1],4);text(c,a[0],1194,126+i*30,17,a[1]);});
 text(c,'PEAK  '+f(displayBoost(p.boost,s),1)+' '+s.units,1155,265,20,C.cyan,'bold');
 const stats=[['MAX RPM',f(p.rpm)],['MAX POWER (EST.)',f(s.power==='kw'&&valid(p.hp)?p.hp*.7457:p.hp)+' '+(s.power==='kw'?'kW':'HP')],['MAX TORQUE',f(s.torque==='lbft'&&valid(p.torque)?p.torque*.737562:p.torque)+' '+(s.torque==='lbft'?'lb-ft':'Nm')],['IAT PEAK',fmtTemp(p.iat)]];
 card(c,25,299,1510,65);stats.forEach((a,i)=>{let x=45+i*375;text(c,a[0],x,321,16,C.muted,'bold');text(c,a[1],x,351,29,C.white,'num');if(i)line(c,x-14,311,x-14,352,C.edge);});
 button(c,25,374,215,43,state.recording?'Stop log':'Start log',state.recording,actions.toggle,'log-toggle');
 button(c,249,374,215,43,'Reset peaks',false,actions.reset,'log-reset');
 button(c,473,374,215,43,'Clear graph',false,actions.clear,'log-clear');
 text(c,state.recording?'RECORDING CSV':'CSV LOGGER / MANUAL',711,393,18,state.recording?C.red:C.cyan,'bold');
 text(c,state.status,711,415,16,C.muted);
 text(c,state.file?'Last file: '+state.file:'CSV rows repeat last fresh values; sensor rates vary.',26,444,16,C.dim);
}
function settings(c,s,demo,actions,source){
 const row=(x,y,w,label,val,key)=>{text(c,label,x+15,y+24,19,C.muted);c.roundRect(x+w-164,y+3,150,29,8,'#15262d');c.strokeRoundRect(x+w-164,y+3,150,29,8,1,C.cyan);text(c,val,x+w-89,y+24,17,C.cyan,'bold','center');if(c.target)c.target(x,y,w,35,()=>actions.cycle(key),'set-'+key);};
 const group=(x,y,w,h,title)=>{card(c,x,y,w,h);text(c,title,x+15,y+26,20,C.white,'bold');line(c,x+15,y+35,x+w-15,y+35,C.edge);};
 group(25,91,748,161,'UNITS & DISPLAY');row(38,130,722,'Boost units',s.units==='bar'?'bar':'PSI','units');row(38,168,722,'Power',s.power==='kw'?'kW':'HP','power');row(38,206,722,'Torque',s.torque==='lbft'?'lb-ft':'Nm','torque');
 group(783,91,752,161,'ALERTS');row(796,130,726,'Retard alert',s.knockThreshold+'°','knockThreshold');row(796,168,726,'IAT display threshold',s.iatWarningC+'°C','iatWarningC');row(796,206,726,'Red pulse on alert',s.flash==='on'?'ON':'OFF','flash');
 group(25,262,748,142,'VEHICLE & DEMO');row(38,301,722,'Cylinder layout',s.cylinders+' CYL','cylinders');row(38,339,722,'Demo data',demo?'ON':'OFF','demo');text(c,source.dmeIndex?'DME '+source.dmeIndex+(source.twinDme?' / TWIN DME':' / SINGLE DME'):'Manual cylinder selection / BMW family candidates',40,392,16,C.dim);
 group(783,262,752,142,'LOGGING & INTEGRATION');row(796,301,726,'CSV row rate',s.logHz+' Hz','logHz');row(796,339,726,'DME read-only polling',s.diagnostics==='on'?'ON':'OFF','diagnostics');text(c,demo?'DEMO / DME POLLING PAUSED':(source.dmeLive?'DME LIVE':source.status)+' / '+source.dmeFields+' DME fields',800,392,16,C.dim);
 text(c,source.lastProbe || 'Engine data is read while SparkLine is in use.',26,435,17,C.dim);
 button(c,1245,413,290,38,'Reset peaks',false,actions.reset,'settings-reset');
}
function sampleView(source,demo,s){
 if(demo){const t=Date.now()/1000,k=(Math.sin(t*.48)+1)/2;
  const boostActualBar=.15+k*1.48,boostTargetBar=.30+k*1.33;
  return L.normalize({rpm:Math.round(2200+k*4000),torqueNm:Math.round(180+k*530),boostActualBar,boostTargetBar,boostDeltaBar:boostActualBar-boostTargetBar,verifiedCorrections:true,ignitionAngles:Array.from({length:s.cylinders},(_,i)=>9+i*.3+k*4),corrections:Array.from({length:s.cylinders},(_,i)=>i===2&&k>.76?-3.7:-.2-(i%3)*.15),iatC:31+k*14,ambientC:25,verifiedIat:true,verifiedAmbient:true,wastegatePosition:45+k*31,coolantC:90,oilC:105,hpfpActualPsi:2400+k*1350,hpfpTargetPsi:2650+k*1200,lpfpPsi:73,lambdaActual:1-k*.12,lambdaTarget:1-k*.13});}
 return L.normalize(source);
}
function emptyPeaks(){return {rpm:null,boost:null,target:null,hp:null,torque:null,iat:null};}
const dmeLogSources = {
 boost_target: 'boostTargetBar',
 boost_delta: 'boostDeltaBar',
 rail_target: 'hpfpTargetPsi',
 fuel_pressure: 'lpfpPsi',
 lambda_target: 'lambdaTarget',
 wastegate_position: 'wastegatePosition',
 wastegate_duty: 'wgdc'
};
const dmeLogColumns = ['boost_delta_bar','peak_target_bar','dme_status','dme_fields','dme_last_probe'];
for (const name of Object.keys(dmeLogSources)) dmeLogColumns.push(name + '_source', name + '_age_ms');
const e30LogColumns = ['speed_kph','fuel_litres','fuel_flow_lph','odometer_km','gear_display'];
function csvCell(value) {
 if (value == null) return '';
 const s = String(value);
 return /[,"\r\n]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s;
}

function renderE30(ctx, data, state) {
 const layout = Screens.open(ctx);
 const { frame, canvas:c, bounds } = layout;
 c.clear('#000000');
 if (c.chrome) c.chrome.tabs = { tabs: RENDER_TABS, sel: E30_PAGE, badges: [] };
 const h = 428;
 // The kit lays out a 520px logical page. Keep the face and its actions in that page.
 E30.draw(frame, data, { x: bounds.left + 16, y: 38, w: bounds.width - 32, h }, state.sweep);
 button(c,25,472,206,39,'Dashboard',false,state.dashboard,'e30-back',E30_BUTTON);
 if (layout.id8) {
  const sizeLabel = state.size === 'compact' ? 'Size · Compact' : 'Size · Wide';
  button(c,244,472,209,39,sizeLabel,false,state.resize,'e30-size',E30_BUTTON);
 }
 button(c,1080,472,217,39,'Reset trip',false,state.resetTrip,'e30-trip-reset',E30_BUTTON);
 button(c,1306,472,229,39,state.demo ? 'Preview only' : state.cluster ? 'Driver display off' : 'Driver display on',
     state.cluster,state.demo ? null : state.toggle,'e30-toggle',E30_BUTTON);
 const status = state.demo ? 'DEMO / SIMULATED' : state.sweep !== null ? 'STARTUP SWEEP' :
     !data.available && state.message === 'Driver display off' ? 'Waiting for road speed and RPM' : state.message;
 text(c,status,761,499,18,'#c2c2bd','label','center');
 return frame;
}

const options={units:['psi','bar'],power:['hp','kw'],torque:['nm','lbft'],knockThreshold:[1,1.5,2,2.5,3,4,5,6],iatWarningC:[40,45,50,55,60,65,70,75],flash:['on','off'],cylinders:['4','6','8'],demo:['off','on'],logHz:[1,2,5],diagnostics:['off','on'],e30DriverSize:['wide','compact']};
mgu.run({async start(ctx){
 const bridge = new Bridge(ctx);
 const cluster = new ClusterWidget(ctx.spec && ctx.spec.id || 'sparkline_monitor', null, ctx.log);
 const trip = new E30.TripCounter();
 bridge.watch();
 let page=0,peaks=emptyPeaks(),series=[],nextSampleAt=0,mode=null,anim=0,lastFrame=0,lastRate=0;
 let e30OpenedAt = 0, demoStartedAt = 0, parkedSweep = false, widgetTimer = null, mainVisible = false;
 const version=ctx.spec && ctx.spec.version;
 let paused = false;
 let motion = null;
 const isDemo = () => ctx.settings.get('demo') === 'on';
 function stopCluster() {
  if (widgetTimer) clearInterval(widgetTimer);
  widgetTimer = null;
  cluster.stop();
  if (!mainVisible) bridge.setEnabled(false);
 }
 function toggleCluster() {
  if (paused || isDemo()) return;
  if (cluster.enabled) { stopCluster(); return; }
  cluster.setSize(ctx.settings.get('e30DriverSize'));
  cluster.start();
  widgetTimer = setInterval(() => {
   if (!cluster.enabled) {
    clearInterval(widgetTimer);
    widgetTimer = null;
    if (!mainVisible) bridge.setEnabled(false);
    return;
   }
   if (paused || isDemo()) { stopCluster(); return; }
   if (!mainVisible && cluster.area) {
    const settings = readSettings();
    bridge.pollVehicle(true);
    bridge.tick(settings.diagnostics === 'on', settings.cylinders, true);
   }
   const src = bridge.get();
   if (!mainVisible) trip.update(E30.value(src,'speedKph',1750),Date.now());
   cluster.tick(E30.live(src, trip.km));
  }, 200);
 }
 if (typeof ctx.settings.onChange === 'function') ctx.settings.onChange(() => {
  if (isDemo() && cluster.enabled) stopCluster();
  cluster.setSize(ctx.settings.get('e30DriverSize'));
 });
 if (typeof ctx.ui.onVisible === 'function') ctx.ui.onVisible((screen, visible) => {
  if (screen !== 'MAIN') return;
  mainVisible = visible;
  if (!visible && !cluster.enabled) bridge.setEnabled(false);
 });
 if (typeof ctx.onPanic === 'function') ctx.onPanic(on => {
  paused = on;
  if (on) { bridge.setEnabled(false); stopCluster(); }
 });
 const state={recording:false,status:'Ready / manual recording',file:'',count:0,fullPath:null};
 const select = i => {
  if (!Number.isInteger(i)) return;
  const next = (i + P.length) % P.length;
  if (next === E30_PAGE && page !== E30_PAGE) {
   e30OpenedAt = Date.now();
   parkedSweep = isDemo() || !!(motion && motion.speed === 0 && motion.gear === 'P');
  }
  page = next;
 };
 const readSettings=()=>({diagnostics:ctx.settings.get('diagnostics')||'on',units:ctx.settings.get('units')||'psi',power:ctx.settings.get('power')||'hp',torque:ctx.settings.get('torque')||'nm',knockThreshold:Number(ctx.settings.get('knockThreshold'))||3,iatWarningC:Number(ctx.settings.get('iatWarningC'))||55,cylinders:[4,6,8].indexOf(Number(ctx.settings.get('cylinders')))>=0?Number(ctx.settings.get('cylinders')):6,flash:ctx.settings.get('flash')||'on',logHz:[1,2,5].indexOf(Number(ctx.settings.get('logHz')))>=0?Number(ctx.settings.get('logHz')):1});
 const reset=()=>{peaks=emptyPeaks();};
 const stop=()=>{state.recording=false;state.status='Stopped / '+state.count+' samples saved';};
 const toggle=()=>{if(state.recording){stop();return;}try{const demo=ctx.settings.get('demo')==='on',dir=path.join(ctx.dataDir,'logs');if(!fs.existsSync(dir))fs.mkdirSync(dir);const file='SparkLine_'+(demo?'DEMO':'LIVE')+'_'+Date.now()+'.csv';state.fullPath=path.join(dir,file);fs.writeFileSync(state.fullPath,'timestamp,mode,rpm,torque_nm,boost_bar,target_bar,iat_c,ambient_c,wastegate_a_position_pct,rail_a_actual_psi,rail_a_target_psi,fuel_pressure_psi,lambda_actual,lambda_target,c1,c2,c3,c4,c5,c6,c7,c8,coolant_c,oil_c,boost_source,rail_source,iat_source,lambda_source,boost_age_ms,rail_age_ms,iat_age_ms,lambda_age_ms,ign_angle1,ign_angle2,ign_angle3,ign_angle4,ign_angle5,ign_angle6,ign_angle7,ign_angle8,knock_detected,mean_knock_retard_deg,knock_adaptation_deg,ethanol_pct,wgdc_pct,ign_angle_sources,knock_source,mean_retard_source,adaptation_source,dme_index,'+dmeLogColumns.concat(e30LogColumns).join(',')+'\n');state.file=file;state.count=0;state.started=Date.now();state.recording=true;state.status='Recording / 0 samples';}catch(e){state.status='Cannot start CSV';state.recording=false;}};
 const actions={toggle,reset,clear:()=>{series=[];},cycle:k=>{const a=options[k];if(!a||typeof ctx.settings.set!=='function')return;const old=ctx.settings.get(k),i=a.findIndex(x=>String(x)===String(old));ctx.settings.set(k,a[(i+1)%a.length],'user');}};
 ctx.ui.onClick('BTN_PAGE',()=>select(page+1));ctx.ui.onClick('BTN_PREV',()=>select(page-1));ctx.ui.onClick('BTN_ACTION',()=>page===E30_PAGE?toggleCluster():page===2?toggle():reset());
 if (typeof ctx.onTab === 'function') ctx.onTab(index => { if (index < P.length) select(index); });
 if (ctx.ui.id8 && typeof ctx.hideButton === 'function') ctx.hideButton('BTN_ACTION');
 ctx.loop('MAIN',8,()=>{
  mainVisible = true;
  const s=readSettings(),demo=ctx.settings.get('demo')==='on',now=Date.now();
  if(mode!==demo){
   if(mode!==null&&state.recording)stop();
   mode=demo; demoStartedAt=now; reset(); series=[]; anim=0; nextSampleAt=0;
   if (demo && cluster.enabled) stopCluster();
  }
  bridge.pollVehicle(!paused && !demo);
  bridge.tick(!paused&&!demo&&s.diagnostics==='on',s.cylinders);
  const source=bridge.get();
  if (!demo && !paused) trip.update(E30.value(source,'speedKph',1750),now);
  motion = demo ? E30.demo(now - demoStartedAt) : E30.live(source, trip.km);
  const v=sampleView(source,demo,s);
  const hp=L.computePowerHp(v.torqueNm,v.rpm);[['rpm',v.rpm],['boost',v.boostActualBar],['target',v.boostTargetBar],['hp',hp],['torque',v.torqueNm],['iat',v.iatC]].forEach(a=>{if(valid(a[1]))peaks[a[0]]=valid(peaks[a[0]])?Math.max(peaks[a[0]],a[1]):a[1];});
  const dt=lastFrame?clamp((now-lastFrame)/1000,.001,.25):.1;lastFrame=now;anim=valid(v.boostActualBar)?anim+(v.boostActualBar-anim)*(1-Math.exp(-dt*12)):0;
  if (s.logHz !== lastRate) { lastRate = s.logHz; nextSampleAt = 0; }
  if (now >= nextSampleAt) {
   const period = 1000 / s.logHz;
   const scheduled = nextSampleAt || now;
   nextSampleAt = scheduled + (Math.floor((now - scheduled) / period) + 1) * period;
   const corr = v.verifiedCorrections ? v.corrections.filter(valid) : [];
   series.push(Object.assign({time:now,worst:corr.length?Math.min.apply(null,corr):valid(v.meanKnockRetard)?-Math.abs(v.meanKnockRetard):null},v));
   while (series.length && series[0].time < now - 30000) series.shift();
   if(state.recording){try{const a=[new Date(now).toISOString(),demo?'DEMO':'LIVE',v.rpm,v.torqueNm,v.boostActualBar,v.boostTargetBar,v.iatC,v.ambientC,v.wastegatePosition,v.hpfpActualPsi,v.hpfpTargetPsi,v.lpfpPsi,v.lambdaActual,v.lambdaTarget];for(let i=0;i<8;i++)a.push(v.verifiedCorrections?v.corrections[i]:null);a.push(v.coolantC,v.oilC,demo?'SIMULATED':source.sources.boostActualBar,demo?'SIMULATED':source.sources.hpfpActualPsi,demo?'SIMULATED':source.sources.iatC,demo?'SIMULATED':source.sources.lambdaActual,demo?null:source.ageMs.boostActualBar,demo?null:source.ageMs.hpfpActualPsi,demo?null:source.ageMs.iatC,demo?null:source.ageMs.lambdaActual);for(let i=0;i<8;i++)a.push(v.ignitionAngles[i]);a.push(v.knockDetected,v.meanKnockRetard,v.knockAdaptation,v.ethanolPct,v.wgdc,demo?'SIMULATED':Array.from({length:8},(_,i)=>source.sources['ignition'+(i+1)]||'').join(';'),demo?'SIMULATED':source.sources.knockDetected,source.sources.meanKnockRetard,source.sources.knockAdaptation,source.dmeIndex);
    a.push(v.boostDeltaBar,peaks.target,demo?'DEMO':source.status,demo?null:source.dmeFields,demo?null:source.lastProbe);
    for (const key of Object.values(dmeLogSources)) a.push(demo?'SIMULATED':source.sources[key],demo?null:source.ageMs[key]);
    a.push(motion.speed,motion.fuel,demo?null:source.fuelFlowLph,motion.odometer,motion.gear);
    fs.appendFileSync(state.fullPath,a.map(csvCell).join(',')+'\n');state.count++;state.status='Recording / '+state.count+' samples';if(state.count>=9000||now-state.started>=1800000)stop();}catch(e){state.recording=false;state.status='CSV write failed';}}
  }
  if (page === E30_PAGE) {
   const duration = now - e30OpenedAt;
   const sweep = parkedSweep && duration < 1050 && duration >= 0 &&
       (demo || motion.speed === 0 && motion.gear === 'P') ? Math.sin(Math.PI * duration / 1050) : null;
   const c = renderE30(ctx,motion,{
    demo, sweep, cluster:cluster.enabled, message:cluster.message,
    size:ctx.settings.get('e30DriverSize'), resize:()=>actions.cycle('e30DriverSize'),
    dashboard:()=>select(0), resetTrip:()=>trip.reset(), toggle:toggleCluster
   });
   return ctx.ui.image('MAIN_GFX',c);
  }
  const layout=Screens.open(ctx), c=layout.canvas;
  header(layout,page,demo,select);
  if(page===0)dashboard(layout,v,peaks,s,demo,anim);
  if(page===1)fuel(layout,v,peaks,s,anim);
  if(page===2)logs(c,series,v,peaks,s,state,actions);
  if(page===3)settings(c,s,demo,actions,source);
  footer(c,page,demo,actions,version,ctx.ui.id8?'ID8':'ID7');
  return ctx.ui.image('MAIN_GFX',layout.frame);
 });
}});
