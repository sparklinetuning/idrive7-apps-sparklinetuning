'use strict';
// SparkLine Performance Monitor v0.2.0 — iDrive 7 / MGU.
// Intended to be placed in a fork of cauliflowermossgrape/idrive7-apps.
// No DME write or map controls. Unverified measurements appear as '--'.
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const Car = require('./kit/car');
const L = require('./logic');
const engine = require('./engine_bridge');

function text(c,s,x,y,size,color,opt) {c.text(String(s),x,y,size,color,opt||{font:'label'});}
function tile(c,x,y,w,h,label,value,unit,t,main) {
  c.roundRect(x,y,w,h,14,'#121b27');
  c.strokeRoundRect(x,y,w,h,14,'#293543',1);
  text(c,label,x+22,y+36,19,'#8ea6b9',{font:'bold'});
  text(c,value,x+22,y+h-28,main?60:52,t.text,{font:'num'});
  if(unit) text(c,unit,x+w-24,y+h-30,20,'#a9bbc9',{font:'bold',align:'right'});
}
function render(c, t, v, peaks, settings, isDemo) {
  const white='#f4f8ff', dim='#91a1b7', red='#fa4055', cyan='#48bedb', panel='#111925';
  const psi = settings.units==='psi';
  const mul=psi?14.5037738:1;
  const boostUnit=psi?'PSI':'bar';
  const threshold=settings.knockThreshold||3;
  G.frame(c,t,['SPARKLINE  PERFORMANCE'],0, isDemo?[{text:'DEMO'}]:[]);
  c.roundRect(60,70,345,258,18,panel);
  c.roundRect(1195,70,345,258,18,panel);
  c.roundRect(425,70,750,258,18,'#0d1520');
  c.strokeRoundRect(425,70,750,258,18,'#26384a',1);
  // Left: engine RPM.
  text(c,'ENGINE SPEED',86,109,23,dim,{font:'bold'});
  text(c,L.isNum(v.rpm)?Math.round(v.rpm):'--',86,205,82,white,{font:'num'});
  text(c,'RPM',318,209,22,dim,{font:'bold'});
  const r=L.isNum(v.rpm)?L.clamp(v.rpm/7600,0,1):0;
  c.roundRect(86,238,292,13,6,'#2a3440');
  c.roundRect(86,238,Math.max(2,292*r),13,6,red);
  text(c,'PEAK '+(L.isNum(peaks.rpm)?Math.round(peaks.rpm):'--')+' RPM',86,291,18,dim,{font:'label'});
  // Center: boost digital dial.
  text(c,'ACTUAL BOOST',800,108,23,dim,{font:'bold',align:'center'});
  const bp=v.boostActualBar;
  const maxBoost=psi?43.5:3.0;
  const prop=L.isNum(bp)?L.clamp(bp*mul/maxBoost,0,1):0;
  c.arc(800,233,143,156,Math.PI*0.75,Math.PI*2.25,'#263341');
  if(prop>0) c.arc(800,233,143,156,Math.PI*0.75,Math.PI*(0.75+1.5*prop),cyan);
  text(c,L.isNum(bp)?(bp*mul).toFixed(1):'--',800,224,105,white,{font:'num',align:'center'});
  text(c,boostUnit,800,266,25,cyan,{font:'bold',align:'center'});
  text(c,'TARGET '+(L.isNum(v.boostTargetBar)?(v.boostTargetBar*mul).toFixed(1):'--')+' '+boostUnit,503,306,24,dim,{font:'bold'});
  text(c,'PEAK '+(L.isNum(peaks.boost)?(peaks.boost*mul).toFixed(1):'--')+' '+boostUnit,1090,306,24,dim,{font:'bold',align:'right'});
  // Right: power, torque. Power is calculated from live indicated crank torque.
  text(c,'POWER  /  TORQUE',1221,109,21,dim,{font:'bold'});
  const hp=L.computePowerHp(v.torqueNm,v.rpm);
  text(c,L.isNum(hp)?Math.round(hp):'--',1221,191,65,white,{font:'num'});
  text(c,'HP CALC',1450,191,19,dim,{font:'bold',align:'right'});
  text(c,L.isNum(v.torqueNm)?Math.round(v.torqueNm):'--',1221,257,52,white,{font:'num'});
  text(c,'Nm',1462,253,23,cyan,{font:'bold',align:'right'});
  // Manifold/intake-air temp and delta to ambient, with explicit validation.
  const iat=L.isNum(v.iatC)?Math.round(v.iatC):null;
  const delta=L.intakeDeltaC(v.iatC,v.ambientC);
  const hot=L.iatStatus(v.iatC,settings.iatWarningC||55)==='alert';
  text(c,'IAT',1221,307,19,dim,{font:'bold'});
  text(c,iat===null?'--':String(iat)+'°C',1292,307,25,hot?red:white,{font:'num'});
  text(c,'Δ AMB '+(L.isNum(delta)?(delta>0?'+':'')+Math.round(delta)+'°C':'--'),1516,307,18,dim,{font:'bold',align:'right'});
  // Bottom: verified knock-related ignition correction only.
  text(c,'IGNITION RETARD / CYLINDER',63,362,22,dim,{font:'bold'});
  text(c,v.verifiedCorrections?'LIVE DME':'NOT VALIDATED ON S58',1515,362,16,v.verifiedCorrections?cyan:dim,{font:'bold',align:'right'});
  const blink=(Math.floor(Date.now()/500)%2)===0;
  const gap=14, w=(1480-5*gap)/6;
  for(let i=0;i<6;i++) {
    const x=60+i*(w+gap), y=377;
    const value=v.verifiedCorrections?v.corrections[i]:null;
    const status=L.correctionStatus(value,threshold);
    const warn=status==='alert';
    c.roundRect(x,y,w,119,12,warn && blink?'#5a1421':panel);
    c.strokeRoundRect(x,y,w,119,12,warn?red:'#293543',warn?2:1);
    text(c,'CYL '+(i+1),x+18,y+29,18,warn?red:dim,{font:'bold'});
    text(c,L.isNum(value)?value.toFixed(1)+'°':'--',x+18,y+89,54,warn?red:white,{font:'num'});
  }
}
mgu.run({
  async start(ctx) {
    const car=new Car(ctx,['rpm','torque']);
    let peaks={rpm:null,boost:null,iat:null};
    ctx.ui.onClick('BTN_PEAK',()=>{peaks={rpm:null,boost:null,iat:null};});
    ctx.loop('MAIN',10,()=>{
      const d=car.data();
      const useDemo=ctx.settings.get('demo')==='on';
      const source=engine.get()||{};
      const sample=L.normalize({
        rpm: useDemo?4650:d.rpm,
        torqueNm: useDemo?610:d.torque,
        boostActualBar: useDemo?1.48:source.boostActualBar,
        boostTargetBar: useDemo?1.56:source.boostTargetBar,
        corrections: useDemo?[-0.2,-0.6,-3.4,-0.3,-1.2,0]:source.corrections,
        verifiedCorrections:useDemo?true:source.verifiedCorrections,
        iatC:useDemo?36:source.iatC,
        ambientC:useDemo?31:source.ambientC,
        verifiedIat:useDemo?true:source.verifiedIat,
        verifiedAmbient:useDemo?true:source.verifiedAmbient,
      });
      if(L.isNum(sample.rpm)) peaks.rpm=L.isNum(peaks.rpm)?Math.max(peaks.rpm,sample.rpm):sample.rpm;
      if(L.isNum(sample.boostActualBar)) peaks.boost=L.isNum(peaks.boost)?Math.max(peaks.boost,sample.boostActualBar):sample.boostActualBar;
      const t=ctx.theme();
      const cv=ctx.canvas(1600,520).clear(t.bg);
      render(cv,t,sample,peaks,{units:ctx.settings.get('units'),knockThreshold:ctx.settings.get('knockThreshold'),iatWarningC:ctx.settings.get('iatWarningC')},useDemo);
      return ctx.ui.image('MAIN_GFX',cv);
    });
  }
});
