"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Store = require("../lib/history-store");
const { DEFAULTS } = require("../lib/history-policy");
async function fixture(t) {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), "performance-history-"),
  );
  const store = new Store(directory);
  await store.ready;
  t.after(async () => {
    await store.close();
    fs.rmSync(directory, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 50,
    });
  });
  return { store, directory };
}
test("SQLite commits raw and weighted aggregates together, preserves data on reopen and produces a consistent WAL backup", async (t) => {
  const { store, directory } = await fixture(t);
  const time = Date.now() - 600000;
  await store.call("save", {
    domain: "",
    revision: 0,
    actor: "user//admin",
    settings: DEFAULTS,
  });
  await store.call("write", {
    batch: [10, 30, 80].map((cpu, i) => ({
      node: "node//a",
      sample: { timestamp: time + i * 30000, cpu },
      interval: 30,
      categories: ["cpu"],
    })),
  });
  const result = await store.call("query", {
    node: "node//a",
    start: time - 1,
    end: Date.now(),
    category: "cpu",
    entity: "",
    metric: "cpu",
    resolution: 300000,
  });
  const points = result.series[0].points;
  assert.equal(
    points.reduce((n, p) => n + p.count, 0),
    3,
  );
  assert.equal(points.reduce((n, p) => n + p.sum, 0) / 3, 40);
  assert.equal(Math.min(...points.map((p) => p.min)), 10);
  assert.equal(Math.max(...points.map((p) => p.max)), 80);
  const copy = await store.call("backup");
  assert.ok(fs.statSync(path.join(directory, copy.name)).size > 0);
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(path.join(directory, copy.name), {
    readOnly: true,
  });
  assert.equal(db.prepare("SELECT count(*) n FROM raw").get().n, 3);
  db.close();
  await store.close();
  const reopened = new Store(directory);
  await reopened.ready;
  assert.equal((await reopened.call("settings"))[""].revision, 1);
  await reopened.close();
});
test("optimistic settings revisions prevent lost edits and raw cleanup retains aggregates", async (t) => {
  const { store } = await fixture(t);
  const time = Date.now() - 8 * 86400000;
  await store.call("save", {
    domain: "",
    revision: 0,
    actor: "user//admin",
    settings: DEFAULTS,
  });
  await assert.rejects(
    store.call("save", {
      domain: "",
      revision: 0,
      actor: "user//other",
      settings: DEFAULTS,
    }),
    /another administrator/,
  );
  await store.call("write", {
    batch: [
      {
        node: "node//a",
        sample: { timestamp: time, cpu: 75 },
        interval: 60,
        categories: ["cpu"],
      },
    ],
  });
  await store.call("clean");
  const result = await store.call("query", {
    node: "node//a",
    start: time - 60000,
    end: time + 60000,
    category: "cpu",
    entity: "",
    metric: "cpu",
    resolution: 300000,
  });
  assert.equal(result.series[0].points[0].average, 75);
  const raw = await store.call("query", {
    node: "node//a",
    start: time - 60000,
    end: time + 60000,
    category: "cpu",
    entity: "",
    metric: "cpu",
    resolution: 0,
  });
  assert.equal(raw.series.length, 0);
});

test("background collection and Live share one pending request, with no browser required", async (t) => {
  const { store } = await fixture(t);
  const PerformanceHistory = require("../lib/history"),
    Monitor = require("../lib/monitor");
  const now = Date.now(),
    commands = [];
  const node = { _id: "node//a", domain: "", meshid: "mesh//g" },
    agent = {
      dbNodeKey: "node//a",
      dbMeshKey: "mesh//g",
      authenticated: 2,
      send: (text) => commands.push(JSON.parse(text)),
    };
  const gp = { wsagents: { "node//a": agent } },
    ph = {
      parent: {
        webserver: gp,
        db: {
          GetAllType(type, cb) {
            cb(null, [node]);
          },
        },
      },
    };
  const history = new PerformanceHistory(ph, { directory: ".", store });
  await history.ready;
  history.policies.set("", { ...DEFAULTS, enabled: true, groups: ["mesh//g"] });
  await history.discover(gp, now);
  history.devices.get(node._id).next = now;
  const monitor = new Monitor(ph, { timer: false, history, now: () => now });
  await monitor.tick();
  assert.equal(commands.length, 1);
  await monitor.tick();
  assert.equal(commands.length, 1);
  await monitor.result(
    {
      op: "result",
      token: commands[0].token,
      status: "ok",
      sample: {
        timestamp: now,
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
  await store.flush();
  const result = await store.call("query", {
    node: node._id,
    start: now - 1,
    end: now + 1,
    category: "cpu",
    entity: "",
    metric: "cpu",
  });
  assert.equal(result.series[0].points[0].average, 20);
  await monitor.close();
});
test("historical results are withheld after access is revoked while SQL is pending", async () => {
  const PerformanceHistory = require("../lib/history");
  let allowed = true,
    resolveQuery;
  const user = { _id: "user//a", domain: "", siteadmin: 0 },
    node = { _id: "node//a", domain: "", meshid: "mesh//g" };
  const ctx = { user, domain: { id: "" }, ws: { readyState: 1 } },
    gp = {
      users: { [user._id]: user },
      GetNodeWithRights(d, u, id, cb) {
        cb(node, 1, true);
      },
    };
  const ph = {
    pluginPermissions: { performance: {} },
    checkPluginPermission: () => allowed,
  };
  const store = {
    call: (op) =>
      op === "settings"
        ? Promise.resolve({})
        : new Promise((resolve) => {
            resolveQuery = resolve;
          }),
    status: "ready",
    close: async () => {},
  };
  const history = new PerformanceHistory(ph, { directory: ".", store });
  await history.ready;
  const replies = [];
  const work = history.request(
    {
      op: "history-query",
      nodeid: node._id,
      requestId: "1",
      start: Date.now() - 10000,
      end: Date.now(),
      category: "cpu",
      entity: "",
      metric: "cpu",
    },
    ctx,
    gp,
    (reply) => replies.push(reply),
  );
  await new Promise((resolve) => setImmediate(resolve));
  allowed = false;
  resolveQuery({ series: [] });
  await work;
  assert.equal(replies[0].error, "Access denied");
  assert.equal(replies[0].result, undefined);
  await history.close();
});

test("corrupt databases and stopped workers disable History without affecting Live", async (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), "performance-corrupt-"),
  );
  t.after(() =>
    fs.rmSync(directory, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 50,
    }),
  );
  fs.writeFileSync(path.join(directory, "history.sqlite"), "invalid database");
  const broken = new Store(directory);
  await assert.rejects(broken.ready);
  assert.equal(broken.status, "unavailable");
  await broken.close();
  const { store } = await fixture(t);
  await store.worker.terminate();
  await new Promise((resolve) => setImmediate(resolve));
  await assert.rejects(store.call("status"), /unavailable/);
  const Monitor = require("../lib/monitor");
  const monitor = new Monitor({}, { timer: false });
  assert.equal(monitor.closed, false);
  monitor.close();
});
test("write queue is bounded and group/domain settings fail closed", async (t) => {
  const { store } = await fixture(t),
    { settings } = require("../lib/history-policy");
  assert.throws(
    () => settings({ ...DEFAULTS, groups: ["mesh/other/group"] }, ""),
    /Invalid groups/,
  );
  assert.throws(
    () => settings({ ...DEFAULTS, rawDays: 60, fiveDays: 30 }, ""),
    /retention/,
  );
  let accepted = 0;
  for (let i = 0; i < 1100; i++)
    if (
      store.enqueue({
        node: "node//a",
        sample: { timestamp: Date.now() + i, cpu: 1 },
        interval: 60,
        categories: ["cpu"],
      })
    )
      accepted++;
  assert.equal(accepted, 1024);
  assert.equal(store.failures, 76);
});
test("storage limit pauses writes without deleting committed history", async (t) => {
  const { store } = await fixture(t);
  await store.call("save", {
    domain: "",
    revision: 0,
    actor: "admin",
    settings: { ...DEFAULTS, maxBytes: 64 * 1024 ** 2 },
  });
  const time = Date.now();
  await store.call("write", {
    batch: [
      {
        node: "node//a",
        sample: { timestamp: time, cpu: 20 },
        interval: 60,
        categories: ["cpu"],
      },
    ],
  });
  const huge = {
    node: "node//a",
    sample: {
      timestamp: time + 1,
      cpu: 30,
      padding: "x".repeat(3 * 1024 ** 2),
    },
    interval: 60,
    categories: ["cpu"],
  };
  await assert.rejects(store.call("write", { batch: [huge] }), /Storage limit/);
  const result = await store.call("query", {
    node: "node//a",
    start: time - 1,
    end: time + 1,
    category: "cpu",
    entity: "",
    metric: "cpu",
  });
  assert.equal(result.series[0].points[0].average, 20);
});

test("background timeouts back off, disabled policies stop collection, and network warmup shares the same sampler", async (t) => {
  const { store } = await fixture(t);
  const PerformanceHistory = require("../lib/history"),
    Monitor = require("../lib/monitor");
  let now = Date.now();
  const commands = [];
  const node = { _id: "node//b", domain: "", meshid: "mesh//g" },
    agent = {
      dbNodeKey: node._id,
      dbMeshKey: node.meshid,
      authenticated: 2,
      send: (text) => commands.push(JSON.parse(text)),
    };
  const gp = { wsagents: { [node._id]: agent } },
    ph = {
      parent: {
        webserver: gp,
        db: {
          GetAllType(type, cb) {
            cb(null, [node]);
          },
        },
      },
    };
  const history = new PerformanceHistory(ph, { directory: ".", store });
  await history.ready;
  history.policies.set("", {
    ...DEFAULTS,
    enabled: true,
    groups: [node.meshid],
    jitter: 0,
  });
  await history.discover(gp, now);
  history.devices.get(node._id).next = now;
  const monitor = new Monitor(ph, { timer: false, history, now: () => now });
  await monitor.tick();
  assert.equal(commands.length, 1);
  now += 13000;
  await monitor.tick();
  assert.equal(commands.length, 1);
  assert.equal(history.devices.get(node._id).failures, 1);
  now = history.devices.get(node._id).next;
  await monitor.tick();
  assert.equal(commands.length, 2);
  const sample = {
    timestamp: now,
    protocol: 2,
    cpu: 20,
    cpus: [20],
    total: 100,
    free: 50,
    memory: 50,
    disks: null,
    volumes: null,
    network: [
      {
        id: "a".repeat(32),
        name: "Ethernet",
        up: true,
        virtual: false,
        type: 6,
        rx: null,
        tx: null,
        rxLink: 1e9,
        txLink: 1e9,
      },
    ],
  };
  await monitor.result(
    { op: "result", token: commands.at(-1).token, status: "ok", sample },
    agent,
    gp,
  );
  assert.equal(store.queue.length, 0);
  now += 3000;
  await monitor.tick();
  assert.equal(commands.length, 3);
  sample.timestamp = now;
  sample.network[0].rx = 100;
  sample.network[0].tx = 200;
  await monitor.result(
    { op: "result", token: commands.at(-1).token, status: "ok", sample },
    agent,
    gp,
  );
  assert.equal(store.queue.length, 1);
  history.policies.set("", {
    ...DEFAULTS,
    enabled: false,
    groups: [node.meshid],
  });
  now += 60000;
  await monitor.tick();
  assert.equal(commands.length, 3);
  await monitor.close();
});

test("idle history viewers lose cached access after revocation and release their socket listener", async () => {
  const History = require("../lib/history");
  const { EventEmitter } = require("node:events");
  let allowed = true;
  const user = { _id: "user//viewer", domain: "", siteadmin: 0 };
  const node = { _id: "node//a", domain: "", meshid: "mesh//g" };
  const ws = new EventEmitter();
  ws.readyState = 1;
  const ctx = { user, domain: { id: "" }, ws };
  const gp = {
    users: { [user._id]: user },
    GetNodeWithRights(d, u, id, cb) {
      cb(node, 1, true);
    },
  };
  const ph = {
    pluginPermissions: { performance: {} },
    checkPluginPermission: () => allowed,
  };
  const history = new History(ph, {
    directory: ".",
    store: { call: async () => ({}), close: async () => {} },
  });
  await history.ready;
  const messages = [];
  history.watch(ctx, gp, node._id, (data) => messages.push(data));
  assert.equal(ws.listenerCount("close"), 1);
  allowed = false;
  await history.tick({ ph: {} }, Date.now());
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(messages[0].op, "history-revoked");
  assert.equal(history.viewers.size, 0);
  assert.equal(ws.listenerCount("close"), 0);
  await history.close();
});

test("normal process exit drains accepted writes and leaves a recoverable SQLite database", async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "performance-exit-"));
  t.after(() =>
    fs.rmSync(directory, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 50,
    }),
  );
  const script =
    "const Store=require(process.argv[1]);const store=new Store(process.argv[2]);store.ready.then(()=>{store.enqueue({node:'node//exit',sample:{timestamp:Date.now(),cpu:40},interval:60,categories:['cpu']});process.exit(0);});";
  require("node:child_process").execFileSync(
    process.execPath,
    ["-e", script, path.resolve("lib/history-store.js"), directory],
    { timeout: 15000, stdio: "pipe" },
  );
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(path.join(directory, "history.sqlite"));
  assert.equal(db.prepare("SELECT count(*) n FROM raw").get().n, 1);
  db.close();
});

test("SQLITE_BUSY retries keep the event loop responsive and commit after the lock is released", async (t) => {
  const { store, directory } = await fixture(t);
  const { DatabaseSync } = require("node:sqlite");
  const lock = new DatabaseSync(path.join(directory, "history.sqlite"));
  lock.exec("BEGIN IMMEDIATE");
  const release = setTimeout(() => lock.exec("ROLLBACK"), 1200);
  const time = Date.now();
  try {
    await store.call("write", {
      batch: [
        {
          node: "node//busy",
          sample: { timestamp: time, cpu: 15 },
          interval: 60,
          categories: ["cpu"],
        },
      ],
    });
  } finally {
    clearTimeout(release);
    lock.close();
  }
  const result = await store.call("query", {
    node: "node//busy",
    start: time - 1,
    end: time + 1,
    category: "cpu",
    entity: "",
    metric: "cpu",
  });
  assert.equal(result.series[0].points[0].average, 15);
});
test("missing SQLite is an optional History failure and does not prevent Monitor startup", () => {
  const code =
    "const Module=require('module'),load=Module._load;Module._load=function(id){if(id==='node:sqlite')throw Error('SQLite unavailable');return load.apply(this,arguments)};const Store=require(process.argv[1]),Monitor=require(process.argv[2]);const s=new Store('.');s.ready.catch(async()=>{if(s.status!=='unavailable')process.exit(1);const m=new Monitor({}, {timer:false});m.close();await s.close();});";
  require("node:child_process").execFileSync(
    process.execPath,
    [
      "-e",
      code,
      path.resolve("lib/history-store.js"),
      path.resolve("lib/monitor.js"),
    ],
    { timeout: 10000, stdio: "pipe" },
  );
});

test("SIGTERM drains History and leaves existing host signal handling intact", async (t) => {
  const { store } = await fixture(t);
  const History = require("../lib/history"),
    Monitor = require("../lib/monitor");
  const history = new History({}, { directory: ".", store });
  await history.ready;
  let hostCalls = 0;
  const host = () => {
    hostCalls++;
  };
  process.on("SIGTERM", host);
  const monitor = new Monitor({}, { timer: false, history });
  store.enqueue({
    node: "node//signal",
    sample: { timestamp: Date.now(), cpu: 22 },
    interval: 60,
    categories: ["cpu"],
  });
  try {
    process.emit("SIGTERM");
    await monitor.close();
    assert.equal(hostCalls, 1);
    assert.equal(monitor.closed, true);
    assert.equal(store.queue.length, 0);
  } finally {
    process.removeListener("SIGTERM", host);
    await monitor.close();
  }
});

test('native Settings renders valid self-contained JavaScript and escapes device labels',async()=>{
  const user={_id:'user//admin',domain:'',siteadmin:0xffffffff,lang:'ru'};
  const ph={parent:{webserver:{users:{[user._id]:user},meshes:{'mesh//g':{_id:'mesh//g',domain:'',name:'<script>unsafe</script>'}}},db:{GetAllType(type,cb){cb(null,[]);}}}};
  const history={policies:new Map(),stats:{},errors:[],store:{call:async()=>({status:'ready'}),queue:[],failures:0}};
  let html;const res={setHeader(){},send(value){html=value;},status(){return this;}};
  await require('../lib/history-admin')(history,ph)({method:'GET',xdomain:{id:''},query:{}},res,user);
  assert.ok(html.includes('\\u003cscript'));
  assert.ok(!html.includes('__PERFORMANCE_SETTINGS_DATA__'));
  new (require('node:vm').Script)(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
});
