'use strict';

const INTERVALS = [2, 3, 5, 10];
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
function metric(m, now = Date.now()) {
    if (!m || !small(m, 65536) || !percent(m.cpu) || !Array.isArray(m.cpus) ||
        m.cpus.length < 1 || m.cpus.length > 1024 || !m.cpus.every(percent) ||
        !Number.isSafeInteger(m.timestamp) || Math.abs(m.timestamp - now) > 300000 ||
        !Number.isSafeInteger(m.total) || m.total <= 0 || !Number.isSafeInteger(m.free) ||
        m.free < 0 || m.free > m.total || !percent(m.memory)) return null;
    // sysinfo percentConsumed is rounded through MiB; derive an internally consistent percentage.
    const memory = (m.total - m.free) * 100 / m.total;
    if (Math.abs(memory - m.memory) > 1) return null;
    return { timestamp: m.timestamp, cpu: m.cpu, cpus: m.cpus.slice(), logicalProcessors: m.cpus.length,
        total: m.total, free: m.free, used: m.total - m.free, memory };
}
module.exports = { INTERVALS, small, request, metric };
