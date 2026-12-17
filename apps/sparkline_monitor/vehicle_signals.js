'use strict';

// The same optional vehicle getters used by the iDrive 8 Car Data reference.
// Subscribe first. Poll a silent getter only while SparkLine is in use.
class VehicleGetters {
    constructor(ctx, clock) {
        this.api = ctx.signals;
        this.log = ctx.log;
        this.clock = clock;
        this.pending = 0;
        this.reads = [];
    }

    async watch(iface, handlers, periods) {
        const seen = {};
        const wrapped = {};
        for (const field of Object.keys(handlers)) {
            wrapped[field] = (value) => {
                seen[field] = this.clock();
                handlers[field](value);
            };
        }
        try {
            const group = await this.api.watch(iface, '1', wrapped, this.log);
            if (!group || !group.proxy || typeof group.proxy.getValue !== 'function') return;
            const fields = this.api.loadConfig(iface).fields || {};
            for (const field of Object.keys(periods || {})) {
                if (!fields[field] || !fields[field].getter) continue;
                this.reads.push({
                    group, field, period: periods[field], seen, receive: wrapped[field],
                    due: this.clock(), waiting: false
                });
            }
        } catch (err) {
            if (this.log && this.log.info) this.log.info('Optional vehicle source ' + iface + ': ' + err.message);
        }
    }

    tick(active) {
        if (!active || this.pending >= 3) return;
        const now = this.clock();
        const due = this.reads.filter(r => !r.waiting && r.group.available && r.due <= now &&
            (r.seen[r.field] === undefined || now - r.seen[r.field] >= r.period))
            .sort((a, b) => a.due - b.due);
        for (const read of due.slice(0, 3 - this.pending)) {
            this.pending++;
            read.waiting = true;
            const started = this.clock();
            const finished = () => { read.waiting = false; this.pending--; };
            Promise.resolve().then(() => read.group.proxy.getValue(read.field, 800)).then(value => {
                // A newer notification wins over a getter launched before it.
                if (read.seen[read.field] === undefined || read.seen[read.field] <= started) read.receive(value);
                read.due = this.clock() + read.period;
            }, () => {
                read.due = this.clock() + Math.max(read.period, 1200);
            }).then(finished, finished);
        }
    }
}

// The selector and the engaged gear use different enums.
function gearboxSample(value) {
    const rawGear = value && value.statusActualGearDrive;
    const rawStage = value && value.statusActualStageDrive;
    const stage = ({ P: 1, R: 2, N: 3, D: 4 })[rawStage] ||
        (Number.isInteger(rawStage) && rawStage >= 1 && rawStage <= 4 ? rawStage : null);
    const namedGear = /^G(10|[1-9])$/.exec(String(rawGear));
    const gear = namedGear ? Number(namedGear[1]) : rawGear === 'R' || rawGear === 1 ? -1 :
        Number.isInteger(rawGear) && rawGear >= 3 && rawGear <= 12 ? rawGear - 2 : null;
    return { stage, gear };
}

function selectedGear(value) {
    const raw = value && value.statusGearSelectionDrive;
    const namedGear = /^_([1-9])$/.exec(String(raw));
    const code = namedGear ? Number(namedGear[1]) + 4 : ({ N: 1, R: 2, P: 3 })[raw] || raw;
    if (code === 1) return { stage: 3, gear: null };
    if (code === 2) return { stage: 2, gear: -1 };
    if (code === 3) return { stage: 1, gear: null };
    if (Number.isInteger(code) && code >= 5 && code <= 13) return { stage: 4, gear: code - 4 };
    return { stage: null, gear: null };
}

module.exports = { VehicleGetters, gearboxSample, selectedGear };
