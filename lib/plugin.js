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
            can_view: { title: 'Performance: view', desc: 'View live CPU and RAM for accessible devices', default: 'denied' },
            can_view_processes: {title:'Performance: view processes (read only)',default:'denied'},
            can_view_services: {title:'Performance: view services (read only)',default:'denied'},
            can_view_dashboard: {title:'Performance: view dashboard',default:'denied'},
            can_view_history: {title:'Performance: view history',default:'denied'},
            can_manage_settings: {title:'Performance: manage settings',default:'denied'},
            can_delete_history: {title:'Performance: delete history',default:'denied'}
        });
    };
    obj.version = require('../config.json').version;
    obj.server_startup();
    obj.serveraction = function (command, context, webserver) {
        if (!command || !context || command.plugin !== 'performance') return;
        const work = context.user ? monitor.request(command, context, webserver) : monitor.result(command, context, webserver);
        work.catch(() => {});
    };
    obj.exports = ['onWebUIStartupEnd', 'onDeviceRefreshEnd', 'receive', 'historyMount', 'tasksMount', 'overviewStartup', 'goPageStart', 'goPageEnd', '_pluginPermissions'];
    obj._pluginPermissions = function () { return { can_view_processes: 'Performance: view processes (read only)', can_view_services: 'Performance: view services (read only)', can_view_dashboard: 'Performance: view dashboard', can_view: 'Performance: view CPU and RAM', can_view_history: 'Performance: view history', can_manage_settings: 'Performance: manage settings', can_delete_history: 'Performance: delete history' }; };
    require('../views/client').attach(obj);
    require('../views/history-client').attach(obj);
    require('../views/tasks-client').attach(obj);
    require('../views/overview-client').attach(obj);
    const admin=require('./history-admin')(monitor.historyService,parent);
    obj.handleAdminReq=admin;obj.handleAdminPostReq=admin;
    return obj;
};
