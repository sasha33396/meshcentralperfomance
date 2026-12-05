/* MeshAgent/Duktape module: deliberately ES5, no Node-only APIs. */
'use strict';
var busy = false;
var last = 0;
function send(token, status, sample) {
    require('MeshAgent').SendCommand(JSON.stringify({ action: 'plugin', plugin: 'performance',
        op: 'result', token: token, status: status, sample: sample }));
}
module.exports.consoleaction = function (command) {
    if (!command || command.op !== 'sample' || typeof command.token !== 'string' ||
        !/^[a-f0-9]{32}$/.test(command.token)) return;
    var token = command.token;
    if (process.platform !== 'win32') { send(token, 'unsupported'); return; }
    if (busy || Date.now() - last < 1800) { send(token, 'busy'); return; }
    busy = true;
    last = Date.now();
    try {
        var sys = require('sysinfo');
        var pending = sys.cpuUtilization();
        if (!pending || typeof pending.then !== 'function') throw new Error('CPU unavailable');
        pending.then(function (cpu) {
            try {
                var ram = sys.memUtilization();
                send(token, 'ok', { timestamp: Date.now(), cpu: cpu.total, cpus: cpu.cpus,
                    total: Number(ram.MemTotal), free: Number(ram.MemFree), memory: ram.percentConsumed });
            } catch (_) { send(token, 'error'); }
            busy = false;
        }, function () { busy = false; send(token, 'error'); });
    } catch (_) { busy = false; send(token, 'error'); }
};
