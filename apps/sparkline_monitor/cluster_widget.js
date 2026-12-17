'use strict';

const { ClusterRender } = require('./cluster_render_client');
const e30 = require('./e30');

function location(backend, targets, size = 'wide') {
    const name = backend === 'id8' ? 'widget' : backend === 'id7' ? 'map' : '';
    if (!name) return null;
    const match = new RegExp('(?:^|,)\\s*' + name + ':(\\d+)x(\\d+)(?:,|$)').exec(targets || '');
    if (!match) return null;
    const width = Number(match[1]), height = Number(match[2]);
    if (width < 400 || height < 180 || width > 4500 || height > 2000) return null;
    if (backend === 'id8') {
        // The public renderer documents 1140 × 480 at (550, 220) on its
        // 2240 × 896 canvas. Compact fits the narrower BMW masks.
        const scale = Math.min(width / 2240, height / 896);
        const compact = size === 'compact';
        const w = Math.floor((compact ? 600 : 1140) * scale);
        const h = Math.round(w * 480 / 1140);
        const offset = compact ? 0 : 12 * scale;
        return { name, x: Math.round((width - w) / 2), y: Math.round((height - h) / 2 + offset), w, h };
    }
    const w = Math.floor(Math.min(width * 0.82, height * 1.8));
    const h = Math.round(w * 3 / 8);
    return { name, x: Math.round((width - w) / 2), y: Math.round((height - h) / 2), w, h };
}

// Cluster renderer accepts up to sixteen dirty rectangles per image. A few
// horizontal bands send moved needles and digits without resending the face.
function changes(before, after, width, height) {
    const a = new Uint32Array(before.buffer, before.byteOffset, width * height);
    const b = new Uint32Array(after.buffer, after.byteOffset, width * height);
    const rectangles = [];
    for (let top = 0; top < height; top += 30) {
        let left = width, right = -1, first = -1, last = -1;
        for (let y = top; y < Math.min(top + 30, height); y++) {
            const row = y * width;
            for (let x = 0; x < width; x++) {
                if (a[row + x] === b[row + x]) continue;
                left = Math.min(left, x);
                right = Math.max(right, x);
                if (first === -1) first = y;
                last = y;
            }
        }
        if (first !== -1) rectangles.push({ x: left, y: first, w: right - left + 1, h: last - first + 1 });
    }
    if (!rectangles.length) return null;
    const size = rectangles.reduce((n, rect) => n + 4 * rect.w * rect.h, 0);
    const bytes = Buffer.allocUnsafe(size);
    let offset = 0;
    for (const rect of rectangles) {
        for (let y = rect.y; y < rect.y + rect.h; y++) {
            const start = (y * width + rect.x) * 4;
            offset += after.copy(bytes, offset, start, start + rect.w * 4);
        }
    }
    return { rectangles, bytes };
}

class ClusterWidget {
    constructor(appId, createClient, log) {
        this.create = createClient || (() => new ClusterRender(appId));
        this.log = log;
        this.client = null;
        this.ref = 0;
        this.area = null;
        this.previous = null;
        this.shown = false;
        this.size = 'wide';
        this.message = 'Driver display off';
    }

    get enabled() { return !!this.client; }

    setSize(value) {
        const size = value === 'compact' ? 'compact' : 'wide';
        if (size === this.size) return;
        this.size = size;
        const client = this.client;
        if (!client || !client.ready || client.backend !== 'id8') return;
        this.area = location(client.backend, client.targets, size);
        if (this.ref && this.area) {
            const { x, y, w, h } = this.area;
            client.set(this.ref, { x, y, w, h });
        }
    }

    status(message, detail) {
        if (detail && this.log && this.message !== message) this.log.warn('E30 widget: ' + detail);
        this.message = message;
    }

    start() {
        if (this.client) return;
        const client = this.client = this.create();
        this.status('Connecting to Cluster renderer');
        client.on('ready', () => {
            if (client !== this.client) return;
            this.area = location(client.backend, client.targets, this.size);
            this.status(this.area ? 'Waiting for road speed and RPM' : 'Cluster renderer has no supported widget',
                !this.area && 'Renderer targets for ' + client.backend + ': ' + client.targets);
        });
        client.on('disconnected', () => {
            if (client !== this.client) return;
            if (this.ref) client.drop(this.ref);
            this.ref = 0;
            this.area = null;
            this.previous = null;
            this.shown = false;
            this.status('Reconnecting to Cluster renderer');
        });
        client.on('transport-error', err => {
            if (client !== this.client) return;
            const code = err.code;
            const message = code === 'ENOENT' || code === 'ECONNREFUSED'
                ? 'Cluster renderer offline · check MGU Store'
                : code === 'EACCES' || code === 'EPERM'
                    ? 'Cluster renderer access refused · check MGU Store'
                    : code === 'ETIMEDOUT'
                        ? 'Cluster renderer timed out · retrying'
                        : 'Cluster renderer disconnected · retrying';
            this.status(message, err.message);
        });
        client.on('layer', (ref, state, reason) => {
            if (client !== this.client || ref !== this.ref || !this.shown) return;
            if (state === 'shown') this.status('Driver display active');
            if (state === 'waiting' || state === 'parked') this.status(this.selectMessage());
            if (state === 'error') this.fail('Cluster renderer rejected the widget', reason);
            if (state === 'stalled' || state === 'suspended') this.status('Driver display paused by renderer', reason);
        });
        client.on('target', (name, state, holder, reason) => {
            if (client !== this.client || !this.area || name !== this.area.name || !this.shown) return;
            if (state === 'parked') this.status(this.selectMessage());
            if (state === 'unavailable') this.status('Driver display unavailable · waiting for cluster', reason);
        });
        client.on('quarantine', (reason) => {
            if (reason && client === this.client) this.fail('Driver display paused until the next ignition cycle', reason);
        });
        client.on('refused', (op, ref, reason) => {
            if (client !== this.client) return;
            const notSupported = /not supported/i.test(reason || '');
            this.fail(notSupported ? 'Cluster renderer unavailable on this head unit'
                : op === 'hello' ? 'Cluster renderer handshake refused'
                    : 'Cluster renderer rejected the widget', reason);
        });
        client.connect();
    }

    fail(message, detail) {
        this.stop();
        this.status(message, detail);
    }

    selectMessage() {
        return this.area && this.area.name === 'map'
            ? 'Select Map view on the cluster'
            : 'Select Cluster renderer on the driver display';
    }

    stop() {
        const client = this.client;
        this.client = null;
        if (client) client.close();
        this.area = null;
        this.ref = 0;
        this.previous = null;
        this.shown = false;
        this.message = 'Driver display off';
    }

    tick(data) {
        if (!this.client || !this.client.ready || !this.area) return;
        if (!data.available) {
            if (this.shown) this.client.set(this.ref, { visible: false });
            this.shown = false;
            this.message = 'Waiting for road speed and RPM';
            return;
        }
        if (!this.canvas) this.canvas = e30.makeWidgetCanvas(this.area.name === 'widget');
        const { w, h } = this.canvas;
        if (!this.ref) {
            const { name, x, y, w: displayW, h: displayH } = this.area;
            this.ref = this.client.image({
                target: name, klass: 'content', x, y, w: displayW, h: displayH, iw: w, ih: h,
                visible: false, exclusive: false, contend: false
            });
            if (!this.ref) { this.message = 'Cluster renderer rejected the layout'; return; }
        }
        e30.draw(this.canvas, data, { x: 0, y: 0, w, h }, null);
        const pixels = Buffer.from(this.canvas.d.buffer, this.canvas.d.byteOffset, this.canvas.d.byteLength);
        if (!this.previous) {
            if (!this.client.pixels(this.ref, null, pixels)) return;
            this.previous = Buffer.from(pixels);
        } else {
            const update = changes(this.previous, pixels, w, h);
            if (update) {
                if (!this.client.pixels(this.ref, update.rectangles, update.bytes)) return;
                pixels.copy(this.previous);
            }
        }
        if (!this.shown) {
            this.shown = true;
            this.message = this.selectMessage();
            this.client.set(this.ref, { visible: true });
        }
    }
}

module.exports = { ClusterWidget, location, changes };
