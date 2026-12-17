'use strict';
// Read-only telemetry shaping. No diagnostic write commands.
function isNum(x) { return typeof x === 'number' && isFinite(x); }
function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
function computePowerHp(torqueNm, rpm) {
  // Calculation from reported/estimated crankshaft torque, NOT dyno power.
  if (!isNum(torqueNm) || !isNum(rpm) || torqueNm < 0 || rpm < 0) return null;
  return torqueNm * rpm / 7127;
}
function correctionStatus(correctionDeg, thresholdDeg) {
  // Negative values indicate retard in this adapter. Zero is NOT knock.
  if (!isNum(correctionDeg)) return 'unavailable';
  return correctionDeg <= -Math.abs(thresholdDeg) ? 'alert' : 'normal';
}
function intakeDeltaC(iatC, ambientC) {
  return isNum(iatC) && isNum(ambientC) ? iatC - ambientC : null;
}
function iatStatus(iatC, alertC) {
  if (!isNum(iatC)) return 'unavailable';
  return iatC >= alertC ? 'alert' : 'normal';
}
function format(x, places) { return isNum(x) ? x.toFixed(places || 0) : '--'; }
function normalize(sample) {
  const s = sample || {};
  const a = s.verifiedCorrections === true && Array.isArray(s.corrections) ? s.corrections : [];
  return {
    rpm: isNum(s.rpm) && s.rpm >= 0 && s.rpm < 10000 ? s.rpm : null,
    torqueNm: isNum(s.torqueNm) && s.torqueNm >= 0 && s.torqueNm < 2500 ? s.torqueNm : null,
    boostActualBar: isNum(s.boostActualBar) && s.boostActualBar >= -1 && s.boostActualBar < 5 ? s.boostActualBar : null,
    boostTargetBar: isNum(s.boostTargetBar) && s.boostTargetBar >= -1 && s.boostTargetBar < 5 ? s.boostTargetBar : null,
    boostDeltaBar: isNum(s.boostDeltaBar) ? s.boostDeltaBar : null,
    corrections: Array.from({length: Math.min(12, Math.max(4, (Array.isArray(s.corrections) && s.corrections.length) || 6))}, (_, i) => isNum(a[i]) && Math.abs(a[i]) < 45 ? a[i] : null),
    verifiedCorrections: a.some(v => isNum(v) && Math.abs(v) < 45),
    boostApproximate: s.boostApproximate===true,
    ignitionAngles: Array.isArray(s.ignitionAngles)?s.ignitionAngles.map(x=>isNum(x)&&Math.abs(x)<=64?x:null):[],
    knockDetected: s.knockDetected===0||s.knockDetected===1?s.knockDetected:null,
    meanKnockRetard: isNum(s.meanKnockRetard)?s.meanKnockRetard:null,
    knockAdaptation: isNum(s.knockAdaptation)?s.knockAdaptation:null,
    ethanolPct: isNum(s.ethanolPct)?s.ethanolPct:null,
    wastegatePosition: isNum(s.wastegatePosition) && s.wastegatePosition >= 0 && s.wastegatePosition <= 100 ? s.wastegatePosition : null,
    coolantC: isNum(s.coolantC) ? s.coolantC : null,
    oilC: isNum(s.oilC) ? s.oilC : null,
    wgdc: isNum(s.wgdc) && s.wgdc >= 0 && s.wgdc <= 100 ? s.wgdc : null,
    hpfpActualPsi: isNum(s.hpfpActualPsi) && s.hpfpActualPsi >= 0 && s.hpfpActualPsi <= 10000 ? s.hpfpActualPsi : null,
    hpfpTargetPsi: isNum(s.hpfpTargetPsi) && s.hpfpTargetPsi >= 0 && s.hpfpTargetPsi <= 10000 ? s.hpfpTargetPsi : null,
    lpfpPsi: isNum(s.lpfpPsi) && s.lpfpPsi >= 0 && s.lpfpPsi <= 250 ? s.lpfpPsi : null,
    lambdaActual: isNum(s.lambdaActual) && s.lambdaActual > 0 && s.lambdaActual < 4 ? s.lambdaActual : null,
    lambdaTarget: isNum(s.lambdaTarget) && s.lambdaTarget > 0 && s.lambdaTarget < 4 ? s.lambdaTarget : null,
    iatC: isNum(s.iatC) && s.iatC >= -40 && s.iatC < 160 && s.verifiedIat === true ? s.iatC : null,
    ambientC: isNum(s.ambientC) && s.ambientC > -60 && s.ambientC < 90 && s.verifiedAmbient === true ? s.ambientC : null,
  };
}
module.exports = {isNum,clamp,computePowerHp,correctionStatus,intakeDeltaC,iatStatus,format,normalize};
