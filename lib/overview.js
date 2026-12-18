"use strict";
const finite = (value) => typeof value === "number" && Number.isFinite(value);
function summarize(sample) {
  const disks = (sample.disks || []).map((row) => row.activity).filter(finite);
  const free = (sample.volumes || [])
    .map((row) =>
      finite(row.percent)
        ? 100 - row.percent
        : finite(row.free) && row.total > 0
          ? (row.free * 100) / row.total
          : null,
    )
    .filter(finite);
  const interfaces = (sample.network || []).filter(
    (row) => row.up === true && row.virtual === false,
  );
  interfaces.sort(
    (a, b) =>
      (finite(b.rx) ? b.rx : 0) +
        (finite(b.tx) ? b.tx : 0) -
        (finite(a.rx) ? a.rx : 0) -
        (finite(a.tx) ? a.tx : 0) || a.id.localeCompare(b.id),
  );
  const network = interfaces[0];
  return {
    time: sample.timestamp,
    cpu: finite(sample.cpu) ? sample.cpu : null,
    ram: finite(sample.memory) ? sample.memory : null,
    disk: disks.length ? Math.max(...disks) : null,
    free: free.length ? Math.min(...free) : null,
    rx: network && finite(network.rx) ? network.rx : null,
    tx: network && finite(network.tx) ? network.tx : null,
    interface: network ? { id: network.id, name: network.name } : null,
  };
}
function snapshot(nodes, latest, gp, history, filters, now = Date.now()) {
  const thresholds = {
    loadWarning: 75,
    loadHigh: 90,
    freeWarning: 20,
    freeCritical: 10,
    ...history?.policies.get(nodes[0]?.domain),
  };
  const rows = nodes.map((node) => {
    const sample = latest.get(node._id),
      online = gp.wsagents[node._id]?.authenticated === 2;
    const policy = history?.policy(node),
      interval = policy?.interval || 60;
    const stale =
      !online ||
      !sample ||
      now - sample.time > Math.max(120000, interval * 2500);
    const metrics = sample || {
      time: null,
      cpu: null,
      ram: null,
      disk: null,
      free: null,
      rx: null,
      tx: null,
      interface: null,
    };
    return {
      id: node._id,
      name: node.name || node._id,
      group: gp.meshes?.[node.meshid]?.name || node.meshid,
      meshid: node.meshid,
      online,
      monitored: !!policy,
      ...metrics,
      stale,
      high:
        !stale &&
        [metrics.cpu, metrics.ram, metrics.disk].some(
          (value) => finite(value) && value >= thresholds.loadHigh,
        ),
      lowSpace: finite(metrics.free) && metrics.free <= thresholds.freeWarning,
    };
  });
  const current = rows.filter((row) => !row.stale);
  const mean = (key) => {
    const values = current.map((row) => row[key]).filter(finite);
    return values.length
      ? values.reduce((a, b) => a + b, 0) / values.length
      : null;
  };
  const statistics = {
    total: rows.length,
    online: rows.filter((row) => row.online).length,
    offline: rows.filter((row) => !row.online).length,
    monitored: rows.filter((row) => row.monitored).length,
    high: rows.filter((row) => row.high).length,
    stale: rows.filter((row) => row.stale).length,
    cpu: mean("cpu"),
    ram: mean("ram"),
  };
  const groups = [
    ...new Map(
      rows.map((row) => [row.meshid, { id: row.meshid, name: row.group }]),
    ).values(),
  ].sort((a, b) => a.name.localeCompare(b.name));
  let selected = rows.filter(
    (row) =>
      (!filters.search ||
        row.name
          .toLocaleLowerCase()
          .includes(filters.search.toLocaleLowerCase())) &&
      (!filters.groups.length || filters.groups.includes(row.meshid)) &&
      (!filters.status || (filters.status === "online") === row.online) &&
      (!filters.high || row.high) &&
      (!filters.lowSpace || row.lowSpace) &&
      (!filters.stale || row.stale) &&
      (!filters.unmonitored || !row.monitored),
  );
  const direction = filters.direction === "desc" ? -1 : 1,
    key = filters.sort;
  selected.sort((a, b) => {
    const av = a[key],
      bv = b[key];
    if (av == null && bv != null) return 1;
    if (bv == null && av != null) return -1;
    return (
      (typeof av === "string"
        ? av.localeCompare(bv)
        : av === bv
          ? 0
          : av < bv
            ? -1
            : 1) * direction || a.id.localeCompare(b.id)
    );
  });
  const total = selected.length,
    page = Math.min(
      filters.page,
      Math.max(0, Math.ceil(total / filters.size) - 1),
    );
  selected = selected.slice(page * filters.size, (page + 1) * filters.size);
  return {
    statistics,
    groups,
    total,
    page,
    size: filters.size,
    thresholds,
    rows: selected,
    networkSemantics: "busiest-active-physical-interface",
    generated: now,
  };
}
function validate(c) {
  const f = c.filters || {};
  if (
    typeof c.requestId !== "string" ||
    c.requestId.length > 64 ||
    typeof f.search !== "string" ||
    f.search.length > 128 ||
    !Array.isArray(f.groups) ||
    f.groups.length > 1000 ||
    f.groups.some((id) => typeof id !== "string" || id.length > 256) ||
    !["", "online", "offline"].includes(f.status) ||
    ![
      "name",
      "group",
      "online",
      "monitored",
      "cpu",
      "ram",
      "disk",
      "free",
      "rx",
      "tx",
      "time",
      "stale",
    ].includes(f.sort) ||
    !["asc", "desc"].includes(f.direction) ||
    ![25, 50, 100].includes(f.size) ||
    !Number.isInteger(f.page) ||
    f.page < 0 ||
    f.page > 10000 ||
    ["high", "lowSpace", "stale", "unmonitored"].some(
      (key) => typeof f[key] !== "boolean",
    )
  )
    throw Error("Invalid dashboard filters");
  return f;
}
async function permitted(ph, ctx, gp, nodes, active = () => true) {
  const access = require("./access");
  const result = [];
  for (let offset = 0; offset < nodes.length; offset += 32) {
    if (!active()) return [];
    const batch = await Promise.all(
      nodes
        .slice(offset, offset + 32)
        .map((node) =>
          access(ph, ctx, gp, node._id, [
            "can_view",
            "can_view_history",
            "can_view_dashboard",
          ]),
        ),
    );
    result.push(...batch.filter(Boolean));
  }
  return result;
}
class Overview {
  constructor(ph, monitor) {
    this.ph = ph;
    this.monitor = monitor;
    this.rates = new WeakMap();
    this.busy = new WeakSet();
    this.generations = new WeakMap();
    this.closed = false;
  }
  cancel(ctx) {
    this.generations.set(ctx, (this.generations.get(ctx) || 0) + 1);
  }
  async request(c, ctx, gp) {
    if (
      this.closed ||
      !require("./validation").small(c, 65536) ||
      c.routeToNode === true
    )
      return;
    const send = (data) => {
      if (!this.closed && ctx.ws.readyState === 1)
        this.monitor.send(ctx, {
          op: "dashboard-result",
          requestId: c.requestId,
          ...data,
        });
    };
    const now = Date.now(),
      rate = this.rates.get(ctx);
    if (
      this.busy.has(ctx) ||
      (rate && now - rate.start < 30000 && rate.count >= 20)
    ) {
      send({ error: "Dashboard rate limit; retry in 30 seconds" });
      return;
    }
    this.rates.set(
      ctx,
      rate && now - rate.start < 30000
        ? { start: rate.start, count: rate.count + 1 }
        : { start: now, count: 1 },
    );
    this.busy.add(ctx);
    const generation = (this.generations.get(ctx) || 0) + 1;
    this.generations.set(ctx, generation);
    const active = () =>
      !this.closed && this.generations.get(ctx) === generation;
    try {
      const filters = validate(c),
        history = this.monitor.historyService;
      const inventory = await new Promise((ok, fail) =>
        this.ph.parent.db.GetAllType("node", (error, rows) =>
          error ? fail(error) : ok(rows),
        ),
      );
      if (!active()) return;
      let nodes = inventory.filter((node) => node.domain === ctx.domain.id);
      if (nodes.length > 5000)
        throw Error("Dashboard inventory limit exceeded");
      nodes = await permitted(this.ph, ctx, gp, nodes, active);
      if (!active()) return;
      const latest = new Map();
      let storageError = null;
      try {
        if (history?.store) {
          const batch = await history.store.call("overview-latest", {
            nodes: nodes.map((node) => node._id),
          });
          for (const row of batch) latest.set(row.node, row.summary);
        }
      } catch (error) {
        storageError = error.message;
      }
      for (const node of nodes) {
        const item = this.monitor.nodes.get(node._id)?.history.items.at(-1);
        const live = item && { ...item.sample, timestamp: item.received };
        if (
          live &&
          (!latest.has(node._id) || live.timestamp > latest.get(node._id).time)
        )
          latest.set(node._id, summarize(live));
      }
      nodes = await permitted(this.ph, ctx, gp, nodes, active);
      if (!active()) return;
      let result = snapshot(nodes, latest, gp, history, filters, now);
      let sparks = [];
      try {
        if (history?.store && result.rows.length)
          sparks = await history.store.call("overview-sparks", {
            nodes: result.rows.map((row) => row.id),
            start: now - 3600000,
            end: now,
          });
      } catch (error) {
        storageError = error.message;
      }
      nodes = await permitted(this.ph, ctx, gp, nodes, active);
      if (!active()) return;
      result = snapshot(nodes, latest, gp, history, filters, Date.now());
      const visible = new Set(result.rows.map((row) => row.id));
      result.sparks = sparks.filter((row) => visible.has(row.node));
      result.storageError = storageError;
      if (Buffer.byteLength(JSON.stringify(result)) > 1024 * 1024)
        throw Error("Dashboard response limit exceeded");
      send({ result });
    } catch (error) {
      send({ error: error.message });
    } finally {
      this.busy.delete(ctx);
    }
  }
  close() {
    this.closed = true;
  }
}
module.exports = { Overview, summarize, snapshot, validate };
