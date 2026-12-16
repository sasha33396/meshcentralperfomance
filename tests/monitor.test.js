'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const Monitor = require('../lib/monitor');
function fixture(options = {}) {
    let now = Date.now(), allowed = true;
    const commands = [];
    const agent = { dbNodeKey: 'node//a', authenticated: 2, send(c) { commands.push(JSON.parse(c)); } };
    const gp = { wsagents: { 'node//a': agent } };
    const m = new Monitor({}, { timer: false, now: () => now, access: async () => allowed ? {} : null, ...options });
    function ctx() {
        const ws = new EventEmitter(); ws.readyState = 1; ws.messages = [];
        ws.send = c => ws.messages.push(JSON.parse(c));
        return { user: {}, ws };
    }
    const c = { action: 'plugin', plugin: 'performance', op: 'subscribe', nodeid: 'node//a', interval: 3 };
    function result(patch = {}) {
        return { op: 'result', token: commands.at(-1).token, status: 'ok',
            sample: { timestamp: now, cpu: 50, cpus: [50], total: 100, free: 50, memory: 50 }, ...patch };
    }
    return { m, gp, agent, commands, ctx, c, result, advance: n => { now += n; }, deny: () => { allowed = false; } };
}
test('two administrators share one collector; fastest interval; no overlap', async () => {
    const f = fixture(), a = f.ctx(), b = f.ctx();
    await f.m.request(f.c, a, f.gp);
    await f.m.request({ ...f.c, interval: 2 }, b, f.gp);
    assert.equal(f.commands.length, 1);
    f.advance(4000); await f.m.tick(); assert.equal(f.commands.length, 1);
    await f.m.result(f.result(), f.agent, f.gp);
    assert.equal(a.ws.messages.at(-1).sample.cpu, 50);
    assert.equal(b.ws.messages.at(-1).sample.cpu, 50);
    await f.m.tick(); assert.equal(f.commands.length, 2);
    await f.m.result(f.result(), f.agent, f.gp);
    f.advance(1999); await f.m.tick(); assert.equal(f.commands.length, 2);
    f.advance(1); await f.m.tick(); assert.equal(f.commands.length, 3);
    f.m.close();
});
test('cached history survives unsubscribe/expiry, is authorized on restore, and polling stops when idle', async () => {
    const f = fixture(), a = f.ctx(), b = f.ctx();
    await f.m.request(f.c, a, f.gp); await f.m.result(f.result(), f.agent, f.gp);
    await f.m.request({ ...f.c, op: 'unsubscribe', reason: 'pause' }, a, f.gp);
    f.advance(10000); await f.m.tick(); assert.equal(f.commands.length, 1);
    await f.m.request(f.c, b, f.gp); assert.equal(b.ws.messages[0].history.length, 1);
    f.deny(); await f.m.request(f.c, a, f.gp);
    assert.equal(a.ws.messages.at(-1).status, 'denied'); assert.equal(a.ws.messages.at(-1).history, undefined);
    f.m.close();
});
test('lease expiry is recoverable, not an access denial, including expiry during an access lookup', async () => {
    const f = fixture(), a = f.ctx(); await f.m.request(f.c, a, f.gp); await f.m.result(f.result(), f.agent, f.gp);
    let release; f.m.checkAccess = () => new Promise(resolve => { release = resolve; });
    const delivery = f.m.deliver('node//a', f.m.nodes.get('node//a'), { status: 'online' });
    f.advance(20001); release({}); await delivery;
    assert.equal(a.ws.messages.at(-1).status, 'expired');
    f.m.checkAccess = async () => ({});
    await f.m.request(f.c, a, f.gp); assert.equal(a.ws.messages.findLast(x => x.history).history.length, 1);
    f.m.close();
});
test('ten minutes with two administrators, repeated resubscribe and periodic device refresh retain 100 points', async () => {
    const f = fixture(), a = f.ctx(), b = f.ctx();
    await f.m.request(f.c, a, f.gp); await f.m.request(f.c, b, f.gp);
    for (let second = 3; second <= 600; second += 3) {
        await f.m.result(f.result(), f.agent, f.gp); f.advance(3000);
        if (second % 15 === 0) {
            await f.m.request({ ...f.c, op: 'heartbeat' }, a, f.gp);
            await f.m.request({ ...f.c, op: 'heartbeat' }, b, f.gp);
        }
        if (second % 60 === 0) {
            const state = f.m.nodes.get('node//a');
            await f.m.request(f.c, a, f.gp); await f.m.request(f.c, b, f.gp);
            assert.equal(f.m.nodes.get('node//a'), state);
        }
        await f.m.tick();
    }
    assert.equal(f.m.nodes.size, 1); assert.equal(f.m.sessions.size, 2);
    assert.equal(f.m.nodes.get('node//a').history.items.length, 99); // [now-300s, now) with the oldest boundary excluded
    assert.equal(a.ws.listenerCount('close'), 1); assert.equal(b.ws.listenerCount('close'), 1);
    f.m.close();
});
test('cache is bounded by bytes/nodes and evicts inactive devices and old points', async () => {
    const f = fixture({ cacheNodes: 2, cacheBytes: 300 }), a = f.ctx();
    for (let i = 0; i < 10; i++) {
        const id = 'node//pc' + i;
        const agent = { dbNodeKey: id, authenticated: 2, send(c) { f.commands.push(JSON.parse(c)); } };
        f.gp.wsagents[id] = agent;
        await f.m.request({ ...f.c, nodeid: id }, a, f.gp);
        await f.m.result(f.result(), agent, f.gp);
        await f.m.request({ ...f.c, nodeid: id, op: 'unsubscribe' }, a, f.gp);
        assert.ok(f.m.nodes.size <= 2);
        assert.ok([...f.m.nodes.values()].reduce((sum, state) => sum + state.history.bytes, 0) <= 300);
    }
    f.advance(300001); await f.m.tick(); assert.equal(f.m.nodes.size, 0); f.m.close();
});
test('all-active caches trim oldest samples and refuse excess device states without dropping viewers', async () => {
    const f = fixture({ cacheNodes: 1, cacheBytes: 300 }), a = f.ctx(), b = f.ctx();
    await f.m.request(f.c, a, f.gp);
    for (let i = 0; i < 10; i++) {
        await f.m.result(f.result(), f.agent, f.gp); f.advance(3000);
        await f.m.request({ ...f.c, op: 'heartbeat' }, a, f.gp); await f.m.tick();
    }
    const state = f.m.nodes.get('node//a');
    assert.ok(state.history.bytes <= 300); assert.ok(state.history.items.length > 0);
    await f.m.request({ ...f.c, nodeid: 'node//other' }, b, f.gp);
    assert.equal(b.ws.messages.at(-1).status, 'limit');
    assert.equal(f.m.sessions.size, 1); assert.equal(f.m.nodes.get('node//a').subs.size, 1);
    f.m.close();
});
test('debug logs are disabled by default and do not contain agent tokens or session IDs', async () => {
    const logs = [], f = fixture({ logger: (...args) => logs.push(args) }), a = f.ctx();
    await f.m.request(f.c, a, f.gp); assert.equal(logs.length, 0);
    f.m.debug = true; await f.m.result(f.result(), f.agent, f.gp);
    await f.m.request({ ...f.c, op: 'heartbeat' }, a, f.gp);
    assert.ok(logs.length > 0);
    const text = JSON.stringify(logs); assert.ok(!text.includes(f.commands[0].token)); assert.ok(!text.includes('node//'));
    f.m.close();
});
test('agent identity and token are bound to authenticated server context', async () => {
    const f = fixture(), a = f.ctx(); await f.m.request(f.c, a, f.gp);
    await f.m.result(f.result({ token: 'forged' }), f.agent, f.gp);
    await f.m.result(f.result(), { ...f.agent }, f.gp);
    assert.equal(f.m.nodes.get('node//a').history.items.length, 0);
    await f.m.result(f.result({ nodeid: 'node//foreign' }), f.agent, f.gp);
    assert.equal(a.ws.messages.at(-1).nodeid, 'node//a');
    assert.equal(f.m.nodes.get('node//a').history.items.length, 1);
    f.m.close();
});
test('permission revocation prevents delivery and releases resources', async () => {
    const f = fixture(), a = f.ctx(); await f.m.request(f.c, a, f.gp);
    f.deny(); await f.m.result(f.result(), f.agent, f.gp);
    assert.equal(a.ws.messages.some(x => x.sample), false);
    assert.equal(a.ws.messages.at(-1).status, 'denied');
    assert.equal(f.m.nodes.get('node//a').subs.size, 0); assert.equal(f.m.sessions.size, 0);
    f.advance(300001); await f.m.tick(); assert.equal(f.m.nodes.size, 0);
});
test('close, expiry and unsubscribe release listeners; cached data expires separately', async () => {
    for (const mode of ['close', 'expire', 'unsubscribe', 'shutdown']) {
        const f = fixture(), a = f.ctx(); await f.m.request(f.c, a, f.gp);
        if (mode === 'close') a.ws.emit('close');
        if (mode === 'expire') { f.advance(20001); await f.m.tick(); }
        if (mode === 'unsubscribe') await f.m.request({ ...f.c, op: 'unsubscribe' }, a, f.gp);
        if (mode === 'shutdown') f.m.close();
        assert.equal(f.m.sessions.size, 0, mode);
        f.advance(300001); await f.m.tick(); assert.equal(f.m.nodes.size, 0, mode);
        assert.equal(a.ws.listenerCount('close'), 0, mode); f.m.close();
    }
});
test('offline, reconnect, malformed metrics and timeout states', async () => {
    const f = fixture(), a = f.ctx(); delete f.gp.wsagents['node//a'];
    await f.m.request(f.c, a, f.gp); assert.equal(a.ws.messages.at(-1).status, 'offline');
    f.gp.wsagents['node//a'] = f.agent;
    f.advance(2000); await f.m.tick(); assert.equal(f.commands.length, 1);
    assert.equal(f.commands[0].resetNetwork, true);
    await f.m.result(f.result({ sample: {} }), f.agent, f.gp);
    assert.equal(a.ws.messages.at(-1).status, 'error');
    f.advance(3000); await f.m.tick();
    f.advance(12000); await f.m.tick();
    assert.equal(a.ws.messages.at(-1).status, 'stale');
    f.m.close();
});
test('heartbeats renew lease and rate limiting bounds flood', async () => {
    const f = fixture(), a = f.ctx(); await f.m.request(f.c, a, f.gp);
    f.advance(15000); await f.m.request({ ...f.c, op: 'heartbeat' }, a, f.gp);
    f.advance(10000); await f.m.tick(); assert.equal(f.m.sessions.size, 1);
    const before = a.ws.messages.length;
    for (let i = 0; i < 100; i++) await f.m.request({ ...f.c, op: 'invalid' }, a, f.gp);
    assert.ok(a.ws.messages.length - before <= 30);
    f.m.close();
});
test('pending authorization cannot resurrect an unsubscribed session', async () => {
    const f = fixture(), a = f.ctx();
    let release;
    f.m.checkAccess = () => new Promise(resolve => { release = resolve; });
    const pending = f.m.request(f.c, a, f.gp);
    f.m.checkAccess = async () => ({});
    await f.m.request({ ...f.c, op: 'unsubscribe' }, a, f.gp);
    release({}); await pending;
    assert.equal(f.m.sessions.size, 0); f.m.close();
});
test('changing interval retains server history and the current pending sample', async () => {
    const f = fixture(), a = f.ctx(); await f.m.request(f.c, a, f.gp);
    await f.m.result(f.result(), f.agent, f.gp);
    const state = f.m.nodes.get('node//a');
    await f.m.request({ ...f.c, interval: 2 }, a, f.gp);
    assert.equal(f.m.nodes.get('node//a'), state);
    assert.equal(state.history.items.length, 1);
    assert.equal(a.ws.messages.at(-1).history.length, 1);
    f.m.close();
});
test('lease cleanup is not blocked by a pending authorization lookup', async () => {
    const f = fixture(), a = f.ctx(); await f.m.request(f.c, a, f.gp);
    await f.m.result(f.result(), f.agent, f.gp);
    let release;
    f.m.checkAccess = () => new Promise(resolve => { release = resolve; });
    f.advance(3000); const pending = f.m.tick();
    f.advance(20001); await f.m.tick();
    assert.equal(f.m.sessions.size, 0); assert.equal(f.m.nodes.get('node//a').subs.size, 0);
    release({}); await pending; f.advance(300001); await f.m.tick(); assert.equal(f.m.nodes.size, 0); f.m.close();
});
