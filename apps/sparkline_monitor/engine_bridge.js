'use strict';
// Verified MG1/UDS samples ONLY. No SDK read/ECU write has been implemented in this bridge.
// Live values require cross-checking exact X3M S58 DME variant, units and DID scales.
// An expired sample returns null instead of sticking to an old value on-screen.
var latest = null;
var DEFAULT_TTL_MS = 2500;
function updateFromVerifiedReader(sample) {
  if (!sample || typeof sample !== 'object') return;
  latest = Object.assign({}, sample, {
    sampledAtMs: Date.now(),
    verifiedCorrections: sample.verifiedCorrections === true,
    verifiedIat: sample.verifiedIat === true,
    verifiedAmbient: sample.verifiedAmbient === true
  });
}
function get() {
  if (!latest || Date.now() - latest.sampledAtMs > DEFAULT_TTL_MS) return null;
  return latest;
}
function clear() { latest = null; }
module.exports = {get, clear, updateFromVerifiedReader};
