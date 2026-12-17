'use strict';

const { inflateSync } = require('zlib');
const { makeLayer } = require('./kit/record');
const { mix } = require('./kit/canvas');
const { FULL } = require('./kit/display');
const fonts = require('./kit/fonts');
const artwork = require('./artwork');
const { isNum, clamp, correctionStatus, intakeDeltaC } = require('./logic');

const W = 1600;
const H = 520;
const PAGES = ['Dashboard', 'Fuel & Turbo', 'Logs', 'Settings'];
const PSI_PER_BAR = 14.5037738;
const C = {
    bg: '#0b0b0e', line: '#2e2d36', text: '#f5f4f8', label: '#bfbdc9', muted: '#a8a4b2',
    red: '#ff4149', softRed: '#ff9da5', amber: '#e9bb7e', white: '#edeaf5', green: '#64d7ac',
    track: '#31303b'
};
const SERIES = [
    { key: 'boost', label: 'Boost · 0–3 bar', low: 0, high: 3, color: '#ff535e' },
    { key: 'iat', label: 'IAT · 0–100 °C', low: 0, high: 100, color: '#73c5db' },
    { key: 'rail', label: 'Rail · 0–5,500 PSI', low: 0, high: 5500, color: '#e7cb8b' },
    { key: 'retard', label: 'Mean retard · −6 to 0°', low: -6, high: 0, color: '#b49df3' }
];

function installLayer(asset) {
    const pixels = inflateSync(Buffer.from(asset.rgba, 'base64'));
    const layer = makeLayer(asset.w, asset.h, c => {
        for (let y = 0; y < asset.h; y++) {
            let x = 0;
            while (x < asset.w) {
                const pixel = pixels.readUInt32BE(4 * (y * asset.w + x));
                let end = x + 1;
                while (end < asset.w && pixels.readUInt32BE(4 * (y * asset.w + end)) === pixel) end++;
                if (pixel & 255) c.fillRect(x, y, end - x, 1, pixel);
                x = end;
            }
        }
    });
    return layer;
}
const logo = installLayer(artwork.logo);

// App-specific digit atlases use the kit's normal glyph path on both renderers.
const numberFonts = {};
for (const family of Object.keys(artwork.fonts)) {
    numberFonts[family] = artwork.fonts[family].map(asset => Object.assign({}, asset, {
        family, cacheKey: 'protuning-1.0', alpha: inflateSync(Buffer.from(asset.alpha, 'base64'))
    }));
}
const getKitFont = fonts.get;
fonts.get = (family, size, text) => {
    const baked = numberFonts[family];
    return baked ? baked.find(font => font.size >= size) || baked[baked.length - 1] : getKitFont(family, size, text);
};

const fmt = (n, places = 0) => isNum(n) ? n.toFixed(places) : '--';
const grouped = n => isNum(n) ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '--';
const pressure = (n, settings) => isNum(n) ? n * (settings.units === 'bar' ? 1 : PSI_PER_BAR) : null;
const pressureUnit = settings => settings.units === 'bar' ? 'bar' : 'PSI';
const pressureDigits = settings => settings.units === 'bar' ? 2 : 1;
const angle = n => isNum(n) ? (n < 0 ? '−' + fmt(-n, 1) : fmt(n, 1)) + '°' : '--';
const temp = n => isNum(n) ? fmt(n) + ' °C' : '--';
const watts = (value, settings) => settings.power === 'kw' && isNum(value) ? value * 0.745699872 : value;
const torque = (value, settings) => settings.torque === 'lbft' && isNum(value) ? value * 0.737562149 : value;

function difference(n, places) {
    if (!isNum(n)) return '--';
    const digits = Math.abs(n).toFixed(places);
    return (+digits === 0 ? '' : n < 0 ? '−' : '+') + digits;
}

const nativeText = value => String(value).replace(/−/g, '-');
function text(c, value, x, y, size, color = C.text, font = 'bold', align = 'left', spacing = 0) {
    return c.text(nativeText(value), x, y, size, color, { font, align, spacing, literal: true });
}
function width(c, value, size, font = 'bold', spacing = 0) {
    return c.textWidth(nativeText(value), size, { font, spacing, literal: true });
}
function label(c, value, x, y, size = 16) { text(c, value, x, y, size, C.label, 'bold', 'left', 0.85); }
function detail(c, value, x, y, align = 'left', color = C.muted) { text(c, value, x, y, 15, color, 'bold', align); }
function rule(c, x, y, x2, y2, color = C.line, thickness = 1) { c.line(x, y, x2, y2, thickness, color); }

function fit(c, value, x, y, room, options) {
    const { color = C.muted, size = 15, align = 'left' } = options || {};
    let length = value.length;
    let written = nativeText(value);
    while (length > 0 && width(c, written, size) > room) {
        written = value.slice(0, --length).replace(/\s+$/, '') + '...';
    }
    text(c, written, x, y, size, color, 'bold', align);
}

function readout(c, number, unit, x, y, size, options) {
    const { color = C.text, align = 'left', unitSize = 17 } = options || {};
    const numberWidth = width(c, number, size, 'protuning_readout');
    const unitWidth = unit ? 8 + width(c, unit, unitSize, 'bold') : 0;
    const total = numberWidth + unitWidth;
    const left = x - (align === 'right' ? total : align === 'center' ? total / 2 : 0);
    text(c, number, left, y, size, color, 'protuning_readout');
    if (unit) text(c, unit, left + numberWidth + 8, y, unitSize, C.label);
}

function hero(c, value, x, y, size) {
    return text(c, value, x, y, size, C.text, 'protuning_italic');
}

function panel(c, x, y, w, h, options) {
    const { accent = false, tint = false } = options || {};
    const stops = tint ? [[0, '#20171e'], [1, '#121216']] : [[0, '#18181d'], [1, '#111115']];
    if (typeof c.card === 'function') c.card(x, y, w, h, 5, stops);
    else c.roundRect(x, y, w, h, 5, stops[0][1]);
    c.strokeRoundRect(x, y, w, h, 5, 1, tint ? '#3c3039' : C.line);
    if (accent) mark(c, x + 13, y, 66);
}

function mark(c, x, y, length, color = C.red) {
    c.quad([[x + 2, y], [x + length + 2, y], [x + length, y + 2], [x, y + 2]], color);
}

function icon(c, kind, x, y, color) {
    const l = (a, b, d, e) => rule(c, x + a, y + b, x + d, y + e, color, 1.6);
    if (kind === 0) {
        c.arc(x + 11, y + 13, 7, 8.5, -120, 120, color);
        l(7, 18, 15, 18); l(11, 13, 15, 8); c.circle(x + 11, y + 13, 1.45, color);
    } else if (kind === 1) {
        c.arc(x + 10, y + 11, 6.1, 7.6, -60, 118, color);
        c.arc(x + 10, y + 11, 1.8, 3.1, 0, 360, color);
        l(16, 8, 16, 4); l(16, 4, 21, 4); l(21, 4, 21, 10);
        l(21, 10, 17, 10); l(4, 13, 2, 13); l(2, 13, 2, 17); l(2, 17, 8, 17);
    } else if (kind === 2) {
        l(3, 4, 3, 18); l(3, 18, 20, 18); l(5, 14, 9, 9); l(9, 9, 13, 12); l(13, 12, 19, 5);
    } else if (kind === 3) {
        [5, 11, 17].forEach((row, i) => {
            const at = 7 + i * 4;
            l(3, row, at - 2, row); l(at + 2, row, 19, row); l(at, row - 2, at, row + 2);
        });
    } else if (kind === 'reset') {
        c.arc(x + 11, y + 11, 5.6, 7, -59, 253, color);
        l(4.5, 5.5, 4.5, 10); l(4.5, 10, 9, 10);
    } else if (kind === 'clear') {
        l(5, 6, 17, 6); l(8, 6, 8, 4); l(8, 4, 14, 4); l(14, 4, 14, 6);
        l(6.5, 6, 7.6, 17.5); l(7.6, 17.5, 14.4, 17.5); l(14.4, 17.5, 15.5, 6);
    } else if (kind === 'record') {
        c.circle(x + 11, y + 11, 3.8, color);
    }
}

function target(c, x, y, w, h, run, key) {
    if (typeof c.target === 'function') c.target(x, y, w, h, run, key, 4);
}

function button(c, title, graphic, x, y, w, h, action, key, primary = false) {
    c.roundRect(x, y, w, h, 4, primary ? '#a42130' : '#18181d');
    c.strokeRoundRect(x, y, w, h, 4, 1, primary ? '#f25361' : '#3c3944');
    const size = h > 34 ? 17 : 16;
    const start = x + (w - width(c, title, size) - 27) / 2;
    icon(c, graphic, start, y + (h - 22) / 2, primary ? C.text : C.label);
    text(c, title, start + 27, y + h / 2 + 5.5, size);
    target(c, x, y, w, h, action, key);
}

function status(model) {
    if (model.paused) return { label: 'PAUSED', detail: 'DME polling paused', color: C.amber };
    if (model.settings.demo) return { label: 'DEMO DATA', detail: 'DME polling paused', color: C.amber };
    if (!model.settings.diagnostics) return { label: 'DME OFF', detail: 'DME polling off', color: C.muted };
    if (model.source.noTasu) return { label: 'DME UNAVAILABLE', detail: 'Vehicle broadcasts only · No DME link', color: C.amber };
    if (model.source.dmeLive) return { label: 'DME LIVE', detail: 'Read-only · ' + model.source.dmeFields + ' DME fields', color: C.green };
    return { label: 'DME WAITING', detail: model.source.status || 'Waiting for DME', color: C.amber };
}

function header(c, model, state) {
    c.clear(C.bg);
    c.rampRect(0, 0, 625, 74, 0, ['#241317', C.bg]);
    rule(c, 0, 73.5, W, 73.5, '#2d2931');
    const centerY = 36 - artwork.logo.h / 2;
    const visibleY = c.chrome && c.place ? Math.ceil((FULL.headH - c.place.oy) / c.place.scale) + 2 : centerY;
    const logoY = clamp(visibleY, centerY, 72 - artwork.logo.h);
    if (typeof c.blit === 'function') c.blit(logo, 32, logoY);
    else text(c, 'PROTUNING ANGOLA', 32, 52, 25);

    PAGES.forEach((name, index) => {
        const x = 429 + index * 230;
        const selected = index === model.page;
        if (selected) {
            c.gradientRect(x, 17, 220, 56, [[0, '#130e12'], [1, '#3a161f']]);
            mark(c, x + 1, 72, 217);
        }
        const start = x + (220 - width(c, name, 20) - 32) / 2;
        icon(c, index, start, 37, selected ? '#ff626b' : C.label);
        text(c, name, start + 32, 55, 20, selected ? C.text : C.label);
        target(c, x, 17, 220, 56, () => model.actions.select(index), 'nav-' + index);
    });

    const start = 1570 - width(c, state.label, 16, 'bold', 1.05);
    c.circle(start - 14, 46, 7, [120, 103, 96, 53]);
    c.circle(start - 14, 46, 3.5, state.color);
    text(c, state.label, start, 51, 16, state.color, 'bold', 'left', 1.05);
}

function footer(c, model, state) {
    rule(c, 32, 475.5, 1568, 475.5, '#302d36');
    mark(c, 33, 496, 19);
    detail(c, state.detail, 63, 502);
    if (model.page !== 2) button(c, 'Reset peaks', 'reset', 1394, 482, 174, 31, model.actions.reset, 'footer-reset');
}

function tach(c, rpm) {
    const x = 56, y = 212, step = 895 / 40;
    const active = isNum(rpm) ? clamp(rpm / 8000, 0, 1) * 895 : 0;
    function segment(left, length, color) {
        const right = left + length;
        c.quad([[left + 6, y], [right + 6, y], [right, y + 21], [left, y + 21]], color);
    }
    for (let i = 0; i < 40; i++) {
        const offset = i * step;
        segment(x + offset, step - 3, i >= 35 ? '#51232d' : '#34333e');
        const length = Math.min(step - 3, active - offset);
        if (length > 0) segment(x + offset, length, mix('#a7192e', '#ff5660', clamp(offset / active, 0, 1)));
    }
    if (active > 0) rule(c, x + active + 6, y, x + active, y + 21, '#ffd5da', 2);
    for (let i = 0; i <= 8; i++) {
        detail(c, i, 57 + 900 * i / 8, 256, i === 0 ? 'left' : i === 8 ? 'right' : 'center', i >= 7 ? '#ff999e' : C.muted);
    }
}

function comparisonMeter(c, actual, targetValue, units) {
    const x = 1019, y = 232, span = 526;
    const increment = units === 'bar' ? 0.5 : 10;
    const max = Math.max(units === 'bar' ? 2 : 30, Math.ceil(Math.max(actual || 0, targetValue || 0) / increment) * increment);
    const tip = x + span * clamp((actual || 0) / max, 0, 1);
    c.fillRect(x, y, span, 9, '#302933');
    if (tip > x) {
        c.fillRect(x, y, tip - x, 9, '#f43b4d');
        rule(c, tip, y - 1, tip, y + 10, '#ffd0d3', 2);
    }
    if (isNum(targetValue) && targetValue >= 0) {
        const marker = x + span * targetValue / max;
        rule(c, marker, y - 5, marker, y + 13, C.white, 2);
        c.quad([[marker - 4, y - 8], [marker + 4, y - 8], [marker, y - 3], [marker, y - 3]], C.white);
    }
    const marks = Math.round(max / increment);
    for (let i = 0; i <= marks * 3; i++) {
        const at = x + span * i / (marks * 3);
        const major = i % 3 === 0;
        rule(c, at, y + 14, at, y + (major ? 20 : 17), '#66616d');
        if (major) {
            const v = increment * i / 3;
            detail(c, units === 'bar' ? v.toFixed(1) : v, at, 268, i === 0 ? 'left' : i === marks * 3 ? 'right' : 'center');
        }
    }
}

function cylinderRow(c, model) {
    const { settings, values, now } = model;
    const corrections = values.verifiedCorrections && values.corrections.some(isNum);
    const retardAlert = isNum(values.meanKnockRetard) && Math.abs(values.meanKnockRetard) >= settings.knockThreshold;
    const warning = values.knockDetected === 1 || retardAlert;
    const flashOn = settings.flash && Math.floor(now / 500) % 2 === 0;
    const flag = values.knockDetected === 1 ? 'Knock detected' : values.knockDetected === 0 ? 'Knock flag off' : 'Knock flag --';
    panel(c, 32, 382, 1536, 84);
    if (warning) c.strokeRoundRect(32, 382, 1536, 84, 5, 1.5, flashOn ? C.red : '#62303b');
    label(c, corrections ? 'IGNITION CORRECTION' : 'IGNITION ANGLE', 55, 412);
    fit(c, flag + '  ·  Mean retard ' + angle(values.meanKnockRetard), 55, 439, 294,
        { color: warning ? C.softRed : C.label });

    const column = 1202 / settings.cylinders;
    for (let i = 0; i < settings.cylinders; i++) {
        const left = 366 + column * i;
        const center = left + column / 2;
        const value = corrections ? values.corrections[i] : values.ignitionAngles[i];
        const alert = corrections && correctionStatus(value, settings.knockThreshold) === 'alert';
        if (alert) c.fillRect(left + 1, 389, column - 2, 70, flashOn ? '#5d202b' : '#371821');
        rule(c, left, 395, left, 453);
        text(c, 'CYL ' + (i + 1), center, 410, 16, alert ? C.softRed : C.label, 'bold', 'center', 0.85);
        readout(c, angle(value), '', center, 447, 35, { color: alert ? C.softRed : C.text, align: 'center' });
    }
}

function dashboard(c, model) {
    const { values, settings, peaks, hp } = model;
    panel(c, 32, 88, 950, 183, { accent: true, tint: true });
    for (let x = 694; x < 1020; x += 45) rule(c, Math.min(x, 981), 96, x - 74, 204, '#ff5c6b16');
    label(c, 'ENGINE SPEED', 56, 118);
    detail(c, 'PEAK  ' + grouped(peaks.rpm) + ' RPM', 958, 118, 'right', C.label);
    const rpmWidth = hero(c, grouped(values.rpm), 57, 203, 91);
    text(c, 'RPM', 65 + rpmWidth, 203, 21, C.label);
    detail(c, 'RPM ×1000', 958, 200, 'right');
    tach(c, values.rpm);

    panel(c, 32, 283, 950, 85);
    const metrics = [
        ['POWER (EST.)', fmt(watts(hp, settings)), settings.power === 'kw' ? 'kW' : 'HP', C.text],
        ['TORQUE', fmt(torque(values.torqueNm, settings)), settings.torque === 'lbft' ? 'lb-ft' : 'Nm', C.text],
        ['INTAKE AIR', fmt(values.iatC), '°C', isNum(values.iatC) && values.iatC >= settings.iatWarningC ? C.softRed : C.text]
    ];
    metrics.forEach(([name, number, unit, color], i) => {
        const x = 56 + 299 * i;
        if (i) rule(c, x - 20, 296, x - 20, 355);
        label(c, name, x, 309);
        readout(c, number, unit, x, 351, 43, { color });
    });
    detail(c, 'Ambient ' + temp(values.ambientC), 959, 324, 'right');
    const delta = intakeDeltaC(values.iatC, values.ambientC);
    detail(c, 'Above ambient ' + difference(delta, 0) + (isNum(delta) ? ' °C' : ''), 959, 348, 'right', C.label);

    panel(c, 996, 88, 572, 280, { accent: true, tint: true });
    label(c, 'BOOST PRESSURE', 1019, 118);
    detail(c, pressureUnit(settings) + (values.boostApproximate ? ' · APPROX.' : ' · GAUGE'), 1545, 118, 'right');
    comparisonLabel(c, 'ACTUAL', 1019, 155, true);
    comparisonLabel(c, 'TARGET', 1301, 155, false);
    rule(c, 1279, 139, 1279, 213, '#3c3540');
    const actual = pressure(values.boostActualBar, settings);
    const targetValue = pressure(values.boostTargetBar, settings);
    const places = pressureDigits(settings);
    hero(c, fmt(actual, places), 1019, 215, 73);
    hero(c, fmt(targetValue, places), 1301, 215, 73);
    comparisonMeter(c, actual, targetValue, settings.units);
    rule(c, 1019, 283, 1545, 283, '#3d3540');
    const summary = [
        ['ACT − TGT', difference(pressure(values.boostDeltaBar, settings), places)],
        ['PEAK ACTUAL', fmt(pressure(peaks.boost, settings), places)],
        ['PEAK TARGET', fmt(pressure(peaks.target, settings), places)]
    ];
    summary.forEach(([name, number], i) => {
        const x = 1019 + 179 * i;
        if (i) rule(c, x - 16, 297, x - 16, 354);
        label(c, name, x, 308);
        readout(c, number, '', x, 348, 37);
    });
    cylinderRow(c, model);
}

function comparisonLabel(c, name, x, y, actual) {
    mark(c, x, y - 7, 13, actual ? C.red : C.white);
    label(c, name, x + 22, y);
}

function meter(c, x, y, w, value, min, max, actual, height = 7) {
    c.fillRect(x, y, w, height, C.track);
    if (!isNum(value)) return;
    const fraction = clamp((value - min) / (max - min), 0, 1);
    if (fraction > 0) c.fillRect(x, y, w * fraction, height, actual ? '#f44050' : '#e9e5f1');
}

function comparisonPanel(c, config) {
    const { x, w, name, range, numbers, min, max, places, summary } = config;
    panel(c, x, 88, w, 280, { accent: true });
    label(c, name, x + 22, 118);
    detail(c, range, x + w - 22, 118, 'right');
    rule(c, x + 22, 131, x + w - 22, 131);
    numbers.forEach((number, i) => {
        const baseline = 185 + i * 70;
        comparisonLabel(c, i ? 'TARGET' : 'ACTUAL', x + 22, baseline - 4, i === 0);
        readout(c, places ? fmt(number, places) : grouped(number), '', x + w - 22, baseline, 50, { align: 'right' });
        meter(c, x + 22, baseline + 12, w - 44, number, min, max, i === 0);
    });
    rule(c, x + 22, 292, x + w - 22, 292);
    label(c, summary[0], x + 22, 336);
    readout(c, summary[1], summary[2], x + w - 22, 340, 39, { align: 'right' });
}

function fuel(c, model) {
    const { settings, values, peaks } = model;
    const lambdaDelta = isNum(values.lambdaActual) && isNum(values.lambdaTarget) ? values.lambdaActual - values.lambdaTarget : null;
    const railMax = Math.max(5500, Math.ceil(Math.max(values.hpfpActualPsi || 0, values.hpfpTargetPsi || 0) / 500) * 500);
    comparisonPanel(c, {
        x: 32, w: 554, name: 'HIGH-PRESSURE RAIL A', range: '0–' + grouped(railMax) + ' PSI',
        numbers: [values.hpfpActualPsi, values.hpfpTargetPsi], min: 0, max: railMax, places: 0,
        summary: ['LOW-SIDE FUEL PRESSURE', fmt(values.lpfpPsi), 'PSI']
    });
    comparisonPanel(c, {
        x: 600, w: 512, name: 'LAMBDA', range: '0.65–1.10', numbers: [values.lambdaActual, values.lambdaTarget],
        min: 0.65, max: 1.10, places: 2, summary: ['ACT − TGT', difference(lambdaDelta, 2), '']
    });

    panel(c, 1126, 88, 442, 280, { accent: true, tint: true });
    label(c, 'TURBO', 1148, 118);
    rule(c, 1148, 131, 1546, 131);
    const duty = !isNum(values.wastegatePosition) && isNum(values.wgdc);
    const wastegate = duty ? values.wgdc : values.wastegatePosition;
    label(c, duty ? 'WASTEGATE A DUTY' : 'WASTEGATE A POSITION', 1148, 163);
    readout(c, fmt(wastegate), '%', 1148, 217, 61);
    meter(c, 1148, 229, 398, wastegate, 0, 100, true);
    rule(c, 1148, 248, 1546, 248, '#413642');
    label(c, 'BOOST', 1148, 271);
    detail(c, pressureUnit(settings) + (values.boostApproximate ? ' · APPROX.' : ' · GAUGE'), 1546, 271, 'right');
    const places = pressureDigits(settings);
    [
        ['ACTUAL', fmt(pressure(values.boostActualBar, settings), places)],
        ['TARGET', fmt(pressure(values.boostTargetBar, settings), places)],
        ['ACT − TGT', difference(pressure(values.boostDeltaBar, settings), places)]
    ].forEach(([name, number], i) => {
        const x = 1148 + 133 * i;
        label(c, name, x, 294, 15);
        readout(c, number, '', x, 325, 34);
    });
    detail(c, 'Peak actual  ' + fmt(pressure(peaks.boost, settings), places), 1148, 350, 'left', C.label);
    detail(c, 'Peak target  ' + fmt(pressure(peaks.target, settings), places), 1546, 350, 'right', C.label);

    panel(c, 32, 382, 1536, 84);
    const delta = intakeDeltaC(values.iatC, values.ambientC);
    const temperatures = [
        ['INTAKE AIR', fmt(values.iatC)], ['AMBIENT', fmt(values.ambientC)],
        ['INTAKE − AMBIENT', difference(delta, 0)], ['COOLANT', fmt(values.coolantC)], ['OIL', fmt(values.oilC)]
    ];
    temperatures.forEach(([name, number], i) => {
        const left = 32 + i * 1536 / 5;
        if (i) rule(c, left, 396, left, 453);
        label(c, name, left + 22, 410);
        const hot = i === 0 && isNum(values.iatC) && values.iatC >= settings.iatWarningC;
        readout(c, number, '°C', left + 22, 449, 38, { color: hot ? C.softRed : C.text });
    });
}

function plot(c, series, now) {
    const left = 59, right = 1098, top = 175, bottom = 317;
    for (let i = 0; i <= 4; i++) {
        const y = top + (bottom - top) * i / 4;
        rule(c, left, y, right, y, '#34313c');
    }
    for (let i = 0; i <= 6; i++) {
        const x = left + (right - left) * i / 6;
        rule(c, x, top, x, bottom, '#34313c');
    }
    let readings = false;
    for (const { key, low, high, color } of SERIES) {
        let previous = null;
        for (const point of series) {
            const value = point[key];
            if (!isNum(value) || point.time < now - 30000) {
                previous = null;
                continue;
            }
            readings = true;
            const x = right - (right - left) * clamp((now - point.time) / 30000, 0, 1);
            const y = bottom - (bottom - top) * clamp((value - low) / (high - low), 0, 1);
            if (previous) rule(c, previous.x, previous.y, x, y, color, 2);
            previous = { x, y };
        }
        if (previous) c.circle(previous.x, previous.y, 2.8, color);
    }
    if (!readings) detail(c, 'Waiting for readings', (left + right) / 2, 248, 'center');
    ['−30 s', '−20 s', '−10 s', 'NOW'].forEach((word, i) => detail(c, word, left + (right - left) * i / 3, 339, i === 0 ? 'left' : i === 3 ? 'right' : 'center'));
}

function logs(c, model) {
    const { peaks, settings, series, now, log, actions } = model;
    panel(c, 32, 88, 1094, 280, { accent: true });
    label(c, 'TELEMETRY TREND', 54, 118);
    detail(c, 'NORMALIZED SCALES', 1104, 118, 'right');
    let x = 54;
    for (const entry of SERIES) {
        mark(c, x, 143, 15, entry.color);
        detail(c, entry.label, x + 22, 149, 'left', C.label);
        x += 48 + width(c, entry.label, 15);
    }
    plot(c, series, now);

    panel(c, 1140, 88, 428, 280, { accent: true });
    label(c, 'SESSION PEAKS', 1162, 118);
    [
        ['BOOST', fmt(pressure(peaks.boost, settings), pressureDigits(settings)), pressureUnit(settings)],
        ['ENGINE SPEED', grouped(peaks.rpm), 'RPM'],
        ['POWER (EST.)', fmt(watts(peaks.hp, settings)), settings.power === 'kw' ? 'kW' : 'HP'],
        ['TORQUE', fmt(torque(peaks.torque, settings)), settings.torque === 'lbft' ? 'lb-ft' : 'Nm'],
        ['INTAKE AIR', fmt(peaks.iat), '°C']
    ].forEach(([name, number, unit], i) => {
        const y = 163 + 44 * i;
        label(c, name, 1162, y - 5);
        readout(c, number, unit, 1546, y, 33, { align: 'right' });
        if (i < 4) rule(c, 1162, y + 14, 1546, y + 14);
    });

    panel(c, 32, 382, 1536, 84);
    label(c, 'CSV LOGGER', 55, 413);
    detail(c, log.status, 55, 439, 'left', log.recording ? C.softRed : C.muted);
    if (log.fileName) detail(c, log.fileName, 338, 439);
    button(c, 'Clear graph', 'clear', 1021, 401, 164, 45, actions.clear, 'log-clear');
    button(c, 'Reset peaks', 'reset', 1196, 401, 164, 45, actions.reset, 'log-reset');
    button(c, log.recording ? 'Stop log' : 'Start log', 'record', 1371, 401, 175, 45, actions.toggle, 'log-toggle', true);
}

function settingsPanel(c, x, y, heading, rows, action) {
    panel(c, x, y, 761, 182, { accent: true });
    label(c, heading, x + 22, y + 30);
    rule(c, x + 22, y + 41, x + 739, y + 41);
    rows.forEach(([name, selected, key], i) => {
        const baseline = y + 69 + 43 * i;
        text(c, name, x + 22, baseline, 19);
        c.roundRect(x + 567, baseline - 21, 172, 30, 4, '#211c25');
        c.strokeRoundRect(x + 567, baseline - 21, 172, 30, 4, 1, '#493943');
        text(c, selected, x + 580, baseline, 16);
        rule(c, x + 719, baseline - 10, x + 724, baseline - 5, '#ef8790', 1.5);
        rule(c, x + 724, baseline - 5, x + 719, baseline, '#ef8790', 1.5);
        if (i < rows.length - 1) rule(c, x + 22, baseline + 14, x + 739, baseline + 14);
        target(c, x + 22, baseline - 22, 717, 34, () => action(key), 'settings-' + key);
    });
}

function settings(c, model) {
    const { settings: s, actions, source } = model;
    settingsPanel(c, 32, 88, 'UNITS', [
        ['Boost', pressureUnit(s), 'units'], ['Power', s.power === 'kw' ? 'kW' : 'HP', 'power'],
        ['Torque', s.torque === 'lbft' ? 'lb-ft' : 'Nm', 'torque']
    ], actions.cycle);
    settingsPanel(c, 807, 88, 'DISPLAY ALERTS', [
        ['Retard threshold', s.knockThreshold + '°', 'knockThreshold'], ['Intake air threshold', s.iatWarningC + ' °C', 'iatWarningC'],
        ['Pulse on alert', s.flash ? 'On' : 'Off', 'flash']
    ], actions.cycle);
    settingsPanel(c, 32, 284, 'VEHICLE & DEMO', [
        ['Cylinder layout', s.cylinders + ' cylinders', 'cylinders'], ['Demo data', s.demo ? 'On' : 'Off', 'demo']
    ], actions.cycle);
    settingsPanel(c, 807, 284, 'LOGGING & DME', [
        ['CSV row rate', s.logHz + ' Hz', 'logHz'], ['Read-only DME polling', s.diagnostics ? 'On' : 'Off', 'diagnostics']
    ], actions.cycle);
    if (s.demo) detail(c, 'Demo values are simulated.', 54, 438);
    else if (source.dmeIndex) detail(c, 'DME ' + source.dmeIndex + (source.twinDme ? ' · Twin DME' : ' · Single DME'), 54, 438);
    const probe = s.demo ? 'Polling is paused while Demo is on.' : source.lastProbe || source.status;
    if (probe) fit(c, probe, 829, 438, 715);
}

const sections = [dashboard, fuel, logs, settings];

// The wide display has enough space for a third column. Use readings already
// sampled by the bridge so this panel adds no extra diagnostic requests.
function wideSummary(c, m, x, w) {
    const v = m.values, s = m.settings;
    const hot = isNum(v.iatC) && v.iatC >= s.iatWarningC;
    const knock = v.knockDetected === 1 || (isNum(v.meanKnockRetard) && Math.abs(v.meanKnockRetard) >= s.knockThreshold);
    const flag = v.knockDetected === 1 ? 'Detected' : v.knockDetected === 0 ? 'Off' : '--';
    const rpm = ['Engine speed', grouped(v.rpm), 'RPM'];
    const oil = ['Engine oil', fmt(v.oilC), '°C'];
    const coolant = ['Coolant', fmt(v.coolantC), '°C'];
    const iat = ['Intake air', fmt(v.iatC), '°C', hot];
    const rail = ['Fuel rail', grouped(v.hpfpActualPsi), 'PSI'];
    const lambda = ['Lambda', fmt(v.lambdaActual, 2), ''];
    const boost = [v.boostApproximate ? 'Boost (approx.)' : 'Boost', fmt(pressure(v.boostActualBar, s), pressureDigits(s)), pressureUnit(s)];
    const mean = ['Mean retard', angle(v.meanKnockRetard), '', knock];
    const knockRow = ['Knock flag', flag, '', v.knockDetected === 1, true];
    const lists = [
        [oil, coolant, rail, ['Low-side fuel', fmt(v.lpfpPsi), 'PSI'], lambda, ['Lambda target', fmt(v.lambdaTarget, 2), '']],
        [rpm, ['Power (est.)', fmt(watts(m.hp, s)), s.power === 'kw' ? 'kW' : 'HP'],
            ['Torque', fmt(torque(v.torqueNm, s)), s.torque === 'lbft' ? 'lb-ft' : 'Nm'], knockRow, mean,
            ['Peak boost', fmt(pressure(m.peaks.boost, s), pressureDigits(s)), pressureUnit(s)]],
        [rpm, boost, iat, rail, lambda, mean],
        [rpm, boost, iat, oil, knockRow, mean]
    ];
    panel(c, x, 88, w, 378, { accent: true });
    label(c, ['TEMPERATURE & FUEL', 'ENGINE', 'CURRENT VALUES', 'MONITOR'][m.page], x + 21, 118);
    lists[m.page].forEach(([name, number, unit, alert, word], i) => {
        const y = 167 + i * 55;
        const right = x + w - 21;
        const color = alert ? C.softRed : C.text;
        rule(c, x + 21, y - 35, right, y - 35);
        text(c, name, x + 21, y - 3, 19, C.label);
        if (word) text(c, number, right, y - 2, 22, color, 'bold', 'right');
        else readout(c, number, unit, right, y, 33, { align: 'right', color });
    });
}

function widePage(c, m, connection) {
    const pl = c.place;
    const bar = isNum(m.barHeight) ? m.barHeight : FULL.barH;
    const usable = pl.h - FULL.headH - bar;
    // Uniform scaling, measured in pixels of the surface reported by the
    // renderer. The BMW status and climate strips are outside this surface.
    const scale = Math.min(usable / 462, pl.w / 1930);
    const span = Math.min(2240, pl.w / scale);
    const left = (pl.w - span * scale) / 2;
    const top = FULL.headH + (usable - 462 * scale) / 2 - 72 * scale;
    const edge = span - 32;
    const actions = m.actions;
    // The kit adds the system Settings tab when touch is available. Keep the
    // custom setup page directly reachable even when the kit owns that tab.
    const badges = [{ text: connection.label, color: connection.color }];
    if (m.log.recording) badges.unshift({ text: 'REC', color: C.red });
    c.chrome.tabs = { tabs: c.own ? PAGES.slice(0, 3) : PAGES.slice(), sel: m.page, badges };
    c.clear(C.bg);
    const first = c.targets.length;
    c.xf(scale, left, top);
    sections[m.page](c, m);
    wideSummary(c, m, 1582, edge - 1582);
    rule(c, 32, 477, edge, 477);
    c.blit(logo, 32, 500 - artwork.logo.h / 2);
    rule(c, 346, 486, 346, 515);
    c.circle(370, 501, 4, connection.color);
    text(c, connection.detail, 384, 507, 17, C.label);
    if (m.log.recording) text(c, 'Recording  ·  ' + m.log.count + ' samples', 760, 507, 17, C.softRed);
    else if (!m.settings.demo && m.source.dmeIndex) detail(c, 'DME  ' + m.source.dmeIndex, 760, 507);
    if (m.page !== 2) {
        button(c, 'Reset peaks', 'reset', edge - 548, 482, 174, 39, actions.reset, 'footer-reset');
        button(c, m.log.recording ? 'Stop log' : 'Start log', 'record', edge - 362, 482, 162, 39, actions.toggle, 'log-toggle', true);
    }
    button(c, m.page === 3 ? 'Dashboard' : 'Quick setup', m.page === 3 ? 0 : 3, edge - 188, 482, 188, 39,
        () => actions.select(m.page === 3 ? 0 : 3), 'quick-setup');
    c.xf();
    // Touch and controller focus use the kit's untransformed page coordinates.
    // Project each target back into that system, including the new side area.
    for (let i = first; i < c.targets.length; i++) {
        const target = c.targets[i];
        target.x = (target.x * scale + left - pl.ox) / pl.scale;
        target.y = (target.y * scale + top - pl.oy) / pl.scale;
        target.w *= scale / pl.scale;
        target.h *= scale / pl.scale;
        if (isNum(target.r)) target.r *= scale / pl.scale;
    }
}

function render(c, model) {
    const connection = status(model);
    if (c.chrome && c.place && c.place.full && c.place.w >= 2200 && c.place.h >= 560) {
        return widePage(c, model, connection);
    }
    header(c, model, connection);
    sections[model.page](c, model);
    footer(c, model, connection);
}

module.exports = { W, H, PAGES, render };
