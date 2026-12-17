'use strict';

// SparkLine's E30 face. Everything here is drawn with the App Kit's
// geometry and glyph commands, including on mgu-render's native dialect.
const WIDTH = 1920;
const HEIGHT = 720;
const INK = '#ffbf82';
const DIM = '#b37951';
const BACKLIGHT = '#ff77222c';
const ORIGINS = {
    speed: [706, 349], tach: [1214, 349], fuel: [290, 477], coolant: [1630, 477]
};
const DIAL_ANCHORS = { 290: 0.27, 706: 0.42, 1214: 0.58, 1630: 0.73 };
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
        // Centre the extra room around the round dials on wider screens.
        const anchor = DIAL_ANCHORS[p[0]] || p[0] / WIDTH;
        const cx = view.x + p[0] * scale + (view.w - WIDTH * scale) * anchor;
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
        if (Array.isArray(color)) canvas.card(left, top, width, h * s, round * s, color);
        else canvas.roundRect(left, top, width, h * s, round * s, color);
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
        fillCircle(at, radius + 6, '#050404');
        fillCircle(at, radius, '#0f0a08');
        fillCircle(at, radius - 24, '#0c0807');
        ring(at, radius, 2.2, '#33241d');
        ring(at, radius - 2.2, 3.4, '#191210');
        ring(at, radius - 5.6, 2.4, '#422d22');
        ring(at, radius - 8.1, 3.2, '#1b120e');
        ring(at, radius - 3.2, 1.6, '#735440', -94, 58);
        ring(at, radius - 6.8, 1.4, '#83543a', 143, 215);
        ring(at, radius - 12, 7, '#3a1b0d34', -125, 124);
        return at;
    };

    faceBox(19, 19, 1882, 682, 34, [[0, '#080605'], [0.55, '#090706'], [1, '#0b0807']], '#211713');
    const shoulders = [
        [74, 597], [83, 450], [112, 335], [166, 243], [247, 174], [366, 124],
        [495, 88], [629, 67], [1291, 67], [1425, 88], [1554, 124], [1673, 174],
        [1754, 243], [1808, 335], [1837, 450], [1846, 597]
    ];
    canvas.fill(shoulders.map(g.point), '#140f0d');
    const inset = shoulders.map(([x,y]) => [960 + (x - 960) * 0.988, y + 7]);
    canvas.fill(inset.map(g.point), '#0c0908');
    facePath(shoulders, '#372820', 1.6);
    facePath(inset, '#221610', 1.4);
    faceBox(87, 522, 1746, 81, 6, [[0, '#0c090800'], [0.70, '#1c100960'], [1, '#21130d']]);
    facePath([[84, 597], [1836, 597]], '#3d291d', 1.7);

    const speed = dial(ORIGINS.speed, 232);
    const rev = dial(ORIGINS.tach, 232);
    const fuel = dial([290, 450], 131);
    const temp = dial([1630, 450], 131);
    const fuelPivot = g.gauge(ORIGINS.fuel);
    const tempPivot = g.gauge(ORIGINS.coolant);

    const revStart = angleAt(7200, SCALES.tach);
    const revEnd = angleAt(8000, SCALES.tach);
    ring(rev, 218, 20, '#642017', revStart - 270, revEnd - 270);
    ring(rev, 221, 3.8, '#f84b31', revStart - 270, revEnd - 270);

    function largeScale(at, spec, major, minor, units) {
        for (let value = 0; value <= spec.max; value += minor) {
            const a = angleAt(value, spec);
            const big = value % major === 0;
            const color = spec === SCALES.tach && value > 7200 ? '#ff7357' : big ? INK : DIM;
            if (big) radialTick(at, a, 217, 20, BACKLIGHT, 8);
            radialTick(at, a, 214, big ? 19 : 10, color, big ? 3.6 : 1.8);
            if (big && (value || spec === SCALES.tach)) {
                const p = at(...polar(0, 0, spec === SCALES.speed ? 175 : 181, a));
                print(String(value / units), p, spec === SCALES.tach ? 40 : 32, INK, 'bold');
            }
        }
    }
    largeScale(speed, SCALES.speed, 20, 10, 1);
    largeScale(rev, SCALES.tach, 1000, 200, 1000);

    const roller = (cy, count, tenths) => {
        const left = -count * 12.5;
        localBox(speed, left - 6, cy - 17, count * 25 + 12, 34, 3, '#090604', '#5f3a22');
        for (let i = 0; i < count; i++) {
            const reverse = tenths && i === count - 1;
            localBox(speed, left + i * 25 + 2, cy - 13, 21, 26, 0, reverse ? '#b87746' : '#21130a');
        }
    };
    roller(-60, 6, false);
    roller(77, 4, true);
    print('km/h', speed(0, 142), 23, '#db9c67');
    print('1/min', rev(0, -75), 20, '#db9c67');
    print('×1000', rev(0, -50), 20, '#db9c67');

    ring(rev, 132, 1.5, '#38261b', 133, 227);
    for (let i = 0; i <= 12; i++) {
        const n = i * 2.5;
        const a = angleAt(n, SCALES.economy);
        const major = i % 4 === 0;
        radialTick(rev, a, 210, major ? 15 : 8, major ? INK : DIM, major ? 2.7 : 1.45);
        if (major) print(String(n), rev(...polar(0,0,183,a - (i === 0 ? 5 : 0))), 21);
    }
    print('L/100 km', rev(0, 144), 19);

    for (const [value, name] of [[0,'R'],[20,'20'],[30,'30'],[40,'40'],[55,'55']]) {
        const a = angleAt(value, SCALES.fuel);
        radialTick(fuelPivot, a, 100, 15, INK, 2.8);
        print(name, fuelPivot(...polar(0,0,113,a)), 22, INK, 'bold');
    }
    ring(fuelPivot, 102, 6, '#ef7044', 292, 298);
    for (let i = 0; i <= 6; i++) {
        const a = 205 + 131 * i / 6;
        radialTick(tempPivot, a, 100, i % 3 === 0 ? 15 : 10, INK, 2.5);
    }
    ring(tempPivot, 110, 11, '#488cbe', 291, 302);
    ring(tempPivot, 110, 11, '#f15c44', 60, 71);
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
    fillCircle(speed,16,'#1a120e');
    fillCircle(rev,16,'#1a120e');
    fillCircle(fuelPivot,10,'#1a120e');
    fillCircle(tempPivot,10,'#1a120e');

    for (const [x, sign] of [[933,-1],[987,1]]) {
        const at = g.gauge([x,190]);
        localBox(at,-23,-17,46,35,3,'#080907','#33291e');
        const arrow = [[13,0],[2,-9],[2,-4],[-13,-4],[-13,4],[2,4],[2,9],[13,0]];
        path(arrow.map(([dx,dy])=>at(dx*sign,dy)), '#53634f', 1.6);
    }
    localBox(g.gauge([960,239]),-28,-18,56,37,3,'#090a0a','#2f2620');
    drawBeam(canvas,g,'#445454');

    const badge = g.gauge([960,502]);
    localBox(badge,-51,-14,102,28,3,'#090705','#4b3123');
    canvas.fill([[-40,7],[-34,-7],[-31,-7],[-37,7]].map(p=>badge(...p)), '#f28a58');
    print('SparkLine',badge(5,0),17,'#bc885e','bold');
    localBox(g.gauge([960,548]),-25,-20,50,42,3,'#1e1008','#664126');

    faceBox(84,606,1752,64,5,[[0, '#1b110c'], [0.30, '#0b0807'], [1, '#070505']], '#3b281e');
    const lampBox = [[0, '#160e0a'], [1, '#0a0706']];
    faceBox(92,614,552,46,3,lampBox,'#2d1e16');
    faceBox(653,614,343,46,3,'#0c0b08','#29241a');
    for(let i=0;i<7;i++) {
        const color = i<5 ? '#183027' : i===5 ? '#352416' : '#2a1815';
        faceBox(710+i*33,632,26,11,1,color,'#2d3227');
    }
    for(let i=0;i<6;i++){
        const x=1005+i*137;
        faceBox(x,614,127,46,3,lampBox,'#2d1e16');
        const at=g.gauge([x+64,636]);
        const ink='#73543b';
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
            localBox(at,-14,-7,28,17,1,'#100b08',ink);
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
    path([[-4,-9],[3,-9],[10,-5],[13,0],[10,5],[3,9],[-4,9],[-4,-9]].map(p=>fog(...p)), '#51674f', 1.6);
    for (const dy of [-6,0,6]) path([fog(-18,dy+4),fog(-8,dy)],'#51674f',1.6);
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
