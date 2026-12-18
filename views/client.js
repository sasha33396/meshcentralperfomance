'use strict';
// Functions in obj.exports are serialized by MeshCentral; keep them self-contained.
module.exports.attach = function (obj) {
    obj.onWebUIStartupEnd = function () {
        var api = pluginHandler.performance;
        var previous = window.__meshPerformanceState;
        if (window.__meshPerformanceCleanup) window.__meshPerformanceCleanup();
        api.debug = false;
        function debug(event, info) { if (api.debug) console.debug('[performance]', event, info || {}); }
        var locale = typeof userinfo !== 'undefined' && userinfo && userinfo.lang && userinfo.lang !== '*' ? userinfo.lang :
            (document.documentElement.lang || navigator.language);
        var ru = /^ru/i.test(locale);
        var words = ru ? {
            loading: 'Загрузка', online: 'Online', offline: 'Offline', unsupported: 'ОС не поддерживается (требуется Windows)',
            empty: 'Нет данных', stale: 'Данные устарели', error: 'Ошибка сбора', denied: 'Доступ запрещён',
            invalid: 'Некорректный запрос', limit: 'Превышен лимит подписок', expired: 'Подписка истекла',
            pause: 'Пауза', resume: 'Продолжить', clear: 'Очистить графики', interval: 'Интервал',
            last: 'Последнее измерение', cores: 'Логические процессоры', stats: 'Мин. / Сред. / Макс.',
            ram: 'Память', used: 'Использовано / Всего / Доступно', period: 'Период', minute: 'мин', seconds: 'с', paused: 'Пауза',
            measurements: 'измерений', reconnecting: 'Переподключение'
        } : {
            loading: 'Loading', online: 'Online', offline: 'Offline', unsupported: 'Unsupported OS (Windows required)',
            empty: 'No data', stale: 'Stale', error: 'Collection error', denied: 'Access denied',
            invalid: 'Invalid request', limit: 'Subscription limit reached', expired: 'Subscription expired',
            pause: 'Pause', resume: 'Resume', clear: 'Clear charts', interval: 'Interval', last: 'Last sample',
            cores: 'Logical processors', stats: 'Min / Mean / Max', ram: 'Memory', used: 'Used / Total / Available',
            period: 'Period', minute: 'min', seconds: 's', paused: 'Paused', measurements: 'samples', reconnecting: 'Reconnecting'
        };
        Object.assign(words, ru ? {
            disk: 'Диски', network: 'Сеть', physical: 'Физический диск', interface: 'Интерфейс', volumes: 'Локальные тома',
            showAll: 'Показать отключённые и виртуальные', unavailable: 'Данные недоступны', oldCore: 'Для этих метрик обновите MeshCore',
            activity: 'Активность', read: 'Чтение', write: 'Запись', queue: 'Очередь', latency: 'Задержка',
            link: 'Скорость подключения', up: 'Подключён', down: 'Отключён', virtual: 'Виртуальный',
            unitMs: 'мс', unitIops: 'оп/с', diskRate: 'МиБ/с', speedUnits: ['Кбит/с', 'Мбит/с', 'Гбит/с'], bytes: ['МиБ', 'ГиБ', 'ТиБ']
        } : {
            disk: 'Disk', network: 'Network', physical: 'Physical disk', interface: 'Interface', volumes: 'Local volumes',
            showAll: 'Show disconnected and virtual interfaces', unavailable: 'Data unavailable', oldCore: 'Update MeshCore for these metrics',
            activity: 'Activity', read: 'Read', write: 'Write', queue: 'Queue', latency: 'Latency',
            link: 'Link speed', up: 'Connected', down: 'Disconnected', virtual: 'Virtual',
            unitMs: 'ms', unitIops: 'ops/s', diskRate: 'MiB/s', speedUnits: ['kbit/s', 'Mbit/s', 'Gbit/s'], bytes: ['MiB', 'GiB', 'TiB']
        });
        Object.assign(words, ru ? { accumulated: 'Накопленный интервал', interfaces: 'Все интерфейсы', freeLabel: 'Свободно' } : { accumulated: 'Collected interval', interfaces: 'All interfaces', freeLabel: 'Free' });
        var s = { node: null, active: false, paused: false, interval: 3, period: 300000,
            data: [], status: 'empty', heartbeat: 0, root: null, mounted: null, cutoff: 0, disposed: false,
            missingSince: null, refreshTimer: null, lastResponse: 0, reconnecting: false, cutoffs: {} };
        if (previous) {
            s.node = previous.node; s.data = previous.data.slice(-150); s.cutoff = previous.cutoff;
            s.interval = previous.interval; s.period = previous.period; s.paused = previous.paused; s.cutoffs = previous.cutoffs || {};
            s.scrollTop = previous.scrollTop || 0; s.historyMode=previous.historyMode; s.historyUI=previous.historyUI;
            s.taskUI=previous.taskUI;
            s.status = previous.status; s.accumulated = previous.accumulated; s.collapsed = previous.collapsed || {};
            s.diskId = previous.diskId; s.interfaceId = previous.interfaceId; s.showInterfaces = previous.showInterfaces;
        }
        s.collapsed = s.collapsed || {};
        previous = null;
        api.state = s;
        window.__meshPerformanceState = s;
        function send(op, id, reason) {
            debug(op, reason ? { reason: reason } : {});
            try {
                if (typeof meshserver !== 'undefined') meshserver.send({ action: 'plugin', plugin: 'performance',
                    op: op, nodeid: id || s.node, interval: s.interval, reason: reason });
            } catch (_) { s.active = false; s.reconnecting = true; }
        }
        function stop(reason) {
            if (s.active) send('unsubscribe', s.node, reason || 'tab-switch');
            s.active = false;
        }
        function merge(points) {
            var now = Date.now(), byTime = new Map();
            s.data.concat(points).forEach(function (point) {
                if (point && Number.isFinite(point.timestamp) && point.timestamp > now - 300000 && point.timestamp > s.cutoff) {
                    byTime.set(point.timestamp, point);
                }
            });
            s.data = Array.from(byTime.values()).sort(function (a, b) { return a.timestamp - b.timestamp; }).slice(-150);
            debug('measurements', { measurements: s.data.length });
        }
        function add(tag, parent, text) {
            var e = document.createElement(tag);
            if (text !== undefined) e.textContent = text;
            parent.appendChild(e); return e;
        }
        function fitViewport() {
            if (!s.mounted || !s.viewport || !s.mounted.getClientRects().length) return;
            var top = s.mounted.getBoundingClientRect().top;
            var bottom = window.innerHeight;
            var column = document.getElementById('column_l');
            if (column) bottom = Math.min(bottom, column.getBoundingClientRect().bottom);
            var footer = document.getElementById('footer');
            if (footer && footer.getClientRects().length) bottom = Math.min(bottom, footer.getBoundingClientRect().top);
            var height = Math.max(0, bottom - top);
            if (height !== s.viewportHeight) {
                s.viewportHeight = height;
                s.mounted.style.height = height + 'px';
            }
        }
        function mount(host) {
            debug('dom-recreated', { measurements: s.data.length });
            s.mounted = host;
            s.root = host.shadowRoot || host.attachShadow({ mode: 'open' });
            s.root.replaceChildren();
            var style = add('style', s.root);
            style.textContent = ':host{display:flex;flex-direction:column;min-height:0;min-width:0;overflow:hidden;color:#202b3c;font:13px system-ui,sans-serif;--panel:#fff;--line:#dce3ed;--cpu:#2878d7;--ram:#a358ce;--muted:#607086;--bg:#f4f6fa}'+
                ':host([data-dark]){color:#e4eaf3;--panel:#1b2432;--line:#334052;--cpu:#66b2ff;--ram:#cd99ee;--muted:#a3b2c7;--bg:#121a25}'+
                '.viewport{overflow-anchor:none;flex:1;min-height:0;min-width:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-gutter:stable;scrollbar-width:thin;scrollbar-color:var(--line) var(--bg)}.viewport::-webkit-scrollbar{width:10px}.viewport::-webkit-scrollbar-track{background:var(--bg)}.viewport::-webkit-scrollbar-thumb{background:var(--line);border:2px solid var(--bg);border-radius:8px}'+
                '*{box-sizing:border-box}[hidden]{display:none!important}.shell{padding:16px 16px 32px;width:100%;max-width:1800px;margin:auto;background:var(--bg)}'+
                '.toolbar,.section-head{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.toolbar{position:sticky;top:0;z-index:3;background:var(--bg);padding:10px 0;margin-top:-10px;margin-bottom:16px}.brand{font-size:18px;margin-right:auto;font-weight:650}'+
                'button,select{font:inherit;background:var(--panel);color:inherit;border:1px solid var(--line);border-radius:8px;padding:7px 10px;cursor:pointer;max-width:100%}button:hover{border-color:var(--cpu)}'+
                '.status{font-size:12px;color:var(--muted)}.status.online{color:#168660}.error{color:#de6464!important}.meta{display:flex;gap:16px;flex-wrap:wrap;margin:-6px 0 16px;color:var(--muted);font-size:12px}'+
                '.cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start}.overview{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:16px}'+
                '.card,.quick,.processor-section{min-width:0;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:16px}.quick{min-height:120px}.quick-title{display:flex;align-items:center;gap:8px;color:var(--muted)}.icon{width:18px;height:18px;display:inline-flex}.icon svg{width:18px;height:18px}'+
                '.value{font-size:30px;font-weight:650;line-height:1.3;margin:8px 0;letter-spacing:-.7px}.quick .detail{margin-top:4px}.load-normal{color:var(--cpu)}.load-elevated{color:#c38917}.load-high{color:#dc6262}'+
                '.cards>.card>.value{display:none}.section-head{justify-content:space-between;margin-bottom:12px}.section-head strong{font-size:15px}.section-head select{min-width:150px;max-width:100%}'+
                'canvas{width:100%;height:200px;display:block}.detail{font-size:12px;color:var(--muted);margin-top:8px;line-height:1.5}.detail:empty,p:empty{display:none}.card p{margin:8px 0}'+
                '.processor-section{grid-column:1/-1}.processor-section summary,.interface-list summary{cursor:pointer;font-weight:600}.cores{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:8px;margin-top:12px}.core{padding:9px;border:1px solid var(--line);border-radius:8px;font-size:12px}'+
                '.track{height:4px;background:var(--line);margin-top:8px;border-radius:4px;overflow:hidden}.fill{height:100%;background:currentColor}.category{grid-column:1/-1}.plots{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:20px}.category.network .plots{grid-template-columns:minmax(0,1fr)}'+
                '.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:12px 0 18px}.metric span{display:block;font-size:11px;color:var(--muted)}.metric b{display:block;font-size:18px;font-weight:600;margin-top:5px;overflow-wrap:anywhere}'+
                '.legend{display:flex;gap:16px;font-size:12px;margin-bottom:8px}.legend span:first-child{color:var(--cpu)}.legend span:last-child{color:var(--ram)}.legend span:only-child{color:var(--cpu)}.plot{position:relative;min-width:0}.tooltip{position:absolute;pointer-events:none;background:var(--panel);border:1px solid var(--line);padding:8px;border-radius:6px;font-size:12px;z-index:1}'+
                '.volumes{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}.volumes>div{border:1px solid var(--line);border-radius:8px;padding:12px;font-size:12px;line-height:1.6;overflow-wrap:anywhere}progress{width:100%;height:7px;display:block;accent-color:var(--cpu);margin-top:8px}'+
                '.interface-list{margin-top:16px}.interface-list table{width:100%;border-collapse:collapse;font-size:12px;table-layout:fixed}.interface-list td,.interface-list th{text-align:left;padding:9px 4px;overflow-wrap:anywhere;border-bottom:1px solid var(--line)}'+
                '@media(max-width:1000px){.overview{grid-template-columns:repeat(2,minmax(0,1fr))}.metrics{grid-template-columns:repeat(4,minmax(0,1fr))}}'+
                '@media(max-width:640px){.shell{padding:10px}.overview,.cards,.plots{grid-template-columns:minmax(0,1fr)}.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.toolbar{gap:8px}.brand{width:100%}.value{font-size:27px}.section-head select{min-width:0}canvas{height:180px}}';
            s.viewport = add('div', s.root); s.viewport.className = 'viewport';
            s.viewport.tabIndex = 0; s.viewport.setAttribute('aria-label', 'Performance Monitor');
            s.viewport.onscroll = function () { s.scrollTop = s.viewport.scrollTop; };
            s.viewportHeight = null;
            var shell = add('section', s.viewport); shell.className = 'shell';
            var bar = add('div', shell); bar.className = 'toolbar';
            add('strong', bar, 'Performance Monitor').className = 'brand';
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
            var rangeLabel = add('label', bar);
            var range = add('input', rangeLabel); range.type = 'checkbox'; range.checked = !!s.accumulated;
            add('span', rangeLabel, words.accumulated);
            range.onchange = function () { s.accumulated = range.checked; draw(); };
            s.pauseEl = add('button', bar, words.pause);
            s.pauseEl.onclick = function () { s.paused = !s.paused; if (s.paused) stop('pause'); sync(); draw(); };
            var clear = add('button', bar, words.clear);
            clear.onclick = function () {
                s.data = []; s.cutoff = Date.now(); s.cutoffs[s.node] = s.cutoff; s.status = 'empty';
                debug('buffer-cleared', { reason: 'user-clear', measurements: 0 }); draw();
            };
            var meta = add('div', shell); meta.className = 'meta';
            s.lastEl = add('span', meta);
            s.countEl = add('span', meta); s.countEl.className = 'detail';
            var overview = add('div', shell); overview.className = 'overview'; s.overview = {};
            ['cpu', 'memory', 'disk', 'network'].forEach(function (key) {
                var tile = add('article', overview); tile.className = 'quick';
                var title = add('div', tile); title.className = 'quick-title';
                var icon = add('span', title); icon.className = 'icon';
                icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">' +
                    ({ cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4"/>',
                        memory: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10v4m5-4v4m5-4v4M7 18v3m5-3v3m5-3v3"/>',
                        disk: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="12" cy="11" r="4"/><path d="m12 11 5 5M6 17h1"/>',
                        network: '<path d="M12 3v7M5 17v-4h14v4M12 10v3"/><rect x="2" y="17" width="6" height="4" rx="1"/><rect x="16" y="17" width="6" height="4" rx="1"/><rect x="9" y="1" width="6" height="4" rx="1"/>' })[key] + '</svg>';
                add('span', title, key === 'cpu' ? 'CPU' : key === 'memory' ? 'RAM' : words[key]);
                var value = add('div', tile, '—'); value.className = 'value';
                var detail = add('div', tile); detail.className = 'detail';
                s.overview[key] = { value: value, detail: detail };
            });
            var cards = add('div', shell); cards.className = 'cards';
            s.cards = {};
            ['cpu', 'memory'].forEach(function (key) {
                var card = add('article', cards); card.className = 'card';
                add('strong', card, key === 'cpu' ? 'CPU' : words.ram);
                var value = add('div', card, '—'); value.className = 'value';
                var plot = add('div', card); plot.className = 'plot';
                var canvas = add('canvas', plot); canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', key === 'cpu' ? 'CPU %' : words.ram + ' %');
                var tooltip = add('div', plot); tooltip.className = 'tooltip'; tooltip.hidden = true;
                canvas.onmousemove = function (event) {
                    var rect = canvas.getBoundingClientRect(), now = Date.now();
                    var time = now - plotPeriod() * (1 - (event.clientX - rect.left - 36) / (rect.width - 36));
                    var points = s.data.filter(function (x) { return x.timestamp > now - s.period && Number.isFinite(x[key]); });
                    if (!points.length) { tooltip.hidden = true; return; }
                    var closest = points.reduce(function (a, b) { return Math.abs(a.timestamp - time) < Math.abs(b.timestamp - time) ? a : b; });
                    tooltip.textContent = new Date(closest.timestamp).toLocaleTimeString(ru ? 'ru' : 'en') + ' · ' + closest[key].toFixed(1) + '%';
                    tooltip.style.left = Math.max(0, Math.min(rect.width - 140, event.clientX - rect.left)) + 'px';
                    tooltip.style.top = '12px'; tooltip.hidden = false;
                };
                canvas.onmouseleave = function () { tooltip.hidden = true; };
                var stats = add('div', card); stats.className = 'detail';
                var detail = add('div', card); detail.className = 'detail';
                s.cards[key] = { value: value, canvas: canvas, stats: stats, detail: detail, tooltip: tooltip };
            });
            var processors = add('details', cards); processors.className = 'processor-section';
            processors.open = !s.collapsed.cores; add('summary', processors, words.cores);
            processors.ontoggle = function () { s.collapsed.cores = !processors.open; };
            s.coresEl = add('div', processors); s.coresEl.className = 'cores';
            s.diskPanel = mountCategory(cards, 'disk', words.physical, ['activity', 'read', 'write']);
            s.netPanel = mountCategory(cards, 'network', words.interface, ['rx', 'tx']);
            var interfaces = add('details', s.netPanel.card); interfaces.className = 'interface-list';
            interfaces.open = !s.collapsed.interfaces; add('summary', interfaces, words.interfaces);
            interfaces.ontoggle = function () { s.collapsed.interfaces = !interfaces.open; };
            var filter = add('label', interfaces);
            var checkbox = add('input', filter); checkbox.type = 'checkbox'; checkbox.checked = !!s.showInterfaces;
            add('span', filter, words.showAll);
            checkbox.onchange = function () { s.showInterfaces = checkbox.checked; draw(); };
            s.netPanel.list = add('table', interfaces);
            if(api.historyMount)api.historyMount(s,stop,sync);
            if(api.tasksMount)api.tasksMount(s,stop,sync);
            fitViewport();
            draw();
            s.viewport.scrollTop = s.scrollTop || 0;
        }
        function format(value, unit, decimals) {
            return Number.isFinite(value) ? value.toFixed(decimals === undefined ? 1 : decimals) + (unit || '') : '—';
        }
        function bytes(n) {
            if (!Number.isFinite(n)) return '—';
            var index = n >= 1099511627776 ? 2 : n >= 1073741824 ? 1 : 0;
            return format(n / Math.pow(1024, 2 + index), ' ' + words.bytes[index]);
        }
        function speed(bits) {
            if (!Number.isFinite(bits)) return '—';
            var index = bits >= 1e9 ? 2 : bits >= 1e6 ? 1 : 0;
            return format(bits / Math.pow(1000, 1 + index), ' ' + words.speedUnits[index], 2);
        }
        function mountCategory(cards, key, label, keys) {
            var card = add('article', cards); card.className = 'card';
            card.className += ' category ' + key;
            var head = add('div', card); head.className = 'section-head';
            add('strong', head, words[key]);
            var select = add('select', head); select.setAttribute('aria-label', label);
            var notice = add('p', card), details = add('p', card), charts = {};
            var model = { card: card, select: select, notice: notice, details: details, charts: charts, signature: null };
            select.onchange = function () {
                if (key === 'disk') s.diskId = select.value; else s.interfaceId = select.value;
                draw();
            };
            var metrics = add('div', card); metrics.className = 'metrics'; model.metrics = {};
            (key === 'disk' ? ['activity', 'read', 'write', 'readIops', 'writeIops', 'readMs', 'writeMs', 'queue'] : ['rx', 'tx', 'rxLink', 'txLink']).forEach(function (name) {
                var item = add('div', metrics); item.className = 'metric';
                add('span', item, ({ readIops: words.read + ' IOPS', writeIops: words.write + ' IOPS', readMs: words.read + ' · ' + words.latency, writeMs: words.write + ' · ' + words.latency, rxLink: 'RX · ' + words.link, txLink: 'TX · ' + words.link })[name] || words[name] || name.toUpperCase());
                model.metrics[name] = add('b', item, '—');
            });
            var plots = add('div', card); plots.className = 'plots';
            keys.forEach(function (name) {
                var heading = words[name] || name.toUpperCase();
                var paired = name === 'write' || name === 'tx';
                var plot = paired ? charts[name === 'write' ? 'read' : 'rx'].canvas.parentNode : add('div', plots);
                plot.className = 'plot';
                if (!paired) {
                    var legend = add('div', plot); legend.className = 'legend';
                    add('span', legend, heading);
                    if (name === 'read' || name === 'rx') add('span', legend, name === 'read' ? words.write : 'TX');
                }
                var canvas = paired ? charts[name === 'write' ? 'read' : 'rx'].canvas : add('canvas', plot); canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', paired ? (key === 'disk' ? words.read + ' / ' + words.write : 'RX / TX') : heading);
                var tip = add('div', plot); tip.className = 'tooltip'; tip.hidden = true;
                var stats = add('div', plot); stats.className = 'detail';
                var entry = { canvas: canvas, tip: tip, stats: stats, points: [] };
                charts[name] = entry;
                if (paired) return;
                canvas.onmousemove = function (event) {
                    if (!entry.points.length) return;
                    var rect = canvas.getBoundingClientRect();
                    var target = Date.now() - plotPeriod() * (1 - (event.clientX - rect.left - 60) / Math.max(1, rect.width - 60));
                    var nearest = entry.points.reduce(function (a, b) { return Math.abs(a.timestamp - target) < Math.abs(b.timestamp - target) ? a : b; });
                    var other = entry.extra && entry.extra.find(function (p) { return p.timestamp === nearest.timestamp; });
                    tip.textContent = new Date(nearest.timestamp).toLocaleTimeString(ru ? 'ru' : 'en') + ' · ' + (words[name] || name.toUpperCase()) + ' ' + seriesValue(name, nearest.value) +
                        (other ? ' · ' + (words[entry.second] || entry.second.toUpperCase()) + ' ' + seriesValue(entry.second, other.value) : '');
                    tip.style.left = Math.max(0, Math.min(rect.width - 160, event.clientX - rect.left)) + 'px';
                    tip.style.top = '22px'; tip.hidden = false;
                };
                canvas.onmouseleave = function () { tip.hidden = true; };
            });
            if (key === 'disk') { add('h4', card, words.volumes); model.list = add('div', card); model.list.className = 'volumes'; }
            return model;
        }
        function seriesValue(key, value) {
            if (key === 'activity') return format(value, '%');
            if (key === 'rx' || key === 'tx') return speed(value === null ? null : value * 8);
            return format(value === null ? null : value / 1048576, ' ' + words.diskRate, 2);
        }
        function statsText(values, formatter) {
            if (!values.length) return '—';
            return words.stats + ': ' + [Math.min.apply(null, values),
                values.reduce(function (a, b) { return a + b; }, 0) / values.length,
                Math.max.apply(null, values)].map(formatter).join(' / ');
        }
        function category(model, key, data, last, now) {
            var disk = key === 'disks', rows = last && last[key], visible = rows || [];
            if (!disk && !s.showInterfaces) visible = visible.filter(function (row) { return row.up && !row.virtual; });
            var selected = disk ? s.diskId : s.interfaceId;
            if (!visible.some(function (row) { return row.id === selected; })) {
                selected = visible.length ? visible[0].id : '';
                if (selected && (disk ? !s.diskId : !s.interfaceId)) {
                    if (disk) s.diskId = selected; else s.interfaceId = selected;
                }
            }
            var signature = JSON.stringify(visible.map(function (row) { return [row.id, row.name]; }));
            if (model.signature !== signature) {
                model.signature = signature; model.select.replaceChildren();
                visible.forEach(function (row) { add('option', model.select, row.name).value = row.id; });
            }
            model.select.value = selected;
            model.select.disabled = !visible.length;
            var row = visible.find(function (item) { return item.id === selected; });
            model.notice.textContent = !last ? words.empty : !last.protocol ? words.oldCore : row ? '' : words.unavailable;
            model.details.hidden = disk;
            model.details.textContent = !row ? '' : disk ?
                'IOPS · ' + words.read + ' ' + format(row.readIops, ' ' + words.unitIops) + ' / ' + words.write + ' ' + format(row.writeIops, ' ' + words.unitIops) +
                ' · ' + words.latency + ' ' + format(row.readMs, ' ' + words.unitMs, 2) + ' / ' + format(row.writeMs, ' ' + words.unitMs, 2) +
                ' · ' + words.queue + ' ' + format(row.queue) :
                (row.up ? words.up : words.down);
            Object.keys(model.metrics).forEach(function (name) {
                var value = row ? row[name] : null;
                model.metrics[name].textContent = /Link$/.test(name) ? speed(value) : /Iops$/.test(name) ? format(value, ' ' + words.unitIops) : /Ms$/.test(name) ? format(value, ' ' + words.unitMs, 2) : name === 'queue' ? format(value) : seriesValue(name, value);
            });
            var quick = s.overview[disk ? 'disk' : 'network'];
            quick.value.textContent = disk ? format(row ? row.activity : null, '%') : '↓ ' + seriesValue('rx', row ? row.rx : null);
            quick.detail.textContent = row ? disk ? row.name : '↑ ' + seriesValue('tx', row.tx) + ' · ' + row.name : words.empty;
            if (disk) loadColor(quick.value, row ? row.activity : null);
            Object.keys(model.charts).forEach(function (name) {
                var entry = model.charts[name], fmt = function (n) { return seriesValue(name, n); };
                var series = row ? data.map(function (sample) {
                    var item = (sample[key] || []).find(function (x) { return x.id === selected; });
                    return { timestamp: sample.timestamp, value: item ? item[name] : null };
                }) : [];
                entry.points = series.filter(function (p) { return Number.isFinite(p.value); });
                if (!entry.points.length) { entry.tip.hidden = true; entry.tip.textContent = ''; }
                var values = entry.points.map(function (p) { return p.value; });
                entry.stats.textContent = fmt(row ? row[name] : null) + ' · ' + statsText(values, fmt);
                entry.stats.hidden = name !== 'activity';
                var max = name === 'activity' ? 100 : Math.max(disk ? 1048576 : 125, Math.max.apply(null, values) * 1.12);
                if (name === 'write' || name === 'tx') return;
                var second = name === 'read' ? 'write' : name === 'rx' ? 'tx' : null;
                var extra = second && row ? data.map(function (sample) {
                    var item = (sample[key] || []).find(function (x) { return x.id === selected; });
                    return { timestamp: sample.timestamp, value: item ? item[second] : null };
                }) : null;
                if (extra) max = Math.max(max, Math.max.apply(null, extra.map(function (p) { return Number.isFinite(p.value) ? p.value * 1.12 : 0; })));
                entry.extra = extra; entry.second = second;
                chart(entry.canvas, series, 'value', now, max, fmt, '--cpu', extra);
                entry.stats.hidden = !!second;

            });
            var listed = disk ? (last && last.volumes || []) : visible;
            var listSignature = JSON.stringify(disk ? listed : listed.map(function (item) {
                return [item.id, item.name, item.type, item.up, item.virtual, item.rxLink, item.txLink];
            }));
            if (model.listSignature === listSignature) return;
            model.listSignature = listSignature; model.list.replaceChildren();
            if (disk) {
                if (!listed.length) add('p', model.list, last && Array.isArray(last.volumes) ? words.empty : words.unavailable);
                listed.forEach(function (volume) {
                    var item = add('div', model.list, [volume.id, volume.name, volume.fs, bytes(volume.used) + ' / ' +
                        bytes(volume.total), words.freeLabel + ' ' + bytes(volume.free), format(volume.percent, '%')].filter(Boolean).join(' · '));
                    var meter = add('progress', item); meter.max = 100; meter.value = volume.percent;
                    meter.setAttribute('aria-label', volume.id);
                });
            } else listed.forEach(function (item) {
                var tr = add('tr', model.list);
                [item.name, ({ 6: 'Ethernet', 71: 'Wi-Fi', 131: 'Tunnel', 23: 'PPP', 24: 'Loopback' })[item.type] || String(item.type),
                    (item.up ? words.up : words.down) + (item.virtual ? ' · ' + words.virtual : ''),
                    speed(item.rxLink) + ' / ' + speed(item.txLink)].forEach(function (value) { add('td', tr, value); });
            });
        }
        function plotPeriod() {
            if (!s.accumulated || !s.data.length) return s.period;
            return Math.min(s.period, Math.max(s.interval * 1000, Date.now() - s.data[0].timestamp));
        }
        function chart(canvas, data, key, now, max, formatter, channel, extra) {
            var axis = max === undefined ? 100 : max, left = formatter ? 60 : 36;
            var ratio = window.devicePixelRatio || 1;
            var w = Math.max(100, canvas.clientWidth), h = 200;
            canvas.width = w * ratio; canvas.height = h * ratio;
            var c = canvas.getContext('2d'); if (!c) return;
            c.scale(ratio, ratio);
            var css = getComputedStyle(s.mounted);
            c.font = '11px system-ui'; c.fillStyle = css.color;
            c.strokeStyle = css.getPropertyValue('--line'); c.lineWidth = 1;
            [0, 50, 100].forEach(function (n) {
                var y = 12 + (100 - n) * 1.55;
                c.fillText(formatter ? formatter(axis * n / 100) : n + '%', 0, y + 4);
                c.beginPath(); c.moveTo(left, y); c.lineTo(w, y); c.stroke();
            });
            c.fillText('-' + (plotPeriod() / 60000).toFixed(plotPeriod() < 60000 ? 1 : 0) + ' ' + words.minute, 36, 195);
            c.fillText('0', w - 12, 195);
            [data, extra].filter(Boolean).forEach(function (line, index) {
            var color = css.getPropertyValue(index ? '--ram' : channel || (key === 'cpu' ? '--cpu' : '--ram'));
            c.strokeStyle = color; c.lineWidth = 2;
            var segments = [], segment = [], prev = null;
            line.forEach(function (sample) {
                if (!Number.isFinite(sample[key])) {
                    if (segment.length) segments.push(segment);
                    segment = []; prev = null; return;
                }
                var x = Math.min(w - 3, left + (w - left) * (1 - (now - sample.timestamp) / plotPeriod()));
                var y = 12 + (1 - sample[key] / axis) * 155;
                if (prev && sample.timestamp - prev.timestamp > s.interval * 2500) { segments.push(segment); segment = []; }
                segment.push({ x: x, y: y });
                prev = sample;
            });
            if (segment.length) segments.push(segment);
            segments.forEach(function (points) {
                c.beginPath(); c.moveTo(points[0].x, 167);
                points.forEach(function (p) { c.lineTo(p.x, p.y); });
                c.lineTo(points[points.length - 1].x, 167); c.closePath();
                c.fillStyle = color; c.globalAlpha = 0.15; c.fill(); c.globalAlpha = 1;
                c.beginPath(); c.moveTo(points[0].x, points[0].y);
                points.slice(1).forEach(function (p) { c.lineTo(p.x, p.y); }); c.stroke();
                if (points.length === 1) { c.beginPath(); c.arc(points[0].x, points[0].y, 3, 0, Math.PI * 2); c.fill(); }
            });
            });
        }
        function loadColor(element, value) { element.className = 'value ' + (value >= 90 ? 'load-high' : value >= 75 ? 'load-elevated' : 'load-normal'); }
        function draw() {
            if (!s.root || !s.mounted.isConnected) return;
            if(s.historyMode && s.historyDraw)s.historyDraw();
            s.mounted.toggleAttribute('data-dark', document.body.classList.contains('night'));
            var now = Date.now();
            s.data = s.data.filter(function (x) { return x.timestamp > now - 300000 && x.timestamp > s.cutoff; }).slice(-150);
            var data = s.data.filter(function (x) { return x.timestamp >= now - s.period; });
            var last = data[data.length - 1];
            var status = s.paused && s.status !== 'denied' ? 'paused' : s.status;
            if (!s.paused && last && status === 'online' && now - last.timestamp > Math.max(12000, s.interval * 3000)) status = 'stale';
            s.statusEl.textContent = (s.reconnecting && !s.paused ? words.reconnecting + ' · ' : '') + (words[status] || words.error);
            s.statusEl.className = 'status ' + status + (['error', 'denied', 'invalid', 'stale'].indexOf(status) >= 0 ? ' error' : '');
            s.lastEl.textContent = words.last + ': ' + (last ? new Date(last.timestamp).toLocaleTimeString(ru ? 'ru' : 'en') : '—');
            s.pauseEl.textContent = s.paused ? words.resume : words.pause;
            s.countEl.textContent = data.length + ' / ' + Math.min(150, Math.ceil(s.period / (s.interval * 1000))) + ' ' + words.measurements;
            ['cpu', 'memory'].forEach(function (key) {
                var card = s.cards[key];
                if (!last) { card.tooltip.hidden = true; card.tooltip.textContent = ''; }
                card.value.textContent = format(last ? last[key] : null, '%');
                var values = data.map(function (x) { return x[key]; }).filter(Number.isFinite);
                card.stats.textContent = words.stats + ': ' + (values.length ?
                    [Math.min.apply(null, values), values.reduce(function (a, b) { return a + b; }, 0) / values.length,
                        Math.max.apply(null, values)].map(function (n) { return n.toFixed(1) + '%'; }).join(' / ') : '—');
                chart(card.canvas, data, key, now);
            });
            ['cpu', 'memory'].forEach(function (key) {
                s.overview[key].value.textContent = format(last ? last[key] : null, '%');
                loadColor(s.overview[key].value, last ? last[key] : null);
            });
            s.overview.cpu.detail.textContent = last ? (last.logicalProcessors || (last.cpus || []).length) + ' · ' + words.cores : words.empty;
            s.overview.memory.detail.textContent = last ? bytes(last.used) + ' / ' + bytes(last.total) : words.empty;
            s.cards.cpu.detail.textContent = last ? words.cores + ': ' + last.logicalProcessors : '';
            s.cards.memory.detail.textContent = last && last.total !== null ? words.used + ': ' + [last.used, last.total, last.free].map(bytes).join(' / ') : '';
            category(s.diskPanel, 'disks', data, last, now);
            category(s.netPanel, 'network', data, last, now);
            var cpus = last && last.cpus || [];
            if (s.coresEl.children.length !== cpus.length) {
                s.coresEl.replaceChildren();
                cpus.forEach(function (_, i) {
                    var tile = add('div', s.coresEl); tile.className = 'core';
                    add('span', tile);
                    var track = add('div', tile); track.className = 'track';
                    add('div', track).className = 'fill';
                    track.setAttribute('role', 'meter'); track.setAttribute('aria-label', 'CPU ' + i);
                    track.setAttribute('aria-valuemin', '0'); track.setAttribute('aria-valuemax', '100');
                });
            }
            cpus.forEach(function (n, i) {
                var tile = s.coresEl.children[i], track = tile.children[1];
                tile.children[0].textContent = 'CPU ' + i + ' · ' + format(n, '%');
                tile.className = 'core ' + (n >= 90 ? 'load-high' : n >= 75 ? 'load-elevated' : 'load-normal');
                track.children[0].style.width = n + '%'; track.setAttribute('aria-valuenow', n);
            });
        }
        function sync() {
            if (s.disposed) return;
            var host = document.getElementById('meshPerformance');
            var node = typeof currentNode !== 'undefined' && currentNode ? currentNode._id : null;
            if (node && node !== s.node) {
                stop('device-switch'); debug('device-switch'); s.node = node; s.data = []; s.diskId = null; s.interfaceId = null;
                Object.keys(s.cutoffs).forEach(function (id) { if (s.cutoffs[id] <= Date.now() - 300000) delete s.cutoffs[id]; });
                s.scrollTop = 0; if (s.viewport) s.viewport.scrollTop = 0;
                s.cutoff = s.cutoffs[node] || 0; s.status = 'empty'; s.paused = false; s.lastResponse = 0; s.missingSince = null;
                if(s.historyReset)s.historyReset();
            }
            // registerPluginTab reparses all pages with innerHTML += (including EventLog).
            // Recover our Shadow DOM without replacing any host methods or other plugin elements.
            if (host && (host !== s.mounted || !host.shadowRoot)) mount(host);
            fitViewport();
            var tab = document.getElementById('p19ph-meshPerformance');
            var visible = !!(host && tab && tab.classList.contains('on') && host.getClientRects().length &&
                typeof xxcurrentView !== 'undefined' && xxcurrentView === 19 && !document.hidden);
            if(s.taskSync&&s.taskSync(visible,node))return;
            if (s.historyMode) {
                stop('tab-switch');
                if (!visible && s.historyWatching) {
                    send('history-close');
                    s.historyWatching = false;
                } else if (visible && !s.historyWatching && s.historyReload) s.historyReload();
                return;
            }
            if (s.paused || document.hidden || (typeof xxcurrentView !== 'undefined' && xxcurrentView !== 19)) {
                stop(s.paused ? 'pause' : document.hidden ? 'hidden' : 'tab-switch'); s.missingSince = null; return;
            }
            if (!visible || !node) {
                // A missing host or .on class is transient during a MeshCentral card refresh.
                if (s.missingSince === null) s.missingSince = Date.now();
                if (Date.now() - s.missingSince >= 1000) { stop('tab-switch'); return; }
                if (!s.active) return;
            } else s.missingSince = null;
            var connected = typeof meshserver !== 'undefined' && (typeof meshserver.State !== 'number' || meshserver.State === 2);
            if (!connected) { s.active = false; s.reconnecting = true; return; }
            if (s.active && s.lastResponse && Date.now() - s.lastResponse >= 15000) {
                s.active = false; s.reconnecting = true; debug('subscription-restoring', { reason: 'response-timeout' });
            }
            if (!s.active) {
                s.active = true; s.status = 'loading'; s.lastResponse = Date.now(); send('subscribe'); s.heartbeat = Date.now();
                debug('subscription-restoring', { measurements: s.data.length });
            } else if (Date.now() - s.heartbeat >= 5000) { send('heartbeat'); s.heartbeat = Date.now(); }
        }
        api.refresh = function () {
            pluginHandler.registerPluginTab({ tabId: 'meshPerformance', tabTitle: 'Performance' });
            // Host restores _curPluginPage only AFTER all onDeviceRefreshEnd hooks have returned.
            clearTimeout(s.refreshTimer);
            s.refreshTimer = setTimeout(function () { s.refreshTimer = null; sync(); }, 0);
        };
        api.accept = function (message) {
            if(message.op==='tasks-data'){if(s.taskAccept)s.taskAccept(message);return;}
            if(message.op==='dashboard-result'){if(api.overviewReceive)api.overviewReceive(message);return;}
            if(message.op && message.op.startsWith('history-')){if(s.historyAccept)s.historyAccept(message);return;}
            if (message.nodeid !== s.node || !s.active) return;
            if (message.status === 'expired') {
                debug('lease-expired'); s.active = false; s.reconnecting = true; sync(); draw(); return;
            }
            s.lastResponse = Date.now(); s.reconnecting = false;
            s.status = message.status;
            if (Array.isArray(message.history)) merge(message.history);
            if (message.sample) merge([message.sample]);
            if (message.status === 'denied') {
                s.data = []; s.active = false; s.paused = true;
                debug('buffer-cleared', { reason: 'denied', measurements: 0 });
            }
            draw();
        };
        var ticks = 0;
        var timer = setInterval(function () { sync(); if (++ticks % 4 === 0) draw(); }, 250);
        function hide() { stop('pagehide'); }
        document.addEventListener('visibilitychange', sync);
        window.addEventListener('pagehide', hide);
        window.addEventListener('resize', fitViewport);
        window.__meshPerformanceCleanup = function () {
            if(s.taskClose)s.taskClose();
            if(window.__performanceOverviewCleanup)window.__performanceOverviewCleanup();
            stop('bootstrap'); s.disposed = true; clearInterval(timer); clearTimeout(s.refreshTimer);
            document.removeEventListener('visibilitychange', sync); window.removeEventListener('pagehide', hide); window.removeEventListener('resize', fitViewport);
        };
        if(api.overviewStartup)api.overviewStartup();
    };
    obj.onDeviceRefreshEnd = function () {
        if (!pluginHandler.performance.refresh) pluginHandler.performance.onWebUIStartupEnd();
        pluginHandler.performance.refresh();
    };
    obj.receive = function (server, message) {
        if (pluginHandler.performance.accept) pluginHandler.performance.accept(message);
    };
};
