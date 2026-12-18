"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict"),
  { EventEmitter } = require("node:events");
const { Tasks, normalize } = require("../lib/tasks");
const processRow = () => ({
  name: "worker.exe",
  pid: 42,
  ppid: 1,
  threads: 8,
  created: "1:2",
  start: 1000,
  uptime: 10,
  cpu: null,
  workingSet: 10000,
  privateBytes: 9000,
  read: null,
  write: null,
  accessible: true,
});
const data = (rows = [processRow()], now = 10000) => ({
  protocol: 1,
  timestamp: now,
  rows,
  incomplete: false,
});
function fixture() {
  let now = 10000,
    allowed = true;
  const sent = [],
    commands = [];
  const gp = { wsagents: {} },
    id = "node//a";
  const agent = {
    dbNodeKey: id,
    authenticated: 2,
    send(c) {
      commands.push(JSON.parse(c));
    },
  };
  gp.wsagents[id] = agent;
  const service = new Tasks(
    {},
    (ctx, message) => sent.push({ ctx, ...message }),
    { now: () => now, access: async () => (allowed ? { _id: id } : null) },
  );
  const ctx = () => {
    const ws = new EventEmitter();
    ws.readyState = 1;
    return { ws, user: { _id: "user//a" }, domain: { id: "" } };
  };
  const request = (c, viewer) =>
    service.request(
      {
        op: "tasks-subscribe",
        kind: "processes",
        nodeid: id,
        interval: 5,
        ...c,
      },
      viewer,
      gp,
    );
  const result = (c = {}) =>
    service.result(
      {
        op: "tasks-result",
        kind: "processes",
        token: commands.at(-1)?.token,
        status: "ok",
        data: data(undefined, now),
        ...c,
      },
      agent,
      gp,
    );
  return {
    service,
    ctx,
    request,
    result,
    commands,
    sent,
    gp,
    agent,
    advance: (n) => (now += n),
    revoke: () => (allowed = false),
  };
}
test("task payloads retain missing rates, separate WS/private and discard secrets", () => {
  const raw = processRow();
  raw.commandLine = "secret";
  raw.environment = { password: "secret" };
  const clean = normalize(data([raw]), "processes", 10000);
  assert.equal(clean.rows[0].cpu, null);
  assert.equal(clean.rows[0].workingSet, 10000);
  assert.equal(clean.rows[0].privateBytes, 9000);
  assert.ok(!JSON.stringify(clean).includes("secret"));
  assert.equal(normalize(data([raw, raw]), "processes", 10000), null);
  assert.equal(
    normalize(data([{ ...raw, cpu: 101 }]), "processes", 10000),
    null,
  );
  assert.equal(
    normalize(data([{ ...raw, read: -1 }]), "processes", 10000),
    null,
  );
  assert.equal(
    normalize(data(Array(2049).fill(raw)), "processes", 10000),
    null,
  );
  const s = {
    name: "Spooler",
    displayName: "Print Spooler",
    state: 2,
    pid: null,
    startType: 2,
    delayed: true,
    configTime: 1000,
  };
  assert.equal(normalize(data([s]), "services", 10000).rows[0].state, 2);
  assert.equal(normalize(data([{ ...s, state: 8 }]), "services", 10000), null);
});
test("two viewers share a single pending request at the fastest permitted interval", async () => {
  const f = fixture(),
    a = f.ctx(),
    b = f.ctx();
  await f.request({}, a);
  await f.request({ interval: 3 }, b);
  await f.service.tick();
  assert.equal(f.commands.length, 1);
  await f.service.tick();
  assert.equal(f.commands.length, 1);
  await f.result();
  assert.equal(f.sent.filter((m) => m.data).length, 2);
  f.advance(3000);
  await f.service.tick();
  assert.equal(f.commands.length, 2);
  await f.result();
  f.service.close();
  assert.equal(a.ws.listenerCount("close"), 0);
  assert.equal(b.ws.listenerCount("close"), 0);
});
test("close, lease expiry and disconnect stop collection; reconnect ignores old-agent results", async () => {
  const f = fixture(),
    a = f.ctx();
  await f.request({}, a);
  await f.service.tick();
  const oldToken = f.commands[0].token;
  delete f.gp.wsagents["node//a"];
  await f.service.tick();
  assert.equal(f.sent.at(-1).status, "offline");
  const replacement = { ...f.agent };
  f.gp.wsagents["node//a"] = replacement;
  await f.result({ token: oldToken });
  assert.equal(f.sent.at(-1).status, "offline");
  f.advance(20001);
  await f.service.tick();
  assert.equal(f.service.sessions.size, 0);
  assert.equal(f.commands.length, 1);
  f.advance(300001);
  await f.service.tick();
  assert.equal(f.service.nodes.size, 0);
  f.service.close();
});
test("revoked rights clear viewers and block the next agent collection", async () => {
  const f = fixture(),
    a = f.ctx();
  await f.request({}, a);
  await f.service.tick();
  f.revoke();
  await f.result();
  assert.equal(f.sent.at(-1).status, "denied");
  assert.equal(f.sent.at(-1).data, undefined);
  assert.equal(f.service.sessions.size, 0);
  f.advance(30000);
  await f.service.tick();
  assert.equal(f.commands.length, 1);
  f.service.close();
});
test("read-only request whitelist and per-kind intervals reject commands and unsafe routes", async () => {
  const f = fixture(),
    a = f.ctx();
  for (const c of [
    { op: "kill" },
    { kind: "services", interval: 3 },
    { routeToNode: true },
    { op: "tasks-subscribe", interval: 1 },
    { nodeid: "node/other/../../" },
  ])
    await f.request(c, a);
  await f.service.tick();
  assert.equal(f.commands.length, 0);
  await f.request({ kind: "services", interval: 15 }, a);
  await f.service.tick();
  assert.equal(f.commands[0].kind, "services");
  f.service.close();
});
test("manual refresh coalesces, unsubscribed results are discarded, and old core times out honestly", async () => {
  const f = fixture(),
    a = f.ctx();
  await f.request({}, a);
  await f.service.tick();
  f.advance(10001);
  await f.service.tick();
  assert.equal(
    f.sent.some((m) => m.status === "core-update-required"),
    true,
  );
  await f.result();
  await f.request({ op: "tasks-unsubscribe" }, a);
  await f.result();
  const n = f.commands.length;
  f.advance(10000);
  await f.service.tick();
  assert.equal(f.commands.length, n);
  f.service.close();
});
test("ordinary task access requires explicit per-kind grants and native/domain visibility", async () => {
  const user = { _id: "user//a", domain: "", siteadmin: 0 },
    node = { _id: "node//a", domain: "", meshid: "mesh//g" };
  let grant = false;
  const gp = {
    users: { [user._id]: user },
    wsagents: {},
    GetNodeWithRights(d, u, id, cb) {
      cb(node, 1, true);
    },
  };
  const ph = {
    pluginPermissions: { performance: {} },
    checkPluginPermission(u, p, name) {
      assert.equal(name, "can_view_processes");
      return grant;
    },
  };
  const ws = new EventEmitter();
  ws.readyState = 1;
  const ctx = { ws, user, domain: { id: "" } },
    sent = [];
  const service = new Tasks(ph, (c, m) => sent.push(m));
  const c = {
    op: "tasks-subscribe",
    kind: "processes",
    nodeid: node._id,
    interval: 5,
  };
  await service.request(c, ctx, gp);
  assert.equal(sent.at(-1).status, "denied");
  grant = true;
  await service.request(c, ctx, gp);
  assert.equal(service.sessions.size, 1);
  await service.request({ ...c, nodeid: "node/foreign/a" }, ctx, gp);
  assert.equal(service.sessions.size, 0);
  service.close();
});
