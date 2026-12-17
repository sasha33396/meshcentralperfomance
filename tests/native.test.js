'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('modules_meshcore/win-performance-native.js', 'utf8');

function nativeFixture(pointerSize = 8) {
    let rows = [], frees = 0, closes = 0, removes = 0, diskNames = ['0 C:', '1 D:'], pdhFailure = false, badRow = false;
    const timers = new Map(), pendingPdh = [];
    let deferPdh = false;
    function variable(buffer, target) {
        if (buffer.length === 1352) {
            // MeshAgent's Buffer hex conversion returns uppercase.
            buffer.slice = (start, end) => ({
                toString: encoding => Buffer.prototype.toString.call(buffer, encoding, start, end).toUpperCase()
            });
        }
        return { buffer, target, toBuffer: () => buffer, Deref(offset, length) {
            if (length === undefined) return this.target;
            if (this.pointers && this.pointers[offset]) return { Deref: () => this.pointers[offset] };
            const result = buffer.subarray(offset, offset + length);
            if (result.length !== length) throw new Error('Bad memory range');
            return variable(result);
        } };
    }
    const value = Val => ({ Val });
    const more = value(0x800007d2 | 0);
    const ok = value(0);
    const methods = {
        GetIfTable2(out) {
            const table = Buffer.alloc(badRow ? 8 : 8 + rows.length * 1352);
            table.writeUInt32LE(rows.length);
            if (!badRow) rows.forEach((item, index) => {
                const row = table.subarray(8 + index * 1352);
                row.fill(item.id, 12, 28); row.write(item.name || 'Ethernet', 28, 'utf16le');
                row.writeUInt32LE(item.type || 6, 1128); row[1152] = item.virtual ? 0 : 1;
                row.writeUInt32LE(item.up === false ? 2 : 1, 1156);
                row.writeBigUInt64LE(1000000000n, 1192); row.writeBigUInt64LE(2000000000n, 1200);
                row.writeBigUInt64LE(item.rx, 1208); row.writeBigUInt64LE(item.tx, 1280);
            });
            out.target = variable(table); return ok;
        },
        FreeMibTable() { frees++; return ok; },
        PdhOpenQueryW(a, b, out) { out.target = {}; return ok; },
        PdhCloseQuery() { closes++; return ok; },
        PdhRemoveCounter() { removes++; return ok; },
        PdhAddEnglishCounterW(q, path, z, out) { out.target = path; return ok; },
        PdhGetCounterInfoW(handle, z, size, info) {
            if (!info) { size.buffer.writeUInt32LE(128); return more; }
            info.pointers = { [24 + 2 * pointerSize]: handle }; return ok;
        },
        PdhExpandWildCardPathW(z, path, out, length) {
            const data = Buffer.from([...diskNames, '_Total'].map(name => path.text.replace('*', name)).join('\0') + '\0\0', 'utf16le');
            if (!out) { length.buffer.writeUInt32LE(data.length / 2); return more; }
            data.copy(out.buffer); return ok;
        },
        PdhAddCounterW(q, path, z, out) { out.target = path.text; return ok; },
        PdhGetFormattedCounterValue(path, flags, z, out) {
            assert.equal(flags, 0x8200);
            out.buffer.writeUInt32LE(0); out.buffer.writeDoubleLE(path.includes('Idle') ? 80 :
                path.includes('Avg.') ? 0.015 : path.includes('Reads/sec') ? 27 : 5, 8); return ok;
        },
        GetLogicalDrives() { return value(12); },
        GetDriveTypeW(root) { return value(root.text === 'C:\\' ? 3 : 4); },
        GetDiskFreeSpaceExW(root, a, total, free) { total.buffer.writeBigUInt64LE(1000n); free.buffer.writeBigUInt64LE(400n); return value(1); },
        GetVolumeInformationW(root, name, size, a, b, c, fsName) {
            name.buffer.write('Том', 'utf16le'); fsName.buffer.write('NTFS', 'utf16le'); return value(1);
        }
    };
    methods.PdhCollectQueryData = { async() {
        return { then(resolve) {
            if (deferPdh) pendingPdh.push(resolve);
            else resolve(pdhFailure ? value(-1) : ok);
        } };
    } };
    const gm = { PointerSize: pointerSize, CreatePointer: () => variable(Buffer.alloc(pointerSize)),
        CreateVariable(arg) {
            if (typeof arg === 'number') return variable(Buffer.alloc(arg));
            const result = variable(Buffer.from(arg + '\0', 'utf16le')); result.text = arg; return result;
        }, CreateNativeProxy: () => ({ CreateMethod(name) { this[name] = methods[name]; } }) };
    const exports = {};
    vm.runInNewContext(source, { exports, require: () => gm,
        setTimeout(fn, delay) { timers.set(fn, delay); return fn; },
        clearTimeout: fn => timers.delete(fn) });
    return { native: exports, rows: value => { rows = value; }, names: value => { diskNames = value; },
        runTimer(delay) {
            const entry = [...timers].find(([, ms]) => ms === delay);
            assert.ok(entry, 'No timer for ' + delay + ' ms');
            const [fn] = entry;
            timers.delete(fn);
            fn();
        },
        deferPdh: () => { deferPdh = true; }, completePdh: () => pendingPdh.shift()(ok),
        failPdh: () => { pdhFailure = true; }, badRows: () => { badRow = true; },
        frees: () => frees, closes: () => closes, removes: () => removes };
}
test('network uses exact uint64 deltas, elapsed time and safe reset/reconnect handling', () => {
    const f = nativeFixture(), base = 2n ** 63n + 0xfffffffen;
    function set(rx, tx, up = true) { f.rows([{ id: 0xab, rx, tx, up }]); }
    set(base, base);
    const first = f.native.network(1000)[0];
    assert.equal(first.id, 'ab'.repeat(16));
    assert.equal(first.rx, null);
    set(base + 4000n, base + 8000n);
    const next = f.native.network(5000)[0]; assert.equal(next.rx, 1000); assert.equal(next.tx, 2000);
    assert.equal(next.rxLink, 2000000000); assert.equal(next.txLink, 1000000000);
    set(1n, 3n); assert.equal(f.native.network(8000)[0].rx, null);
    set(1n, 3n, false); assert.equal(f.native.network(11000)[0].up, false);
    set(5000n, 6000n); assert.equal(f.native.network(14000)[0].rx, null);
    f.rows([]); assert.equal(f.native.network(17000).length, 0);
    set(6000n, 7000n); assert.equal(f.native.network(20000)[0].rx, null);
    set(8000n, 9000n); assert.equal(f.native.network(38000)[0].rx, null);
    f.badRows(); assert.throws(() => f.native.network(41000), /Bad memory/); assert.equal(f.frees(), 9);
});
test('PDH expands localized instances, converts latency, and closes queries on success and failures', () => {
    for (const size of [4, 8]) {
        const f = nativeFixture(size); let result;
        f.native.disks(x => { result = x; }); assert.equal(result, undefined);
        f.runTimer(1000);
        assert.equal(result.length, 2); assert.equal(result[0].activity, 20); assert.equal(result[0].readMs, 15);
        assert.equal(result[0].readIops, 27); assert.equal(result[0].queue, 5); assert.equal(f.removes(), 8);
        f.names(['2 E:']); f.native.disks(x => { result = x; }); f.runTimer(1000);
        assert.equal(result[0].id, 'disk-2');
        f.native.disks(x => { result = x; }); f.failPdh(); f.runTimer(1000);
        assert.equal(result, null); assert.equal(f.closes(), 3);
        f.native.disks(x => { result = x; }); assert.equal(result, null); assert.equal(f.closes(), 4);
    }
});
test('a stalled PDH call returns a partial sample and closes its query only after Windows responds', () => {
    const f = nativeFixture(), results = [];
    f.deferPdh();
    f.native.disks(result => results.push(result));
    f.runTimer(4000);
    assert.deepEqual(results, [null]);
    assert.equal(f.closes(), 0);
    f.native.disks(result => results.push(result));
    assert.deepEqual(results, [null, null]);
    assert.equal(f.closes(), 0);
    f.completePdh();
    assert.deepEqual(results, [null, null]);
    assert.equal(f.closes(), 1);
});
test('a disk sample that expires between readings closes its idle query', () => {
    const f = nativeFixture(), results = [];
    f.native.disks(result => results.push(result));
    f.runTimer(4000);
    assert.deepEqual(results, [null]);
    assert.equal(f.closes(), 1);
});
test('volumes skip network drives, use Unicode metadata and cache for 45 seconds', () => {
    const f = nativeFixture(), rows = f.native.volumes(1000);
    assert.equal(rows.length, 1); assert.equal(rows[0].id, 'C:'); assert.equal(rows[0].name, 'Том');
    assert.equal(rows[0].fs, 'NTFS'); assert.equal(rows[0].percent, 60);
    assert.equal(f.native.volumes(44000), rows);
    assert.notEqual(f.native.volumes(46000), rows);
});
