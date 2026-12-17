"use strict";
module.exports.attach = function (obj) {
  obj.historyMount = function (s, stop, sync) {
    const locale =
      typeof userinfo !== "undefined" && userinfo?.lang && userinfo.lang !== "*"
        ? userinfo.lang
        : document.documentElement.lang || navigator.language;
    const ru = /^ru/i.test(locale);
    const words = ru
      ? {
          history: "История",
          range: "Период",
          query: "Показать",
          loading: "Загрузка",
          empty: "Нет измерений",
          from: "С",
          to: "По",
          last: "Последнее измерение",
          storage: "Хранилище",
          delete: "Удалить историю",
          confirm: "Удалить всю историю этого компьютера?",
          min: "Мин.",
          mean: "Сред.",
          max: "Макс.",
          coverage: "Покрытие",
          hour: "час",
          days: "дней",
        }
      : {
          history: "History",
          range: "Period",
          query: "Show",
          loading: "Loading",
          empty: "No measurements",
          from: "From",
          to: "To",
          last: "Last measurement",
          storage: "Storage",
          delete: "Delete history",
          confirm: "Delete all history for this computer?",
          min: "Min",
          mean: "Mean",
          max: "Max",
          coverage: "Coverage",
          hour: "hour",
          days: "days",
        };
    function add(tag, parent, text) {
      const el = document.createElement(tag);
      if (text !== undefined) el.textContent = text;
      parent.appendChild(el);
      return el;
    }
    const shell = s.root.querySelector(".shell"),
      toolbar = s.root.querySelector(".toolbar");
    const live = [...shell.children].filter((el) => el !== toolbar);
    const mode = add("select", toolbar);
    mode.setAttribute("aria-label", "Live / History");
    for (const [id, title] of [
      ["live", "Live"],
      ["history", words.history],
    ])
      add("option", mode, title).value = id;
    const liveControls = [...toolbar.children].filter(
      (el) =>
        el !== mode &&
        !el.classList.contains("brand") &&
        !el.classList.contains("status"),
    );
    const metricNames = ru
      ? {
          cpu: "CPU",
          memory: "RAM",
          used: "Использовано",
          free: "Свободно",
          total: "Всего",
          activity: "Активность",
          read: "Чтение",
          write: "Запись",
          readIops: "Read IOPS",
          writeIops: "Write IOPS",
          readMs: "Задержка чтения",
          writeMs: "Задержка записи",
          queue: "Очередь",
          rx: "RX",
          tx: "TX",
          rxLink: "Скорость RX",
          txLink: "Скорость TX",
          percent: "Заполнение",
        }
      : {
          cpu: "CPU",
          memory: "RAM",
          used: "Used",
          free: "Free",
          total: "Total",
          activity: "Activity",
          read: "Read",
          write: "Write",
          readIops: "Read IOPS",
          writeIops: "Write IOPS",
          readMs: "Read latency",
          writeMs: "Write latency",
          queue: "Queue",
          rx: "RX",
          tx: "TX",
          rxLink: "RX link speed",
          txLink: "TX link speed",
          percent: "Used",
        };
    const state = (s.historyUI = s.historyUI || {
      period: 3600000,
      selected: {},
      generation: 0,
    });
    if (state.node !== s.node) {
      state.node = s.node;
      state.results = {};
    }
    state.results = state.results || {};
    let initialized = false;
    function initialize() {
      const section = add("section", shell);
      section.className = "history-section";
      section.hidden = !s.historyMode;
      const controls = add("div", section);
      controls.className = "toolbar";
      controls.style.position = "static";
      add("span", controls, words.range);
      const period = add("select", controls);
      for (const [value, title] of [
        [1, "1 " + words.hour],
        [6, "6 " + words.hour],
        [24, "24 " + words.hour],
        [168, "7 " + words.days],
        [720, "30 " + words.days],
        [2160, "90 " + words.days],
        [8760, "365 " + words.days],
        [0, ru ? "Произвольный" : "Custom"],
      ])
        add("option", period, title).value = value * 3600000;
      period.value = state.period;
      const from = add("input", controls),
        to = add("input", controls);
      from.type = to.type = "datetime-local";
      from.setAttribute("aria-label", words.from);
      to.setAttribute("aria-label", words.to);
      from.value = state.from || "";
      to.value = state.to || "";
      from.hidden = to.hidden = !!state.period;
      period.onchange = () => {
        state.period = Number(period.value);
        from.hidden = to.hidden = !!state.period;
      };
      const show = add("button", controls, words.query),
        remove = add("button", controls, words.delete);
      const notice = add("p", section);
      notice.setAttribute("role", "status");
      const grid = add("div", section);
      grid.className = "cards";
      const panels = {};
      for (const [category, title, fields] of [
        ["cpu", "CPU", ["cpu"]],
        ["memory", "RAM", ["memory", "used", "free", "total"]],
        [
          "disks",
          ru ? "Физические диски" : "Physical disks",
          [
            "activity",
            "read",
            "write",
            "readIops",
            "writeIops",
            "readMs",
            "writeMs",
            "queue",
          ],
        ],
        ["network", ru ? "Сеть" : "Network", ["rx", "tx", "rxLink", "txLink"]],
        [
          "volumes",
          ru ? "Логические тома" : "Logical volumes",
          ["percent", "used", "free", "total"],
        ],
      ]) {
        const card = add("article", grid);
        card.className = "card";
        add("strong", card, title);
        const entities = add("select", card),
          metric = add("select", card);
        entities.setAttribute("aria-label", title);
        metric.setAttribute("aria-label", title + " metric");
        entities.hidden = ["cpu", "memory"].includes(category);
        for (const field of fields)
          add("option", metric, metricNames[field] || field).value = field;
        const selection =
          state.selected[category] ||
          (state.selected[category] = { entity: "", metric: fields[0] });
        metric.value = selection.metric;
        const plot = add("div", card);
        plot.className = "plot";
        const canvas = add("canvas", plot);
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", title + " history");
        const tooltip = add("div", plot);
        tooltip.className = "tooltip";
        tooltip.hidden = true;
        const stats = add("div", card);
        stats.className = "detail";
        const panel = (panels[category] = {
          entities,
          metric,
          selection,
          canvas,
          tooltip,
          stats,
          result: state.results[category] || null,
        });
        entities.onchange = () => {
          panel.result = null;
          state.results[category] = null;
          selection.entity = entities.value;
          load(category);
        };
        metric.onchange = () => {
          panel.result = null;
          state.results[category] = null;
          selection.metric = metric.value;
          load(category);
        };
        canvas.onmousemove = (event) => {
          if (!panel.result?.series.length) return;
          const points = panel.result.series[0].points;
          if (!points.length) return;
          const rect = canvas.getBoundingClientRect(),
            time =
              state.start +
              ((event.clientX - rect.left - 60) /
                Math.max(1, rect.width - 60)) *
                (state.end - state.start);
          const nearest = points.reduce((a, b) =>
            Math.abs(a.time - time) < Math.abs(b.time - time) ? a : b,
          );
          tooltip.textContent =
            new Date(nearest.time).toLocaleString(ru ? "ru" : "en") +
            " · " +
            words.min +
            " " +
            fmt(nearest.min, selection.metric) +
            " · " +
            words.mean +
            " " +
            fmt(nearest.average, selection.metric) +
            " · " +
            words.max +
            " " +
            fmt(nearest.max, selection.metric) +
            " · n=" +
            nearest.count +
            " · " +
            words.coverage +
            " " +
            Math.round(nearest.coverage / 1000) +
            "s";
          tooltip.hidden = false;
          tooltip.style.left =
            Math.max(0, Math.min(rect.width - 250, event.clientX - rect.left)) +
            "px";
          tooltip.style.top = "12px";
        };
        canvas.onmouseleave = () => (tooltip.hidden = true);
        let anchor = null;
        canvas.onmousedown = (event) => {
          anchor = event.clientX;
        };
        canvas.onmouseup = (event) => {
          if (anchor === null) return;
          const x = anchor;
          anchor = null;
          if (Math.abs(x - event.clientX) < 20) return;
          const rect = canvas.getBoundingClientRect(),
            start = state.start,
            end = state.end;
          const time = (value) =>
            Math.round(
              start +
                Math.max(
                  0,
                  Math.min(1, (value - rect.left - 60) / (rect.width - 60)),
                ) *
                  (end - start),
            );
          state.start = time(Math.min(x, event.clientX));
          state.end = time(Math.max(x, event.clientX));
          state.period = 0;
          period.value = 0;
          from.hidden = to.hidden = false;
          from.value = local(state.start);
          to.value = local(state.end);
          request();
        };
      }
      function local(time) {
        const date = new Date(time);
        return new Date(time - date.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16);
      }
      function fmt(value, metric) {
        if (!Number.isFinite(value)) return "—";
        if (["cpu", "memory", "activity", "percent"].includes(metric))
          return value.toFixed(1) + "%";
        if (/Ms$/.test(metric)) return value.toFixed(2) + " ms";
        if (/Iops$/.test(metric)) return value.toFixed(1) + " IOPS";
        if (["rx", "tx", "rxLink", "txLink"].includes(metric)) {
          const bits = /Link$/.test(metric) ? value : value * 8;
          const scale = bits >= 1e9 ? 1e9 : bits >= 1e6 ? 1e6 : 1000;
          return (
            (bits / scale).toFixed(2) +
            " " +
            (scale === 1e9 ? "Gbit/s" : scale === 1e6 ? "Mbit/s" : "kbit/s")
          );
        }
        if (["read", "write", "total", "free", "used"].includes(metric))
          return (
            (value / 1048576).toFixed(2) +
            " MiB" +
            (["read", "write"].includes(metric) ? "/s" : "")
          );
        return value.toFixed(2);
      }
      function load(category) {
        if (!s.historyMode || !state.start || !s.node) return;
        const panel = panels[category];
        s.historyWatching = true;
        if (!panel.result) panel.stats.textContent = words.loading;
        panel.tooltip.hidden = true;
        const requestId =
          "history-" +
          state.generation +
          "-" +
          category +
          "-" +
          (state.sequence = (state.sequence || 0) + 1);
        panel.requestId = requestId;
        meshserver.send({
          action: "plugin",
          plugin: "performance",
          op: "history-query",
          nodeid: s.node,
          requestId,
          start: state.start,
          end: state.end,
          category,
          entity: panel.selection.entity,
          metric: panel.selection.metric,
        });
      }
      function request() {
        state.generation++;
        for (const category of Object.keys(panels)) load(category);
      }
      show.onclick = () => {
        state.from = from.value;
        state.to = to.value;
        state.end = state.period ? Date.now() : new Date(to.value).getTime();
        state.start = state.period
          ? state.end - state.period
          : new Date(from.value).getTime();
        if (
          !Number.isSafeInteger(state.start) ||
          !Number.isSafeInteger(state.end) ||
          state.end <= state.start
        ) {
          notice.textContent = ru
            ? "Проверьте диапазон дат"
            : "Check the date range";
          return;
        }
        request();
      };
      remove.onclick = () => {
        if (confirm(words.confirm))
          meshserver.send({
            action: "plugin",
            plugin: "performance",
            op: "history-delete",
            nodeid: s.node,
            requestId: "delete-" + Date.now(),
          });
      };
      function render(panel) {
        const result = panel.result,
          canvas = panel.canvas,
          w = Math.max(100, canvas.clientWidth),
          h = 200,
          ratio = window.devicePixelRatio || 1;
        canvas.width = w * ratio;
        canvas.height = h * ratio;
        const c = canvas.getContext("2d");
        if (!c) return;
        c.scale(ratio, ratio);
        const css = getComputedStyle(s.mounted);
        c.font = "11px system-ui";
        c.fillStyle = css.color;
        c.strokeStyle = css.getPropertyValue("--line");
        const points = result?.series[0]?.points || [],
          percent = ["cpu", "memory", "activity", "percent"].includes(
            panel.selection.metric,
          );
        const max = percent
          ? 100
          : Math.max(1, ...points.map((p) => p.max)) * 1.12;
        for (const n of [0, 0.5, 1]) {
          const y = 165 - n * 150;
          c.fillText(fmt(max * n, panel.selection.metric), 0, y + 4);
          c.beginPath();
          c.moveTo(60, y);
          c.lineTo(w, y);
          c.stroke();
        }
        c.fillText(
          new Date(state.start).toLocaleString(ru ? "ru" : "en"),
          60,
          194,
        );
        c.strokeStyle = css.getPropertyValue("--cpu");
        c.lineWidth = 2;
        c.fillStyle = css.getPropertyValue("--cpu");
        let previous = null;
        c.beginPath();
        for (const point of points) {
          const x =
              60 +
              ((point.time - state.start) / (state.end - state.start)) *
                (w - 65),
            y = 165 - (point.average / max) * 150;
          if (previous && point.first - previous.last <= result.gapTolerance)
            c.lineTo(x, y);
          else c.moveTo(x, y);
          previous = point;
        }
        c.stroke();
        for (const point of points) {
          const x =
            60 +
            ((point.time - state.start) / (state.end - state.start)) * (w - 65);
          c.beginPath();
          c.arc(x, 165 - (point.average / max) * 150, 2, 0, Math.PI * 2);
          c.fill();
        }
        if (!points.length) {
          panel.stats.textContent = words.empty;
          return;
        }
        const count = points.reduce((n, p) => n + p.count, 0),
          sum = points.reduce((n, p) => n + p.sum, 0);
        panel.stats.textContent =
          words.min +
          " " +
          fmt(Math.min(...points.map((p) => p.min)), panel.selection.metric) +
          " · " +
          words.mean +
          " " +
          fmt(sum / count, panel.selection.metric) +
          " · " +
          words.max +
          " " +
          fmt(Math.max(...points.map((p) => p.max)), panel.selection.metric) +
          " · " +
          words.last +
          " " +
          new Date(points.at(-1).last).toLocaleString(ru ? "ru" : "en");
      }
      s.historyAccept = (message) => {
        if (message.nodeid !== s.node || !s.historyMode) return;
        if (message.op === "history-revoked") {
          state.results = {};
          state.generation++;
          for (const panel of Object.values(panels)) {
            panel.result = null;
            panel.requestId = null;
            panel.tooltip.hidden = true;
            render(panel);
          }
          notice.textContent = message.error;
          return;
        }
        if (message.op === "history-delete") {
          notice.textContent =
            message.error || (ru ? "История удалена" : "History deleted");
          if (!message.error) request();
          return;
        }
        const category = Object.keys(panels).find(
          (key) => panels[key].requestId === message.requestId,
        );
        if (!category) return;
        const panel = panels[category];
        if (message.error) {
          state.results[category] = null;
          panel.result = null;
          render(panel);
          panel.stats.textContent = message.error;
          return;
        }
        panel.result = message.result;
        state.results[category] = message.result;
        const entities = message.result.entities.filter(
          (entity) => entity.category === category,
        );
        panel.entities.replaceChildren();
        for (const entity of entities)
          add("option", panel.entities, entity.name || entity.id).value =
            entity.id;
        if (!entities.some((entity) => entity.id === panel.selection.entity))
          panel.selection.entity = entities[0]?.id || "";
        panel.entities.value = panel.selection.entity;
        notice.textContent =
          words.storage +
          " · " +
          message.storage +
          " · " +
          (message.collection?.enabled
            ? ru
              ? "Постоянный сбор включён"
              : "Continuous collection enabled"
            : ru
              ? "Постоянный сбор выключен"
              : "Continuous collection disabled");
        render(panel);
      };
      s.historyToggle = () => {
        s.historyMode = mode.value === "history";
        for (const el of liveControls) el.hidden = s.historyMode;
        section.hidden = !s.historyMode;
        for (const el of live) el.hidden = s.historyMode;
        if (s.historyMode) {
          stop("tab-switch");
          show.onclick();
        } else {
          meshserver.send({
            action: "plugin",
            plugin: "performance",
            op: "history-close",
          });
          s.historyWatching = false;
          sync();
        }
      };
      for (const el of live) el.hidden = !!s.historyMode;
      s.historyReset = () => {
        state.results = {};
        state.node = s.node;
        state.generation++;
        for (const panel of Object.values(panels)) {
          panel.result = null;
          panel.requestId = null;
          panel.tooltip.hidden = true;
          render(panel);
        }
        if (s.historyMode) show.onclick();
      };
      s.historyReload = () => show.onclick();
      s.historyDraw = () => {
        for (const panel of Object.values(panels)) render(panel);
      };
      if (s.historyMode) {
        for (const panel of Object.values(panels)) render(panel);
        show.onclick();
      }
    }
    mode.onchange = () => {
      if (!initialized) {
        initialize();
        initialized = true;
      }
      s.historyToggle();
    };
    mode.value = s.historyMode ? "history" : "live";
    for (const el of liveControls) el.hidden = !!s.historyMode;
    if (s.historyMode) {
      initialize();
      initialized = true;
    }
  };
};
