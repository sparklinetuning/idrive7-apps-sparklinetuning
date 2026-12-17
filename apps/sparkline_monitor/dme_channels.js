'use strict';

// DME8FF_R definitions from Live Data and the full EdiabasX SGBD reference.
// SAE J1979 PIDs are tried as F4xx identifiers and as service 01.
const PSI_PER_KPA = 0.1450377377;
const IGNITION_DIDS = [0x4a49, 0x4a4a, 0x4a4c, 0x4a4d, 0x4a4e, 0x4a4f];
const BMW = {};
function define(id, key, n, factor, offset, min, max, signed = false) {
    BMW[id] = { key, n, factor, offset, min, max, signed };
}

define(0x4201, 'baroKpa', 2, 1 / 256, 0, 50, 115);
define(0x4205, 'boostAbsKpa', 2, 1 / 128, 0, 20, 512);
define(0x57c1, 'boostAbsKpa', 2, 1 / 128, 0, 20, 512);
define(0x4ab0, 'targetAbsKpa', 2, 1 / 256, 0, 20, 256);
define(0x580f, 'iatC', 1, 0.75, -48, -40, 150);
define(0x4a2b, 'iatC', 2, 0.1, -273.14, -40, 150, true);
define(0x581e, 'iatC', 1, 0.75, -48, -40, 150);
define(0x5658, 'hpfpActualPsi', 2, 2 * PSI_PER_KPA, 0, 0, 10000);
define(0x58ef, 'hpfpActualPsi', 2, 0.5 * PSI_PER_KPA, 0, 0, 10000);
define(0x56c1, 'hpfpTargetPsi', 2, 2 * PSI_PER_KPA, 0, 0, 10000);
define(0x5837, 'hpfpTargetPsi', 2, 0.5 * PSI_PER_KPA, 0, 0, 10000);
define(0x58f3, 'lpfpPsi', 2, 0.1 * PSI_PER_KPA, 0, 0, 250);
define(0x5463, 'lpfpPsi', 2, 0.1 * PSI_PER_KPA, 0, 0, 250, true);
define(0x5889, 'lambdaActual', 2, 1 / 4096, 0, 0.25, 3.99);
define(0x5640, 'lambdaActual', 2, 1 / 4096, 0, 0.25, 3.99);
define(0x5816, 'lambdaTarget', 2, 1 / 4096, 0, 0.25, 3.99);
define(0x5641, 'lambdaTarget', 2, 1 / 4096, 0, 0.25, 3.99);
define(0x5927, 'wastegatePosition', 1, 100 / 256, 0, 0, 100);
define(0x4aab, 'wgdc', 2, 100 / 65536, 0, 0, 100);
define(0x5512, 'ambientC', 1, 0.5, -40, -40, 85);
define(0x4300, 'coolantC', 2, 0.1, -273.14, -40, 160, true);
define(0x4402, 'oilC', 2, 0.75, -48, -40, 170);
define(0x4807, 'rpm', 2, 0.5, 0, 0, 12000, true);
define(0x5891, 'torqueNm', 2, 0.5, 0, -1000, 2500, true);
define(0x4a36, 'knockDetected', 1, 1, 0, 0, 1);
define(0x554c, 'meanKnockRetard', 1, 0.375, 0, -48, 48, true);
define(0x554a, 'knockAdaptation', 2, 0.1, 0, -45, 45, true);
// The iDrive 8 Car Data catalogue reports millilitres per second for 5656.
define(0x5656, 'fuelFlowLph', 2, 0.00119209 * 3.6, 0, 0, 270);
define(0x583b, 'fuelLitres', 1, 1, 0, 0, 120);
define(0x550d, 'ethanolPct', 1, 100 / 255, 0, 0, 100);
IGNITION_DIDS.forEach((id, i) => define(id, 'ignition' + (i + 1), 2, 0.1, 0, -64, 64, true));

function task(field, ids, period, ttl, options) {
    const candidates = [];
    for (const id of ids) {
        candidates.push({ id, sid: 0x22, data: [id > 255 ? id >> 8 : 0xf4, id & 255] });
        if (id <= 255) candidates.push({ id, sid: 0x01, data: [id] });
    }
    return Object.assign({ field, candidates, period, ttl }, options);
}

const jobs = [
    task('baroKpa', [0x4201, 0x33], 15000, 45000),
    // 580B reads manifold pressure, downstream of the throttle. The boost setpoint
    // uses charge pressure, so pair it with 4205/57C1 or the actual from PID 70.
    task('boostAbsKpa', [0x4205, 0x57c1, 0x70], 750, 4500, { fast: true }),
    task('targetAbsKpa', [0x4ab0, 0x70], 750, 4500, { fast: true }),
    task('iatC', [0x580f, 0x0f, 0x4a2b, 0x581e, 0x77], 1500, 12000),
    task('hpfpActualPsi', [0x5658, 0x58ef, 0x6d, 0x23, 0x59], 900, 6500),
    task('hpfpTargetPsi', [0x56c1, 0x5837, 0x6d], 900, 6500),
    task('lpfpPsi', [0x58f3, 0x5463, 0x0a], 1800, 12000),
    task('lambdaActual', [0x5889, 0x5640, 0x24, 0x34], 900, 6500),
    task('lambdaTarget', [0x5816, 0x5641, 0x44], 900, 6500),
    task('wastegatePosition', [0x5927, 0x72], 900, 6500),
    task('meanKnockRetard', [0x554c], 600, 4500),
    task('knockDetected', [0x4a36], 600, 4500),
    ...IGNITION_DIDS.map((id, i) => task('ignition' + (i + 1), [id], 1200, 7000, { cylinder: i + 1 })),
    task('knockAdaptation', [0x554a], 2500, 12000),
    task('wgdc', [0x4aab], 2000, 12000),
    task('ambientC', [0x5512, 0x46], 15000, 45000, { broadcast: true }),
    task('coolantC', [0x4300, 0x05], 6000, 25000, { broadcast: true }),
    task('oilC', [0x4402, 0x5c], 6000, 25000, { broadcast: true }),
    task('speedKph', [0x0d], 1050, 2600, { broadcast: true, fast: true }),
    task('fuelLitres', [0x583b], 8000, 35000, { broadcast: true }),
    task('fuelFlowLph', [0x5656, 0x5e], 1800, 7000),
    task('rpm', [0x4807, 0x0c], 1150, 5500, { broadcast: true, fast: true }),
    task('torqueNm', [0x5891], 2000, 10000, { broadcast: true }),
    task('ethanolPct', [0x550d, 0x52], 10000, 45000),
    ...IGNITION_DIDS.slice(0, 4).map((id, i) => task('ignition' + (i + 5), [id], 1200, 7000, {
        cylinder: i + 5, slave: true, readField: 'ignition' + (i + 1)
    }))
];

const allow = new Set([].concat(...jobs.map(job => job.candidates.map(candidate => candidate.id))));
const range = (v, lo, hi) => typeof v === 'number' && isFinite(v) && v >= lo && v <= hi ? v : null;
const u16 = (b, i) => b[i] * 256 + b[i + 1];

function decodeBMW(id, b) {
    const def = BMW[id];
    if (!def || b.length !== def.n) return null;
    const raw = def.n === 1 ? b[0] : u16(b, 0);
    const full = Math.pow(256, def.n);
    // The full-scale 4AB0 value can be clipped; try the OBD boost target then.
    if ((id === 0x4ab0 || id === 0x5656) && raw === full - 1) return null;
    if ((id === 0x580f || id === 0x581e) && raw === 255) return null;
    const numeric = def.signed && raw >= full / 2 ? raw - full : raw;
    const value = range(numeric * def.factor + def.offset, def.min, def.max);
    return value === null ? null : { [def.key]: value };
}

function payload(reply, id, sid) {
    if (!reply || typeof reply.length !== 'number') return null;
    const a = Array.from(reply);
    if (!a.every(x => Number.isInteger(x) && x >= 0 && x <= 255)) return null;
    if (sid === 0x22 && a[0] === 0x62 && a[1] === (id > 255 ? id >> 8 : 0xf4) && a[2] === (id & 255)) return a.slice(3);
    if (sid === 0x01 && a[0] === 0x41 && a[1] === id) return a.slice(2);
    return null;
}

function decode(id, b) {
    if (!b || !allow.has(id)) return null;
    if (id > 255) return decodeBMW(id, b);
    const supported = bit => (b[0] & (1 << bit)) !== 0;
    const railPsi = at => range(u16(b, at) * 10 * PSI_PER_KPA, 0, 10000);
    const ratio = () => range(u16(b, 0) / 32768, 0.25, 2);
    switch (id) {
    case 0x05: return b.length === 1 ? { coolantC: range(b[0] - 40, -40, 160) } : null;
    case 0x5c: return b.length === 1 ? { oilC: range(b[0] - 40, -40, 170) } : null;
    case 0x0d: return b.length === 1 ? { speedKph: b[0] } : null;
    case 0x5e: return b.length === 2 && u16(b, 0) !== 65535
        ? { fuelFlowLph: range(u16(b, 0) * 0.05, 0, 400) } : null;
    case 0x0c: return b.length === 2 ? { rpm: range(u16(b, 0) / 4, 0, 12000) } : null;
    case 0x52: return b.length === 1 ? { ethanolPct: b[0] * 100 / 255 } : null;
    case 0x77: return b.length === 5 && supported(0) ? { iatC: range(b[1] - 40, -40, 150) } : null;
    case 0x33: return b.length === 1 ? { baroKpa: range(b[0], 50, 115) } : null;
    case 0x0f: return b.length === 1 ? { iatC: range(b[0] - 40, -40, 150) } : null;
    case 0x46: return b.length === 1 ? { ambientC: range(b[0] - 40, -40, 85) } : null;
    case 0x70: {
        if (b.length !== 10) return null;
        const fault = supported(2) && (b[9] & 3) === 3;
        return {
            boostAbsKpa: supported(1) && !fault ? range(u16(b, 3) / 32, 20, 600) : null,
            targetAbsKpa: supported(0) && !fault ? range(u16(b, 1) / 32, 20, 600) : null
        };
    }
    case 0x6d:
        return b.length === 11 ? {
            hpfpActualPsi: supported(1) ? railPsi(3) : null,
            hpfpTargetPsi: supported(0) ? railPsi(1) : null
        } : null;
    case 0x23:
    case 0x59:
        return b.length === 2 ? { hpfpActualPsi: railPsi(0) } : null;
    case 0x0a: return b.length === 1 ? { lpfpPsi: b[0] * 3 * PSI_PER_KPA } : null;
    case 0x24:
    case 0x34:
        return b.length === 4 ? { lambdaActual: ratio() } : null;
    case 0x44: return b.length === 2 ? { lambdaTarget: ratio() } : null;
    case 0x72: return b.length === 5 && supported(1) ? { wastegatePosition: b[2] * 100 / 255 } : null;
    default: return null;
    }
}

module.exports = { BMW, jobs, decode, payload, range };
