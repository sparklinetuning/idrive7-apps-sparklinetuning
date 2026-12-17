'use strict';

const { BMW, jobs, decode, payload, range } = require('./dme_channels');
const { VehicleGetters, gearboxSample, selectedGear } = require('./vehicle_signals');
const TASU = 'com.harman.infotainment.systemfunctions.tasu.tasu.InternalTasu';
function missingDiagnosticLink() {
    try {
        const missing = require('./kit/missing-interfaces.json');
        return Object.keys(missing).some(key => key === TASU || key.indexOf(TASU + ':') === 0);
    } catch (_) {
        return false;
    }
}
const MASTER = 0x12;
const SLAVE = 0x13;
const TWIN_INDEXES = new Set(['0F1A10', '0F1A20', '0F242C', '0F242E', '0F2460', '0F26B8', '0F26BC', '0F2E00']);
const GAP_MS = 100;
const TIMEOUT_MS = 1000;
const SILENCE_LIMIT = 5;
const SILENCE_RETRY_MS = 8000;
const RESCAN_MS = 30000;
const BOOST_PAIR_MS = 1500;
const MAX_BATCH = 8;
const WIDGET_FIELDS = new Set(['speedKph', 'rpm', 'fuelLitres', 'fuelFlowLph', 'coolantC']);
const hex = n => n.toString(16).toUpperCase().padStart(2, '0');
const numeric = n => typeof n === 'number' && isFinite(n);
const negative = (reply, sid) => reply && reply.length >= 3 && reply[0] === 0x7f && reply[1] === sid;
const jobCandidate = job => job.candidates[job.cursor];

function requestLabel(ecu, candidate) {
    return hex(ecu) + ':' + hex(candidate.sid) + ' ' + candidate.data.map(hex).join('');
}

class Bridge {
    constructor(ctx, opts = {}) {
        this.ctx = ctx;
        this.log = ctx.log || { info() {}, warn() {}, error() {} };
        this.clock = opts.clock || Date.now;
        this.factory = opts.factory || (() => {
            const { ReadOnlyDiag } = require('./kit/readonly-diag');
            return new ReadOnlyDiag(ctx.signals, this.log, { gapMs: GAP_MS, silentAfter: SILENCE_LIMIT });
        });
        this.split = opts.split || ((reply, lengths) => require('./kit/sgbd').split(reply, lengths));
        this.getters = new VehicleGetters(ctx, this.clock);
        this.noTasu = missingDiagnosticLink();
        this.tasks = jobs.map(job => Object.assign({}, job));
        this.signals = {};
        this.link = null;
        this.enabled = false;
        this.busy = false;
        this.epoch = 0;
        this.lastFrame = null;
        this.cylinders = 6;
        this.pressUnit = null;
        this.resetReads();
    }

    resetReads() {
        this.values = {};
        this.misses = {};
        this.retryAt = {};
        this.batchAt = {};
        this.next = 0;
        this.identDue = 0;
        this.dmeIndex = null;
        this.twin = false;
        this.seenMaster = false;
        this.lastMasterData = null;
        this.lastProbe = '';
        this.lastState = this.enabled ? 'WAITING FOR DME' : 'DIAGNOSTICS OFF';
        this.tasks.forEach(job => Object.assign(job, { due: 0, cursor: 0, confirmed: false, misses: 0, singleUntil: 0 }));
    }

    async watch() {
        const watch = (iface, handlers, periods) => this.getters.watch(iface, handlers, periods);
        const raw = (n, max) => Number.isInteger(n) && n >= 0 && n < max;
        const put = (key, value, ttl, source) => {
            this.signals[key] = { value, at: this.clock(), ttl, source };
        };
        const gearbox = (value, parser, prefix) => {
            const result = parser(value);
            put(prefix + 'Stage', result.stage, 15000, 'Gearbox selector');
            put(prefix + 'Gear', result.gear, 5000, 'Gearbox engaged gear');
        };
        return Promise.all([
            watch('de.bmw.infotainment.vehicle.CDS', {
                statusEngineSpeed2: v => {
                    const n = v && v.actualValueRPMEngineCrankshaft;
                    put('rpm', raw(n, 40000) ? n / 4 : null, 2000, 'CDS RPM');
                },
                statusEngineTemperature: v => {
                    const a = v && v.temperatureEngineDrive, b = v && v.temperatureEngineOilDrive;
                    put('coolantC', raw(a, 255) ? range(a - 48, -40, 160) : null, 60000, 'CDS coolant');
                    put('oilC', raw(b, 255) ? range(b - 48, -40, 170) : null, 60000, 'CDS oil');
                }
            }, { statusEngineSpeed2: 130, statusEngineTemperature: 1700 }),
            watch('de.bmw.infotainment.vehicle.Vehicle2', {
                statusCarSpeed2: v => {
                    const value = v && v.speedVehicleCentreOfGravity;
                    put('speedKph', raw(value, 65535) ? range(value / 64, 0, 420) : null, 2000, 'Vehicle2 road speed');
                },
                statusLightStatus: v => {
                    const state = v && v.statusMainBeam_headlightFlasher;
                    const enabled = state === true || state === 1 || state === 'EIN';
                    const disabled = state === false || state === 0 || state === 'AUS';
                    put('highBeam', enabled ? 1 : disabled ? 0 : null, 2500, 'Vehicle2 main beam');
                }
            }, { statusCarSpeed2: 140, statusLightStatus: 600 }),
            watch('de.bmw.infotainment.KombiIF', {
                statusRangeTankStatus: v => {
                    const tank = v && v.fluidLevelFuelTank;
                    const mileage = v && v.mileageKilometre;
                    put('fuelLitres', range(tank, 0, 120), 45000, 'Kombi fuel tank');
                    put('odometerKm', raw(mileage, 16777215) ? mileage : null, 45000, 'Kombi odometer');
                }
            }, { statusRangeTankStatus: 7000 }),
            watch('de.bmw.infrastructure.VehicleInformation', {
                statusGearboxDrive: v => gearbox(v, gearboxSample, 'reported'),
                DataPowerTrain2: v => gearbox(v, selectedGear, 'selected')
            }),
            watch('de.bmw.infotainment.displaydata.DisplayDataServer2', {
                functionalLibraryData: v => {
                    const n = v && v.gear;
                    put('displayGear', Number.isInteger(n) && n >= 20 && n <= 27 ? n - 19 : null, 2500, 'DisplayData forward gear');
                }
            }, { functionalLibraryData: 250 }),
            watch('de.bmw.infotainment.vehicle.Vehicle', {
                statusNewCurrentUnitsStatusExt: v => {
                    const unit = ({ 1: 'BAR', 2: 'KPA', 3: 'PSI', BAR: 'BAR', KPA: 'KPA', PSI: 'PSI' })[v && v.unitOfMeasurementAirPressure] || null;
                    if (unit !== this.pressUnit) {
                        this.pressUnit = unit;
                        delete this.signals.boostFesBar;
                    }
                }
            }, { statusNewCurrentUnitsStatusExt: 9000 }),
            watch('de.bmw.infotainment.drivingexcitement.FES', {
                statusSwitchDriveDynamicSport2: v => {
                    const n = v && v.displayBoostPressure;
                    const factor = this.pressUnit === 'PSI' ? 0.1 / 14.5038 : 0.01;
                    put('boostFesBar', raw(n, 255) && this.pressUnit ? range(n * factor, 0, 4) : null, 3500, 'FES sport display (approx)');
                },
                statusActualValueTorque2: v => {
                    const n = v && v.actualValueTorqueCrankshaft;
                    put('torqueNm', raw(n, 4095) ? Math.max(0, n * 0.5 - 1023.5) : null, 10000, 'FES torque');
                }
            }, { statusActualValueTorque2: 350, statusSwitchDriveDynamicSport2: 500 }),
            watch('de.bmw.infrastructure.EnvironmentalInformation', {
                ExteriorTemperature: v => {
                    const n = v && v.temperatureExterior;
                    put('ambientC', raw(n, 255) ? range(n * 0.5 - 40, -40, 85) : null, 60000, 'ExteriorTemperature');
                }
            }, { ExteriorTemperature: 9000 })
        ]);
    }

    pollVehicle(active) {
        this.getters.tick(active);
    }

    setEnabled(on) {
        if (this.enabled === on) return;
        this.enabled = on;
        this.epoch++;
        this.resetReads();
        if (this.link) {
            this.link.cancel();
            if (on) this.link.wake();
        }
    }

    active(epoch) {
        return this.enabled && epoch === this.epoch && this.clock() - this.lastFrame <= 4000;
    }

    setCylinderLayout(cylinders) {
        const count = [4, 6, 8].includes(cylinders) ? cylinders : 6;
        if (count === this.cylinders) return;
        this.cylinders = count;
        for (const job of this.tasks) {
            if (!job.cylinder) continue;
            delete this.values[job.field];
            job.due = 0;
        }
    }

    eligible(job, now) {
        if (this.widgetOnly && !WIDGET_FIELDS.has(job.field)) return false;
        if (job.broadcast && this.fresh(this.signals[job.field], now)) return false;
        const ecu = job.slave ? SLAVE : MASTER;
        if ((this.retryAt[ecu] || 0) > now) return false;
        if (job.slave) return this.twin && this.cylinders === 8;
        return !job.cylinder || job.cylinder <= (this.twin || this.cylinders === 8 ? 4 : this.cylinders);
    }

    async identify(epoch) {
        this.identDue = this.clock() + RESCAN_MS;
        const reply = await this.link.physical(MASTER, 0x22, [0xf1, 0x50], TIMEOUT_MS,
            bytes => negative(bytes, 0x22) || payload(bytes, 0xf150, 0x22) !== null);
        if (!this.active(epoch)) return;
        const data = payload(reply, 0xf150, 0x22);
        if (data && data.length >= 3) {
            this.dmeIndex = data.slice(0, 3).map(hex).join('');
            this.twin = TWIN_INDEXES.has(this.dmeIndex);
            if (this.twin && this.cylinders !== 8) {
                delete this.values.ignition5;
                delete this.values.ignition6;
            }
        }
        // The optional identity query shouldn't stop measurements from an otherwise responsive ECU.
        if (!reply) this.link.wake(MASTER);
    }

    async tick(on, cylinders, widgetOnly = false) {
        this.widgetOnly = widgetOnly;
        const now = this.clock();
        if (this.lastFrame !== null && now - this.lastFrame > 4000) this.setEnabled(false);
        this.lastFrame = now;
        this.setEnabled(!!on);
        this.setCylinderLayout(cylinders);
        if (!this.enabled || this.busy || now < this.next) return;
        if (this.noTasu) {
            this.lastState = 'DME LINK UNAVAILABLE';
            return;
        }

        this.busy = true;
        const epoch = this.epoch;
        try {
            if (!this.link) {
                const link = this.factory();
                await link.init();
                if (link.ready && !link.error) this.link = link;
                if (!this.active(epoch)) return;
                if (link.error) throw new Error(link.error);
                if (!link.ready) {
                    this.lastState = 'DME LINK UNAVAILABLE';
                    this.next = this.clock() + 3000;
                    return;
                }
            }
            if (!this.link.available) {
                this.lastState = 'WAITING FOR DME LINK';
                this.next = this.clock() + 1500;
                return;
            }

            const at = this.clock();
            for (const ecu of [MASTER, SLAVE]) {
                if (this.retryAt[ecu] && at >= this.retryAt[ecu]) {
                    this.link.wake(ecu);
                    this.misses[ecu] = 0;
                    delete this.retryAt[ecu];
                }
            }
            if (!this.widgetOnly && !this.dmeIndex && this.seenMaster && !this.retryAt[MASTER] && at >= this.identDue) {
                await this.identify(epoch);
                if (this.active(epoch)) this.next = this.clock() + GAP_MS;
                return;
            }

            const eligible = this.tasks.filter(job => this.eligible(job, at));
            const due = eligible.filter(job => job.due <= at).sort((a, b) => a.due - b.due);
            const priority = this.seenMaster
                ? due.findIndex(job => job.fast && job.confirmed && at - job.due >= 250)
                : due.findIndex(job => job.field === 'baroKpa');
            if (priority > 0) due.unshift(due.splice(priority, 1)[0]);
            if (due.length) await this.poll(eligible, due, at, epoch);
        } catch (error) {
            if (this.active(epoch)) {
                const message = String(error.message || error);
                this.lastState = 'DME LINK RETRYING';
                this.lastProbe = 'LINK ERROR';
                this.next = this.clock() + 1500;
                if (message !== this.lastError) this.log.warn('SparkLine DME: ' + message);
                this.lastError = message;
            }
        } finally {
            this.busy = false;
        }
    }

    async poll(eligible, due, now, epoch) {
        const first = due[0], ecu = first.slave ? SLAVE : MASTER;
        const candidate = jobCandidate(first);
        const batchable = job => job.confirmed && job.slave === first.slave && now >= job.singleUntil && BMW[jobCandidate(job).id];
        let batch = [];
        if (typeof this.link.readMany === 'function' && now >= (this.batchAt[ecu] || 0) && batchable(first)) {
            const peers = eligible.filter(job => job !== first && batchable(job) && (job.due <= now || (first.fast && job.fast)));
            peers.sort((a, b) => Number(!!b.fast) - Number(!!a.fast) || a.due - b.due);
            batch = [first].concat(peers.slice(0, MAX_BATCH - 1));
        }
        // SAE 70/6D answer both fields. Share that reply when both jobs use the same candidate.
        const sameRead = job => job.slave === first.slave && jobCandidate(job).id === candidate.id && jobCandidate(job).sid === candidate.sid;
        const targets = batch.length > 1 ? batch : eligible.filter(sameRead);
        const isBatch = batch.length > 1;
        const ids = isBatch ? targets.map(job => jobCandidate(job).id) : [];
        const command = isBatch ? hex(ecu) + ':22 ' + ids.map(hex).join('/') : requestLabel(ecu, candidate);
        let reply, transportError;
        try {
            reply = isBatch
                ? await this.link.readMany(ecu, ids, TIMEOUT_MS)
                : await this.link.physical(ecu, candidate.sid, candidate.data, TIMEOUT_MS,
                    bytes => negative(bytes, candidate.sid) || payload(bytes, candidate.id, candidate.sid) !== null);
        } catch (error) {
            transportError = String(error.message || error);
            reply = null;
        }
        if (!this.active(epoch) || reply === undefined) return;

        const at = this.clock();
        this.next = at + GAP_MS;
        const busy = transportError && /temporarily_not_accepted|busy/i.test(transportError);
        if (busy || (negative(reply, candidate.sid) && (reply[2] === 0x21 || reply[2] === 0x78))) {
            targets.forEach(job => { job.due = at + 1000; });
            this.next = at + 1000;
            this.lastState = 'DME BUSY';
            this.lastProbe = command + ' BUSY';
            return;
        }
        this.noteReply(ecu, candidate.sid, command, reply, at);
        if (transportError) {
            this.lastProbe = command + ' TRANSPORT ERROR';
            if (transportError !== this.lastError) this.log.warn('SparkLine DME: ' + transportError);
            this.lastError = transportError;
        }
        if (isBatch) {
            const lengths = {};
            ids.forEach(id => { lengths[id] = BMW[id].n; });
            const parts = this.split(reply, lengths);
            if (!parts) {
                this.batchAt[ecu] = at + RESCAN_MS;
                return;
            }
            for (const job of targets) {
                const kind = jobCandidate(job);
                if (parts[kind.id]) this.record(job, ecu, kind, parts[kind.id], at);
                else job.singleUntil = at + RESCAN_MS;
            }
        } else {
            for (const job of targets) this.record(job, ecu, candidate, reply, at);
        }
    }

    noteReply(ecu, sid, command, reply, at) {
        if (reply) {
            this.misses[ecu] = 0;
            this.lastProbe = command + (negative(reply, sid) ? ' NRC ' + hex(reply[2]) : ' OK');
            if (ecu === MASTER) {
                this.seenMaster = true;
                this.lastState = 'DME RESPONDING';
            }
            return;
        }
        this.lastProbe = command + ' NO REPLY';
        this.misses[ecu] = (this.misses[ecu] || 0) + 1;
        if (this.misses[ecu] >= SILENCE_LIMIT) {
            if (ecu === MASTER && this.lastMasterData !== null && at - this.lastMasterData < SILENCE_RETRY_MS) {
                // Silence on optional candidates can coexist with fresh measurements.
                this.link.wake(ecu);
                this.misses[ecu] = 0;
            } else {
                this.retryAt[ecu] = at + SILENCE_RETRY_MS;
            }
        }
        if (ecu === MASTER) this.lastState = this.retryAt[ecu] ? 'NO DME REPLY / RETRYING' : 'WAITING FOR DME REPLY';
    }

    record(job, ecu, candidate, reply, at) {
        const data = payload(reply, candidate.id, candidate.sid);
        const decoded = decode(candidate.id, data);
        const value = decoded && decoded[job.readField || job.field];
        if (numeric(value)) {
            this.values[job.field] = { value, at, ttl: job.ttl, source: requestLabel(ecu, candidate) };
            if (ecu === MASTER) {
                if (this.lastMasterData === null || at - this.lastMasterData >= SILENCE_RETRY_MS) {
                    // Retry candidates deferred while the DME was asleep, starting with the barometer.
                    for (const pending of this.tasks) {
                        if (!pending.confirmed && pending.due > at + 5000) pending.due = at + 500;
                    }
                }
                this.lastMasterData = at;
            }
            job.confirmed = true;
            job.misses = 0;
            job.due = at + job.period;
            return;
        }
        // An intermittent timeout on a working identifier gets a retry. An unproven silent
        // identifier advances to its next candidate, just as an unsupported identifier does.
        if (!reply && job.confirmed && ++job.misses < 2) {
            job.due = at + 500;
            return;
        }
        if (data) delete this.values[job.field];
        job.confirmed = false;
        job.misses = 0;
        job.cursor = (job.cursor + 1) % job.candidates.length;
        job.due = at + (job.cursor === 0 ? RESCAN_MS : 500);
    }

    fresh(entry, now) {
        return entry && entry.value !== null && now - entry.at <= entry.ttl;
    }

    get() {
        const now = this.clock(), out = {}, sources = {}, ageMs = {};
        const take = (key, entry) => {
            out[key] = entry.value;
            sources[key] = entry.source;
            ageMs[key] = now - entry.at;
        };
        for (const key of Object.keys(this.signals)) {
            if (this.fresh(this.signals[key], now)) take(key, this.signals[key]);
        }
        let dmeFields = 0;
        if (this.enabled) {
            for (const key of Object.keys(this.values)) {
                const entry = this.values[key];
                if (out[key] === undefined && this.fresh(entry, now)) {
                    take(key, entry);
                    dmeFields++;
                }
            }
        }

        // Use measured ambient pressure for gauge readings. It cancels out of actual minus target.
        const gauge = (absolute, key) => {
            if (!numeric(out[absolute]) || !numeric(out.baroKpa)) return;
            out[key] = (out[absolute] - out.baroKpa) / 100;
            sources[key] = sources[absolute] + ' + ' + sources.baroKpa;
            ageMs[key] = Math.max(ageMs[absolute], ageMs.baroKpa);
        };
        gauge('boostAbsKpa', 'boostActualBar');
        gauge('targetAbsKpa', 'boostTargetBar');
        if (numeric(out.boostAbsKpa) && numeric(out.targetAbsKpa) &&
            Math.abs(ageMs.boostAbsKpa - ageMs.targetAbsKpa) <= BOOST_PAIR_MS &&
            Math.max(ageMs.boostAbsKpa, ageMs.targetAbsKpa) <= BOOST_PAIR_MS) {
            out.boostDeltaBar = (out.boostAbsKpa - out.targetAbsKpa) / 100;
            sources.boostDeltaBar = sources.boostAbsKpa + ' - ' + sources.targetAbsKpa;
            ageMs.boostDeltaBar = Math.max(ageMs.boostAbsKpa, ageMs.targetAbsKpa);
        }
        if (!numeric(out.boostActualBar) && numeric(out.boostFesBar)) {
            out.boostActualBar = out.boostFesBar;
            sources.boostActualBar = sources.boostFesBar;
            ageMs.boostActualBar = ageMs.boostFesBar;
            out.boostApproximate = true;
        }
        if (numeric(out.torqueNm)) out.torqueNm = Math.max(0, out.torqueNm);
        out.ignitionAngles = Array.from({ length: this.cylinders }, (_, i) => {
            const angle = out['ignition' + (i + 1)];
            return numeric(angle) ? angle : null;
        });
        out.dmeIndex = this.dmeIndex;
        out.twinDme = this.twin;
        out.verifiedIat = numeric(out.iatC);
        out.verifiedAmbient = numeric(out.ambientC);
        out.verifiedCorrections = false;
        out.corrections = [];
        out.sources = sources;
        out.ageMs = ageMs;
        out.dmeFields = dmeFields;
        out.dmeLive = dmeFields > 0 && !!(this.link && this.link.available) &&
            this.lastMasterData !== null && now - this.lastMasterData < SILENCE_RETRY_MS;
        out.status = this.lastState;
        out.lastProbe = this.lastProbe;
        return out;
    }
}

module.exports = { Bridge, decode, payload, jobs, BMW };
