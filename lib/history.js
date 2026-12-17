"use strict";
const path = require("node:path");
const Store = require("./history-store");
const { DEFAULTS, settings, flatten } = require("./history-policy");
const access = require("./access");
class PerformanceHistory {
  constructor(ph, options = {}) {
    this.ph = ph;
    this.policies = new Map();
    this.devices = new Map();
    this.discovery = 0;
    this.cleanup = 0;
    this.closed = false;
    this.stats = { success: 0, failed: 0, configured: 0, available: 0 };
    this.errors = [];
    this.rates = new WeakMap();
    this.viewers = new Map();
    const directory =
      options.directory ||
      (ph.parent?.datapath &&
        path.join(ph.parent.datapath, "performance-history"));
    if (!directory) {
      this.error = "MeshCentral data path unavailable";
      return;
    }
    this.ready = (async () => {
      // Reload waits for the previous worker to drain and close before using its successor.
      if (options.previous) await options.previous;
      if (this.closed) return;
      this.store = options.store || new Store(directory);
      const saved = await this.store.call("settings");
      for (const [domain, policy] of Object.entries(saved)) {
        const { revision, ...values } = policy;
        this.policies.set(domain, { ...settings(values, domain), revision });
      }
    })().catch((error) => {
      this.error = error.message;
    });
  }
  policy(node) {
    const policy = this.policies.get(node.domain);
    return policy?.enabled &&
      policy.groups.includes(node.meshid) &&
      !policy.excluded.includes(node._id)
      ? policy
      : null;
  }
  fail(node, error) {
    this.stats.failed++;
    this.errors.push({
      node,
      time: Date.now(),
      error: String(error).slice(0, 120),
    });
    this.errors = this.errors.slice(-32);
  }
  async discover(gp, now) {
    if (!this.store || this.closed) return;
    const db = this.ph.parent?.db;
    if (!db?.GetAllType) return;
    const rows = await new Promise((resolve, reject) =>
      db.GetAllType("node", (error, rows) =>
        error ? reject(error) : resolve(rows),
      ),
    );
    if (this.closed) return;
    const found = new Set();
    let available = 0;
    for (const record of rows) {
      const node = {
        _id: record._id,
        domain: record.domain,
        meshid: record.meshid,
      };
      const policy = this.policy(node);
      if (!policy) continue;
      found.add(node._id);
      if (gp.wsagents[node._id]?.authenticated === 2) available++;
      const prior = this.devices.get(node._id);
      if (prior) {
        const changed =
          prior.policy.revision !== policy.revision ||
          prior.policy.interval !== policy.interval ||
          prior.node.meshid !== node.meshid;
        prior.node = node;
        prior.policy = policy;
        if (changed)
          prior.next = Math.min(prior.next, now + policy.interval * 1000);
      } else
        this.devices.set(node._id, {
          node,
          policy,
          next: now + Math.random() * policy.interval * 1000,
          last: 0,
          failures: 0,
        });
    }
    for (const id of this.devices.keys())
      if (!found.has(id)) this.devices.delete(id);
    this.stats.configured = found.size;
    this.stats.available = available;
  }
  dropViewer(ctx) {
    const viewer = this.viewers.get(ctx);
    if (!viewer) return;
    ctx.ws?.removeListener?.("close", viewer.onClose);
    this.viewers.delete(ctx);
  }
  watch(ctx, gp, node, send) {
    this.dropViewer(ctx);
    if (this.viewers.size >= 2048) return;
    const onClose = () => this.dropViewer(ctx);
    ctx.ws.once?.("close", onClose);
    this.viewers.set(ctx, { gp, node, send, onClose, next: 0 });
  }
  async tick(monitor, now) {
    for (const [ctx, viewer] of this.viewers) {
      if (ctx.ws.readyState !== 1) {
        this.dropViewer(ctx);
        continue;
      }
      if (now < viewer.next) continue;
      viewer.next = now + 5000;
      access(this.ph, ctx, viewer.gp, viewer.node, "can_view_history").then(
        (node) => {
          if (this.closed || this.viewers.get(ctx) !== viewer) return;
          if (!node) {
            viewer.send({
              op: "history-revoked",
              nodeid: viewer.node,
              error: "Access denied",
            });
            this.dropViewer(ctx);
          }
        },
      );
    }
    if (this.closed || !this.store || this.store.status === "unavailable")
      return;
    if (now >= this.discovery) {
      this.discovery = now + 30000;
      try {
        this.discover(monitor.ph.parent?.webserver, now).catch((error) => {
          this.error = error.message;
        });
      } catch (error) {
        this.error = error.message;
      }
    }
    const gp = monitor.ph.parent?.webserver;
    if (!gp) return;
    monitor.debug =
      process.env.MESHCENTRAL_PERFORMANCE_DEBUG === "1" ||
      [...this.policies.values()].some((policy) => policy.diagnostics);
    let pending = [...monitor.nodes.values()].filter(
      (state) => state.pending || (state.subs.size && now >= state.next),
    ).length;
    for (const [id, device] of this.devices) {
      const effective = this.policy(device.node);
      if (!effective) {
        this.devices.delete(id);
        continue;
      }
      device.policy = effective;
      const agent = gp.wsagents[id];
      // Use the agent's server-side group as well as persisted inventory to detect moves immediately.
      if (
        !agent ||
        agent.authenticated !== 2 ||
        (agent.dbMeshKey && agent.dbMeshKey !== device.node.meshid)
      ) {
        device.connection = null;
        continue;
      }
      if (device.connection?.deref() !== agent) {
        device.connection = new WeakRef(agent);
        device.failures = 0;
        device.next = Math.min(
          device.next,
          now + Math.random() * device.policy.interval * 1000,
        );
      }
      if (
        now < device.next ||
        (device.warmup && now - device.warmup < 3000) ||
        pending >= device.policy.concurrency
      )
        continue;
      let state = monitor.nodes.get(id);
      if (!state) {
        state = monitor.createState(gp, now);
        monitor.nodes.set(id, state);
      }
      if (state.pending) continue;
      state.historyDue = true;
      state.gp = gp;
      state.next = Math.min(state.next, now);
      pending++;
    }
    await this.store.flush();
    if (now >= this.cleanup) {
      this.cleanup = now + 60000;
      this.store.call("clean", { now }).catch((error) => {
        this.error = error.message;
      });
    }
  }
  due(id) {
    const device = this.devices.get(id);
    return !!device && device.next <= Date.now();
  }
  interval(id) {
    return this.devices.get(id)?.policy.interval || 60;
  }
  next(id, success, now) {
    const device = this.devices.get(id);
    if (!device) return;
    device.failures = success ? 0 : Math.min(device.failures + 1, 6);
    device.next =
      now +
      device.policy.interval *
        1000 *
        Math.min(16, 2 ** device.failures) *
        (1 + (Math.random() * 2 - 1) * device.policy.jitter);
    if (!success) this.fail(id, "Collection failed or timed out");
  }
  capture(id, sample, now, agent) {
    const device = this.devices.get(id);
    if (!device) return;
    if (now - device.last < device.policy.interval * 1000) {
      device.next = device.last + device.policy.interval * 1000;
      return;
    }
    const policy = this.policy(device.node);
    if (!policy || (agent?.dbMeshKey && agent.dbMeshKey !== device.node.meshid))
      return;
    const payload = { timestamp: now, protocol: sample.protocol };
    for (const category of policy.categories) {
      if (category === "cpu")
        Object.assign(payload, {
          cpu: sample.cpu,
          cpus: [],
          logicalProcessors: sample.logicalProcessors,
        });
      else if (category === "memory")
        for (const key of ["memory", "used", "total", "free"])
          payload[key] = sample[key];
      else payload[category] = sample[category];
    }
    if (
      policy.categories.includes("network") &&
      sample.network?.length &&
      sample.network.every((row) => row.rx === null && row.tx === null) &&
      (!device.warmup || now - device.warmup > 15000)
    ) {
      device.warmup = now;
      return true;
    }
    device.warmup = 0;
    if (!flatten(payload, policy.categories).length) {
      this.next(id, false, now);
      return;
    }
    if (
      this.store.enqueue({
        node: id,
        sample: payload,
        interval: policy.interval,
        categories: policy.categories,
      })
    ) {
      device.last = now;
      this.stats.success++;
      this.next(id, true, now);
    }
  }
  async request(c, ctx, gp, send) {
    if (this.closed || c.routeToNode === true) return;
    if (c.op === "history-close") {
      this.dropViewer(ctx);
      return;
    }
    if (!require("./validation").small(c, 4096)) return;
    if (!this.store) {
      send({ op: c.op, error: this.error || "History unavailable" });
      return;
    }
    const now = Date.now();
    let rate = this.rates.get(ctx);
    if (!rate || now - rate.start > 10000) {
      rate = { start: now, count: 0 };
      this.rates.set(ctx, rate);
    }
    if (++rate.count > 15) {
      send({
        op: c.op,
        requestId: c.requestId,
        nodeid: c.nodeid,
        error: "History rate limit; retry in ten seconds",
      });
      return;
    }
    if (
      !c.requestId ||
      typeof c.requestId !== "string" ||
      c.requestId.length > 64
    )
      return;
    const reply = (data) =>
      send({ op: c.op, requestId: c.requestId, nodeid: c.nodeid, ...data });
    if (c.op === "history-query" || c.op === "history-delete") {
      const permission =
        c.op === "history-query" ? "can_view_history" : "can_delete_history";
      if (
        typeof c.nodeid !== "string" ||
        !/^node\/[^/]*\/[^/]+$/.test(c.nodeid) ||
        !(await access(this.ph, ctx, gp, c.nodeid, permission))
      ) {
        reply({ error: "Access denied" });
        return;
      }
      try {
        let result;
        if (c.op === "history-query") {
          if (
            !Number.isSafeInteger(c.start) ||
            !Number.isSafeInteger(c.end) ||
            c.start < 0 ||
            c.end <= c.start ||
            c.end - c.start > 366 * 86400000 ||
            c.end > Date.now() + 60000
          )
            throw Error("Invalid history range");
          if (
            !["cpu", "memory", "disks", "volumes", "network"].includes(
              c.category,
            ) ||
            typeof c.metric !== "string" ||
            !/^[a-zA-Z]{1,16}$/.test(c.metric) ||
            typeof c.entity !== "string" ||
            c.entity.length > 32
          )
            throw Error("Invalid history series");
          this.watch(ctx, gp, c.nodeid, send);
          result = await this.store.call("query", {
            node: c.nodeid,
            start: c.start,
            end: c.end,
            category: c.category,
            entity: c.entity,
            metric: c.metric,
          });
        } else
          result = await this.store.call("delete", {
            node: c.nodeid,
            domain: ctx.domain.id,
            actor: ctx.user._id,
          });
        if (this.closed) return;
        if (await access(this.ph, ctx, gp, c.nodeid, permission))
          reply({
            result,
            storage: this.store.status,
            collection: {
              enabled: !!this.devices.get(c.nodeid),
              online: gp.wsagents[c.nodeid]?.authenticated === 2,
              last: this.devices.get(c.nodeid)?.last || null,
              failures: this.devices.get(c.nodeid)?.failures || 0,
            },
          });
        else reply({ error: "Access denied" });
      } catch (error) {
        reply({ error: error.message });
      }
    }
  }
  async close() {
    this.closed = true;
    for (const ctx of this.viewers.keys()) this.dropViewer(ctx);
    await this.ready;
    if (this.store) await this.store.close();
  }
}
module.exports = PerformanceHistory;
