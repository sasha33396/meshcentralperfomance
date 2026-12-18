'use strict';
// gp is MeshCentral's webserver, ctx is the server-created meshuser object.
module.exports = function access(ph, ctx, gp, nodeid, permission = 'can_view') {
    return new Promise(resolve => {
        if (!ctx || !ctx.user || !ctx.domain || !ctx.ws || ctx.ws.readyState !== 1 ||
            !gp || typeof gp.GetNodeWithRights !== 'function' ||
            nodeid.split('/')[1] !== ctx.domain.id) return resolve(null);
        const user = gp.users && gp.users[ctx.user._id];
        if (!user || user.domain !== ctx.domain.id) return resolve(null);
        let finished = false;
        const timer = setTimeout(() => done(null), 3000);
        function done(value) { if (!finished) { finished = true; clearTimeout(timer); resolve(value); } }
        try {
            gp.GetNodeWithRights(ctx.domain, user, nodeid, (node, rights, visible) => {
                try {
                    if (!node || node._id !== nodeid || node.domain !== ctx.domain.id || !visible || !rights ||
                        !ctx.user || gp.users[ctx.user._id] !== user || ctx.ws.readyState !== 1) return done(null);
                    if ((user.siteadmin >>> 0) === 0xFFFFFFFF) return done(node);
                    if (!ph.pluginPermissions || !ph.pluginPermissions.performance ||
                        typeof ph.checkPluginPermission !== 'function') return done(null);
                    done([].concat(permission).every(name => ph.checkPluginPermission(user, 'performance', name, node._id, node.meshid) === true) ? node : null);
                } catch (_) { done(null); }
            });
        } catch (_) { done(null); }
    });
};
