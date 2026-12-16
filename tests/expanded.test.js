'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { metric, SAMPLE_BYTES } = require('../lib/validation');
const harness = require('./helpers/client-harness');
function fixture(timestamp = Date.now()) {
    return { timestamp, cpu: 20, cpus: [20], memory: 50, total: 100, free: 50, protocol: 2,
        disks: [0, 1].map(n => ({ id: 'disk-' + n, name: 'Disk ' + n, activity: 25, read: 1048576,
            write: 0, readIops: 30, writeIops: 0, readMs: 1, writeMs: null, queue: 0 })),
        volumes: [{ id: 'C:', name: '<img src=x>', fs: 'NTFS', total: 1000, free: 400 }],
        network: [{ id: 'a'.repeat(32), name: 'Wi-Fi', type: 71, up: true, virtual: false,
            rx: 1000, tx: 2000, rxLink: 1000000000, txLink: 1000000000 }] };
}
test('old MeshCore remains compatible, v2 categories are independently normalized', () => {
    const raw = fixture(), old = { ...raw }; delete old.protocol;
    assert.equal(metric(old).cpu, 20); assert.equal(metric(old).disks, undefined);
    const sample = metric(raw);
    assert.equal(sample.disks.length, 2); assert.equal(sample.disks[0].readIops, 30);
    assert.equal(sample.volumes[0].percent, 60); assert.equal(sample.network[0].rx, 1000);
    const partial = metric({ ...raw, disks: null, cpu: null, cpus: null });
    assert.equal(partial.disks, null); assert.equal(partial.cpu, null); assert.equal(partial.memory, 50);
});
test('malformed telemetry and limits cannot leak arbitrary fields or invalidate good categories', () => {
    const raw = fixture();
    assert.equal(metric({ ...raw, protocol: 3 }), null);
    assert.equal(metric({ ...raw, padding: 'x'.repeat(SAMPLE_BYTES) }), null);
    for (const revisions of [{ activity: -1 }, { read: Infinity }, { queue: 1e20 }, { id: '__proto__' }, { name: 'x'.repeat(129) }]) {
        const sample = metric({ ...raw, disks: [{ ...raw.disks[0], ...revisions }] });
        assert.equal(sample.disks, null); assert.equal(sample.cpu, 20);
    }
    assert.equal(metric({ ...raw, disks: Array(33).fill(raw.disks[0]) }).disks, null);
    assert.equal(metric({ ...raw, network: Array(65).fill(raw.network[0]) }).network, null);
    assert.equal(metric({ ...raw, network: [{ ...raw.network[0], rx: null }] }).network[0].rx, null);
    assert.equal(metric({ ...raw, network: [{ ...raw.network[0], password: 'drop me' }] }).network[0].password, undefined);
});
test('selectors survive card rebuild, rendering uses text, filtering and node switch clear state', () => {
    const f = harness(), sample = metric(fixture(f.sample().timestamp));
    f.receive({ sample });
    let s = f.api.state;
    s.diskPanel.select.value = 'disk-1'; s.diskPanel.select.onchange();
    assert.equal(s.diskId, 'disk-1'); assert.equal(s.interfaceId, 'a'.repeat(32));
    assert.ok(s.diskPanel.list.children[0].textContent.includes('<img src=x>'));
    assert.equal(s.diskPanel.list.querySelector('img'), undefined);
    f.refresh(); f.advance(0); assert.equal(s.diskPanel.select.value, 'disk-1');
    f.receive({ status: 'denied' }); assert.equal(s.netPanel.list.children.length, 0);
    assert.equal(s.diskPanel.select.children.length, 0);
    f.env.currentNode = { _id: 'node//b' }; f.advance(500);
    assert.equal(s.data.length, 0); assert.equal(s.diskId, null);
});
