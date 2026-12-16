'use strict';

const INTERVALS = [2, 3, 5, 10];
const SAMPLE_BYTES = 65536;
function small(value, limit) {
    try { return Buffer.byteLength(JSON.stringify(value)) <= limit; } catch (_) { return false; }
}
function request(c) {
    return !!(c && small(c, 1024) && c.action === 'plugin' && c.plugin === 'performance' &&
        c.routeToNode !== true && ['subscribe', 'heartbeat', 'unsubscribe'].includes(c.op) &&
        typeof c.nodeid === 'string' && /^node\/[^/]*\/[^/]+$/.test(c.nodeid) && c.nodeid.length <= 256 &&
        (c.reason === undefined || ['pause', 'hidden', 'tab-switch', 'device-switch', 'pagehide', 'bootstrap', 'disconnect'].includes(c.reason)) &&
        (c.op !== 'subscribe' || INTERVALS.includes(c.interval)));
}
function percent(n) { return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100; }
function range(n, max) { return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max; }
function label(n) { return typeof n === 'string' && n.length <= 128 && !/[\x00-\x1f\x7f]/.test(n); }
function rows(raw, max, idPattern, normalize) {
    if (!Array.isArray(raw) || raw.length > max) return null;
    const seen = new Set(), result = [];
    for (const row of raw) {
        if (!row || typeof row.id !== 'string' || row.id.length > 32 || !idPattern.test(row.id) ||
            seen.has(row.id) || !label(row.name)) return null;
        const values = normalize(row);
        if (!values) return null;
        seen.add(row.id);
        result.push({ id: row.id, name: row.name, ...values });
    }
    return result;
}
function numbers(row, fields) {
    const result = {};
    for (const [key, max] of Object.entries(fields)) {
        if (row[key] !== null && !range(row[key], max)) return null;
        result[key] = row[key];
    }
    return result;
}
function memory(m) {
    if (!Number.isSafeInteger(m.total) || m.total <= 0 ||
        !Number.isSafeInteger(m.free) || m.free < 0 || m.free > m.total) return null;
    return { total: m.total, free: m.free, used: m.total - m.free, memory: (m.total - m.free) * 100 / m.total };
}
function metric(m, now = Date.now()) {
    if (!m || !small(m, SAMPLE_BYTES) || !Number.isSafeInteger(m.timestamp) ||
        Math.abs(m.timestamp - now) > 300000 || (m.protocol !== undefined && m.protocol !== 2)) return null;
    const cpu = percent(m.cpu) && Array.isArray(m.cpus) && m.cpus.length >= 1 && m.cpus.length <= 1024 &&
        Array.from(m.cpus).every(percent);
    const ram = memory(m);
    const ramValid = ram && percent(m.memory) && Math.abs(ram.memory - m.memory) <= 1;
    if (m.protocol === undefined && (!cpu || !ramValid)) return null;
    const sample = { timestamp: m.timestamp, cpu: cpu ? m.cpu : null, cpus: cpu ? m.cpus.slice() : [],
        logicalProcessors: cpu ? m.cpus.length : 0,
        ...(ramValid ? ram : { total: null, free: null, used: null, memory: null }) };
    if (m.protocol === 2) {
        sample.protocol = 2;
        sample.disks = rows(m.disks, 32, /^disk-\d{1,10}$/, row => numbers(row, {
            activity: 100, read: 1e15, write: 1e15, readIops: 1e10, writeIops: 1e10,
            readMs: 1e9, writeMs: 1e9, queue: 1e9
        }));
        sample.volumes = rows(m.volumes, 26, /^[A-Z]:$/, row => {
            const capacity = memory(row);
            return capacity && label(row.fs) ? { fs: row.fs, total: capacity.total, free: capacity.free,
                used: capacity.used, percent: capacity.memory } : null;
        });
        sample.network = rows(m.network, 64, /^[a-f0-9]{32}$/, row => {
            if (!Number.isInteger(row.type) || !range(row.type, 0xffffffff) ||
                typeof row.up !== 'boolean' || typeof row.virtual !== 'boolean') return null;
            const rates = numbers(row, { rx: 1e15, tx: 1e15, rxLink: 1e15, txLink: 1e15 });
            return rates && { ...rates, type: row.type, up: row.up, virtual: row.virtual };
        });
    }
    return cpu || ramValid || sample.disks || sample.volumes || sample.network ? sample : null;
}
module.exports = { INTERVALS, SAMPLE_BYTES, small, request, metric };
