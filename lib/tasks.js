"use strict";
const crypto = require("node:crypto");
const access = require("./access");
const { small } = require("./validation");
const kinds = ["processes", "services"];
const intervals = (kind) => (kind === "processes" ? [3, 5, 10, 30] : [15, 30]);
const permission = (kind) => "can_view_" + kind;
const num = (v, max = Number.MAX_SAFE_INTEGER) =>
  v === null ||
  (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max);
const label = (v) =>
  typeof v === "string" && v.length <= 256 && !/[\x00-\x1f\x7f]/.test(v);
function normalize(data, kind, now) {
  if (
    !data ||
    !small(data, 768 * 1024) ||
    data.protocol !== 1 ||
    !Number.isSafeInteger(data.timestamp) ||
    Math.abs(now - data.timestamp) > 300000 ||
    !Array.isArray(data.rows) ||
    data.rows.length > 2048 ||
    typeof data.incomplete !== "boolean"
  )
    return null;
  const seen = new Set(),
    rows = [];
  for (const r of data.rows) {
    if (!r || !label(r.name)) return null;
    let row;
    if (kind === "processes") {
      if (
        !Number.isInteger(r.pid) ||
        r.pid < 0 ||
        r.pid > 0xffffffff ||
        seen.has(r.pid) ||
        !Number.isInteger(r.ppid) ||
        r.ppid < 0 ||
        r.ppid > 0xffffffff ||
        !Number.isInteger(r.threads) ||
        r.threads < 0 ||
        r.threads > 1000000 ||
        typeof r.accessible !== "boolean" ||
        !(
          r.created === null ||
          (typeof r.created === "string" &&
            /^[a-f0-9]{1,8}:[a-f0-9]{1,8}$/.test(r.created))
        ) ||
        ![
          "start",
          "uptime",
          "cpu",
          "workingSet",
          "privateBytes",
          "read",
          "write",
        ].every((key) =>
          num(r[key], key === "cpu" ? 100 : Number.MAX_SAFE_INTEGER),
        )
      )
        return null;
      seen.add(r.pid);
      row = {
        name: r.name,
        pid: r.pid,
        ppid: r.ppid,
        threads: r.threads,
        created: r.created,
        accessible: r.accessible,
      };
      for (const key of [
        "start",
        "uptime",
        "cpu",
        "workingSet",
        "privateBytes",
        "read",
        "write",
      ])
        row[key] = r[key];
    } else {
      if (
        seen.has(r.name) ||
        !label(r.displayName) ||
        !Number.isInteger(r.state) ||
        r.state < 1 ||
        r.state > 7 ||
        !num(r.pid, 0xffffffff) ||
        !(r.startType === null || [0, 1, 2, 3, 4].includes(r.startType)) ||
        !(r.delayed === null || typeof r.delayed === "boolean") ||
        !num(r.configTime)
      )
        return null;
      seen.add(r.name);
      row = {
        name: r.name,
        displayName: r.displayName,
        state: r.state,
        pid: r.pid,
        startType: r.startType,
        delayed: r.delayed,
        configTime: r.configTime,
      };
    }
    rows.push(row);
  }
  return { protocol: 1, timestamp: now, rows, incomplete: data.incomplete };
}
class Tasks {
  constructor(ph, send, options = {}) {
    this.ph = ph;
    this.send = send;
    this.now = options.now || Date.now;
    this.authorize =
      options.access ||
      ((ctx, gp, id, kind) => access(ph, ctx, gp, id, permission(kind)));
    this.nodes = new Map();
    this.sessions = new Map();
    this.rates = new WeakMap();
    this.closed = false;
    this.running = false;
  }
  key(id, kind) {
    return id + "|" + kind;
  }
  drop(ctx) {
    const sub = this.sessions.get(ctx);
    if (!sub) return;
    this.sessions.delete(ctx);
    ctx.ws.removeListener?.("close", sub.onClose);
    const state = this.nodes.get(this.key(sub.id, sub.kind));
    state?.subs.delete(ctx);
    if (state && !state.subs.size) {
      state.pending = null;
      state.expires = this.now() + 300000;
    }
  }
  async request(c, ctx, gp) {
    if (
      this.closed ||
      !small(c, 2048) ||
      ![
        "tasks-subscribe",
        "tasks-heartbeat",
        "tasks-unsubscribe",
        "tasks-refresh",
      ].includes(c.op) ||
      !kinds.includes(c.kind) ||
      c.routeToNode === true ||
      typeof c.nodeid !== "string" ||
      !/^node\/[^/]*\/[^/]+$/.test(c.nodeid) ||
      c.nodeid.length > 256 ||
      (c.op === "tasks-subscribe" && !intervals(c.kind).includes(c.interval)) ||
      (c.refreshConfig !== undefined && typeof c.refreshConfig !== "boolean")
    )
      return;
    let rate = this.rates.get(ctx);
    if (!rate || this.now() - rate.start >= 10000) {
      rate = { start: this.now(), count: 0, seq: 0 };
      this.rates.set(ctx, rate);
    }
    if (++rate.count > 30) return;
    const seq = ++rate.seq;
    const node = await this.authorize(ctx, gp, c.nodeid, c.kind);
    if (this.closed || this.rates.get(ctx) !== rate || seq !== rate.seq) return;
    if (!node) {
      this.drop(ctx);
      this.send(ctx, {
        op: "tasks-data",
        nodeid: c.nodeid,
        kind: c.kind,
        status: "denied",
      });
      return;
    }
    const prior = this.sessions.get(ctx);
    if (c.op === "tasks-unsubscribe") {
      if (prior?.id === c.nodeid && prior.kind === c.kind) this.drop(ctx);
      return;
    }
    if (c.op === "tasks-heartbeat" || c.op === "tasks-refresh") {
      if (prior?.id === c.nodeid && prior.kind === c.kind) {
        prior.expires = this.now() + 20000;
        const state = this.nodes.get(this.key(prior.id, prior.kind));
        if (c.op === "tasks-refresh" && this.now() - state.lastForce >= 2500) {
          state.lastForce = this.now();
          state.next = 0;
          state.refreshConfig ||= c.refreshConfig === true;
        }
      }
      return;
    }
    if (this.sessions.size >= 2048 && !prior) return;
    this.drop(ctx);
    this.prune();
    const key = this.key(c.nodeid, c.kind);
    let state = this.nodes.get(key);
    if (!state) {
      if (this.nodes.size >= 64) return;
      state = {
        id: c.nodeid,
        kind: c.kind,
        gp,
        subs: new Set(),
        next: 0,
        pending: null,
        data: null,
        status: "loading",
        expires: 0,
        lastForce: -Infinity,
      };
      this.nodes.set(key, state);
    }
    if (!state.subs.size) state.next = 0;
    state.refreshConfig ||= c.refreshConfig === true;
    const onClose = () => this.drop(ctx);
    this.sessions.set(ctx, {
      id: c.nodeid,
      kind: c.kind,
      interval: c.interval,
      expires: this.now() + 20000,
      onClose,
    });
    ctx.ws.once?.("close", onClose);
    state.subs.add(ctx);
    await this.deliver(state);
  }
  prune() {
    let bytes = 0;
    for (const [key, state] of this.nodes) {
      if (!state.subs.size && state.expires <= this.now()) {
        this.nodes.delete(key);
        continue;
      }
      bytes += state.bytes || 0;
    }
    for (const [key, state] of this.nodes) {
      if (bytes <= 16 * 1024 * 1024) break;
      if (!state.subs.size) {
        bytes -= state.bytes || 0;
        this.nodes.delete(key);
      }
    }
    if (bytes > 16 * 1024 * 1024)
      for (const state of this.nodes.values()) {
        bytes -= state.bytes || 0;
        state.data = null;
        state.bytes = 0;
        if (bytes <= 16 * 1024 * 1024) break;
      }
  }
  async deliver(state, fresh = state.data) {
    for (const ctx of [...state.subs]) {
      const sub = this.sessions.get(ctx);
      const allowed = await this.authorize(ctx, state.gp, state.id, state.kind);
      if (this.closed || this.sessions.get(ctx) !== sub || !sub) continue;
      if (!allowed || sub.expires <= this.now()) {
        this.drop(ctx);
        this.send(ctx, {
          op: "tasks-data",
          nodeid: state.id,
          kind: state.kind,
          status: allowed ? "expired" : "denied",
        });
        continue;
      }
      this.send(ctx, {
        op: "tasks-data",
        nodeid: state.id,
        kind: state.kind,
        status: state.status,
        ...(fresh ? { data: fresh } : {}),
      });
    }
  }
  async tick() {
    if (this.closed || this.running) return;
    this.running = true;
    try {
      for (const [ctx, sub] of this.sessions)
        if (sub.expires <= this.now() || ctx.ws.readyState !== 1)
          this.drop(ctx);
      this.prune();
      for (const state of this.nodes.values()) {
        if (!state.subs.size) continue;
        let agent = state.gp.wsagents[state.id];
        if (
          state.pending &&
          (state.pending.agent !== agent ||
            this.now() - state.pending.sent >= 10000)
        ) {
          state.pending = null;
          state.status =
            agent?.authenticated === 2 ? "core-update-required" : "offline";
          state.data = null;
          await this.deliver(state);
        }
        if (state.pending || state.next > this.now()) continue;
        await this.deliver(state);
        if (this.closed || !state.subs.size) continue;
        agent = state.gp.wsagents[state.id];
        if (!agent || agent.authenticated !== 2) {
          state.status = "offline";
          state.data = null;
          state.next = this.now() + 3000;
          await this.deliver(state);
          continue;
        }
        const token = crypto.randomBytes(16).toString("hex");
        state.pending = { token, agent, sent: this.now() };
        state.next =
          this.now() +
          Math.min(
            ...[...state.subs].map((ctx) => this.sessions.get(ctx).interval),
          ) *
            1000;
        try {
          agent.send(
            JSON.stringify({
              action: "plugin",
              plugin: "performance",
              op: "tasks-sample",
              kind: state.kind,
              token,
              refreshConfig: !!state.refreshConfig,
            }),
          );
          state.refreshConfig = false;
        } catch {
          state.pending = null;
          state.status = "offline";
        }
      }
    } finally {
      this.running = false;
    }
  }
  async result(c, agent, gp) {
    if (
      this.closed ||
      !agent ||
      agent.authenticated !== 2 ||
      gp.wsagents[agent.dbNodeKey] !== agent ||
      !kinds.includes(c.kind) ||
      !small(c, 768 * 1024 + 1024)
    )
      return;
    const state = this.nodes.get(this.key(agent.dbNodeKey, c.kind));
    if (
      !state?.pending ||
      state.pending.agent !== agent ||
      state.pending.token !== c.token
    )
      return;
    state.pending = null;
    const data =
      c.status === "ok" ? normalize(c.data, c.kind, this.now()) : null;
    state.status = data
      ? "online"
      : ["unsupported", "core-update-required", "busy"].includes(c.status)
        ? c.status
        : "error";
    if (data) {
      state.data = data;
      state.bytes = Buffer.byteLength(JSON.stringify(data));
    } else if (c.status !== "busy") {state.data = null;state.bytes=0;}
    if (c.status === "busy") state.next = this.now() + 3000;
    this.prune();
    await this.deliver(state, data || state.data);
  }
  close() {
    this.closed = true;
    for (const ctx of this.sessions.keys()) this.drop(ctx);
    this.nodes.clear();
  }
}
module.exports = { Tasks, normalize };
