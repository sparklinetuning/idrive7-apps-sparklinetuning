'use strict';

const fs = require('fs');
const path = require('path');

const DME_COLUMNS = {
    boost_target: 'boostTargetBar',
    boost_delta: 'boostDeltaBar',
    rail_target: 'hpfpTargetPsi',
    fuel_pressure: 'lpfpPsi',
    lambda_target: 'lambdaTarget',
    wastegate_position: 'wastegatePosition',
    wastegate_duty: 'wgdc'
};
const CYLINDERS = 8;
const HEADER = [
    'timestamp', 'mode', 'rpm', 'torque_nm', 'boost_bar', 'target_bar', 'iat_c', 'ambient_c',
    'wastegate_a_position_pct', 'rail_a_actual_psi', 'rail_a_target_psi', 'fuel_pressure_psi',
    'lambda_actual', 'lambda_target',
    ...Array.from({ length: CYLINDERS }, (_, i) => 'c' + (i + 1)),
    'coolant_c', 'oil_c', 'boost_source', 'rail_source', 'iat_source', 'lambda_source',
    'boost_age_ms', 'rail_age_ms', 'iat_age_ms', 'lambda_age_ms',
    ...Array.from({ length: CYLINDERS }, (_, i) => 'ign_angle' + (i + 1)),
    'knock_detected', 'mean_knock_retard_deg', 'knock_adaptation_deg', 'ethanol_pct', 'wgdc_pct',
    'ign_angle_sources', 'knock_source', 'mean_retard_source', 'adaptation_source', 'dme_index',
    'boost_delta_bar', 'peak_target_bar', 'dme_status', 'dme_fields', 'dme_last_probe'
];
for (const name of Object.keys(DME_COLUMNS)) HEADER.push(name + '_source', name + '_age_ms');

function csvLine(values) {
    return values.map(value => {
        if (value == null) return '';
        const text = String(value);
        return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
    }).join(',') + '\n';
}

function sampleRow(now, demo, values, source, peaks) {
    const v = values;
    const sources = source.sources || {};
    const ages = source.ageMs || {};
    const origin = key => demo ? 'SIMULATED' : sources[key];
    const age = key => demo ? null : ages[key];
    const row = [
        new Date(now).toISOString(), demo ? 'DEMO' : 'LIVE', v.rpm, v.torqueNm,
        v.boostActualBar, v.boostTargetBar, v.iatC, v.ambientC, v.wastegatePosition,
        v.hpfpActualPsi, v.hpfpTargetPsi, v.lpfpPsi, v.lambdaActual, v.lambdaTarget
    ];
    for (let i = 0; i < CYLINDERS; i++) row.push(v.verifiedCorrections ? v.corrections[i] : null);
    row.push(v.coolantC, v.oilC);
    const basicSources = ['boostActualBar', 'hpfpActualPsi', 'iatC', 'lambdaActual'];
    row.push(...basicSources.map(origin), ...basicSources.map(age));
    for (let i = 0; i < CYLINDERS; i++) row.push(v.ignitionAngles[i]);
    row.push(v.knockDetected, v.meanKnockRetard, v.knockAdaptation, v.ethanolPct, v.wgdc);
    row.push(demo ? 'SIMULATED' : Array.from({ length: CYLINDERS }, (_, i) => sources['ignition' + (i + 1)] || '').join(';'));
    row.push(origin('knockDetected'), origin('meanKnockRetard'), origin('knockAdaptation'), demo ? null : source.dmeIndex);
    row.push(v.boostDeltaBar, peaks.target, demo ? 'DEMO' : source.status, demo ? null : source.dmeFields, demo ? null : source.lastProbe);
    for (const key of Object.values(DME_COLUMNS)) row.push(origin(key), age(key));
    return row;
}

function createLogger(dataDir, log) {
    const state = { recording: false, fileName: '', status: 'Ready to record', count: 0 };
    let file = null;
    let started = 0;

    function stop() {
        if (!state.recording) return;
        state.recording = false;
        state.status = 'Saved ' + state.count + ' samples';
    }

    function start(now, demo) {
        const folder = path.join(dataDir, 'logs');
        const name = 'ProTuning_' + (demo ? 'DEMO_' : 'LIVE_') + now + '.csv';
        try {
            if (!fs.existsSync(folder)) fs.mkdirSync(folder);
            const destination = path.join(folder, name);
            fs.writeFileSync(destination, csvLine(HEADER), { flag: 'wx' });
            file = destination;
            started = now;
            Object.assign(state, { recording: true, fileName: name, status: 'Recording · 0 samples', count: 0 });
        } catch (error) {
            state.status = 'Cannot start CSV';
            if (log) log.warn('ProTuning CSV: ' + error.message);
        }
    }

    return {
        state,
        stop,
        toggle(now, demo) {
            if (state.recording) stop();
            else start(now, demo);
        },
        record(now, demo, values, source, peaks) {
            if (!state.recording) return;
            if (now - started >= 1800000) {
                stop();
                return;
            }
            try {
                fs.appendFileSync(file, csvLine(sampleRow(now, demo, values, source, peaks)));
                state.count++;
                state.status = 'Recording · ' + state.count + ' samples';
                if (state.count >= 9000) stop();
            } catch (error) {
                state.recording = false;
                state.status = 'CSV write failed';
                if (log) log.warn('ProTuning CSV: ' + error.message);
            }
        }
    };
}

module.exports = { createLogger };
