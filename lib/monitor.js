'use strict';
const crypto = require('crypto');
const History = require('./buffer');
const validate = require('./validation');
const access = require('./access');
const PerformanceHistory = require('./history');

class Monitor {
    constructor(ph, options = {}) {
        this.ph = ph;
        this.historyService = options.history || (ph.parent?.datapath ? new PerformanceHistory(ph, { previous: ph._performanceHistoryClosing }) : null);
        if (this.historyService) {
            this.signalHandler = () => {
                const otherHandlers = process.listeners('SIGTERM').some(handler => handler !== this.signalHandler);
                const store = this.historyService.store;
                this.close();
                if (store && store.onExit) store.onExit();
                // Preserve the host's signal handlers, or restore Node's default termination.
                if (!otherHandlers) process.kill(process.pid, 'SIGTERM');
            };
            process.on('SIGTERM', this.signalHandler);
        }
        this.overviewService = new (require('./overview').Overview)(ph, this);
        this.taskService = new (require('./tasks').Tasks)(ph, (ctx,data)=>this.send(ctx,data));
        this.nodes = new Map();
        this.sessions = new Map();
        this.rates = new WeakMap();
        this.checkAccess = options.access || ((ctx, gp, id) => access(ph, ctx, gp, id));
        this.now = options.now || Date.now;
        this.closed = false;
        this.ticking = false;
        this.cacheNodes = options.cacheNodes || 256;
        this.cacheBytes = options.cacheBytes || 32 * 1024 * 1024;
        this.debug = options.debug === undefined ? process.env.MESHCENTRAL_PERFORMANCE_DEBUG === '1' : options.debug;
        this.logger = options.logger || ((event, info) => console.debug('[performance]', event, info));
        if (options.timer !== false) {
            this.timer = setInterval(() => {
                // MeshCentral does not call a plugin destructor on disable/remove.
                if (ph.plugins.performance !== this.owner) this.close();
                else this.tick().catch(() => {});
            }, 500);
            this.timer.unref();
        }
    }
    createState(gp, now) { return { subs: new Set(), history: new History(), gp, next: 0, pending: null, status: 'loading', lastActive: now }; }
    log(event, info = {}) { if (this.debug) this.logger(event, info); }
    pruneCache() {
        const now = this.now();
        let bytes = 0;
        for (const [id, state] of this.nodes) {
            const before = state.history.items.length;
            state.history.prune(now);
            if (state.pending && now - state.pending.sent >= 12000 && !state.subs.size) {
                state.pending = null;
                state.historyDue = false;
                if (this.historyService) this.historyService.next(id, false, now);
            }
            if (!state.subs.size && !state.history.items.length && !state.pending) {
                this.nodes.delete(id); this.log('buffer-cleared', { reason: 'ttl', measurements: before });
            } else bytes += state.history.bytes;
        }
        // Prefer evicting inactive devices; never remove a live subscription to make cache space.
        const idle = [...this.nodes].filter(([, state]) => !state.subs.size).sort((a, b) => a[1].lastActive - b[1].lastActive);
        while (bytes > this.cacheBytes && idle.length) {
            const [id, state] = idle.shift(); bytes -= state.history.bytes; this.nodes.delete(id);
            this.log('buffer-cleared', { reason: 'cache-budget', measurements: state.history.items.length });
        }
        // Even all-active devices must respect the total history byte budget.
        while (bytes > this.cacheBytes) {
            let oldest;
            for (const state of this.nodes.values()) {
                if (state.history.items.length && (!oldest || state.history.items[0].received < oldest.items[0].received)) oldest = state.history;
            }
            if (!oldest) break;
            const before = oldest.bytes; oldest.shift(); bytes -= before - oldest.bytes;
        }
    }
    makeRoom() {
        this.pruneCache();
        if (this.nodes.size < this.cacheNodes) return true;
        const idle = [...this.nodes].filter(([, state]) => !state.subs.size).sort((a, b) => a[1].lastActive - b[1].lastActive);
        if (!idle.length) return false;
        this.nodes.delete(idle[0][0]);
        this.log('buffer-cleared', { reason: 'cache-node-limit', measurements: idle[0][1].history.items.length });
        return true;
    }
    send(ctx, data) {
        try { if (ctx.ws && ctx.ws.readyState === 1) ctx.ws.send(JSON.stringify({
            action: 'plugin', plugin: 'performance', method: 'receive', ...data
        })); } catch (_) { this.drop(ctx); }
    }
    drop(ctx, reason = 'disconnect') {
        const sub = this.sessions.get(ctx);
        if (!sub) return;
        this.sessions.delete(ctx);
        ctx.ws.removeListener('close', sub.onClose);
        const state = this.nodes.get(sub.nodeid);
        if (state) {
            state.subs.delete(ctx);
            state.lastActive = this.now();
        }
        this.log('unsubscribe', { reason, measurements: state ? state.history.items.length : 0 });
    }
    async request(c, ctx, gp) {
        if (this.closed || !ctx.ws) return;
        if(typeof c.op==='string'&&c.op.startsWith('tasks-')) {await this.taskService.request(c,ctx,gp);return;}
        if (c.op === 'dashboard-close') {this.overviewService.cancel(ctx);return;}
        if (c.op === 'dashboard-query') { await this.overviewService.request(c,ctx,gp); return; }
        if (typeof c.op === 'string' && c.op.startsWith('history-') && this.historyService) {
            await this.historyService.request(c, ctx, gp, data => this.send(ctx, data));
            return;
        }
        if (this.historyService) this.historyService.dropViewer(ctx);
        const now = this.now();
        let rate = this.rates.get(ctx);
        if (!rate || now - rate.start >= 10000) { rate = { start: now, count: 0, seq: 0 }; this.rates.set(ctx, rate); }
        if (++rate.count > 30) return;
        const seq = ++rate.seq;
        if (!validate.request(c)) { this.send(ctx, { status: 'invalid' }); return; }
        const node = await this.checkAccess(ctx, gp, c.nodeid);
        if (this.closed || this.rates.get(ctx) !== rate || seq !== rate.seq) return;
        if (!node) { this.drop(ctx, 'denied'); this.send(ctx, { nodeid: c.nodeid, status: 'denied' }); return; }
        if (c.op === 'unsubscribe') { this.drop(ctx, c.reason || 'requested'); return; }
        const existing = this.sessions.get(ctx);
        if (c.op === 'heartbeat') {
            if (existing && existing.nodeid === c.nodeid) {
                existing.expires = this.now() + 20000;
                this.send(ctx, { nodeid: c.nodeid, status: this.nodes.get(c.nodeid).status, heartbeat: true });
                this.log('heartbeat');
            } else { this.send(ctx, { nodeid: c.nodeid, status: 'expired' }); this.log('lease-expired'); }
            return;
        }
        if (existing && existing.nodeid === c.nodeid) {
            existing.interval = c.interval; existing.expires = now + 20000;
            const state = this.nodes.get(c.nodeid);
            state.next = Math.min(state.next, now + c.interval * 1000);
            this.send(ctx, { nodeid: c.nodeid, status: state.status, history: state.history.values(now) });
            this.log('subscribe', { reason: 'renew', measurements: state.history.items.length });
            return;
        }
        if ((!existing && this.sessions.size >= 4096) ||
            (this.nodes.has(c.nodeid) && this.nodes.get(c.nodeid).subs.size >= 256 &&
                (!existing || existing.nodeid !== c.nodeid))) {
            this.send(ctx, { nodeid: c.nodeid, status: 'limit' }); return;
        }
        if (!this.nodes.has(c.nodeid) && !this.makeRoom()) {
            this.send(ctx, { nodeid: c.nodeid, status: 'limit' }); return;
        }
        this.drop(ctx, 'device-switch');
        let state = this.nodes.get(c.nodeid);
        if (!state) {
            state = this.createState(gp, now);
            this.nodes.set(c.nodeid, state);
        }
        state.gp = gp; state.lastActive = now;
        const onClose = () => this.drop(ctx);
        this.sessions.set(ctx, { nodeid: c.nodeid, interval: c.interval, expires: now + 20000, onClose });
        ctx.ws.once('close', onClose);
        state.subs.add(ctx);
        this.send(ctx, { nodeid: c.nodeid, status: state.status, history: state.history.values(now) });
        this.log('subscribe', { reason: state.history.items.length ? 'restore' : 'new', measurements: state.history.items.length });
        await this.tick();
    }
    async deliver(id, state, data) {
        await Promise.all([...state.subs].map(async ctx => {
            const sub = this.sessions.get(ctx);
            if (!sub) return;
            const allowed = await this.checkAccess(ctx, state.gp, id);
            if (this.closed || this.nodes.get(id) !== state || this.sessions.get(ctx) !== sub) return;
            if (sub.expires <= this.now()) {
                this.drop(ctx, 'lease-expired'); this.send(ctx, { nodeid: id, status: 'expired' }); this.log('lease-expired'); return;
            }
            if (!allowed) {
                this.drop(ctx, 'denied'); this.send(ctx, { nodeid: id, status: 'denied' }); return;
            }
            this.send(ctx, { nodeid: id, ...data });
        }));
    }
    async tick() {
        if (this.closed) return;
        const now = this.now();
        // Lease cleanup must run even while an earlier asynchronous authorization is pending.
        for (const [ctx, sub] of this.sessions) {
            if (sub.expires <= now) {
                this.drop(ctx, 'lease-expired'); this.send(ctx, { nodeid: sub.nodeid, status: 'expired' }); this.log('lease-expired');
            } else if (!ctx.user || ctx.ws.readyState !== 1) this.drop(ctx);
        }
        this.pruneCache();
        if (this.ticking) return;
        this.ticking = true;
        try {
            this.taskService.tick().catch(() => {});
            if (this.historyService) await this.historyService.tick(this, now);
            for (const [id, state] of this.nodes) {
                if (!state.subs.size && !state.historyDue) continue;
                const currentAgent = state.gp.wsagents[id];
                if (state.pending && state.pending.agent === currentAgent &&
                    currentAgent.authenticated === 2 && now - state.pending.sent < 12000) continue;
                if (!state.pending && now < state.next) continue;
                // Also recheck permissions before sending another collection request.
                await this.deliver(id, state, { status: state.status });
                if (this.nodes.get(id) !== state || this.closed) continue;
                if (!state.subs.size && !state.historyDue) continue;
                const agent = state.gp.wsagents[id];
                if (!agent || agent.authenticated !== 2) {
                    state.pending = null;
                    state.lastAgent = null;
                    state.next = now + 2000;
                    if (state.status !== 'offline') {
                        state.status = 'offline'; await this.deliver(id, state, { status: 'offline' });
                    }
                    continue;
                }
                if (state.pending && state.pending.agent !== agent) state.pending = null;
                if (state.pending && now - state.pending.sent >= 12000) {
                    state.pending = null; state.status = 'stale';
                    if (state.historyDue && this.historyService) {
                        this.historyService.next(id, false, now);
                        state.historyDue = false;
                    }
                    await this.deliver(id, state, { status: 'stale' });
                }
                if (state.pending || now < state.next) continue;
                const interval = state.subs.size ? Math.min(...[...state.subs].map(ctx => this.sessions.get(ctx).interval)) : this.historyService.interval(id);
                const token = crypto.randomBytes(16).toString('hex');
                state.pending = { token, sent: now, agent };
                state.next = now + interval * 1000;
                const resetNetwork = state.lastAgent?.deref() !== agent;
                if (resetNetwork) state.lastAgent = new WeakRef(agent);
                agent.send(JSON.stringify({ action: 'plugin', plugin: 'performance', op: 'sample', token, resetNetwork }));
            }
        } finally { this.ticking = false; }
    }
    async result(c, agent, gp) {
        if(c.op==='tasks-result'){await this.taskService.result(c,agent,gp);return;}
        if (this.closed || !agent || agent.authenticated !== 2 || gp.wsagents[agent.dbNodeKey] !== agent ||
            !validate.small(c, validate.SAMPLE_BYTES + 512) || c.op !== 'result') return;
        const id = agent.dbNodeKey;
        const state = this.nodes.get(id);
        if (!state || !state.pending || state.pending.agent !== agent || state.pending.token !== c.token) return;
        state.pending = null;
        const sample = c.status === 'ok' ? validate.metric(c.sample, this.now()) : null;
        state.status = sample ? 'online' : (c.status === 'unsupported' ? 'unsupported' : 'error');
        if (sample) {
            state.history.push(sample, this.now());
            if (this.historyService) {
                const followup = this.historyService.capture(id, sample, this.now(), agent);
                state.historyDue = !!followup;
                if (followup) state.next = this.now() + 3000;
            }
        } else if (state.historyDue && this.historyService) {
            this.historyService.next(id, false, this.now());
            state.historyDue = false;
        }
        this.pruneCache();
        this.log('measurements', { measurements: state.history.items.length });
        await this.deliver(id, state, { status: state.status, ...(sample ? { sample } : {}) });
    }
    close() {
        this.closed = true;
        this.overviewService.close();
        this.taskService.close();
        if (this.signalHandler) process.removeListener('SIGTERM', this.signalHandler);
        clearInterval(this.timer);
        for (const ctx of this.sessions.keys()) this.drop(ctx);
        this.nodes.clear();
        if (this.historyService && !this.closePromise) {
            this.closePromise = this.historyService.close();
            this.ph._performanceHistoryClosing = this.closePromise;
        }
        return this.closePromise;
    }
}
module.exports = Monitor;
