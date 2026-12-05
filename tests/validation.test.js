'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { metric, request } = require('../lib/validation');
const History = require('../lib/buffer');
const sample = (now = Date.now()) => ({ timestamp: now, cpu: 35, cpus: [20, 50], total: 16 * 1024 ** 3,
    free: 8 * 1024 ** 3, memory: 50 });
module.exports = { sample };
test('normalize RAM bytes, used RAM and logical CPU count', () => {
    const m = metric(sample());
    assert.equal(m.used, 8 * 1024 ** 3);
    assert.equal(m.logicalProcessors, 2);
    assert.equal(m.memory, 50);
});
test('reject invalid, oversized and inconsistent metrics', () => {
    for (const patch of [{ cpu: NaN }, { cpu: -1 }, { cpu: 101 }, { cpus: [] }, { cpus: [null] },
        { cpus: Array(1025).fill(1) }, { free: -1 }, { total: '100' }, { total: 0 },
        { total: Number.MAX_SAFE_INTEGER + 1 }, { memory: 90 }, { timestamp: 0 }, { extra: 'x'.repeat(65536) }]) {
        assert.equal(metric({ ...sample(), ...patch }), null, JSON.stringify(patch).slice(0, 100));
    }
});
test('request validation limits operations, nodes, size and intervals', () => {
    const c = { action: 'plugin', plugin: 'performance', op: 'subscribe', nodeid: 'node//a', interval: 3 };
    assert.equal(request(c), true);
    for (const patch of [{ interval: 1 }, { interval: '3' }, { nodeid: 'node//a/b' }, { op: 'eval' },
        { routeToNode: true }, { payload: 'x'.repeat(2000) }]) assert.equal(request({ ...c, ...patch }), false);
});
test('history remains bounded after 100000 samples and evicts by reception time', () => {
    const h = new History();
    for (let i = 0; i < 100000; i++) h.push(sample(i), i);
    assert.equal(h.values(100000).length, 150);
    assert.equal(h.values(500000).length, 0);
});
