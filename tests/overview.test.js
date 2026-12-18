"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const Store = require("../lib/history-store");
const { snapshot, summarize, Overview } = require("../lib/overview");
const filters = {
  search: "",
  groups: [],
  status: "",
  high: false,
  lowSpace: false,
  stale: false,
  unmonitored: false,
  sort: "name",
  direction: "asc",
  page: 0,
  size: 25,
};
const node = (id, domain = "") => ({
  _id: "node/" + domain + "/" + id,
  domain,
  meshid: "mesh/" + domain + "/g",
  name: id,
});
test("dashboard metrics keep absent values null and select one active physical interface", () => {
  const result = summarize({
    timestamp: 1,
    cpu: 0,
    memory: null,
    disks: [{ activity: 30 }, { activity: 92 }],
    volumes: [{ percent: 75 }, { percent: 92 }],
    network: [
      { id: "a", name: "Ethernet", up: true, virtual: false, rx: 10, tx: 20 },
      { id: "b", name: "VPN", up: true, virtual: true, rx: 1000, tx: 2000 },
    ],
  });
  assert.equal(result.cpu, 0);
  assert.equal(result.ram, null);
  assert.equal(result.disk, 92);
  assert.equal(result.free, 8);
  assert.equal(result.rx, 10);
  assert.equal(result.interface.name, "Ethernet");
});
test("statistics exclude stale/offline metrics, filters and pagination are server-side", () => {
  const now = Date.now(),
    nodes = [node("a"), node("b"), node("c")],
    gp = {
      wsagents: { "node//a": { authenticated: 2 } },
      meshes: { "mesh//g": { name: "Group" } },
    };
  const latest = new Map([
    ["node//a", { time: now, cpu: 90, ram: 50, disk: 50, free: 20 }],
    ["node//b", { time: now, cpu: 100, ram: 100, free: 5 }],
  ]);
  const result = snapshot(nodes, latest, gp, null, filters, now);
  assert.equal(result.statistics.cpu, 90);
  assert.equal(result.statistics.ram, 50);
  assert.equal(result.statistics.stale, 2);
  assert.equal(result.statistics.high, 1);
  assert.equal(
    snapshot(nodes, latest, gp, null, { ...filters, lowSpace: true }, now)
      .total,
    2,
  );
  assert.equal(
    snapshot(nodes, latest, gp, null, { ...filters, search: "b" }, now).rows[0]
      .id,
    "node//b",
  );
  const large = Array.from({ length: 101 }, (_, i) =>
    node(String(i).padStart(3, "0")),
  );
  assert.equal(
    snapshot(large, new Map(), gp, null, { ...filters, page: 2, size: 50 }, now)
      .rows.length,
    1,
  );
});
test("combined group/status filters and metric sorting keep nulls last", () => {
  const now = Date.now();
  const nodes = [node("a"), {...node("b"), meshid:"mesh//second"}, node("c")];
  const gp = {wsagents:{"node//a":{authenticated:2},"node//b":{authenticated:2}},meshes:{}};
  const latest = new Map([["node//a",{time:now,cpu:95,ram:50,disk:80,free:5,rx:1,tx:2}], ["node//b",{time:now,cpu:20,ram:40,disk:30,free:50,rx:3,tx:4}]]);
  const result = snapshot(nodes,latest,gp,null,{...filters,groups:["mesh//g","mesh//second"],status:"online",high:true,lowSpace:true},now);
  assert.deepEqual(result.rows.map(row=>row.id),["node//a"]);
  for (const sort of ["cpu","ram","disk","free","rx","tx","time"]) {
    for (const direction of ["asc","desc"]) {
      const sorted = snapshot(nodes,latest,gp,null,{...filters,sort,direction},now).rows;
      assert.equal(sorted.at(-1).id,"node//c");
      assert.ok(direction === "asc" ? sorted[0][sort] <= sorted[1][sort] : sorted[0][sort] >= sorted[1][sort]);
    }
  }
});
test("schema 1 migration backfills latest without losing raw history and batch reads stay bounded", async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "overview-migrate-"));
  let store = new Store(directory);
  await store.ready;
  const now = Date.now();
  t.after(async () => {
    await store.close();
    fs.rmSync(directory, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 50,
    });
  });
  await store.call("write", {
    batch: [1, 2].map((n) => ({
      node: "node//a",
      sample: { timestamp: now + n, cpu: n, memory: 50 },
      interval: 60,
      categories: ["cpu", "memory"],
    })),
  });
  await store.close();
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(path.join(directory, "history.sqlite"));
  db.exec("DROP TABLE latest;PRAGMA user_version=1");
  db.close();
  store = new Store(directory);
  await store.ready;
  const result = await store.call("overview-latest", { nodes: ["node//a"] });
  assert.equal(result[0].summary.cpu, 2);
  const sparks = await store.call("overview-sparks", {
    nodes: ["node//a"],
    start: now - 3600000,
    end: now + 5,
  });
  assert.ok(sparks.length <= 26);
  const other = await store.call("overview-latest", { nodes: ["node//other"] });
  assert.deepEqual(other, []);
});
test("dashboard reauthorizes counters, groups and rows after asynchronous batch reads", async () => {
  let allowed = true;
  const n = node("visible"),
    foreign = node("foreign", "other");
  const user = { _id: "user//viewer", domain: "", siteadmin: 0 },
    ctx = { user, domain: { id: "" }, ws: { readyState: 1 } };
  const gp = {
    users: { [user._id]: user },
    meshes: {},
    wsagents: {},
    GetNodeWithRights(d, u, id, cb) {
      cb(n, 1, true);
    },
  };
  const messages = [],
    ph = {
      parent: {
        db: {
          GetAllType(type, cb) {
            cb(null, [n, foreign]);
          },
        },
      },
      pluginPermissions: { performance: {} },
      checkPluginPermission: () => allowed,
    };
  const monitor = {
    nodes: new Map(),
    send(ctx, data) {
      messages.push(data);
    },
    historyService: {
      policies: new Map(),
      policy: () => null,
      store: {
        async call(op, args) {
          assert.deepEqual(args.nodes, [n._id]);
          allowed = false;
          return [{ node: n._id, summary: { time: Date.now(), cpu: 99 } }];
        },
      },
    },
  };
  const overview = new Overview(ph, monitor);
  await overview.request({ requestId: "1", filters }, ctx, gp);
  assert.equal(messages[0].result.statistics.total, 0);
  assert.deepEqual(messages[0].result.rows, []);
  assert.deepEqual(messages[0].result.groups, []);
  overview.close();
});

test("dashboard reads do not collect metrics, and cancellation stops pending stages", async () => {
  let release;
  let requests = 0;
  const n = node("a"),
    user = { _id: "user//a", domain: "", siteadmin: 0xffffffff };
  const ctx = { user, domain: { id: "" }, ws: { readyState: 1 } },
    gp = {
      users: { [user._id]: user },
      wsagents: {
        "node//a": {
          authenticated: 2,
          send() {
            throw Error("Dashboard must not sample");
          },
        },
      },
      meshes: {},
      GetNodeWithRights(d, u, id, cb) {
        cb(n, 1, true);
      },
    };
  const ph = {
      parent: {
        db: {
          GetAllType(type, cb) {
            cb(null, [n]);
          },
        },
      },
    },
    messages = [];
  const monitor = {
    nodes: new Map(),
    send(ctx, data) {
      messages.push(data);
    },
    historyService: {
      policies: new Map(),
      policy: () => null,
      store: {
        call: async () => {
          requests++;
          return new Promise((ok) => (release = ok));
        },
      },
    },
  };
  const overview = new Overview(ph, monitor);
  const pending = overview.request({ requestId: "cancel", filters }, ctx, gp);
  await new Promise((ok) => setImmediate(ok));
  overview.cancel(ctx);
  release([]);
  await pending;
  assert.equal(requests, 1);
  assert.equal(messages.length, 0);
  overview.close();
});
test("threshold changes and group permissions control rows without changing missing values", () => {
  const n = node("a"),
    now = Date.now(),
    history = {
      policies: new Map([
        [
          "",
          { loadHigh: 80, loadWarning: 70, freeWarning: 25, freeCritical: 12 },
        ],
      ]),
      policy: () => ({ interval: 60 }),
    };
  const result = snapshot(
    [n],
    new Map([[n._id, { time: now, cpu: 81, ram: null, disk: 50, free: 24 }]]),
    { wsagents: { [n._id]: { authenticated: 2 } }, meshes: {} },
    history,
    filters,
    now,
  );
  assert.equal(result.statistics.high, 1);
  assert.equal(result.statistics.monitored, 1);
  assert.equal(result.statistics.ram, null);
  assert.equal(result.rows[0].lowSpace, true);
});

test("ordinary viewers need dashboard, Live and History grants for each device", async () => {
  const n = node("allowed"),
    user = { _id: "user//ordinary", domain: "", siteadmin: 0 },
    ctx = { user, domain: { id: "" }, ws: { readyState: 1 } };
  const gp = {
    users: { [user._id]: user },
    meshes: {},
    wsagents: {},
    GetNodeWithRights(d, u, id, cb) {
      cb(n, 1, true);
    },
  };
  let dashboard = true;
  const ph = {
    parent: {
      db: {
        GetAllType(type, cb) {
          cb(null, [n, node("other", "foreign")]);
        },
      },
    },
    pluginPermissions: { performance: {} },
    checkPluginPermission: (u, p, permission) =>
      permission !== "can_view_dashboard" || dashboard,
  };
  const messages = [],
    overview = new Overview(ph, {
      nodes: new Map(),
      send(ctx, data) {
        messages.push(data);
      },
      historyService: {
        policies: new Map(),
        policy: () => null,
        store: { call: async () => [] },
      },
    });
  await overview.request({ requestId: "allowed", filters }, ctx, gp);
  assert.equal(messages[0].result.statistics.total, 1);
  dashboard = false;
  await overview.request({ requestId: "denied", filters }, ctx, gp);
  assert.equal(messages[1].result.statistics.total, 0);
  assert.deepEqual(messages[1].result.groups, []);
  overview.close();
});
test("moving a computer between groups rechecks native group rights before delivery", async () => {
  const n = node("moved"),
    user = { _id: "user//viewer", domain: "", siteadmin: 0 },
    ctx = { user, domain: { id: "" }, ws: { readyState: 1 } };
  const gp = {
    users: { [user._id]: user },
    meshes: {},
    wsagents: {},
    GetNodeWithRights(d, u, id, cb) {
      cb(n, 1, true);
    },
  };
  const ph = {
    parent: {
      db: {
        GetAllType(type, cb) {
          cb(null, [n]);
        },
      },
    },
    pluginPermissions: { performance: {} },
    checkPluginPermission: (u, p, permission, id, group) => group === "mesh//g",
  };
  const messages = [],
    overview = new Overview(ph, {
      nodes: new Map(),
      send(ctx, data) {
        messages.push(data);
      },
      historyService: {
        policies: new Map(),
        policy: () => null,
        store: {
          call: async () => {
            n.meshid = "mesh//other";
            return [];
          },
        },
      },
    });
  await overview.request({ requestId: "move", filters }, ctx, gp);
  assert.equal(messages[0].result.statistics.total, 0);
  assert.deepEqual(messages[0].result.rows, []);
  overview.close();
});
