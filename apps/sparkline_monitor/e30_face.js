'use strict';

// The dial centres, rim sizes and lamp positions follow the SparkLine E30 mockup.
const WIDTH = 1840;
const HEIGHT = 620;
const INK = '#ebe8e0';
const MUTED = '#aaa9a2';
const ORIGINS = {
    speed: [646, 270], tach: [1194, 270], fuel: [218, 409], coolant: [1622, 409]
};
const GEAR = [920, 486];
const BEAM = [920, 153];
const SCALES = {
    speed: { min: 0, max: 320, start: 138, travel: 264 },
    tach: { min: 0, max: 8000, start: 144, travel: 250 },
    fuel: { min: 0, max: 55, start: 205, travel: 131 },
    coolant: { min: 35, max: 125, start: 205, travel: 131 },
    economy: { min: 0, max: 30, start: 134, travel: -88 }
};

function polar(cx, cy, radius, angle) {
    const a = angle * Math.PI / 180;
    return [cx + radius * Math.cos(a), cy + radius * Math.sin(a)];
}

function angleAt(value, { min, max, start, travel }) {
    return start + travel * Math.min(1, Math.max(0, (value - min) / (max - min)));
}

function geometry(view) {
    const scale = Math.min(view.w / WIDTH, view.h / HEIGHT);
    const left = view.x + (view.w - WIDTH * scale) / 2;
    const top = view.y + (view.h - HEIGHT * scale) / 2;
    const point = ([x, y]) => [left + x * scale, top + y * scale];
    const gauge = ([x, y]) => (dx, dy) => point([x + dx, y + dy]);
    return { scale, point, gauge };
}

function paint(canvas, view) {
    const g = geometry(view);
    const { scale: s } = g;
    const path = (points, color, width = 1.5) => canvas.polyline(points, width * s, color);
    const ring = (at, radius, width, color, from = 0, to = 360) => {
        const [x, y] = at(0, 0);
        canvas.arc(x, y, (radius - width) * s, radius * s, from, to, color);
    };
    const circle = (at, radius, color) => {
        const [x, y] = at(0, 0);
        canvas.circle(x, y, radius * s, color);
    };
    const print = (value, p, size, color = INK, font = 'label') =>
        canvas.text(value, p[0], p[1] + size * s * 0.32, size * s, color, { font, align: 'center', literal: true });
    const box = (at, x, y, w, h, r, fill, edge) => {
        const [left, top] = at(x, y);
        if (fill) canvas.roundRect(left, top, w * s, h * s, r * s, fill);
        if (edge) canvas.strokeRoundRect(left, top, w * s, h * s, r * s, 1.4 * s, edge);
    };
    const tick = (at, angle, outer, length, color, width) => {
        path([at(...polar(0, 0, outer - length, angle)), at(...polar(0, 0, outer, angle))], color, width);
    };

    function rim(centre, radius) {
        const at = g.gauge(centre);
        ring(at, radius + 2.4, 2.4, '#131416');
        ring(at, radius, 1.7, '#65696c');
        ring(at, radius - 1.7, 2.7, '#b3b7b7');
        ring(at, radius - 4.4, 2.4, '#73777b');
        ring(at, radius - 6.8, 2.2, '#282b2d');
        ring(at, radius - 2.0, 1.4, '#e3e5e0', -103, 57);
        ring(at, radius - 5.5, 1.8, '#9da0a0', 141, 224);
        ring(at, radius - 10, 1.2, '#585957', -44, 82);
        return at;
    }

    const speed = rim(ORIGINS.speed, 244);
    const tach = rim(ORIGINS.tach, 244);
    const fuel = rim([ORIGINS.fuel[0], 381], 137);
    const coolant = rim([ORIGINS.coolant[0], 381], 137);
    const fuelPivot = g.gauge(ORIGINS.fuel);
    const coolantPivot = g.gauge(ORIGINS.coolant);

    function mainScale(at, spec, major, minor) {
        const rpm = spec === SCALES.tach;
        for (let n = 0; n <= spec.max; n += minor) {
            const a = angleAt(n, spec);
            const isMajor = n % major === 0;
            const halfway = n % major === major / 2;
            const hue = rpm && n > 7200 ? '#ed5946' : isMajor || halfway ? INK : MUTED;
            tick(at, a, 227, isMajor ? 17 : halfway ? 12 : 7, hue, isMajor ? 2.8 : 1.7);
            if (isMajor && (rpm || n)) {
                const value = rpm ? String(n / 1000) : String(n);
                print(value, at(...polar(0, 0, rpm ? 190 : 185, a)), rpm ? 42 : 33);
            }
        }
    }

    const redStart = angleAt(7200, SCALES.tach) - 270;
    const redEnd = angleAt(8000, SCALES.tach) - 270;
    ring(tach, 233, 8.0, '#51221c', redStart, redEnd);
    ring(tach, 233, 2.4, '#e24b37', redStart, redEnd);
    mainScale(speed, SCALES.speed, 20, 5);
    mainScale(tach, SCALES.tach, 1000, 200);

    function rollers(y, count, trip) {
        const left = -count * 12.5;
        box(speed, left - 5, y - 16, count * 25 + 10, 33, 2, '#070707', '#333433');
        for (let i = 0; i < count; i++) {
            const tenths = trip && i === count - 1;
            box(speed, left + i * 25 + 2, y - 13, 21, 26, 0, tenths ? '#c4c4bb' : '#151515');
        }
    }

    rollers(-61, 6, false);
    rollers(78, 4, true);
    print('km/h', speed(0, 152), 26);
    print('1/min', tach(0, -77), 21, '#c7c7c0');
    print('×1000', tach(0, -52), 21, '#c7c7c0');

    for (let i = 0; i <= 12; i++) {
        const n = i * 2.5;
        const a = angleAt(n, SCALES.economy);
        const major = i % 4 === 0;
        tick(tach, a, 224, major ? 15 : 8, major ? INK : MUTED, major ? 2.5 : 1.6);
        if (major) print(String(n), tach(...polar(0, 0, 194, a - (n === 0 ? 5 : 0))), 23);
    }
    print('L/100 km', tach(0, 156), 20, '#c7c7c0');

    for (const [value, name] of [[0, 'R'], [20, '20'], [30, '30'], [40, '40'], [55, '55']]) {
        const a = angleAt(value, SCALES.fuel);
        tick(fuelPivot, a, 103, 13, INK, 2.4);
        print(name, fuelPivot(...polar(0, 0, 117, a)), 23);
    }
    ring(fuelPivot, 103, 4.5, '#dc5140', 292, 300);
    for (let i = 1; i < 6; i++) {
        const a = 205 + 131 * i / 6;
        tick(coolantPivot, a, 103, i === 3 ? 16 : 10, INK, 2.4);
    }
    ring(coolantPivot, 110, 9.0, '#4b92bf', 291, 303);
    ring(coolantPivot, 110, 9.0, '#d34839', 59, 71);

    const pump = (x, y) => fuel(x + 3, y - 15);
    path([[-10, 13], [-10, -11], [4, -11], [4, 13], [-10, 13]].map(p => pump(...p)), INK, 2);
    path([[4, 2], [8, 2], [8, 8], [11, 10], [15, 7], [15, -4], [10, -9]].map(p => pump(...p)), INK, 1.8);
    path([[-7, -6], [1, -6], [1, -1], [-7, -1], [-7, -6]].map(p => pump(...p)), INK, 1.4);
    const thermometer = (x, y) => coolant(x, y - 16);
    path([[-3, 4], [-3, -12], [0, -15], [3, -12], [3, 4]].map(p => thermometer(...p)), INK, 1.8);
    const [tx, ty] = thermometer(0, 7);
    canvas.arc(tx, ty, 2.8 * s, 4.3 * s, 0, 360, INK);
    for (const y of [11, 16]) {
        const wave = [[-14, y], [-9, y + 2], [-4, y], [1, y + 2], [6, y], [11, y + 2], [16, y]];
        path(wave.map(p => thermometer(...p)), INK, 1.65);
    }

    circle(speed, 15, '#1b1b1a');
    circle(tach, 15, '#1b1b1a');
    circle(fuelPivot, 9, '#1b1b1a');
    circle(coolantPivot, 9, '#1b1b1a');

    for (const [x, direction] of [[891, -1], [949, 1]]) {
        const at = g.gauge([x, 106]);
        box(at, -24, -17, 48, 35, 2, '#090a09', '#262929');
        const arrow = [[13, 0], [2, -9], [2, -4], [-13, -4], [-13, 4], [2, 4], [2, 9], [13, 0]];
        path(arrow.map(([dx, dy]) => at(dx * direction, dy)), '#62756a', 1.8);
    }
    box(g.gauge(BEAM), -28, -18, 56, 36, 3, '#08090a', '#282b2a');
    drawBeam(canvas, g, '#435251');

    const badge = g.gauge([920, 437]);
    box(badge, -51, -13, 102, 27, 2, '#080808', '#292a2b');
    canvas.fill([[-40, 8], [-34, -7], [-30, -7], [-36, 8]].map(p => badge(...p)), '#e9723f');
    print('SparkLine', badge(6, 0), 16, '#c4c4be', 'bold');
    box(g.gauge(GEAR), -23, -20, 46, 40, 2, '#090704', '#38312a');

    const base = g.gauge([0, 0]);
    box(base, 17, 539, 1806, 64, 3, null, '#2e2f30');
    const slot = (x, w) => box(base, x, 546, w, 50, 2, '#080809', '#222426');
    slot(23, 567);
    slot(596, 372);
    for (let i = 0; i < 7; i++) {
        const color = i < 5 ? '#204337' : i === 5 ? '#3b2b1c' : '#2e1a1b';
        box(base, 656 + i * 35, 566, 28, 11, 1, color);
    }

    for (let i = 0; i < 6; i++) {
        const x = 974 + i * 141;
        slot(x, 134);
        const at = g.gauge([x + 67, 571]);
        const ink = '#626566';
        const stroke = points => path(points.map(p => at(...p)), ink, 1.75);
        if (i === 0 || i === 2 || i === 3) {
            ring(at, 11.5, 1.6, ink);
            ring(at, 16, 1.45, ink, 54, 126);
            ring(at, 16, 1.45, ink, 234, 306);
            print(i === 0 ? 'P' : i === 2 ? '!' : 'ABS', at(0, 0), i === 3 ? 12 : 18, ink);
        } else if (i === 1) {
            ring(at, 8, 1.6, ink);
            for (let a = 0; a < 360; a += 45) tick(at, a, 14, 3, ink, 1.4);
        } else if (i === 4) {
            box(at, -14, -7, 28, 17, 1, null, ink);
            stroke([[-8, -7], [-8, -11], [-4, -11], [-4, -7]]);
            stroke([[4, -7], [4, -11], [8, -11], [8, -7]]);
            stroke([[-9, 0], [-4, 0]]);
            stroke([[4, 0], [9, 0]]);
            stroke([[6.5, -2.5], [6.5, 2.5]]);
        } else {
            stroke([[-16, 1], [-7, 1], [-7, -5], [4, -5], [8, -1], [18, -6], [7, 7], [-9, 7], [-16, 1]]);
            stroke([[-7, -5], [-11, -9], [-14, -9]]);
        }
    }
    const fog = g.gauge([470, 571]);
    path([[-4, -9], [3, -9], [10, -5], [13, 0], [10, 5], [3, 9], [-4, 9], [-4, -9]].map(p => fog(...p)), '#45685b', 1.8);
    for (const dy of [-6, 0, 6]) path([fog(-18, dy + 4), fog(-8, dy)], '#45685b', 1.8);
}

function drawBeam(canvas, g, color) {
    const at = g.gauge(BEAM);
    const outline = [[-3, -10], [5, -10], [12, -6], [16, 0], [12, 6], [5, 10], [-3, 10], [-3, -10]];
    canvas.polyline(outline.map(p => at(...p)), 1.9 * g.scale, color);
    for (const dy of [-6, 0, 6]) {
        const [x, y] = at(-19, dy), [X, Y] = at(-7, dy);
        canvas.line(x, y, X, Y, 1.8 * g.scale, color);
    }
}

module.exports = { WIDTH, HEIGHT, ORIGINS, SCALES, GEAR, polar, angleAt, geometry, paint, drawBeam };
