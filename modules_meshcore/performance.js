/* MeshAgent/Duktape module: deliberately ES5, no Node-only APIs. */
'use strict';
var busy = false;
var last = 0;
function send(token, status, sample) {
    require('MeshAgent').SendCommand(JSON.stringify({ action: 'plugin', plugin: 'performance',
        op: 'result', token: token, status: status, sample: sample }));
}
module.exports.consoleaction = function (command) {
    if (command && command.op === 'tasks-sample' && typeof command.token === 'string' && /^[a-f0-9]{32}$/.test(command.token) &&
        (command.kind === 'processes' || command.kind === 'services')) {
        var tasksSend = function (data, error) {
            if (data) { while (JSON.stringify(data).length > 200000 && data.rows.length) { data.rows.length = Math.floor(data.rows.length * 0.8); data.incomplete = true; } }
            require('MeshAgent').SendCommand(JSON.stringify({action:'plugin',plugin:'performance',op:'tasks-result',kind:command.kind,token:command.token,status:error || 'ok',data:data}));
        };
        if (process.platform !== 'win32') { tasksSend(null, 'unsupported'); return; }
        try { require('win-task-native').collect(command.kind, command.refreshConfig === true, tasksSend); } catch (_) { tasksSend(null, 'core-update-required'); }
        return;
    }
    if (!command || command.op !== 'sample' || typeof command.token !== 'string' ||
        !/^[a-f0-9]{32}$/.test(command.token)) return;
    var token = command.token;
    if (process.platform !== 'win32') { send(token, 'unsupported'); return; }
    if (busy || Date.now() - last < 1800) { send(token, 'busy'); return; }
    busy = true;
    last = Date.now();
    var sample = { protocol: 2, timestamp: last, cpu: null, cpus: null, total: null, free: null, memory: null,
        disks: null, volumes: null, network: null };
    var finished = false;
    function finish() {
        if (finished) return;
        finished = true;
        busy = false;
        if (sample.cpu === null && sample.total === null && !sample.disks && !sample.volumes && !sample.network) {
            send(token, 'error');
        } else send(token, 'ok', sample);
    }
    function extras() {
        var native;
        try { native = require('win-performance-native'); } catch (_) { finish(); return; }
        try { sample.volumes = native.volumes(Date.now()); } catch (_) {}
        try { sample.network = native.network(Date.now(), command.resetNetwork === true); } catch (_) {}
        try { native.disks(function (disks) { sample.disks = disks; finish(); }); } catch (_) { finish(); }
    }
    try {
        var sys = require('sysinfo');
        try {
            var ram = sys.memUtilization();
            sample.total = Number(ram.MemTotal); sample.free = Number(ram.MemFree); sample.memory = ram.percentConsumed;
        } catch (_) {}
        var pending = sys.cpuUtilization();
        if (!pending || typeof pending.then !== 'function') throw new Error('CPU unavailable');
        pending.then(function (cpu) {
            if (cpu) { sample.cpu = cpu.total; sample.cpus = cpu.cpus; }
            extras();
        }, extras);
    } catch (_) { if (busy) extras(); }
};
