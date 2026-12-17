'use strict';

const face = require('./e30_face');
const { Recorder } = require('./kit/record');
const { Canvas } = require('./kit/canvas');
const colour = {
    needle: '#ed632a', needleHi: '#ff9e61', hub: '#252525', white: '#e8e6df', amber: '#eab173'
};
const number = n => typeof n === 'number' && isFinite(n);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
let recording = null;
let widgetFace = null;

function drawFace(canvas, viewport) {
    if (canvas.recording && typeof canvas.append === 'function') {
        const key = [viewport.x,viewport.y,viewport.w,viewport.h,canvas.textScale].join(':');
        if (!recording || recording.key !== key) {
            const commands = new Recorder(canvas.w, canvas.h, { textScale: canvas.textScale });
            face.paint(commands, viewport);
            recording = { key, commands };
        }
        // Submit native commands, including glyph atlases. No pixel texture is needed.
        canvas.append(recording.commands);
    } else if (canvas.d && viewport.x === 0 && viewport.y === 0 &&
        viewport.w === canvas.w && viewport.h === canvas.h) {
        if (!widgetFace || widgetFace.w !== canvas.w || widgetFace.h !== canvas.h) {
            widgetFace = new Canvas(canvas.w, canvas.h);
            widgetFace.clear([0, 0, 0, 0]);
            face.paint(widgetFace, viewport);
        }
        canvas.d.set(widgetFace.d);
    } else {
        face.paint(canvas, viewport);
    }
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

function draw(canvas, data, viewport, sweep) {
    drawFace(canvas, viewport);
    const g = face.geometry(viewport);
    const scale = g.scale;
    const { ORIGINS, SCALES, GEAR, polar, angleAt } = face;
    const line = (p, q, col, width) => canvas.line(p[0], p[1], q[0], q[1], width * scale, col);
    const circle = (p, radius, col) => canvas.circle(p[0], p[1], radius * scale, col);
    const text = (str, p, size, col, font) =>
        canvas.text(str, p[0], p[1], size * scale, col, { align: 'center', font, literal: true });

    function needle(origin, value, dialScale, length, width, hub) {
        if (!number(value)) return;
        const theta = angleAt(value, dialScale);
        const at = g.gauge(origin);
        const tip = polar(0, 0, length, theta);
        const tail = polar(0, 0, -hub * 1.4, theta);
        const inner = polar(0, 0, hub * 1.1, theta);
        const lightTip = polar(0, 0, length - 4, theta);
        const left = polar(inner[0], inner[1], width / 2, theta - 90);
        const right = polar(inner[0], inner[1], width / 2, theta + 90);
        canvas.fill([tail, left, tip, right].map(p => at(...p)), colour.needle);
        line(at(...inner), at(...lightTip), colour.needleHi, width * 0.28);
        circle(at(0,0), hub + 1.2, '#080808');
        circle(at(0,0), hub - 0.8, '#484949');
        circle(at(0,0.7), hub - 2.4, colour.hub);
    }
    const roadSpeed = number(sweep) ? sweep * 320 : data.speed;
    const engineSpeed = number(sweep) ? sweep * 8000 : data.rpm;
    needle(ORIGINS.speed, roadSpeed, SCALES.speed, 218, 7.3, 15);
    needle(ORIGINS.tach, engineSpeed, SCALES.tach, 219, 7.3, 15);
    needle(ORIGINS.fuel, data.fuel, SCALES.fuel, 94, 5.5, 10);
    needle(ORIGINS.coolant, data.coolant, SCALES.coolant, 94, 5.5, 10);
    if (number(data.economy)) {
        const theta = angleAt(data.economy, SCALES.economy);
        const at = g.gauge(ORIGINS.tach);
        line(at(...polar(0,0,165,theta)),at(...polar(0,0,218,theta)),colour.needle,3.3);
    }

    const odo = number(data.odometer) ? String(Math.floor(data.odometer)).padStart(6,'0').slice(-6) : '------';
    const trip = number(data.tripKm) ? String(Math.floor(data.tripKm * 10) % 10000).padStart(4,'0') : '----';
    const speedDial = g.gauge(ORIGINS.speed);
    for (let i=0;i<odo.length;i++) text(odo[i],speedDial(-62.5+i*25,-51),27,colour.white,'num');
    for (let i=0;i<trip.length;i++) text(trip[i],speedDial(-37.5+i*25,88),27,i===3?'#1f1f1d':colour.white,'num');
    text(data.gear || '-',g.point([GEAR[0],GEAR[1]+9]),28,colour.amber,'bold');
    if (data.highBeam) face.drawBeam(canvas,g,'#8bccff');
}

function makeWidgetCanvas(id8) {
    return id8 ? new Canvas(960,404) : new Canvas(720,270);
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
