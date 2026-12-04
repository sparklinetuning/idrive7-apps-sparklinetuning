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
  const a = Array.isArray(s.corrections) ? s.corrections : [];
  return {
    rpm: isNum(s.rpm) && s.rpm >= 0 && s.rpm < 10000 ? s.rpm : null,
    torqueNm: isNum(s.torqueNm) && s.torqueNm >= 0 && s.torqueNm < 2500 ? s.torqueNm : null,
    boostActualBar: isNum(s.boostActualBar) && s.boostActualBar >= -1 && s.boostActualBar < 5 ? s.boostActualBar : null,
    boostTargetBar: isNum(s.boostTargetBar) && s.boostTargetBar >= -1 && s.boostTargetBar < 5 ? s.boostTargetBar : null,
    corrections: Array.from({length: 6}, (_, i) => isNum(a[i]) && Math.abs(a[i]) < 45 ? a[i] : null),
    verifiedCorrections: s.verifiedCorrections === true,
    iatC: isNum(s.iatC) && s.iatC > -40 && s.iatC < 160 && s.verifiedIat === true ? s.iatC : null,
    ambientC: isNum(s.ambientC) && s.ambientC > -60 && s.ambientC < 90 && s.verifiedAmbient === true ? s.ambientC : null,
  };
}
module.exports = {isNum,clamp,computePowerHp,correctionStatus,intakeDeltaC,iatStatus,format,normalize};
