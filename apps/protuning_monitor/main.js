'use strict';

const mgu = require('./kit/mgu');
const { Bridge } = require('./engine_bridge');
const { createLogger } = require('./logger');
const { W, H, PAGES, render } = require('./ui');
const { isNum, normalize, computePowerHp } = require('./logic');

const HISTORY_MS = 30000;
const SELECTABLE = new Set(['units', 'power', 'torque', 'knockThreshold', 'iatWarningC', 'flash', 'cylinders', 'demo', 'logHz', 'diagnostics']);

function readSettings(settings) {
    const cylinders = Number(settings.get('cylinders'));
    const hz = Number(settings.get('logHz'));
    return {
        units: settings.get('units') === 'bar' ? 'bar' : 'psi',
        power: settings.get('power') === 'kw' ? 'kw' : 'hp',
        torque: settings.get('torque') === 'lbft' ? 'lbft' : 'nm',
        knockThreshold: Number(settings.get('knockThreshold')) || 3,
        iatWarningC: Number(settings.get('iatWarningC')) || 55,
        flash: settings.get('flash') !== 'off',
        cylinders: [4, 6, 8].includes(cylinders) ? cylinders : 6,
        demo: settings.get('demo') === 'on',
        logHz: [1, 2, 5].includes(hz) ? hz : 1,
        diagnostics: settings.get('diagnostics') !== 'off'
    };
}

function demoSample(seconds, cylinders) {
    const wave = Math.sin(seconds * 0.7);
    const load = (wave + 1) / 2;
    const boost = 21.4 + wave * 4.2;
    const target = 22.1 + wave * 3.4;
    const angles = [11, 10.5, 9.8, 10.8, 10.7, 10.9, 10.4, 10.6];
    return {
        rpm: 5240 + wave * 1570,
        torqueNm: 662 + wave * 108,
        boostActualBar: boost / 14.5037738,
        boostTargetBar: target / 14.5037738,
        boostDeltaBar: (boost - target) / 14.5037738,
        iatC: 42 + wave * 6,
        ambientC: 26,
        verifiedIat: true,
        verifiedAmbient: true,
        ignitionAngles: angles.slice(0, cylinders).map((angle, i) => angle + Math.sin(seconds + i) * wave),
        knockDetected: load > 0.99 ? 1 : 0,
        meanKnockRetard: -0.8 - Math.max(0, wave) * 2.6,
        wastegatePosition: 68 + wave * 14,
        hpfpActualPsi: 3486 + wave * 580,
        hpfpTargetPsi: 3625 + wave * 490,
        lpfpPsi: 74 + wave * 4,
        lambdaActual: 0.83 - wave * 0.035,
        lambdaTarget: 0.82 - wave * 0.031,
        coolantC: 93 + wave * 2,
        oilC: 104 + wave * 2
    };
}

function emptyPeaks() {
    return { rpm: null, boost: null, target: null, hp: null, torque: null, iat: null };
}

function updatePeaks(peaks, values, hp) {
    const current = {
        rpm: values.rpm, boost: values.boostActualBar, target: values.boostTargetBar,
        hp, torque: values.torqueNm, iat: values.iatC
    };
    for (const key of Object.keys(current)) {
        if (isNum(current[key]) && (peaks[key] === null || current[key] > peaks[key])) peaks[key] = current[key];
    }
}

mgu.run({
    async start(ctx) {
        const bridge = new Bridge(ctx);
        const logger = createLogger(ctx.dataDir, ctx.log);
        bridge.watch();

        let page = 0;
        let peaks = emptyPeaks();
        let series = [];
        let previousMode = null;
        let demoStartedAt = 0;
        let nextSampleAt = 0;
        let lastRate = 0;
        let paused = false;

        function changeMode(demo, now) {
            if (previousMode === demo) return;
            logger.stop();
            previousMode = demo;
            demoStartedAt = now;
            peaks = emptyPeaks();
            series = [];
            nextSampleAt = 0;
        }

        const actions = {
            select(index) { page = (index + PAGES.length) % PAGES.length; },
            reset() { peaks = emptyPeaks(); },
            clear() { series = []; },
            toggle() {
                const now = Date.now();
                const demo = ctx.settings.get('demo') === 'on';
                changeMode(demo, now);
                logger.toggle(now, demo);
                if (logger.state.recording) nextSampleAt = 0;
            },
            cycle(key) {
                if (SELECTABLE.has(key) && typeof ctx.settings.cycle === 'function') ctx.settings.cycle(key, 'user');
            }
        };

        if (typeof ctx.ui.onVisible === 'function') {
            ctx.ui.onVisible((screen, visible) => {
                if (screen === 'MAIN' && !visible) bridge.setEnabled(false);
            });
        }
        if (typeof ctx.onPanic === 'function') {
            ctx.onPanic(on => {
                paused = on;
                if (on) {
                    bridge.setEnabled(false);
                    logger.stop();
                }
            });
        }

        ctx.ui.onClick('BTN_PAGE', () => actions.select(page + 1));
        ctx.ui.onClick('BTN_PREV', () => actions.select(page - 1));
        ctx.ui.onClick('BTN_ACTION', () => page === 2 ? actions.toggle() : actions.reset());
        // On iDrive 8, the renderer routes its tab strip to the same page actions
        // as the native page buttons. Keep those buttons for the widget fallback.
        if (typeof ctx.onTab === 'function') ctx.onTab(index => actions.select(index));
        if (ctx.ui.id8 && typeof ctx.hideButton === 'function') ctx.hideButton('BTN_ACTION');

        ctx.loop('MAIN', 10, () => {
            const now = Date.now();
            const settings = readSettings(ctx.settings);
            changeMode(settings.demo, now);
            bridge.tick(!paused && !settings.demo && settings.diagnostics, settings.cylinders);
            const source = bridge.get();
            const values = normalize(settings.demo ? demoSample((now - demoStartedAt) / 1000, settings.cylinders) : source);
            const hp = computePowerHp(values.torqueNm, values.rpm);
            updatePeaks(peaks, values, hp);

            if (lastRate !== settings.logHz) {
                lastRate = settings.logHz;
                nextSampleAt = 0;
            }
            if (now >= nextSampleAt) {
                const interval = 1000 / settings.logHz;
                const scheduled = nextSampleAt || now;
                nextSampleAt = scheduled + (Math.floor((now - scheduled) / interval) + 1) * interval;
                series.push({
                    time: now,
                    boost: values.boostActualBar,
                    iat: values.iatC,
                    rail: values.hpfpActualPsi,
                    retard: isNum(values.meanKnockRetard) ? -Math.abs(values.meanKnockRetard) : null
                });
                while (series.length && series[0].time < now - HISTORY_MS) series.shift();
                logger.record(now, settings.demo, values, source, peaks);
            }
            const frame = ctx.canvas(W, H);
            const barHeight = ctx.display && typeof ctx.display.barH === 'function' ? ctx.display.barH() : null;
            render(frame, { page, settings, values, source, peaks, hp, series, now, paused, log: logger.state, actions, barHeight });
            return ctx.ui.image('MAIN_GFX', frame);
        });
    }
});
