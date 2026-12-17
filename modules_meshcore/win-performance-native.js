/* Windows MeshAgent/Duktape. Layout assertions live in scripts/windows-abi.c. */
'use strict';
var GM = require('_GenericMarshal');
if (GM.PointerSize !== 4 && GM.PointerSize !== 8) throw new Error('Unsupported pointer ABI');
var libraries = {};
function api(dll, methods) {
    if (!libraries[dll]) {
        var proxy = GM.CreateNativeProxy(dll);
        methods.forEach(function (name) { proxy.CreateMethod(name); });
        libraries[dll] = proxy;
    }
    return libraries[dll];
}
function wide(s) { return GM.CreateVariable(s, { wide: true }); }
function u32(v) { return v.toBuffer().readUInt32LE(0); }
function uint64(b, offset) { return [b.readUInt32LE(offset), b.readUInt32LE(offset + 4)]; }
function number64(pair) {
    var n = pair[1] * 4294967296 + pair[0];
    return n <= 9007199254740991 ? n : null;
}
function delta64(newer, older) {
    var low = newer[0] - older[0], high = newer[1] - older[1];
    if (low < 0) { low += 4294967296; high--; }
    // A decrease is ambiguous (reset or wrap). Rebaseline without a spike.
    return high < 0 ? null : number64([low, high]);
}
function decodeWide(b, start, end) {
    var text = '';
    for (var i = start; i + 1 < end; i += 2) {
        var code = b.readUInt16LE(i);
        if (!code) break;
        text += String.fromCharCode(code);
    }
    return text;
}
function label(text) { return text.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 128); }
function status(value) { return value.Val >>> 0; }
var MORE = 0x800007d2;
var DISK_FIELDS = [
    ['activity', '% Idle Time'], ['read', 'Disk Read Bytes/sec'], ['write', 'Disk Write Bytes/sec'],
    ['readIops', 'Disk Reads/sec'], ['writeIops', 'Disk Writes/sec'],
    ['readMs', 'Avg. Disk sec/Read'], ['writeMs', 'Avg. Disk sec/Write'], ['queue', 'Current Disk Queue Length']
];
function diskPaths(pdh, query, counter) {
    var wildcard = GM.CreatePointer();
    if (status(pdh.PdhAddEnglishCounterW(query, wide('\\PhysicalDisk(*)\\' + counter), 0, wildcard))) return [];
    var handle = wildcard.Deref();
    try {
        var size = GM.CreateVariable(4);
        if (status(pdh.PdhGetCounterInfoW(handle, 0, size, 0)) !== MORE) return [];
        var bytes = u32(size);
        if (bytes < 24 + 3 * GM.PointerSize || bytes > 65536) return [];
        var info = GM.CreateVariable(bytes);
        if (status(pdh.PdhGetCounterInfoW(handle, 0, size, info))) return [];
        var localized = info.Deref(24 + 2 * GM.PointerSize, GM.PointerSize).Deref();
        var count = GM.CreateVariable(4);
        if (status(pdh.PdhExpandWildCardPathW(0, localized, 0, count, 0)) !== MORE) return [];
        var chars = u32(count);
        if (!chars || chars > 65536) return [];
        var paths = GM.CreateVariable(chars * 2);
        if (status(pdh.PdhExpandWildCardPathW(0, localized, paths, count, 0))) return [];
        var b = paths.toBuffer(), result = [], offset = 0;
        while (offset < b.length && result.length < 512) {
            var path = decodeWide(b, offset, b.length);
            if (!path) break;
            result.push(path);
            offset += (path.length + 1) * 2;
        }
        return result;
    } finally { pdh.PdhRemoveCounter(handle); }
}
function diskValue(key, value) {
    if (!isFinite(value) || value < 0) return null;
    if (key === 'activity') return value <= 100 ? 100 - value : null;
    return key === 'readMs' || key === 'writeMs' ? value * 1000 : value;
}
var diskCollection = null;
exports.disks = function (callback) {
    if (diskCollection) { callback(null); return; }
    var pdh, query, deadline, sampleTimer, rows = [], counters = [], byId = Object.create(null);
    function respond(result) {
        if (!callback) return;
        var done = callback;
        callback = null;
        if (deadline != null) clearTimeout(deadline);
        if (sampleTimer != null) clearTimeout(sampleTimer);
        done(result);
    }
    function finish(result) {
        try { if (query) pdh.PdhCloseQuery(query); }
        catch (_) { result = null; }
        query = null;
        diskCollection = null;
        respond(result);
    }
    function collect(baseline) {
        if (!callback) { finish(null); return; }
        try {
            diskCollection = pdh.PdhCollectQueryData.async(query);
            diskCollection.then(function (collected) {
                if (!callback || status(collected)) { finish(null); return; }
                if (baseline) {
                    // Older MeshAgent builds need the timer handle to stay reachable.
                    sampleTimer = setTimeout(function () {
                        sampleTimer = null;
                        collect(false);
                    }, 1000);
                    return;
                }
                var result = null;
                try {
                    var value = GM.CreateVariable(16);
                    counters.forEach(function (counter) {
                        // DOUBLE | NOCAP100. The status DWORD precedes an aligned double.
                        if (!status(pdh.PdhGetFormattedCounterValue(counter.handle, 0x8200, 0, value))) {
                            var b = value.toBuffer(), state = b.readUInt32LE(0);
                            if (state === 0 || state === 1) counter.row[counter.key] = diskValue(counter.key, b.readDoubleLE(8));
                        }
                    });
                    result = rows;
                } catch (_) {}
                finish(result);
            }, function () { finish(null); });
        } catch (_) { finish(null); }
    }
    try {
        pdh = api('pdh.dll', ['PdhOpenQueryW', 'PdhCloseQuery', 'PdhAddEnglishCounterW', 'PdhGetCounterInfoW',
            'PdhExpandWildCardPathW', 'PdhAddCounterW', 'PdhRemoveCounter', 'PdhCollectQueryData', 'PdhGetFormattedCounterValue']);
        if (typeof pdh.PdhCollectQueryData.async !== 'function') { respond(null); return; }
        var out = GM.CreatePointer();
        if (status(pdh.PdhOpenQueryW(0, 0, out))) throw new Error('PDH open');
        query = out.Deref();
        DISK_FIELDS.forEach(function (field) {
            diskPaths(pdh, query, field[1]).forEach(function (path) {
                var match = /\((\d{1,10})([^)]*)\)\\[^\\]+$/.exec(path);
                if (!match) return; // Excludes _Total without assuming a localized name.
                var id = 'disk-' + match[1], row = byId[id];
                if (!row) {
                    if (rows.length >= 32) return;
                    row = { id: id, name: label(match[1] + match[2]) };
                    DISK_FIELDS.forEach(function (item) { row[item[0]] = null; });
                    byId[id] = row; rows.push(row);
                }
                var counter = GM.CreatePointer();
                if (!status(pdh.PdhAddCounterW(query, wide(path), 0, counter))) {
                    counters.push({ key: field[0], row: row, handle: counter.Deref() });
                }
            });
        });
        if (!counters.length) { finish(null); return; }
        // Keep the query alive until Windows returns, even if the sample is already sent.
        deadline = setTimeout(function () {
            deadline = null;
            if (sampleTimer != null) finish(null);
            else respond(null);
        }, 4000);
        collect(true);
    } catch (_) { finish(null); }
};

var lastVolumes = null, volumesAt = null;
exports.volumes = function (now) {
    if (volumesAt !== null && now >= volumesAt && now - volumesAt < 45000) return lastVolumes;
    volumesAt = now; lastVolumes = null;
    var kernel = api('kernel32.dll', ['GetLogicalDrives', 'GetDriveTypeW', 'GetDiskFreeSpaceExW', 'GetVolumeInformationW']);
    var mask = status(kernel.GetLogicalDrives());
    if (!mask) return null;
    var result = [];
    for (var i = 0; i < 26; i++) {
        if (!(mask & (1 << i))) continue;
        var id = String.fromCharCode(65 + i) + ':', root = wide(id + '\\');
        if (status(kernel.GetDriveTypeW(root)) !== 3) continue; // DRIVE_FIXED
        var total = GM.CreateVariable(8), free = GM.CreateVariable(8);
        if (!status(kernel.GetDiskFreeSpaceExW(root, 0, total, free))) continue;
        var t = number64(uint64(total.toBuffer(), 0)), f = number64(uint64(free.toBuffer(), 0));
        if (!t || f === null || f > t) continue;
        var name = GM.CreateVariable(522), fs = GM.CreateVariable(522), title = '', fileSystem = '';
        if (status(kernel.GetVolumeInformationW(root, name, 261, 0, 0, 0, fs, 261))) {
            title = label(decodeWide(name.toBuffer(), 0, 522));
            fileSystem = label(decodeWide(fs.toBuffer(), 0, 522));
        }
        result.push({ id: id, name: title, fs: fileSystem, total: t, free: f, used: t - f, percent: (t - f) * 100 / t });
    }
    lastVolumes = result;
    return result;
};

var networkBaseline = Object.create(null);
function rate(current, previous, elapsed) {
    var delta = delta64(current, previous);
    return delta === null ? null : delta * 1000 / elapsed;
}
exports.network = function (now, reset) {
    var previous = reset ? Object.create(null) : networkBaseline;
    networkBaseline = Object.create(null);
    var net = api('iphlpapi.dll', ['GetIfTable2', 'FreeMibTable']);
    var out = GM.CreatePointer();
    if (status(net.GetIfTable2(out))) return null;
    var table = out.Deref();
    try {
        var count = u32(table.Deref(0, 4));
        if (count > 4096) return null;
        var result = [];
        for (var i = 0; i < count; i++) {
            var b = table.Deref(8 + i * 1352, 1352).toBuffer();
            var id = b.slice(12, 28).toString('hex').toLowerCase();
            if (!/^[a-f0-9]{32}$/.test(id) || /^0+$/.test(id)) continue;
            var type = b.readUInt32LE(1128), up = b.readUInt32LE(1156) === 1;
            var rx = uint64(b, 1208), tx = uint64(b, 1280);
            var old = previous[id], elapsed = old ? now - old.time : 0;
            var same = old && up && old.up && elapsed >= 250 && elapsed <= 15000;
            var row = { id: id, name: label(decodeWide(b, 28, 542) || decodeWide(b, 542, 1056) || id),
                type: type, up: up, virtual: !(b[1152] & 1),
                rxLink: up ? number64(uint64(b, 1200)) || null : null,
                txLink: up ? number64(uint64(b, 1192)) || null : null,
                rx: same ? rate(rx, old.rx, elapsed) : null, tx: same ? rate(tx, old.tx, elapsed) : null };
            result.push({ row: row, baseline: { time: now, up: up, rx: rx, tx: tx } });
        }
        // Keep active hardware ahead of hidden adapters when an endpoint has many virtual NICs.
        result.sort(function (a, b) { return (Number(b.row.up) * 2 - Number(b.row.virtual)) -
            (Number(a.row.up) * 2 - Number(a.row.virtual)) || (a.row.id < b.row.id ? -1 : 1); });
        return result.slice(0, 64).map(function (item) { networkBaseline[item.row.id] = item.baseline; return item.row; });
    } finally { net.FreeMibTable(table); }
};
