'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const harness = require('./helpers/client-harness');
test('ten minutes at 3s with card refresh every 60s keeps a moving five-minute window', () => {
    const f = harness();
    for (let second = 3; second <= 600; second += 3) {
        f.advance(3000); f.receive({ sample: f.sample() });
        if (second % 60 === 0) {
            const before = f.api.state.data.length, unsubscribes = f.messages.filter(x => x.op === 'unsubscribe').length;
            f.refresh(); f.advance(0);
            assert.equal(f.api.state.data.length, before, `refresh at ${second}s`);
            assert.equal(f.messages.filter(x => x.op === 'unsubscribe').length, unsubscribes);
        }
        assert.ok(f.api.state.data.length >= Math.min(second / 3, 100));
        assert.ok(f.api.state.data.length <= 101);
    }
    f.advance(1000);
    assert.equal(f.api.state.data.length, 100);
    assert.equal(f.messages.filter(x => x.op === 'subscribe').length, 1);
    assert.equal(f.intervals(), 1); assert.equal(f.listeners(), 3);
});
test('missing DOM and active class settle before checking a real tab switch', () => {
    const f = harness(); f.receive({ sample: f.sample() });
    f.refresh(500); f.advance(750);
    assert.equal(f.api.state.data.length, 1);
    assert.equal(f.messages.filter(x => x.op === 'unsubscribe').length, 0);
    f.env.pluginHandler.callPluginPage('eventlog'); f.advance(1500);
    assert.equal(f.api.state.active, false);
    assert.equal(f.messages.at(-1).reason, 'tab-switch');
    f.env.pluginHandler.callPluginPage('meshPerformance'); f.advance(300);
    assert.equal(f.api.state.active, true); assert.equal(f.api.state.data.length, 1);
});
test('empty/repeated history merges without duplicates and clear remains private', () => {
    const a = harness(), b = harness();
    const sample = a.sample(); a.receive({ sample }); b.receive({ sample: b.sample() });
    a.receive({ history: [] }); a.receive({ history: [sample], sample });
    assert.equal(a.api.state.data.length, 1);
    a.api.state.root.querySelectorAll('button')[1].click();
    a.receive({ history: [sample] }); assert.equal(a.api.state.data.length, 0);
    assert.equal(b.api.state.data.length, 1);
    a.advance(3000); a.receive({ sample: a.sample() }); assert.equal(a.api.state.data.length, 1);
});
test('lease expiry, control websocket reconnect, Pause/Resume and node changes retain isolation', () => {
    const f = harness(); f.receive({ sample: f.sample() });
    f.receive({ status: 'expired' }); f.advance(10);
    assert.equal(f.api.state.paused, false); assert.equal(f.api.state.data.length, 1);
    f.env.meshserver.State = 0; f.advance(250); assert.equal(f.api.state.reconnecting, true);
    f.env.meshserver.State = 2; f.advance(300); assert.equal(f.api.state.active, true);
    assert.equal(f.api.state.data.length, 1);
    f.api.state.pauseEl.click(); assert.equal(f.api.state.active, false);
    f.advance(3000); f.api.state.pauseEl.click(); f.advance(10); assert.equal(f.api.state.data.length, 1);
    f.env.currentNode = { _id: 'node/foreign/b' }; f.advance(300);
    assert.equal(f.api.state.data.length, 0);
    f.receive({ nodeid: 'node//a', sample: f.sample() }); assert.equal(f.api.state.data.length, 0);
});
test('permission revocation stops receiving and erases accessible data and UI immediately', () => {
    const f = harness(); f.receive({ sample: f.sample() }); f.receive({ status: 'denied' });
    assert.equal(f.api.state.data.length, 0); assert.equal(f.api.state.paused, true);
    assert.equal(f.api.state.statusEl.textContent, 'Access denied');
    f.receive({ sample: f.sample() }); assert.equal(f.api.state.data.length, 0);
});
test('bootstrap, single-point charts, fills, tooltip, CPU meter and themes', () => {
    const f = harness(); f.receive({ sample: f.sample() });
    let s = f.api.state;
    assert.ok(s.cards.cpu.canvas.context.ops.some(op => op[0] === 'arc'));
    assert.ok(s.cards.cpu.canvas.context.ops.some(op => op[0] === 'fill'));
    assert.equal(s.coresEl.querySelector('.fill').style.width, '20%');
    s.cards.cpu.canvas.onmousemove({ clientX: 490 });
    assert.equal(s.cards.cpu.tooltip.hidden, false); assert.ok(s.cards.cpu.tooltip.textContent.includes('20.0%'));
    f.env.document.body.classList.add('night'); f.advance(1000); assert.equal(s.mounted.hasAttribute('data-dark'), true);
    f.env.document.body.classList.remove('night'); f.advance(1000); assert.equal(s.mounted.hasAttribute('data-dark'), false);
    f.env.userinfo = null;
    for (let i = 0; i < 10; i++) { f.api.onWebUIStartupEnd(); f.api.onDeviceRefreshEnd(); f.advance(10); }
    s = f.api.state; assert.equal(s.data.length, 1); assert.equal(f.intervals(), 1); assert.equal(f.listeners(), 3);
    f.env.window.__meshPerformanceCleanup(); assert.equal(f.timers.size, 0); assert.equal(f.listeners(), 0);
});
test('debug is opt-in and logs contain only event/reason/count, never transport identifiers', () => {
    const f = harness(); f.receive({ sample: f.sample() }); assert.equal(f.logs.length, 0);
    f.api.debug = true; f.refresh(); f.advance(10); f.advance(5000);
    const logs = JSON.stringify(f.logs); assert.ok(logs.includes('heartbeat'));
    assert.ok(!logs.includes('node//a')); assert.ok(!logs.includes('token'));
});
test('long measurement gaps form separate filled segments and visible isolated points', () => {
    const f = harness(); f.receive({ sample: f.sample({ timestamp: f.sample().timestamp - 30000 }) });
    f.receive({ sample: f.sample() });
    const ops = f.api.state.cards.cpu.canvas.context.ops;
    assert.equal(ops.filter(op => op[0] === 'arc').length, 2);
    assert.equal(f.api.state.countEl.textContent, '2 / 100 samples');
});

test('redesigned UI reuses processor tiles and preserves collapsed sections across refresh and bootstrap', () => {
    const f = harness();
    f.receive({ sample: f.sample() });
    const state = f.api.state, tile = state.coresEl.children[0];
    f.advance(3000); f.receive({ sample: f.sample() });
    assert.equal(state.coresEl.children[0], tile);
    const section = state.root.querySelector('.processor-section');
    section.open = false; section.ontoggle();
    state.accumulated = true;
    f.refresh(); f.advance(0);
    assert.equal(state.root.querySelector('.processor-section').open, false);
    f.api.onWebUIStartupEnd(); f.api.onDeviceRefreshEnd(); f.advance(0);
    assert.equal(f.api.state.accumulated, true);
    assert.equal(f.api.state.root.querySelector('.processor-section').open, false);
    assert.equal(f.api.state.root.querySelectorAll('canvas').length, 5);
    assert.equal(f.intervals(), 1);
});


test('Performance preserves its own scroll offset across metrics and card reconstruction', () => {
    const f = harness(); f.receive({sample:f.sample()});
    const state = f.api.state;
    state.viewport.scrollTop = 320; state.viewport.onscroll();
    f.advance(3000); f.receive({sample:f.sample()});
    assert.equal(state.viewport.scrollTop, 320);
    f.refresh(); f.advance(0);
    assert.equal(state.viewport.scrollTop, 320);
    f.api.onWebUIStartupEnd(); f.api.onDeviceRefreshEnd(); f.advance(0);
    assert.equal(f.api.state.viewport.scrollTop, 320);
    assert.equal(f.intervals(), 1);
});
