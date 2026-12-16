'use strict';
// Pass the output to an isolated MeshAgent binary as its -b64exec argument.
const fs = require('fs');
const source = fs.readFileSync('modules_meshcore/win-performance-native.js', 'utf8');
const program = 'addModule("win-performance-native",' + JSON.stringify(source) + ');\n' + String(function () {
    try {
        var native = require('win-performance-native'), started = Date.now(), index = 0;
        function sample() {
            var network = native.network(Date.now()), volumes = native.volumes(Date.now());
            native.disks(function (disks) {
                console.log(JSON.stringify({ index: index++, elapsedMs: Date.now() - started,
                    disks: disks && disks.map(function (row) {
                        delete row.name; return row;
                    }), volumeCount: volumes && volumes.length,
                    linkCount: network && network.length, rates: network && network.filter(function (row) {
                        return row.rx !== null && row.tx !== null;
                    }).length }));
                if (index >= 4) process.exit(0);
                else setTimeout(sample, 2250);
            });
        }
        sample();
    } catch (error) { console.log(String(error)); process.exit(1); }
}).replace(/^function \(\) \{/, ' (function () {') + ')();';
process.stdout.write(Buffer.from(program).toString('base64'));
