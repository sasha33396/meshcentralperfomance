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
        var s = { node: null, active: false, paused: false, interval: 3, period: 300000,
            data: [], status: 'empty', heartbeat: 0, root: null, mounted: null, cutoff: 0, disposed: false,
            missingSince: null, refreshTimer: null, lastResponse: 0, reconnecting: false, cutoffs: {} };
        if (previous) {
            s.node = previous.node; s.data = previous.data.slice(-150); s.cutoff = previous.cutoff;
            s.interval = previous.interval; s.period = previous.period; s.paused = previous.paused; s.cutoffs = previous.cutoffs || {};
            s.status = previous.status;
            s.diskId = previous.diskId; s.interfaceId = previous.interfaceId; s.showInterfaces = previous.showInterfaces;
        }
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
        function mount(host) {
            debug('dom-recreated', { measurements: s.data.length });
            s.mounted = host;
            s.root = host.shadowRoot || host.attachShadow({ mode: 'open' });
            s.root.replaceChildren();
            var style = add('style', s.root);
            style.textContent = ':host{display:block;color:inherit;font:14px system-ui,sans-serif;--panel:#f4f6fa;--line:#cbd5e1;--cpu:#2563eb;--ram:#a855f7}'+
                ':host([data-dark]){--panel:#182131;--line:#3a4659;--cpu:#60a5fa;--ram:#c084fc;color:#e5e7eb}'+
                '*{box-sizing:border-box}.shell{padding:18px;max-width:1500px;margin:auto}.toolbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px}'+
                'button,select{font:inherit;background:var(--panel);color:inherit;border:1px solid var(--line);border-radius:7px;padding:7px;cursor:pointer}'+
                '.status{margin-right:auto;font-weight:600}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}'+
                '.card{min-width:0;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px}.value{font-size:34px;font-weight:650;margin:10px 0}'+
                '.card select{display:block;max-width:100%;margin-top:8px}.card td{padding:4px;overflow-wrap:anywhere}.card progress{display:block;width:100%;margin:4px 0 8px}'+
                'canvas{width:100%;height:160px;display:block}.detail{font-size:12px;opacity:.8;margin-top:8px}.cores{display:grid;grid-template-columns:repeat(auto-fit,minmax(78px,1fr));gap:8px;margin-top:14px}'+
                '.core{padding:12px 8px;border:1px solid var(--line);border-radius:7px;background:var(--panel)}'+
                '.track{height:5px;background:var(--line);margin-top:8px;border-radius:4px;overflow:hidden}.fill{height:100%;background:var(--cpu)}'+
                '.plot{position:relative}.tooltip{position:absolute;pointer-events:none;background:var(--panel);border:1px solid var(--line);padding:6px;border-radius:5px;font-size:12px;z-index:1}.error{color:#dc2626}';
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
            s.pauseEl.onclick = function () { s.paused = !s.paused; if (s.paused) stop('pause'); sync(); draw(); };
            var clear = add('button', bar, words.clear);
            clear.onclick = function () {
                s.data = []; s.cutoff = Date.now(); s.cutoffs[s.node] = s.cutoff; s.status = 'empty';
                debug('buffer-cleared', { reason: 'user-clear', measurements: 0 }); draw();
            };
            s.lastEl = add('p', shell);
            s.countEl = add('p', shell); s.countEl.className = 'detail';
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
                    var time = now - s.period * (1 - (event.clientX - rect.left - 36) / (rect.width - 36));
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
            s.diskPanel = mountCategory(cards, 'disk', words.physical, ['activity', 'read', 'write']);
            s.netPanel = mountCategory(cards, 'network', words.interface, ['rx', 'tx']);
            var filter = add('label', s.netPanel.card);
            var checkbox = add('input', filter); checkbox.type = 'checkbox'; checkbox.checked = !!s.showInterfaces;
            add('span', filter, words.showAll);
            checkbox.onchange = function () { s.showInterfaces = checkbox.checked; draw(); };
            s.netPanel.list = add('table', s.netPanel.card);
            add('h3', shell, words.cores);
            s.coresEl = add('div', shell); s.coresEl.className = 'cores';
            draw();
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
            add('strong', card, words[key]);
            var select = add('select', card); select.setAttribute('aria-label', label);
            var notice = add('p', card), details = add('p', card), charts = {};
            var model = { card: card, select: select, notice: notice, details: details, charts: charts, signature: null };
            select.onchange = function () {
                if (key === 'disk') s.diskId = select.value; else s.interfaceId = select.value;
                draw();
            };
            keys.forEach(function (name) {
                var heading = words[name] || name.toUpperCase();
                var plot = add('div', card); plot.className = 'plot';
                add('div', plot, heading);
                var canvas = add('canvas', plot); canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', heading);
                var tip = add('div', plot); tip.className = 'tooltip'; tip.hidden = true;
                var stats = add('div', plot); stats.className = 'detail';
                var entry = { canvas: canvas, tip: tip, stats: stats, points: [] };
                charts[name] = entry;
                canvas.onmousemove = function (event) {
                    if (!entry.points.length) return;
                    var rect = canvas.getBoundingClientRect();
                    var target = Date.now() - s.period * (1 - (event.clientX - rect.left - 60) / Math.max(1, rect.width - 60));
                    var nearest = entry.points.reduce(function (a, b) { return Math.abs(a.timestamp - target) < Math.abs(b.timestamp - target) ? a : b; });
                    tip.textContent = new Date(nearest.timestamp).toLocaleTimeString(ru ? 'ru' : 'en') + ' · ' + seriesValue(name, nearest.value);
                    tip.style.left = Math.max(0, Math.min(rect.width - 160, event.clientX - rect.left)) + 'px';
                    tip.style.top = '22px'; tip.hidden = false;
                };
                canvas.onmouseleave = function () { tip.hidden = true; };
            });
            if (key === 'disk') { add('h4', card, words.volumes); model.list = add('div', card); }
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
            model.details.textContent = !row ? '' : disk ?
                'IOPS · ' + words.read + ' ' + format(row.readIops, ' ' + words.unitIops) + ' / ' + words.write + ' ' + format(row.writeIops, ' ' + words.unitIops) +
                ' · ' + words.latency + ' ' + format(row.readMs, ' ' + words.unitMs, 2) + ' / ' + format(row.writeMs, ' ' + words.unitMs, 2) +
                ' · ' + words.queue + ' ' + format(row.queue) :
                (row.up ? words.up : words.down) + ' · ' + words.link + ' RX ' + speed(row.rxLink) + ' / TX ' + speed(row.txLink);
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
                var max = name === 'activity' ? 100 : Math.max(disk ? 1048576 : 125, Math.max.apply(null, values) * 1.12);
                chart(entry.canvas, series, 'value', now, max, fmt, /^(write|tx)$/.test(name) ? '--ram' : '--cpu');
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
                        bytes(volume.total), bytes(volume.free), format(volume.percent, '%')].filter(Boolean).join(' · '));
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
        function chart(canvas, data, key, now, max, formatter, channel) {
            var axis = max === undefined ? 100 : max, left = formatter ? 60 : 36;
            var ratio = window.devicePixelRatio || 1;
            var w = Math.max(100, canvas.clientWidth), h = 160;
            canvas.width = w * ratio; canvas.height = h * ratio;
            var c = canvas.getContext('2d'); if (!c) return;
            c.scale(ratio, ratio);
            var css = getComputedStyle(s.mounted);
            c.font = '11px system-ui'; c.fillStyle = css.color;
            c.strokeStyle = css.getPropertyValue('--line'); c.lineWidth = 1;
            [0, 50, 100].forEach(function (n) {
                var y = 12 + (100 - n) * 1.15;
                c.fillText(formatter ? formatter(axis * n / 100) : n + '%', 0, y + 4);
                c.beginPath(); c.moveTo(left, y); c.lineTo(w, y); c.stroke();
            });
            c.fillText('-' + (s.period / 60000) + ' ' + words.minute, 36, 155);
            c.fillText('0', w - 12, 155);
            var color = css.getPropertyValue(channel || (key === 'cpu' ? '--cpu' : '--ram'));
            c.strokeStyle = color; c.lineWidth = 2;
            var segments = [], segment = [], prev = null;
            data.forEach(function (sample) {
                if (!Number.isFinite(sample[key])) {
                    if (segment.length) segments.push(segment);
                    segment = []; prev = null; return;
                }
                var x = Math.min(w - 3, left + (w - left) * (1 - (now - sample.timestamp) / s.period));
                var y = 12 + (1 - sample[key] / axis) * 115;
                if (prev && sample.timestamp - prev.timestamp > s.interval * 2500) { segments.push(segment); segment = []; }
                segment.push({ x: x, y: y });
                prev = sample;
            });
            if (segment.length) segments.push(segment);
            segments.forEach(function (points) {
                c.beginPath(); c.moveTo(points[0].x, 127);
                points.forEach(function (p) { c.lineTo(p.x, p.y); });
                c.lineTo(points[points.length - 1].x, 127); c.closePath();
                c.fillStyle = color; c.globalAlpha = 0.15; c.fill(); c.globalAlpha = 1;
                c.beginPath(); c.moveTo(points[0].x, points[0].y);
                points.slice(1).forEach(function (p) { c.lineTo(p.x, p.y); }); c.stroke();
                if (points.length === 1) { c.beginPath(); c.arc(points[0].x, points[0].y, 3, 0, Math.PI * 2); c.fill(); }
            });
        }
        function draw() {
            if (!s.root || !s.mounted.isConnected) return;
            s.mounted.toggleAttribute('data-dark', document.body.classList.contains('night'));
            var now = Date.now();
            s.data = s.data.filter(function (x) { return x.timestamp > now - 300000 && x.timestamp > s.cutoff; }).slice(-150);
            var data = s.data.filter(function (x) { return x.timestamp >= now - s.period; });
            var last = data[data.length - 1];
            var status = s.paused && s.status !== 'denied' ? 'paused' : s.status;
            if (!s.paused && last && status === 'online' && now - last.timestamp > Math.max(12000, s.interval * 3000)) status = 'stale';
            s.statusEl.textContent = (s.reconnecting && !s.paused ? words.reconnecting + ' · ' : '') + (words[status] || words.error);
            s.statusEl.className = 'status' + (['error', 'denied', 'invalid', 'stale'].indexOf(status) >= 0 ? ' error' : '');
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
            s.cards.cpu.detail.textContent = last ? words.cores + ': ' + last.logicalProcessors : '';
            s.cards.memory.detail.textContent = last && last.total !== null ? words.used + ': ' + [last.used, last.total, last.free].map(bytes).join(' / ') : '';
            category(s.diskPanel, 'disks', data, last, now);
            category(s.netPanel, 'network', data, last, now);
            s.coresEl.replaceChildren();
            if (last) last.cpus.forEach(function (n, i) {
                var tile = add('div', s.coresEl, 'CPU ' + i + ': ' + n.toFixed(1) + '%'); tile.className = 'core';
                var track = add('div', tile); track.className = 'track';
                var fill = add('div', track); fill.className = 'fill'; fill.style.width = n + '%';
                track.setAttribute('role', 'meter'); track.setAttribute('aria-label', 'CPU ' + i);
                track.setAttribute('aria-valuemin', '0'); track.setAttribute('aria-valuemax', '100'); track.setAttribute('aria-valuenow', n);
            });
        }
        function sync() {
            if (s.disposed) return;
            var host = document.getElementById('meshPerformance');
            var node = typeof currentNode !== 'undefined' && currentNode ? currentNode._id : null;
            if (node && node !== s.node) {
                stop('device-switch'); debug('device-switch'); s.node = node; s.data = []; s.diskId = null; s.interfaceId = null;
                Object.keys(s.cutoffs).forEach(function (id) { if (s.cutoffs[id] <= Date.now() - 300000) delete s.cutoffs[id]; });
                s.cutoff = s.cutoffs[node] || 0; s.status = 'empty'; s.paused = false; s.lastResponse = 0; s.missingSince = null;
            }
            // registerPluginTab reparses all pages with innerHTML += (including EventLog).
            // Recover our Shadow DOM without replacing any host methods or other plugin elements.
            if (host && (host !== s.mounted || !host.shadowRoot)) mount(host);
            var tab = document.getElementById('p19ph-meshPerformance');
            var visible = !!(host && tab && tab.classList.contains('on') && host.getClientRects().length &&
                typeof xxcurrentView !== 'undefined' && xxcurrentView === 19 && !document.hidden);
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
        window.__meshPerformanceCleanup = function () {
            stop('bootstrap'); s.disposed = true; clearInterval(timer); clearTimeout(s.refreshTimer);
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
