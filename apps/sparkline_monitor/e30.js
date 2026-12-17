'use strict';

const zlib = require('zlib');
const face = require('./e30_face');
const record = require('./kit/record');
const { Canvas } = require('./kit/canvas');
const IMAGE_ID = 7730;
const REFERENCE_W = 1920;
const REFERENCE_H = 720;
const colour = {
    needle: '#f56c2f', needleHi: '#ff9c59', hub: '#1e1e21', white: '#eee8d8', amber: '#ffb674'
};
const number = n => typeof n === 'number' && isFinite(n);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
let image;

function background() {
    if (!image) {
        image = zlib.inflateSync(Buffer.from(face.deflate, 'base64'));
        if (image.length !== face.width * face.height * 4) throw new Error('Invalid E30 panel artwork');
        record.setImage(IMAGE_ID, face.width, face.height, image);
    }
    return image;
}

function value(source, key, maximumAge) {
    const age = source.ageMs && source.ageMs[key];
    return number(source[key]) && number(age) && age >= 0 && age <= maximumAge ? source[key] : null;
}

function live(source, tripKm) {
    const speed = value(source, 'speedKph', 1750);
    const rpm = value(source, 'rpm', 1750);
    const fuelRate = value(source, 'fuelFlowLph', 6500);
    const reported = value(source, 'reportedStage', 15000);
    const selected = value(source, 'selectedStage', 15000);
    const stage = reported && selected ?
        (source.ageMs.reportedStage <= source.ageMs.selectedStage ? reported : selected) :
        reported || selected;
    const gearbox = value(source, 'reportedGear', 5000) || value(source, 'selectedGear', 5000);
    const display = speed >= 3 ? value(source, 'displayGear', 2000) : null;
    const engaged = gearbox || display;
    const selector = ({ 1: 'P', 2: 'R', 3: 'N', 4: 'D' })[stage];
    const stoppedSelector = speed !== null && speed < 3 && selector && selector !== 'D';
    const gear = stoppedSelector ? selector : engaged === -1 ? 'R' :
        number(engaged) && engaged > 0 ? String(engaged) : selector === 'D' ? 'D' : null;
    return {
        speed, rpm, gear, tripKm,
        fuel: value(source, 'fuelLitres', 45000),
        coolant: value(source, 'coolantC', 12000),
        odometer: value(source, 'odometerKm', 45000),
        economy: speed >= 8 && fuelRate !== null ? fuelRate * 100 / speed : null,
        highBeam: value(source, 'highBeam', 2500) === 1,
        available: speed !== null && rpm !== null
    };
}

function demo(ms) {
    const takeoff = clamp(ms / 1600, 0, 1);
    const motion = Math.sin(ms / 1600);
    return {
        speed: takeoff * (82 + motion * 14), rpm: 800 + takeoff * (2900 + motion * 550),
        gear: takeoff === 1 ? '4' : 'P', tripKm: 33.1 + ms / 48000,
        fuel: 22, coolant: 89, odometer: 27718, economy: 10 + motion * 2.5,
        highBeam: Math.floor(ms / 2400) % 2 === 0, available: true
    };
}

const fromAngle = (cx, cy, length, angle) => {
    const radians = angle * Math.PI / 180;
    return [cx + length * Math.cos(radians), cy + length * Math.sin(radians)];
};

function draw(canvas, data, viewport, sweep) {
    const pixels = background();
    const { x, y, w, h } = viewport;
    const scale = w / REFERENCE_W;
    const xy = point => [x + point[0] * scale, y + point[1] * scale];
    if (typeof canvas.image === 'function') canvas.image(IMAGE_ID, x, y, w, h);
    else canvas.drawImage(pixels, face.width, face.height, x, y, w, h);

    const line = (p, q, col, width) => {
        const a = xy(p), b = xy(q);
        canvas.line(a[0], a[1], b[0], b[1], width * scale, col);
    };
    const circle = (cx, cy, radius, col) => {
        const p = xy([cx,cy]);
        canvas.circle(p[0], p[1], radius * scale, col);
    };
    const text = (s, cx, cy, size, col, font) => {
        const p = xy([cx,cy]);
        canvas.text(s, p[0], p[1], size * scale, col, { align: 'center', font: font || 'label' });
    };
    const needle = (cx, cy, angle, length, width, hub) => {
        if (!number(angle)) return;
        const tip = fromAngle(cx, cy, length, angle);
        const tail = fromAngle(cx, cy, -hub * 1.4, angle);
        const inner = fromAngle(cx, cy, hub * 1.1, angle);
        const left = fromAngle(inner[0], inner[1], width / 2, angle - 90);
        const right = fromAngle(inner[0], inner[1], width / 2, angle + 90);
        canvas.fill([tail, left, tip, right].map(xy), colour.needle);
        line(left, tip, colour.needleHi, 1.4);
        circle(cx, cy, hub + 0.8, '#09090a');
        circle(cx, cy, hub - 2.3, colour.hub);
    };
    const angle = (n, min, max, zero, travel) => number(n) ?
        zero + travel * clamp((n - min) / (max - min), 0, 1) : null;
    const roadSpeed = sweep === null ? data.speed : sweep * 320;
    const engineSpeed = sweep === null ? data.rpm : sweep * 8000;
    needle(706, 349, angle(roadSpeed, 0, 320, 138, 264), 207, 8.4, 16);
    needle(1214, 349, angle(engineSpeed, 0, 8000, 144, 250), 209, 8.4, 16);
    needle(290, 477, angle(data.fuel, 0, 55, 205, 131), 96, 5.8, 10);
    needle(1630, 477, angle(data.coolant, 35, 125, 205, 131), 96, 5.8, 10);
    if (number(data.economy)) {
        const theta = angle(data.economy, 0, 30, 134, -88);
        line(fromAngle(1214,349,154,theta),fromAngle(1214,349,204,theta),colour.needle,3);
    }
    const odo = number(data.odometer) ? String(Math.floor(data.odometer)).padStart(6,'0').slice(-6) : '------';
    const trip = number(data.tripKm) ? String(Math.floor(data.tripKm * 10) % 10000).padStart(4,'0') : '----';
    for (let i=0;i<odo.length;i++) text(odo[i],643.8+i*25,299,27,colour.white,'num');
    for (let i=0;i<trip.length;i++) text(trip[i],668.8+i*25,436,27,i===3?'#332b22':colour.white,'num');
    text(data.gear || '-',960,558,29,colour.amber,'bold');
    if (data.highBeam) {
        const blue = '#a3d9ff';
        canvas.fill([xy([957,229]),xy([965,229]),xy([974,233]),xy([976,239]),
            xy([974,245]),xy([965,249]),xy([957,249])],blue);
        for (const dy of [-6,0,6]) line([942,239+dy],[952,239+dy],blue,1.6);
    }
}

function makeWidgetCanvas() {
    return new Canvas(720,270);
}

class TripCounter {
    constructor() { this.reset(); }
    reset() { this.km = null; this.previous = null; }
    update(speed, now) {
        if (!number(speed)) { this.previous = null; return this.km; }
        if (this.km === null) this.km = 0;
        if (this.previous) {
            const dt = now - this.previous.time;
            if (dt > 0 && dt <= 1300) this.km += (speed + this.previous.speed) * dt / 7200000;
        }
        this.previous = { speed, time: now };
        return this.km;
    }
}

module.exports = { draw, live, demo, value, makeWidgetCanvas, TripCounter };
