'use strict';
const crypto = require('crypto');
const History = require('./buffer');
const validate = require('./validation');
const access = require('./access');

class Monitor {
    constructor(ph, options = {}) {
        this.ph = ph;
        this.nodes = new Map();
        this.sessions = new Map();
        this.rates = new WeakMap();
        this.checkAccess = options.access || ((ctx, gp, id) => access(ph, ctx, gp, id));
        this.now = options.now || Date.now;
        this.closed = false;
        this.ticking = false;
        if (options.timer !== false) {
            this.timer = setInterval(() => {
                // MeshCentral does not call a plugin destructor on disable/remove.
                if (ph.plugins.performance !== this.owner) this.close();
                else this.tick().catch(() => {});
            }, 500);
            this.timer.unref();
        }
    }
    send(ctx, data) {
        try { if (ctx.ws && ctx.ws.readyState === 1) ctx.ws.send(JSON.stringify({
            action: 'plugin', plugin: 'performance', method: 'receive', ...data
        })); } catch (_) { this.drop(ctx); }
    }
    drop(ctx) {
        const sub = this.sessions.get(ctx);
        if (!sub) return;
        this.sessions.delete(ctx);
        ctx.ws.removeListener('close', sub.onClose);
        const state = this.nodes.get(sub.nodeid);
        if (state) {
            state.subs.delete(ctx);
            if (!state.subs.size) this.nodes.delete(sub.nodeid);
        }
    }
    async request(c, ctx, gp) {
        if (this.closed || !ctx.ws) return;
        const now = this.now();
        let rate = this.rates.get(ctx);
        if (!rate || now - rate.start >= 10000) { rate = { start: now, count: 0, seq: 0 }; this.rates.set(ctx, rate); }
        if (++rate.count > 30) return;
        const seq = ++rate.seq;
        if (!validate.request(c)) { this.send(ctx, { status: 'invalid' }); return; }
        const node = await this.checkAccess(ctx, gp, c.nodeid);
        if (this.closed || this.rates.get(ctx) !== rate || seq !== rate.seq) return;
        if (!node) { this.drop(ctx); this.send(ctx, { nodeid: c.nodeid, status: 'denied' }); return; }
        if (c.op === 'unsubscribe') { this.drop(ctx); return; }
        const existing = this.sessions.get(ctx);
        if (c.op === 'heartbeat') {
            if (existing && existing.nodeid === c.nodeid) existing.expires = now + 20000;
            else this.send(ctx, { nodeid: c.nodeid, status: 'expired' });
            return;
        }
        if (existing && existing.nodeid === c.nodeid) {
            existing.interval = c.interval; existing.expires = now + 20000;
            const state = this.nodes.get(c.nodeid);
            state.next = Math.min(state.next, now + c.interval * 1000);
            this.send(ctx, { nodeid: c.nodeid, status: state.status, history: state.history.values(now) });
            return;
        }
        if ((!existing && this.sessions.size >= 4096) ||
            (this.nodes.has(c.nodeid) && this.nodes.get(c.nodeid).subs.size >= 256 &&
                (!existing || existing.nodeid !== c.nodeid))) {
            this.send(ctx, { nodeid: c.nodeid, status: 'limit' }); return;
        }
        this.drop(ctx);
        let state = this.nodes.get(c.nodeid);
        if (!state) {
            state = { subs: new Set(), history: new History(), gp, next: 0, pending: null, status: 'loading' };
            this.nodes.set(c.nodeid, state);
        }
        const onClose = () => this.drop(ctx);
        this.sessions.set(ctx, { nodeid: c.nodeid, interval: c.interval, expires: now + 20000, onClose });
        ctx.ws.once('close', onClose);
        state.subs.add(ctx);
        this.send(ctx, { nodeid: c.nodeid, status: state.status, history: state.history.values(now) });
        await this.tick();
    }
    async deliver(id, state, data) {
        await Promise.all([...state.subs].map(async ctx => {
            const sub = this.sessions.get(ctx);
            if (!sub) return;
            const allowed = await this.checkAccess(ctx, state.gp, id);
            if (this.closed || this.nodes.get(id) !== state || this.sessions.get(ctx) !== sub) return;
            if (!allowed || sub.expires <= this.now()) {
                this.drop(ctx); this.send(ctx, { nodeid: id, status: 'denied' }); return;
            }
            this.send(ctx, { nodeid: id, ...data });
        }));
    }
    async tick() {
        if (this.closed) return;
        const now = this.now();
        // Lease cleanup must run even while an earlier asynchronous authorization is pending.
        for (const [ctx, sub] of this.sessions) {
            if (sub.expires <= now || !ctx.user || ctx.ws.readyState !== 1) this.drop(ctx);
        }
        if (this.ticking) return;
        this.ticking = true;
        try {
            for (const [id, state] of this.nodes) {
                const currentAgent = state.gp.wsagents[id];
                if (state.pending && state.pending.agent === currentAgent &&
                    currentAgent.authenticated === 2 && now - state.pending.sent < 12000) continue;
                if (!state.pending && now < state.next) continue;
                // Also recheck permissions before sending another collection request.
                await this.deliver(id, state, { status: state.status });
                if (this.nodes.get(id) !== state || this.closed) continue;
                const agent = state.gp.wsagents[id];
                if (!agent || agent.authenticated !== 2) {
                    state.pending = null;
                    state.next = now + 2000;
                    if (state.status !== 'offline') {
                        state.status = 'offline'; await this.deliver(id, state, { status: 'offline' });
                    }
                    continue;
                }
                if (state.pending && state.pending.agent !== agent) state.pending = null;
                if (state.pending && now - state.pending.sent >= 12000) {
                    state.pending = null; state.status = 'stale';
                    await this.deliver(id, state, { status: 'stale' });
                }
                if (state.pending || now < state.next) continue;
                const interval = Math.min(...[...state.subs].map(ctx => this.sessions.get(ctx).interval));
                const token = crypto.randomBytes(16).toString('hex');
                state.pending = { token, sent: now, agent };
                state.next = now + interval * 1000;
                agent.send(JSON.stringify({ action: 'plugin', plugin: 'performance', op: 'sample', token }));
            }
        } finally { this.ticking = false; }
    }
    async result(c, agent, gp) {
        if (this.closed || !agent || agent.authenticated !== 2 || gp.wsagents[agent.dbNodeKey] !== agent ||
            !validate.small(c, 65536) || c.op !== 'result') return;
        const id = agent.dbNodeKey;
        const state = this.nodes.get(id);
        if (!state || !state.pending || state.pending.agent !== agent || state.pending.token !== c.token) return;
        state.pending = null;
        const sample = c.status === 'ok' ? validate.metric(c.sample, this.now()) : null;
        state.status = sample ? 'online' : (c.status === 'unsupported' ? 'unsupported' : 'error');
        if (sample) state.history.push(sample, this.now());
        await this.deliver(id, state, { status: state.status, ...(sample ? { sample } : {}) });
    }
    close() {
        this.closed = true;
        clearInterval(this.timer);
        for (const ctx of this.sessions.keys()) this.drop(ctx);
        this.nodes.clear();
    }
}
module.exports = Monitor;
