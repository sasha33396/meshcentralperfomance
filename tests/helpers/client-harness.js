'use strict';
const vm = require('vm');
// Small deterministic DOM/clock fixture. Real Canvas and upstream loader are tested separately in Chrome.
module.exports = function harness() {
    let now = Date.now(), nextTimer = 0;
    const timers = new Map(), messages = [], logs = [], serverHistory = new Map();
    class Element {
        constructor(tag) {
            this.tagName = tag; this.children = []; this.parentNode = null; this.style = {}; this.attributes = {};
            this.className = ''; this.textContent = ''; this.clientWidth = 500;
            this.classList = { contains: name => this.className.split(' ').includes(name),
                add: name => { if (!this.classList.contains(name)) this.className += ' ' + name; },
                remove: name => { this.className = this.className.split(' ').filter(x => x !== name).join(' '); } };
        }
        get isConnected() { return this === document.body || !!(this.parentNode && this.parentNode.isConnected); }
        appendChild(el) { this.children.push(el); el.parentNode = this; return el; }
        replaceChildren() { this.children.forEach(el => { el.parentNode = null; }); this.children = []; }
        attachShadow() { this.shadowRoot = new Element('#shadow'); this.shadowRoot.parentNode = this; return this.shadowRoot; }
        setAttribute(name, value) { this.attributes[name] = String(value); }
        hasAttribute(name) { return name in this.attributes; }
        toggleAttribute(name, value) { if (value) this.setAttribute(name, ''); else delete this.attributes[name]; }
        querySelectorAll(selector) {
            const result = [];
            for (const child of this.children) {
                if (selector.startsWith('.') ? child.classList.contains(selector.slice(1)) :
                    child.tagName === selector.split('.')[0] && (!selector.includes('.') || child.classList.contains(selector.split('.')[1]))) result.push(child);
                result.push(...child.querySelectorAll(selector));
            }
            return result;
        }
        querySelector(selector) { return this.querySelectorAll(selector)[0]; }
        getClientRects() {
            let el = this;
            while (el) { if (el.style.display === 'none') return []; el = el.parentNode; }
            return this.isConnected ? [{}] : [];
        }
        getBoundingClientRect() { return { left: 0, top: 0, width: 500, height: 160 }; }
        getContext() {
            if (!this.context) {
                this.context = { ops: [] };
                for (const name of ['scale', 'fillText', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'closePath', 'fill', 'arc']) {
                    this.context[name] = (...args) => this.context.ops.push([name, ...args]);
                }
            }
            return this.context;
        }
        set width(value) { this._width = value; if (this.context) this.context.ops = []; }
        get width() { return this._width; }
        click() { if (this.onclick) this.onclick(); }
    }
    const listeners = new Map();
    const document = { body: new Element('body'), documentElement: { lang: 'en' }, hidden: false,
        createElement: tag => new Element(tag),
        getElementById(id) { return [this.body, ...this.body.querySelectorAll('*')].find(x => x.id === id) || find(this.body, id); },
        addEventListener(name, callback) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(callback); },
        removeEventListener(name, callback) { listeners.get(name)?.delete(callback); } };
    function find(root, id) { for (const child of root.children) { if (child.id === id) return child; const found = find(child, id); if (found) return found; } return null; }
    const headers = document.body.appendChild(new Element('div')); headers.id = 'p19headers';
    const pages = document.body.appendChild(new Element('div')); pages.id = 'p19pages';
    const window = { devicePixelRatio: 1, addEventListener: document.addEventListener, removeEventListener: document.removeEventListener };
    function schedule(fn, ms, repeat) { const id = ++nextTimer; timers.set(id, { fn, at: now + ms, repeat }); return id; }
    const api = {}, env = { document, window, navigator: { language: 'en' }, userinfo: { lang: 'en' },
        currentNode: { _id: 'node//a' }, xxcurrentView: 19, console: { debug: (...args) => logs.push(args) },
        Date: class extends Date { static now() { return now; } },
        setTimeout: (fn, ms) => schedule(fn, ms || 0, 0), clearTimeout: id => timers.delete(id),
        setInterval: (fn, ms) => schedule(fn, ms, ms), clearInterval: id => timers.delete(id),
        getComputedStyle: () => ({ color: '#123456', getPropertyValue: key => ({ '--line': '#abc', '--cpu': '#2563eb', '--ram': '#a855f7' })[key] }),
        pluginHandler: { performance: api,
            registerPluginTab(d) {
                if (document.getElementById(d.tabId)) return;
                const tab = headers.appendChild(new Element('span')); tab.id = 'p19ph-' + d.tabId;
                if (!headers.querySelectorAll('span.on').length) tab.classList.add('on');
                const host = pages.appendChild(new Element('div')); host.id = d.tabId;
            },
            callPluginPage(id) {
                pages.children.forEach(el => { el.style.display = el.id === id ? '' : 'none'; });
                headers.children.forEach(el => { el.className = el.id === 'p19ph-' + id ? 'on' : ''; });
            } },
        meshserver: { State: 2, send(c) {
            messages.push(c);
            if (env.meshserver.State !== 2) return;
            if (!['subscribe', 'heartbeat'].includes(c.op)) return;
            schedule(() => {
                if (c.op === 'subscribe') api.receive(null, { nodeid: c.nodeid, status: 'online', history: serverHistory.get(c.nodeid) || [] });
                if (c.op === 'heartbeat') api.receive(null, { nodeid: c.nodeid, status: 'online', heartbeat: true });
            }, 1, 0);
        } } };
    const obj = {}; require('../../views/client').attach(obj);
    vm.createContext(env);
    for (const [name, fn] of Object.entries(obj)) vm.runInContext(`pluginHandler.performance.${name} = ${fn.toString()}`, env);
    function refresh(delay = 0) {
        headers.replaceChildren(); pages.replaceChildren();
        function restore() {
            env.pluginHandler.registerPluginTab({ tabId: 'eventlog', tabTitle: 'EventLog' });
            api.onDeviceRefreshEnd(); env.pluginHandler.callPluginPage('meshPerformance');
        }
        if (delay) schedule(restore, delay, 0); else restore();
    }
    function advance(ms) {
        const target = now + ms;
        let steps = 0;
        while (true) {
            const entry = [...timers].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
            if (!entry) break;
            if (++steps > 20000) throw new Error('Unbounded timers');
            const [id, timer] = entry; now = timer.at;
            if (timer.repeat) timer.at += timer.repeat; else timers.delete(id);
            timer.fn();
        }
        now = target;
    }
    function sample(overrides = {}) { return { timestamp: now, cpu: 20, memory: 50, cpus: [20, 80], logicalProcessors: 2,
        total: 100, free: 50, used: 50, ...overrides }; }
    function receive(message = {}) { api.receive(null, { nodeid: env.currentNode._id, status: 'online', ...message }); }
    api.onWebUIStartupEnd(); refresh(); advance(10);
    return { api, env, messages, logs, timers, serverHistory, refresh, advance, sample, receive,
        intervals: () => [...timers.values()].filter(x => x.repeat).length,
        listeners: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0) };
};
