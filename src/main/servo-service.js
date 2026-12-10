// @ts-check
'use strict';
/**
 * Owns the bus, the ServoClient, status polling and motion playback for the window.
 * The renderer reaches it only through the whitelisted method names in METHODS.
 */
const { SerialBus, BusError } = require('../core/serial-bus');
const { SimBus } = require('../core/sim-bus');
const { ServoClient, sleep } = require('../core/servo-client');
const { MotionPlayer, builtinMotion, validateMotion, BUILTIN_EMOJI } = require('../core/motion');
const { MODELS, SAFE_ANGLE, getSpec } = require('../core/models');
const { BAUD_CODES, MAX_ID } = require('../core/protocol');

const POLL_INTERVAL_MS = 100;

const METHODS = [
  'info', 'listPorts', 'connect', 'disconnect', 'scan', 'stopScan', 'addServo',
  'move', 'moveMany', 'spin', 'stop', 'center', 'color', 'torque', 'fix', 'handTurn',
  'reboot', 'changeId', 'factoryReset', 'setBaud', 'readGains', 'writeGains',
  'readRegisters', 'writeRegisters', 'capturePose', 'builtinMotion', 'playMotion', 'stopMotion',
];

class ServoService {
  /** @param {(event: string, payload: unknown) => void} emit */
  constructor(emit) {
    this.emit = emit;
    /** @type {any} */
    this.bus = null;
    /** @type {ServoClient | null} */
    this.client = null;
    this.pollPaused = 0;
    this.scanStop = false;
    this.player = new MotionPlayer();
    this.player.on('frame', (index) => this.emit('motion-frame', index));
    this.player.on('done', () => this.emit('motion-end', 'done'));
    this.player.on('stopped', () => this.emit('motion-end', 'stopped'));
  }

  requireClient() {
    if (!this.client) throw new BusError('not_connected', 'not connected');
    return this.client;
  }

  /** Pauses status polling while `job` runs (scan, ID change...) so it gets the wire to itself. */
  async exclusive(job) {
    this.pollPaused += 1;
    try { return await job(); } finally { this.pollPaused -= 1; }
  }

  info() {
    return {
      models: Object.keys(MODELS), bauds: Object.keys(BAUD_CODES).map(Number), safeAngle: SAFE_ANGLE,
      maxId: MAX_ID, builtins: BUILTIN_EMOJI, platform: process.platform,
      connected: Boolean(this.client), kind: this.bus?.kind ?? null, label: this.bus?.label ?? null,
    };
  }

  listPorts() { return SerialBus.list(); }

  /** @param {{ kind: 'sim' | 'serial', path?: string, baud?: number }} options */
  async connect({ kind, path, baud = 115200 }) {
    await this.disconnect();
    const bus = kind === 'sim' ? new SimBus() : new SerialBus(String(path), Number(baud));
    await bus.open();
    if (bus instanceof SerialBus) {
      bus.on('closed', () => this.handleLost('unplugged'));
      bus.on('error', () => this.handleLost('io_error'));
    }
    this.bus = bus;
    this.client = new ServoClient(bus);
    this.pollLoop(bus);
    return this.info();
  }

  async handleLost(reason) {
    if (!this.client) return;
    await this.disconnect();
    this.emit('disconnected', reason);
  }

  async disconnect() {
    this.player.stop();
    const bus = this.bus;
    this.bus = null;
    this.client = null;
    if (bus) await bus.close().catch(() => undefined);
  }

  async pollLoop(bus) {
    while (this.bus === bus) {
      const client = this.client;
      if (client && !this.pollPaused && client.ids().length) {
        try {
          const states = [];
          for (const id of client.ids()) states.push(await client.readState(id));
          if (this.bus === bus) this.emit('states', states);
        } catch { /* a failed read shows up as offline in the next round */ }
      }
      await sleep(POLL_INTERVAL_MS);
    }
  }

  /** @param {{ quick?: boolean }} [options] quick = the IDs servos usually have */
  scan({ quick = false } = {}) {
    const client = this.requireClient();
    this.scanStop = false;
    const ids = quick ? [...Array.from({ length: 21 }, (_, i) => i), 219, 253] : undefined;
    return this.exclusive(() => client.scan({
      ids, first: 0, last: MAX_ID,
      shouldStop: () => this.scanStop,
      onProgress: (id, found, done, total) => this.emit('scan-progress', { id, done, total, found: [...found] }),
    }));
  }

  stopScan() { this.scanStop = true; }

  async addServo(id, model) {
    const client = this.requireClient();
    return this.exclusive(async () => {
      if (!(await client.ping(id, 60))) throw new BusError('no_answer', `servo ${id} did not answer`);
      return client.add(id, model || null);
    });
  }

  // ─── play ────────────────────────────────────────────────────
  move(id, angle, ms) { return this.requireClient().move(id, angle, ms); }
  moveMany(targets, ms) { return this.requireClient().moveMany(targets, ms); }
  spin(id, speed) { return this.requireClient().spin(id, speed); }
  color(id, name) { return this.requireClient().color(id, name); }
  torque(id, strong) { return this.requireClient().torque(id, strong); }
  fix(id) { return this.requireClient().fix(id); }
  center(ms) { this.player.stop(); return this.requireClient().center(ms); }
  stop() { this.player.stop(); return this.requireClient().stop(null); }

  handTurn(id, angle) {
    const client = this.requireClient();
    if (!(this.bus instanceof SimBus)) return;
    const spec = getSpec(client.modelOf(id));
    this.bus.handTurn(id, Math.round(angle / spec.degPerCount) + spec.center);
  }

  async capturePose() {
    const client = this.requireClient();
    /** @type {Record<string, number>} */
    const angles = {};
    for (const id of client.ids()) {
      const angle = await client.readAngle(id);
      if (angle !== null) angles[String(id)] = angle;
    }
    return angles;
  }

  // ─── care & setup ────────────────────────────────────────────
  reboot(id) { return this.exclusive(() => this.requireClient().reboot(id)); }
  changeId(oldId, newId) { return this.exclusive(() => this.requireClient().changeId(oldId, newId)); }
  factoryReset(id) { return this.exclusive(() => this.requireClient().factoryReset(id)); }
  readGains(id, memory) { return this.exclusive(() => this.requireClient().readGains(id, memory)); }
  writeGains(id, memory, gains) { return this.exclusive(() => this.requireClient().writeGains(id, memory, gains)); }
  readRegisters(memory, id, addr, len) { return this.exclusive(() => this.requireClient().readRegisters(memory, id, addr, len)); }
  writeRegisters(memory, id, addr, values) { return this.exclusive(() => this.requireClient().writeRegisters(memory, id, addr, values)); }

  async setBaud(id, baud) {
    await this.exclusive(() => this.requireClient().setBaud(id, Number(baud)));
    this.requireClient().forget(id);
  }

  // ─── motions ─────────────────────────────────────────────────
  builtinMotion(name) { return builtinMotion(name, this.requireClient().ids()); }

  playMotion(motion, options = {}) {
    const client = this.requireClient();
    const safe = validateMotion(motion);
    this.player.play(client, safe, options).catch(() => this.emit('motion-end', 'error'));
    return safe.frames.length;
  }

  stopMotion() { this.player.stop(); }
}

module.exports = { ServoService, METHODS };
