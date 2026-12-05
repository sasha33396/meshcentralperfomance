'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const factory = require('../performance').performance;
test('reload closes the previous monitor and disable closes the detached owner', async () => {
    const ph = { plugins: {}, registerPermissions(plugin, permissions) {
        assert.equal(plugin, 'performance'); assert.equal(permissions.can_view.default, 'denied');
    } };
    const first = factory(ph); ph.plugins.performance = first;
    const old = ph._performanceMonitor;
    const second = factory(ph); ph.plugins.performance = second;
    assert.equal(old.closed, true);
    const current = ph._performanceMonitor;
    delete ph.plugins.performance;
    await new Promise(resolve => setTimeout(resolve, 600));
    assert.equal(current.closed, true);
    assert.equal(current.nodes.size, 0);
});
