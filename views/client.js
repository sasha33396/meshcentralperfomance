'use strict';
// Functions in obj.exports are serialized by MeshCentral; keep them self-contained.
module.exports.attach = function (obj) {
    obj.onWebUIStartupEnd = function () {
        var api = pluginHandler.performance;
        if (window.__meshPerformanceCleanup) window.__meshPerformanceCleanup();
        var locale = typeof userinfo !== 'undefined' && userinfo.lang && userinfo.lang !== '*' ? userinfo.lang :
            (document.documentElement.lang || navigator.language);
        var ru = /^ru/i.test(locale);
        var words = ru ? {
            loading: 'Загрузка', online: 'Online', offline: 'Offline', unsupported: 'ОС не поддерживается (требуется Windows)',
            empty: 'Нет данных', stale: 'Данные устарели', error: 'Ошибка сбора', denied: 'Доступ запрещён',
            invalid: 'Некорректный запрос', limit: 'Превышен лимит подписок', expired: 'Подписка истекла',
            pause: 'Пауза', resume: 'Продолжить', clear: 'Очистить графики', interval: 'Интервал',
            last: 'Последнее измерение', cores: 'Логические процессоры', stats: 'Мин. / Сред. / Макс.',
            ram: 'Память', used: 'Использовано / Всего / Доступно', period: 'Период', minute: 'мин', seconds: 'с', paused: 'Пауза'
        } : {
            loading: 'Loading', online: 'Online', offline: 'Offline', unsupported: 'Unsupported OS (Windows required)',
            empty: 'No data', stale: 'Stale', error: 'Collection error', denied: 'Access denied',
            invalid: 'Invalid request', limit: 'Subscription limit reached', expired: 'Subscription expired',
            pause: 'Pause', resume: 'Resume', clear: 'Clear charts', interval: 'Interval', last: 'Last sample',
            cores: 'Logical processors', stats: 'Min / Mean / Max', ram: 'Memory', used: 'Used / Total / Available',
            period: 'Period', minute: 'min', seconds: 's', paused: 'Paused'
        };
        var s = { node: null, active: false, paused: false, interval: 3, period: 300000,
            data: [], status: 'empty', heartbeat: 0, root: null, mounted: null, cutoff: 0, disposed: false };
        api.state = s;
        function send(op, id) {
            if (typeof meshserver !== 'undefined') meshserver.send({ action: 'plugin', plugin: 'performance',
                op: op, nodeid: id || s.node, interval: s.interval });
        }
        function stop() {
            if (s.active) send('unsubscribe');
            s.active = false;
        }
        function add(tag, parent, text) {
            var e = document.createElement(tag);
            if (text !== undefined) e.textContent = text;
            parent.appendChild(e); return e;
        }
        function mount(host) {
            s.mounted = host;
            s.root = host.shadowRoot || host.attachShadow({ mode: 'open' });
            s.root.replaceChildren();
            var style = add('style', s.root);
            style.textContent = ':host{display:block;color:inherit;font:14px system-ui,sans-serif;--panel:#f4f6fa;--line:#cbd5e1;--cpu:#2563eb;--ram:#a855f7}'+
                ':host([data-dark]){--panel:#182131;--line:#3a4659;--cpu:#60a5fa;--ram:#c084fc;color:#e5e7eb}'+
                '*{box-sizing:border-box}.shell{padding:18px;max-width:1500px;margin:auto}.toolbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px}'+
                'button,select{font:inherit;background:var(--panel);color:inherit;border:1px solid var(--line);border-radius:7px;padding:7px;cursor:pointer}'+
                '.status{margin-right:auto;font-weight:600}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}'+
                '.card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px}.value{font-size:34px;font-weight:650;margin:10px 0}'+
                'canvas{width:100%;height:160px;display:block}.detail{font-size:12px;opacity:.8;margin-top:8px}.cores{display:grid;grid-template-columns:repeat(auto-fit,minmax(78px,1fr));gap:8px;margin-top:14px}'+
                '.core{padding:12px 8px;border:1px solid var(--line);border-radius:7px;background:var(--panel)}.error{color:#dc2626}';
            var shell = add('section', s.root); shell.className = 'shell';
            var bar = add('div', shell); bar.className = 'toolbar';
            s.statusEl = add('span', bar); s.statusEl.className = 'status'; s.statusEl.setAttribute('role', 'status');
            add('span', bar, words.interval);
            var select = add('select', bar); select.setAttribute('aria-label', words.interval);
            [2, 3, 5, 10].forEach(function (n) { var o = add('option', select, n + ' ' + words.seconds); o.value = n; });
            select.value = s.interval;
            select.onchange = function () { s.interval = Number(select.value); if (s.active) send('subscribe'); };
            add('span', bar, words.period);
            var period = add('select', bar); period.setAttribute('aria-label', words.period);
            [1, 3, 5].forEach(function (n) { var o = add('option', period, n + ' ' + words.minute); o.value = n * 60000; });
            period.value = s.period;
            period.onchange = function () { s.period = Number(period.value); draw(); };
            s.pauseEl = add('button', bar, words.pause);
            s.pauseEl.onclick = function () { s.paused = !s.paused; if (s.paused) stop(); sync(); draw(); };
            var clear = add('button', bar, words.clear);
            clear.onclick = function () { s.data = []; s.cutoff = Date.now(); s.status = 'empty'; draw(); };
            s.lastEl = add('p', shell);
            var cards = add('div', shell); cards.className = 'cards';
            s.cards = {};
            ['cpu', 'memory'].forEach(function (key) {
                var card = add('article', cards); card.className = 'card';
                add('strong', card, key === 'cpu' ? 'CPU' : words.ram);
                var value = add('div', card, '—'); value.className = 'value';
                var canvas = add('canvas', card); canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', key === 'cpu' ? 'CPU %' : words.ram + ' %');
                var stats = add('div', card); stats.className = 'detail';
                var detail = add('div', card); detail.className = 'detail';
                s.cards[key] = { value: value, canvas: canvas, stats: stats, detail: detail };
            });
            add('h3', shell, words.cores);
            s.coresEl = add('div', shell); s.coresEl.className = 'cores';
            draw();
        }
        function chart(canvas, data, key, now) {
            var ratio = window.devicePixelRatio || 1;
            var w = Math.max(280, canvas.clientWidth), h = 160;
            canvas.width = w * ratio; canvas.height = h * ratio;
            var c = canvas.getContext('2d'); if (!c) return;
            c.scale(ratio, ratio);
            var css = getComputedStyle(s.mounted);
            c.font = '11px system-ui'; c.fillStyle = css.color;
            c.strokeStyle = css.getPropertyValue('--line'); c.lineWidth = 1;
            [0, 50, 100].forEach(function (n) {
                var y = 12 + (100 - n) * 1.15;
                c.fillText(n + '%', 0, y + 4); c.beginPath(); c.moveTo(36, y); c.lineTo(w, y); c.stroke();
            });
            c.fillText('-' + (s.period / 60000) + ' ' + words.minute, 36, 155);
            c.fillText('0', w - 12, 155);
            c.strokeStyle = css.getPropertyValue(key === 'cpu' ? '--cpu' : '--ram'); c.lineWidth = 2;
            c.beginPath();
            var prev = null;
            data.forEach(function (sample) {
                var x = 36 + (w - 36) * (1 - (now - sample.timestamp) / s.period);
                var y = 12 + (100 - sample[key]) * 1.15;
                if (!prev || sample.timestamp - prev.timestamp > s.interval * 2500) c.moveTo(x, y); else c.lineTo(x, y);
                prev = sample;
            });
            c.stroke();
        }
        function draw() {
            if (!s.root || !s.mounted.isConnected) return;
            s.mounted.toggleAttribute('data-dark', document.body.classList.contains('night'));
            var now = Date.now();
            s.data = s.data.filter(function (x) { return x.timestamp >= now - 300000 && x.timestamp > s.cutoff; }).slice(-150);
            var data = s.data.filter(function (x) { return x.timestamp >= now - s.period; });
            var last = data[data.length - 1];
            var status = s.paused && s.status !== 'denied' ? 'paused' : s.status;
            if (!s.paused && last && status === 'online' && now - last.timestamp > Math.max(12000, s.interval * 3000)) status = 'stale';
            s.statusEl.textContent = words[status] || words.error;
            s.statusEl.className = 'status' + (['error', 'denied', 'invalid', 'stale'].indexOf(status) >= 0 ? ' error' : '');
            s.lastEl.textContent = words.last + ': ' + (last ? new Date(last.timestamp).toLocaleTimeString(ru ? 'ru' : 'en') : '—');
            s.pauseEl.textContent = s.paused ? words.resume : words.pause;
            ['cpu', 'memory'].forEach(function (key) {
                var card = s.cards[key];
                card.value.textContent = last ? last[key].toFixed(1) + '%' : '—';
                var values = data.map(function (x) { return x[key]; });
                card.stats.textContent = words.stats + ': ' + (values.length ?
                    [Math.min.apply(null, values), values.reduce(function (a, b) { return a + b; }, 0) / values.length,
                        Math.max.apply(null, values)].map(function (n) { return n.toFixed(1) + '%'; }).join(' / ') : '—');
                chart(card.canvas, data, key, now);
            });
            s.cards.cpu.detail.textContent = last ? words.cores + ': ' + last.logicalProcessors : '';
            s.cards.memory.detail.textContent = last ? words.used + ': ' + [last.used, last.total, last.free].map(function (n) {
                return (n / 1073741824).toFixed(2) + ' GiB';
            }).join(' / ') : '';
            s.coresEl.replaceChildren();
            if (last) last.cpus.forEach(function (n, i) {
                var tile = add('div', s.coresEl, 'CPU ' + i + ': ' + n.toFixed(1) + '%'); tile.className = 'core';
                tile.style.borderBottom = '3px solid ' + getComputedStyle(s.mounted).getPropertyValue('--cpu');
            });
        }
        function sync() {
            if (s.disposed) return;
            var host = document.getElementById('meshPerformance');
            var node = typeof currentNode !== 'undefined' && currentNode ? currentNode._id : null;
            if (node !== s.node) {
                stop(); s.node = node; s.data = []; s.cutoff = 0; s.status = 'empty'; s.paused = false;
            }
            // registerPluginTab reparses all pages with innerHTML += (including EventLog).
            // Recover our Shadow DOM without replacing any host methods or other plugin elements.
            if (host && (host !== s.mounted || !host.shadowRoot)) mount(host);
            var tab = document.getElementById('p19ph-meshPerformance');
            var visible = !!(host && tab && tab.classList.contains('on') && host.getClientRects().length &&
                typeof xxcurrentView !== 'undefined' && xxcurrentView === 19 && !document.hidden);
            if (!visible || s.paused || !node) { stop(); return; }
            if (!s.active) {
                s.active = true; s.status = 'loading'; send('subscribe'); s.heartbeat = Date.now();
            } else if (Date.now() - s.heartbeat >= 5000) { send('heartbeat'); s.heartbeat = Date.now(); }
        }
        api.refresh = function () {
            pluginHandler.registerPluginTab({ tabId: 'meshPerformance', tabTitle: 'Performance' });
            sync();
        };
        api.accept = function (message) {
            if (message.nodeid !== s.node || !s.active) return;
            if (message.status === 'expired') { s.active = false; sync(); return; }
            s.status = message.status;
            if (Array.isArray(message.history)) s.data = message.history.slice(-150);
            if (message.sample) {
                s.data.push(message.sample);
                s.data.sort(function (a, b) { return a.timestamp - b.timestamp; });
            }
            if (message.status === 'denied') { s.data = []; s.active = false; s.paused = true; }
            draw();
        };
        var ticks = 0;
        var timer = setInterval(function () { sync(); if (++ticks % 4 === 0) draw(); }, 250);
        function hide() { stop(); }
        document.addEventListener('visibilitychange', sync);
        window.addEventListener('pagehide', hide);
        window.__meshPerformanceCleanup = function () {
            stop(); s.disposed = true; clearInterval(timer);
            document.removeEventListener('visibilitychange', sync); window.removeEventListener('pagehide', hide);
        };
    };
    obj.onDeviceRefreshEnd = function () {
        if (!pluginHandler.performance.refresh) pluginHandler.performance.onWebUIStartupEnd();
        pluginHandler.performance.refresh();
    };
    obj.receive = function (server, message) {
        if (pluginHandler.performance.accept) pluginHandler.performance.accept(message);
    };
};
