'use strict';
module.exports.performance = function (parent) {
    const Monitor = require('./monitor');
    if (parent._performanceMonitor) parent._performanceMonitor.close();
    const obj = {};
    const monitor = new Monitor(parent);
    monitor.owner = obj;
    parent._performanceMonitor = monitor;
    obj.server_startup = function () {
        if (typeof parent.registerPermissions === 'function') parent.registerPermissions('performance', {
            can_view: { title: 'Performance: view', desc: 'View live CPU and RAM for accessible devices', default: 'denied' }
        });
    };
    obj.version = require('../config.json').version;
    obj.server_startup();
    obj.serveraction = function (command, context, webserver) {
        if (!command || !context || command.plugin !== 'performance') return;
        const work = context.user ? monitor.request(command, context, webserver) : monitor.result(command, context, webserver);
        work.catch(() => {});
    };
    obj.exports = ['onWebUIStartupEnd', 'onDeviceRefreshEnd', 'receive', '_pluginPermissions'];
    obj._pluginPermissions = function () { return { can_view: 'Performance: view CPU and RAM' }; };
    require('../views/client').attach(obj);
    return obj;
};
