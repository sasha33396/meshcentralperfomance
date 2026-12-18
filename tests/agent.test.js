'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const vm = require('vm');
function fixture(platform = 'win32') {
    const sent = []; let resolve, reject, calls = 0, now = 10000;
    const context = { module: { exports: {} }, process: { platform }, Date: { now: () => now },
        require(name) {
            if (name === 'MeshAgent') return { SendCommand: c => sent.push(JSON.parse(c)) };
            if (name === 'sysinfo') return {
                cpuUtilization() { calls++; return { then(a, b) { resolve = a; reject = b; } }; },
                memUtilization: () => ({ MemTotal: '17179869184', MemFree: '8589934592', percentConsumed: 50 })
            };
            throw new Error('Unexpected agent API: ' + name);
        } };
    vm.runInNewContext(fs.readFileSync('modules_meshcore/performance.js', 'utf8'), context);
    const cmd = { op: 'sample', token: 'a'.repeat(32) };
    return { run: c => context.module.exports.consoleaction(c || cmd), sent,
        resolve: () => resolve({ total: 25, cpus: [20, 30] }), reject: () => reject(),
        advance: n => { now += n; }, calls: () => calls };
}
test('agent uses asynchronous sysinfo, converts byte strings and blocks overlapping collection', () => {
    const f = fixture(); f.run(); f.advance(3000); f.run();
    assert.equal(f.calls(), 1); assert.equal(f.sent.at(-1).status, 'busy');
    f.resolve(); assert.equal(f.sent.at(-1).sample.total, 17179869184);
    assert.equal(f.sent.at(-1).sample.cpu, 25);
    f.run(); assert.equal(f.calls(), 2);
});
test('agent rejects malformed commands and reports unsupported OS and failures', () => {
    const unsupported = fixture('linux'); unsupported.run(); assert.equal(unsupported.sent[0].status, 'unsupported');
    const f = fixture(); f.run({ op: 'eval', token: 'a'.repeat(32) }); assert.equal(f.calls(), 0);
    f.run(); f.reject(); assert.equal(f.sent.at(-1).status, 'ok');
    assert.equal(f.sent.at(-1).sample.cpu, null);
    assert.equal(f.sent.at(-1).sample.memory, 50);
    f.advance(2000); f.run(); assert.equal(f.calls(), 2);
});
test('new task adapter reports missing native module while preserving existing Live collection',()=>{
    const f=fixture();f.run({op:'tasks-sample',kind:'processes',token:'a'.repeat(32)});
    assert.equal(f.sent[0].op,'tasks-result');assert.equal(f.sent[0].status,'core-update-required');
    f.run();f.resolve();assert.equal(f.sent.at(-1).op,'result');assert.equal(f.sent.at(-1).status,'ok');
    const other=fixture('linux');other.run({op:'tasks-sample',kind:'services',token:'a'.repeat(32)});assert.equal(other.sent[0].status,'unsupported');
});
