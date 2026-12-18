"use strict";
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { performance, monitorEventLoopDelay } = require("node:perf_hooks");
const Store = require("../lib/history-store"),
  { Overview } = require("../lib/overview");
(async () => {
  const report = {
    kind: "Synthetic dashboard reads with mocked native ACL; no real agents",
    node: process.version,
    runs: [],
  };
  for (const count of [100, 300, 500, 1000]) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "overview-load-")),
      store = new Store(directory);
    await store.ready;
    try {
      const now = Date.now(),
        nodes = Array.from({ length: count }, (_, i) => ({
          _id: "node//synthetic-" + i,
          name: "Synthetic " + i,
          domain: "",
          meshid: "mesh//g",
        }));
      for (let point = 0; point < 13; point++)
        for (let start = 0; start < count; start += 32)
          await store.call("write", {
            batch: nodes
              .slice(start, start + 32)
              .map((node, i) => ({
                node: node._id,
                sample: {
                  timestamp: now - (12 - point) * 300000,
                  cpu: 20 + i,
                  memory: 55,
                  disks: [
                    { id: "disk-0", name: "Synthetic SSD", activity: 30 },
                  ],
                  volumes: [{ id: "C:", name: "Synthetic", percent: 70 }],
                  network: [
                    {
                      id: "a".repeat(32),
                      name: "Synthetic Ethernet",
                      up: true,
                      virtual: false,
                      rx: 1e6,
                      tx: 2e6,
                    },
                  ],
                },
                interval: 300,
                categories: ["cpu", "memory", "disks", "volumes", "network"],
              })),
          });
      const user = { _id: "user//bench", domain: "", siteadmin: 0xffffffff },
        gp = {
          users: { [user._id]: user },
          meshes: { "mesh//g": { name: "Synthetic" } },
          wsagents: Object.fromEntries(
            nodes.map((node) => [
              node._id,
              {
                authenticated: 2,
                send() {
                  throw Error("Dashboard created an agent request");
                },
              },
            ]),
          ),
          GetNodeWithRights(d, u, id, cb) {
            cb(
              nodes.find((node) => node._id === id),
              1,
              true,
            );
          },
        };
      const ph = {
          parent: {
            db: {
              GetAllType(type, cb) {
                cb(null, nodes);
              },
            },
          },
        },
        responses = [];
      let operations = 0;
      const actualCall = store.call.bind(store);
      const history = {
        store: {
          call(...args) {
            operations++;
            return actualCall(...args);
          },
        },
        policies: new Map(),
        policy: () => null,
      };
      const overview = new Overview(ph, {
        historyService: history,
        nodes: new Map(),
        send(ctx, data) {
          responses.push(data);
        },
      });
      const lag = monitorEventLoopDelay({ resolution: 10 });
      lag.enable();
      const start = performance.now(),
        cpu = process.cpuUsage();
      for (const size of [25, 50, 100])
        await overview.request(
          {
            requestId: String(size),
            filters: {
              search: "",
              groups: [],
              status: "",
              high: false,
              lowSpace: false,
              stale: false,
              unmonitored: false,
              sort: "cpu",
              direction: "desc",
              page: 0,
              size,
            },
          },
          { user, domain: { id: "" }, ws: { readyState: 1 } },
          gp,
        );
      const elapsed = performance.now() - start;
      await new Promise((ok) => setTimeout(ok, 20));
      lag.disable();
      if (responses.some((response) => response.error))
        throw Error(JSON.stringify(responses));
      report.runs.push({
        devices: count,
        pageSizes: [25, 50, 100],
        threeReadsMs: elapsed,
        averageReadMs: elapsed / 3,
        workerOperations: operations,
        responseBytes: responses.map((response) =>
          Buffer.byteLength(JSON.stringify(response)),
        ),
        returnedSparkPoints: responses.map(
          (response) => response.result.sparks.length,
        ),
        mainHeapBytes: process.memoryUsage().heapUsed,
        rssBytes: process.memoryUsage().rss,
        cpuMicros: process.cpuUsage(cpu),
        eventLoopMeanMs: lag.mean / 1e6,
        eventLoopMaxMs: lag.max / 1e6,
        worker: await actualCall("status"),
      });
      overview.close();
    } finally {
      await store.close();
      fs.rmSync(directory, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 50,
      });
    }
  }
  fs.mkdirSync(".research", { recursive: true });
  fs.writeFileSync(
    ".research/overview-load-results.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
