'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const access = require('../lib/access');
function fixture() {
    const user = { _id: 'user//a', domain: '', siteadmin: 0 };
    const ctx = { user, domain: { id: '' }, ws: { readyState: 1 } };
    const node = { _id: 'node//a', domain: '', meshid: 'mesh//real' };
    const gp = { users: { [user._id]: user }, GetNodeWithRights(d, u, id, cb) { cb(node, 1, true); } };
    const ph = { pluginPermissions: { performance: {} }, checkPluginPermission() { return false; } };
    return { user, ctx, node, gp, ph };
}
test('default deny; explicit plugin permission and native device rights required', async () => {
    const f = fixture();
    assert.equal(await access(f.ph, f.ctx, f.gp, 'node//a'), null);
    f.ph.checkPluginPermission = (user, plugin, permission, nodeid, meshid) => {
        assert.equal(plugin, 'performance'); assert.equal(permission, 'can_view');
        assert.equal(meshid, 'mesh//real'); return true;
    };
    assert.equal(await access(f.ph, f.ctx, f.gp, 'node//a'), f.node);
    f.gp.GetNodeWithRights = (d, u, id, cb) => cb(f.node, 0, false);
    assert.equal(await access(f.ph, f.ctx, f.gp, 'node//a'), null);
});
test('admin still cannot cross domain, spoof node or use a closed session', async () => {
    const f = fixture(); f.user.siteadmin = 0xFFFFFFFF;
    assert.equal(await access(f.ph, f.ctx, f.gp, 'node//a'), f.node);
    assert.equal(await access(f.ph, f.ctx, f.gp, 'node/foreign/a'), null);
    assert.equal(await access(f.ph, f.ctx, f.gp, 'node//other'), null);
    f.ctx.ws.readyState = 3;
    assert.equal(await access(f.ph, f.ctx, f.gp, 'node//a'), null);
});
test('deleted users and missing permission registration fail closed', async () => {
    const f = fixture(); delete f.gp.users[f.user._id];
    assert.equal(await access(f.ph, f.ctx, f.gp, 'node//a'), null);
    f.gp.users[f.user._id] = f.user;
    delete f.ph.pluginPermissions;
    assert.equal(await access(f.ph, f.ctx, f.gp, 'node//a'), null);
});
