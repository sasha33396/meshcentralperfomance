"use strict";
// Synthetic storage benchmark. No live agents or production data are used.
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { performance, monitorEventLoopDelay } = require("node:perf_hooks");
const Store = require("../lib/history-store");
const { DEFAULTS } = require("../lib/history-policy");
function sample(timestamp, index) {
  return {
    timestamp,
    cpu: 20 + (index % 75),
    memory: 55,
    used: 8e9,
    total: 16e9,
    free: 8e9,
    disks: [
      {
        id: "disk-0",
        name: "Synthetic SSD",
        activity: 30,
        read: 1e6,
        write: 2e6,
        readIops: 30,
        writeIops: 40,
        readMs: 1,
        writeMs: 2,
        queue: 0.4,
      },
    ],
    volumes: [
      {
        id: "C:",
        name: "Synthetic",
        fs: "NTFS",
        total: 512e9,
        used: 300e9,
        free: 212e9,
        percent: 58.6,
      },
    ],
    network: [
      {
        id: "a".repeat(32),
        name: "Synthetic Ethernet",
        rx: 1e6,
        tx: 2e6,
        rxLink: 1e9,
        txLink: 1e9,
        type: 6,
      },
    ],
  };
}
(async () => {
  const report = {
    kind: "Synthetic, single-process worker benchmark",
    node: process.version,
    rssNote: "Workers share process RSS; worker heap is reported separately",
    runs: [],
  };
  for (const count of [50, 100, 300, 500, 1000]) {
    const directory = fs.mkdtempSync(
        path.join(os.tmpdir(), "performance-load-"),
      ),
      store = new Store(directory);
    await store.ready;
    try {
      await store.call("save", {
        domain: "",
        revision: 0,
        actor: "synthetic",
        settings: DEFAULTS,
      });
      const lag = monitorEventLoopDelay({ resolution: 10 });
      lag.enable();
      const start = performance.now(),
        cpu = process.cpuUsage();
      let bytes = 0,
        maxQueue = 0;
      for (let cycle = 0; cycle < 3; cycle++)
        for (let offset = 0; offset < count; offset += 32) {
          const batch = Array.from(
            { length: Math.min(32, count - offset) },
            (_, i) => ({
              node: "node//synthetic-" + (offset + i),
              sample: sample(Date.now() + (cycle - 2) * 60000, i),
              interval: 60,
              categories: DEFAULTS.categories,
            }),
          );
          bytes += Buffer.byteLength(JSON.stringify(batch));
          for (const entry of batch) store.enqueue(entry);
          maxQueue = Math.max(maxQueue, store.queue.length);
          await store.flush();
        }
      const elapsed = performance.now() - start;
      const queryStart = performance.now();
      await store.call("query", {
        node: "node//synthetic-0",
        start: Date.now() - 3600000,
        end: Date.now(),
        category: "cpu",
        entity: "",
        metric: "cpu",
      });
      const queryMs = performance.now() - queryStart,
        status = await store.call("status");
      lag.disable();
      const Monitor = require("../lib/monitor"),
        History = require("../lib/history"),
        { EventEmitter } = require("node:events");
      let clock = Date.now();
      const inventory = Array.from({ length: count }, (_, i) => ({
        _id: "node//scheduled-" + i,
        domain: "",
        meshid: "mesh//synthetic",
      }));
      const outgoing = [],
        agents = Object.fromEntries(
          inventory.map((node) => [
            node._id,
            {
              dbNodeKey: node._id,
              dbMeshKey: node.meshid,
              authenticated: 2,
              send: (text) =>
                outgoing.push({
                  agent: agents[node._id],
                  command: JSON.parse(text),
                }),
            },
          ]),
        );
      const gp = { wsagents: agents },
        ph = {
          parent: {
            webserver: gp,
            db: {
              GetAllType(type, cb) {
                cb(null, inventory);
              },
            },
          },
        };
      const history = new History(ph, {
        directory: ".",
        store: {
          call: async () => ({}),
          flush: async () => {},
          enqueue: () => true,
          close: async () => {},
          queue: [],
        },
      });
      await history.ready;
      history.policies.set("", {
        ...DEFAULTS,
        enabled: true,
        groups: ["mesh//synthetic"],
      });
      await history.discover(gp, clock);
      const monitor = new Monitor(ph, {
        timer: false,
        history,
        now: () => clock,
        access: async () => ({}),
      });
      const ws = new EventEmitter();
      ws.readyState = 1;
      ws.send = () => {};
      const ctx = { user: {}, ws };
      let schedulerCommands = 0,
        peakInflight = 0;
      const schedulerStart = performance.now();
      for (let tick = 0; tick < 180; tick++) {
        clock += 1000;
        if (tick % 10 === 0)
          await monitor.request(
            {
              action: "plugin",
              plugin: "performance",
              op: "subscribe",
              nodeid: inventory[0]._id,
              interval: 3,
            },
            ctx,
            gp,
          );
        await monitor.tick();
        peakInflight = Math.max(peakInflight, outgoing.length);
        while (outgoing.length) {
          const { agent, command } = outgoing.shift();
          schedulerCommands++;
          await monitor.result(
            {
              op: "result",
              token: command.token,
              status: "ok",
              sample: {
                timestamp: clock,
                cpu: 20,
                cpus: [20],
                total: 100,
                free: 50,
                memory: 50,
              },
            },
            agent,
            gp,
          );
        }
      }
      const schedulerMs = performance.now() - schedulerStart;
      await monitor.close();
      report.runs.push({
        devices: count,
        scheduler: {
          simulatedSeconds: 180,
          requests: schedulerCommands,
          peakInflight,
          elapsedMs: schedulerMs,
          liveInterval: 3,
        },
        samples: count * 3,
        elapsedMs: elapsed,
        samplesPerSecond: (count * 3) / (elapsed / 1000),
        queryMs,
        cpuMicros: process.cpuUsage(cpu),
        mainHeapBytes: process.memoryUsage().heapUsed,
        processRss: process.memoryUsage().rss,
        eventLoopMeanMs: lag.mean / 1e6,
        eventLoopMaxMs: lag.max / 1e6,
        maxQueue,
        syntheticPayloadBytes: bytes,
        storage: status,
      });
    } finally {
      await store.close();
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }
  const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), "performance-retention-"),
    ),
    store = new Store(directory);
  await store.ready;
  try {
    await store.call("save", {
      domain: "",
      revision: 0,
      actor: "synthetic",
      settings: DEFAULTS,
    });
    const start = performance.now();
    let writes = 0;
    for (const [name, count, interval] of [
      ["thirty-days", 30 * 24 * 60, 60],
      ["year", 365 * 24, 3600],
    ]) {
      const end = Date.now();
      for (let offset = 0; offset < count; offset += 32) {
        const batch = Array.from(
          { length: Math.min(32, count - offset) },
          (_, i) => ({
            node: "node//" + name,
            sample: sample(end - (count - offset - i) * interval * 1000, i),
            interval,
            categories: ["cpu", "memory"],
          }),
        );
        await store.call("write", { batch });
        writes += batch.length;
      }
    }
    await store.call("clean");
    for (const [name, days] of [
      ["thirty-days", 30],
      ["year", 365],
    ]) {
      const started = performance.now(),
        result = await store.call("query", {
          node: "node//" + name,
          start: Date.now() - days * 86400000,
          end: Date.now(),
          category: "cpu",
          entity: "",
          metric: "cpu",
        });
      report[name] = {
        queryMs: performance.now() - started,
        points: result.series[0]?.points.length,
        resolution: result.level,
      };
    }
    report.longRange = {
      writes,
      elapsedMs: performance.now() - start,
      storage: await store.call("status"),
    };
  } finally {
    await store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
  fs.mkdirSync(".research", { recursive: true });
  fs.writeFileSync(
    ".research/history-load-results.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
