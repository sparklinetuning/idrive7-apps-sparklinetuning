'use strict';

// SparkLine's E30 face. Everything here is drawn with the App Kit's
// geometry and glyph commands, including on mgu-render's native dialect.
const WIDTH = 1920;
const HEIGHT = 720;
const INK = '#ece6d9';
const DIM = '#aba597';
const ORIGINS = {
    speed: [706, 349], tach: [1214, 349], fuel: [290, 477], coolant: [1630, 477]
};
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
    const x = value => view.x + value * view.w / WIDTH;
    const y = value => view.y + (view.h - HEIGHT * scale) / 2 + value * scale;
    const point = p => [x(p[0]), y(p[1])];
    const gauge = p => {
        const [, cy] = point(p);
        // Leave only a modest extra gap between the speedometer and tachometer
        // when the surrounding panel is wider than the original cluster.
        const majorAnchor = p[0] === ORIGINS.speed[0] ? 0.445 : p[0] === ORIGINS.tach[0] ? 0.555 : null;
        const cx = majorAnchor === null ? x(p[0]) : view.x + p[0] * scale + (view.w - WIDTH * scale) * majorAnchor;
        return (dx, dy) => [cx + dx * scale, cy + dy * scale];
    };
    return { scale, x, y, point, gauge };
}

function paint(canvas, view) {
    const g = geometry(view);
    const s = g.scale;
    const path = (points, color, width = 1.5) => canvas.polyline(points, width * s, color);
    const facePath = (points, color, width) => path(points.map(g.point), color, width);
    const ring = (at, radius, width, color, from = 0, to = 360) => {
        const [x, y] = at(0, 0);
        canvas.arc(x, y, (radius - width) * s, radius * s, from, to, color);
    };
    const fillCircle = (at, radius, color) => {
        const [x, y] = at(0, 0);
        canvas.circle(x, y, radius * s, color);
    };
    const print = (value, p, size, color = INK, font = 'label') =>
        canvas.text(value, p[0], p[1] + size * s * 0.32, size * s, color, { font, align: 'center', literal: true });
    const faceBox = (x, y, w, h, round, color, border) => {
        const left = g.x(x), top = g.y(y), width = g.x(x + w) - left;
        canvas.roundRect(left, top, width, h * s, round * s, color);
        if (border) canvas.strokeRoundRect(left, top, width, h * s, round * s, s, border);
    };
    const localBox = (at, x, y, w, h, round, color, border) => {
        const [left, top] = at(x, y);
        canvas.roundRect(left, top, w * s, h * s, round * s, color);
        if (border) canvas.strokeRoundRect(left, top, w * s, h * s, round * s, s, border);
    };
    const radialTick = (at, angle, outer, length, color, width) => {
        path([at(...polar(0, 0, outer - length, angle)), at(...polar(0, 0, outer, angle))], color, width);
    };
    const dial = (center, radius) => {
        const at = g.gauge(center);
        fillCircle(at, radius + 4, '#080809');
        fillCircle(at, radius, '#101113');
        ring(at, radius, 2, '#747476');
        ring(at, radius - 2, 2.7, '#565657');
        ring(at, radius - 4.7, 2.8, '#a5a3a0');
        ring(at, radius - 7.5, 2.4, '#3c3c3c');
        ring(at, radius - 10, 1.3, '#222326');
        ring(at, radius - 2.2, 1.4, '#d2d1cc', -72, 39);
        ring(at, radius - 4.8, 1.2, '#bebbb3', 151, 218);
        ring(at, radius - 6.2, 1.1, '#797774', -68, 68);
        return at;
    };

    faceBox(19, 19, 1882, 682, 34, '#0a0b0d', '#292b2f');
    const shoulders = [
        [82, 590], [86, 489], [100, 398], [129, 318], [178, 246], [249, 193], [340, 145],
        [454, 99], [558, 72], [642, 64], [1278, 64], [1362, 72], [1466, 99], [1580, 145],
        [1671, 193], [1742, 246], [1791, 318], [1820, 398], [1835, 489], [1838, 590]
    ];
    canvas.fill(shoulders.map(g.point), '#1b1c1e');
    facePath(shoulders, '#393a3d', 1.7);
    facePath([[86, 590], [1834, 590]], '#3d3e42', 2);

    const speed = dial(ORIGINS.speed, 232);
    const rev = dial(ORIGINS.tach, 232);
    const fuel = dial([290, 450], 131);
    const temp = dial([1630, 450], 131);
    const fuelPivot = g.gauge(ORIGINS.fuel);
    const tempPivot = g.gauge(ORIGINS.coolant);

    function largeScale(at, spec, major, minor, units) {
        for (let value = 0; value <= spec.max; value += minor) {
            const a = angleAt(value, spec);
            const big = value % major === 0;
            const color = spec === SCALES.tach && value > 7200 ? '#f35b48' : big ? INK : DIM;
            radialTick(at, a, 214, big ? 14 : 7, color, big ? 2.3 : 1.3);
            if (big && (value || spec === SCALES.tach)) {
                const p = at(...polar(0, 0, spec === SCALES.speed ? 175 : 181, a));
                print(String(value / units), p, spec === SCALES.tach ? 39 : 32);
            }
        }
    }
    largeScale(speed, SCALES.speed, 20, 5, 1);
    largeScale(rev, SCALES.tach, 1000, 200, 1000);
    ring(rev, 222, 3.1, '#ee5747', angleAt(7200, SCALES.tach) + 90, angleAt(8000, SCALES.tach) + 90);

    const roller = (cy, count, tenths) => {
        const left = -count * 12.5;
        localBox(speed, left - 5, cy - 16, count * 25 + 10, 32, 2, '#090a0b', '#34312e');
        for (let i = 0; i < count; i++) {
            const reverse = tenths && i === count - 1;
            localBox(speed, left + i * 25 + 2, cy - 13, 21, 26, 0, reverse ? '#bdb5a5' : '#202021');
        }
    };
    roller(-60, 6, false);
    roller(77, 4, true);
    print('km/h', speed(0, 142), 24);
    print('1/min', rev(0, -75), 20);
    print('×1000', rev(0, -50), 20);

    ring(rev, 132, 1, '#3c3b39', 133, 227);
    for (let i = 0; i <= 12; i++) {
        const n = i * 2.5;
        const a = angleAt(n, SCALES.economy);
        const major = i % 4 === 0;
        radialTick(rev, a, 210, major ? 12 : 7, major ? INK : DIM, 1.6);
        if (major) print(String(n), rev(...polar(0,0,183,a - (i === 0 ? 5 : 0))), 21);
    }
    print('L/100 km', rev(0, 144), 19);

    for (const [value, name] of [[0,'R'],[20,'20'],[30,'30'],[40,'40'],[55,'55']]) {
        const a = angleAt(value, SCALES.fuel);
        radialTick(fuelPivot, a, 100, 13, INK, 2);
        print(name, fuelPivot(...polar(0,0,112,a)), 21);
    }
    ring(fuelPivot, 102, 2.5, '#e37d43', 295, 305);
    for (let i = 0; i <= 6; i++) {
        const a = 205 + 131 * i / 6;
        radialTick(tempPivot, a, 100, i % 3 === 0 ? 12 : 9, INK, 1.9);
    }
    ring(tempPivot, 107, 6, '#65a9de', 291, 300);
    ring(tempPivot, 107, 6, '#e9584b', 422, 431);
    const fuelIcon = (x, y) => fuel(x + 4, y - 21);
    path([[-10,13],[-10,-11],[4,-11],[4,13],[-10,13]].map(p=>fuelIcon(...p)), INK, 2);
    path([[4,2],[8,2],[8,8],[11,10],[15,7],[15,-4],[10,-9]].map(p=>fuelIcon(...p)), INK, 1.8);
    path([[-7,-6],[1,-6],[1,-1],[-7,-1],[-7,-6]].map(p=>fuelIcon(...p)), INK, 1.4);
    const coolIcon = (x,y) => temp(x,y - 22);
    path([[-3,4],[-3,-12],[0,-15],[3,-12],[3,4]].map(p=>coolIcon(...p)), INK, 1.8);
    const [tx, ty] = coolIcon(0,7);
    canvas.arc(tx,ty,2.8*s,4.3*s,0,360,INK);
    for (const y of [11,16]) {
        const wave = [[-14,y],[-9,y+2],[-4,y],[1,y+2],[6,y],[11,y+2],[16,y]];
        path(wave.map(p=>coolIcon(...p)),INK,1.65);
    }
    fillCircle(speed,16,'#19191a');
    fillCircle(rev,16,'#19191a');
    fillCircle(fuelPivot,10,'#19191a');
    fillCircle(tempPivot,10,'#19191a');

    for (const [x, sign] of [[933,-1],[987,1]]) {
        const at = g.gauge([x,190]);
        localBox(at,-23,-17,46,35,3,'#0c0d0f','#3e4244');
        const arrow = [[13,0],[2,-9],[2,-4],[-13,-4],[-13,4],[2,4],[2,9],[13,0]];
        path(arrow.map(([dx,dy])=>at(dx*sign,dy)), '#78877e', 1.6);
    }
    localBox(g.gauge([960,239]),-28,-18,56,37,3,'#0d1011','#374343');
    drawBeam(canvas,g,'#627073');

    const badge = g.gauge([960,502]);
    localBox(badge,-50,-13,100,26,3,'#08090b','#313030');
    canvas.fill([[-40,7],[-34,-7],[-31,-7],[-37,7]].map(p=>badge(...p)), '#f28a58');
    print('SparkLine',badge(5,0),17,'#d9c9b2','bold');
    localBox(g.gauge([960,548]),-25,-20,50,42,3,'#100b08','#48382d');

    faceBox(84,605,1752,64,5,'#09090b','#3d3d3f');
    faceBox(92,613,552,47,3,'#141517','#2c2d30');
    faceBox(653,613,343,47,3,'#121517','#29312f');
    for(let i=0;i<7;i++) {
        const color = i<5 ? '#223f34' : i===5 ? '#3a3020' : '#2f1d1f';
        faceBox(710+i*33,632,26,11,1,color,'#303b36');
    }
    for(let i=0;i<6;i++){
        const x=1005+i*137;
        faceBox(x,613,127,47,3,'#141517','#2b2c2e');
        const at=g.gauge([x+64,636]);
        const ink='#94918b';
        const stroke = points => path(points.map(p=>at(...p)),ink,1.55);
        if (i === 0 || i === 2 || i === 3) {
            ring(at,10.5,1.35,ink);
            ring(at,15,1.3,ink,54,126);
            ring(at,15,1.3,ink,234,306);
            print(i === 0 ? 'P' : i === 2 ? '!' : 'ABS',at(0,0),i===3?12:17,ink);
        } else if (i === 1) {
            ring(at,8,1.4,ink);
            for (let a=0;a<360;a+=45) radialTick(at,a,14,3,ink,1.3);
        } else if (i === 4) {
            localBox(at,-14,-7,28,17,1,'#141517',ink);
            stroke([[-8,-7],[-8,-11],[-4,-11],[-4,-7]]);
            stroke([[4,-7],[4,-11],[8,-11],[8,-7]]);
            stroke([[-9,0],[-4,0]]);
            stroke([[4,0],[9,0]]);
            stroke([[6.5,-2.5],[6.5,2.5]]);
        } else {
            stroke([[-16,1],[-7,1],[-7,-5],[4,-5],[8,-1],[18,-6],[7,7],[-9,7],[-16,1]]);
            stroke([[-7,-5],[-11,-9],[-14,-9]]);
        }
    }
    const fog = g.gauge([530,636]);
    path([[-4,-9],[3,-9],[10,-5],[13,0],[10,5],[3,9],[-4,9],[-4,-9]].map(p=>fog(...p)), '#698e7e', 1.6);
    for (const dy of [-6,0,6]) path([fog(-18,dy+4),fog(-8,dy)],'#698e7e',1.6);
}

function drawBeam(canvas, g, color) {
    const at = g.gauge([960,239]);
    const outline=[[-3,-10],[5,-10],[12,-6],[16,0],[12,6],[5,10],[-3,10],[-3,-10]];
    canvas.polyline(outline.map(p=>at(...p)),1.9*g.scale,color);
    for (const dy of [-6,0,6]) {
        const [x,y] = at(-19,dy), [X,Y] = at(-7,dy);
        canvas.line(x,y,X,Y,1.8*g.scale,color);
    }
}

module.exports = { WIDTH, HEIGHT, ORIGINS, SCALES, polar, angleAt, geometry, paint, drawBeam };
