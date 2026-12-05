'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const Monitor = require('../lib/monitor');
function fixture() {
    let now = Date.now(), allowed = true;
    const commands = [];
    const agent = { dbNodeKey: 'node//a', authenticated: 2, send(c) { commands.push(JSON.parse(c)); } };
    const gp = { wsagents: { 'node//a': agent } };
    const m = new Monitor({}, { timer: false, now: () => now, access: async () => allowed ? {} : null });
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
    assert.equal(f.m.nodes.size, 0); assert.equal(f.m.sessions.size, 0);
});
test('close, expiry, unsubscribe and shutdown remove listeners and buffers', async () => {
    for (const mode of ['close', 'expire', 'unsubscribe', 'shutdown']) {
        const f = fixture(), a = f.ctx(); await f.m.request(f.c, a, f.gp);
        if (mode === 'close') a.ws.emit('close');
        if (mode === 'expire') { f.advance(20001); await f.m.tick(); }
        if (mode === 'unsubscribe') await f.m.request({ ...f.c, op: 'unsubscribe' }, a, f.gp);
        if (mode === 'shutdown') f.m.close();
        assert.equal(f.m.sessions.size, 0, mode); assert.equal(f.m.nodes.size, 0, mode);
        assert.equal(a.ws.listenerCount('close'), 0, mode); f.m.close();
    }
});
test('offline, reconnect, malformed metrics and timeout states', async () => {
    const f = fixture(), a = f.ctx(); delete f.gp.wsagents['node//a'];
    await f.m.request(f.c, a, f.gp); assert.equal(a.ws.messages.at(-1).status, 'offline');
    f.gp.wsagents['node//a'] = f.agent;
    f.advance(2000); await f.m.tick(); assert.equal(f.commands.length, 1);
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
    assert.equal(f.m.sessions.size, 0); assert.equal(f.m.nodes.size, 0);
    release({}); await pending; f.m.close();
});
