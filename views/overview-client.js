"use strict";
module.exports.attach = function (obj) {
  obj.overviewStartup = function () {
    const api = pluginHandler.performance,
      previous = window.__performanceOverviewState;
    if (window.__performanceOverviewCleanup)
      window.__performanceOverviewCleanup();
    const ru = /^ru/i.test(
      typeof userinfo !== "undefined" && userinfo?.lang && userinfo.lang !== "*"
        ? userinfo.lang
        : navigator.language,
    );
    const words = ru
      ? {
          title: "Performance Overview",
          open: "Обзор производительности",
          close: "Закрыть",
          search: "Поиск компьютера",
          groups: "Группы",
          all: "Все",
          online: "Online",
          offline: "Offline",
          high: "Высокая нагрузка",
          lowSpace: "Мало места",
          old: "Устарело",
          missing: "Нет данных",
          stale: "Нет актуальных метрик",
          unmonitored: "Без постоянного сбора",
          name: "Компьютер",
          group: "Группа",
          status: "Статус",
          monitored: "Сбор",
          cpu: "CPU",
          ram: "RAM",
          disk: "Диск",
          free: "Свободно",
          rx: "RX",
          tx: "TX",
          time: "Измерение",
          yes: "Включён",
          no: "Выключен",
          next: "Далее",
          back: "Назад",
          refresh: "Обновить",
          loading: "Загрузка",
          semantics: "Сеть — самый загруженный активный физический интерфейс.",
          duration: "Высокая нагрузка по наблюдениям",
          stats: [
            "Доступно",
            "Online",
            "Offline",
            "Сбор включён",
            "Высокая нагрузка",
            "Нет актуальных",
            "Средняя CPU",
            "Средняя RAM",
          ],
        }
      : {
          title: "Performance Overview",
          open: "Performance Overview",
          close: "Close",
          search: "Search computers",
          groups: "Groups",
          all: "All",
          online: "Online",
          offline: "Offline",
          high: "High load",
          lowSpace: "Low free space",
          old: "Stale",
          missing: "No data",
          stale: "Stale or missing metrics",
          unmonitored: "Monitoring disabled",
          name: "Computer",
          group: "Group",
          status: "Status",
          monitored: "Monitoring",
          cpu: "CPU",
          ram: "RAM",
          disk: "Disk",
          free: "Free",
          rx: "RX",
          tx: "TX",
          time: "Sample",
          yes: "Enabled",
          no: "Disabled",
          next: "Next",
          back: "Previous",
          refresh: "Refresh",
          loading: "Loading",
          semantics: "Network uses the busiest active physical interface.",
          duration: "High load across observations",
          stats: [
            "Accessible",
            "Online",
            "Offline",
            "Monitoring",
            "High load",
            "Stale / missing",
            "Mean CPU",
            "Mean RAM",
          ],
        };
    const state = (window.__performanceOverviewState = {
      filters: previous?.filters || {
        search: "",
        groups: [],
        status: "",
        high: false,
        lowSpace: false,
        stale: false,
        unmonitored: false,
        sort: "name",
        direction: "asc",
        page: 0,
        size: 25,
      },
      open: false,
      sequence: 0,
      scroll: previous?.scroll || 0,
    });
    let host,
      root,
      scroll,
      notice,
      tbody,
      groupSelect,
      summary,
      pageText,
      back,
      next,
      timer,
      debounce,
      pending = null,
      queued = false,
      lastRequest = 0;
    const rows = new Map();
    function add(tag, parent, text) {
      const e = document.createElement(tag);
      if (text !== undefined) e.textContent = text;
      parent.appendChild(e);
      return e;
    }
    function close() {
      if (state.open && pending)
        meshserver.send({
          action: "plugin",
          plugin: "performance",
          op: "dashboard-close",
        });
      state.open = false;
      state.restoreOpen = false;
      clearInterval(timer);
      clearTimeout(debounce);
      timer = null;
      pending = null;
      queued = false;
      if (host) host.hidden = true;
    }
    api.overviewClose = close;
    function send() {
      if (!state.open || document.hidden) return;
      if (pending && Date.now() - lastRequest < 20000) {
        queued = true;
        return;
      }
      pending = "overview-" + ++state.sequence;
      lastRequest = Date.now();
      notice.textContent = words.loading;
      meshserver.send({
        action: "plugin",
        plugin: "performance",
        op: "dashboard-query",
        requestId: pending,
        filters: state.filters,
      });
    }
    function change() {
      state.filters.page = 0;
      clearTimeout(debounce);
      debounce = setTimeout(send, 350);
    }
    function pct(n) {
      return Number.isFinite(n) ? n.toFixed(1) + "%" : "—";
    }
    function speed(n) {
      if (!Number.isFinite(n)) return "—";
      const bits = n * 8,
        scale = bits >= 1e9 ? 1e9 : bits >= 1e6 ? 1e6 : 1000;
      return (
        (bits / scale).toFixed(1) +
        " " +
        (scale === 1e9 ? "Gbit/s" : scale === 1e6 ? "Mbit/s" : "kbit/s")
      );
    }
    function spark(canvas, points, color) {
      const c = canvas.getContext("2d");
      canvas.width = 100;
      canvas.height = 22;
      c.strokeStyle = color;
      c.lineWidth = 1.5;
      c.beginPath();
      let previous = null;
      for (const point of points) {
        const x = 1 + ((point.time - (Date.now() - 3600000)) / 3600000) * 98,
          y = 20 - point.average * 0.18;
        if (previous && point.first - previous.last <= 600000) c.lineTo(x, y);
        else c.moveTo(x, y);
        previous = point;
      }
      c.stroke();
    }
    function mount() {
      host = add("section", document.getElementById("column_l"));
      host.id = "performanceOverview";
      host.hidden = true;
      Object.assign(host.style, {
        position: "absolute",
        inset: "0",
        zIndex: "10",
        minHeight: "0",
      });
      root = host.attachShadow({ mode: "open" });
      add("style", root).textContent =
        ":host{color:#213047;font:13px system-ui;--bg:#f4f6fa;--card:#fff;--line:#dce3ed;--muted:#607086;--normal:#2878d7;display:flex;flex-direction:column;min-height:0;min-width:0;background:var(--bg)}:host([hidden]){display:none}:host([data-dark]){color:#e4eaf3;--bg:#121a25;--card:#1b2432;--line:#334052;--muted:#a3b2c7;--normal:#66b2ff}*{box-sizing:border-box}.scroll{flex:1;min-height:0;min-width:0;overflow-y:auto;overflow-x:hidden;overflow-anchor:none;padding:16px 16px 32px;scrollbar-width:thin;scrollbar-color:var(--line) var(--bg)}.bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;position:sticky;top:0;background:var(--bg);z-index:2;padding:8px 0}h1{font-size:20px;margin:0 auto 0 0}.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:10px;margin:12px 0}.stat{padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--card)}.stat b{display:block;font-size:25px;margin-top:8px}.filters{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:12px 0}button,input,select{font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:7px;padding:7px;max-width:100%}select[multiple]{max-width:240px;height:76px}table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:12px;background:var(--card)}td,th{padding:9px 5px;text-align:left;overflow-wrap:anywhere;border-bottom:1px solid var(--line);vertical-align:top}th button{border:0;padding:0;background:none;text-align:left;cursor:pointer}th:first-child{width:15%}td button{border:0;padding:0;color:var(--normal);background:none;cursor:pointer;text-align:left}canvas{display:block;width:100%;max-width:100px;height:22px;margin-top:5px}.muted{color:var(--muted)}.normal{color:var(--normal)}.warning{color:#c38917}.critical{color:#dc6262}.pager{display:flex;gap:10px;align-items:center;margin-top:16px}.help{font-size:12px;color:var(--muted)}";
      scroll = add("div", root);
      scroll.className = "scroll";
      scroll.tabIndex = 0;
      scroll.onscroll = () => (state.scroll = scroll.scrollTop);
      const bar = add("div", scroll);
      bar.className = "bar";
      add("h1", bar, words.title);
      add("button", bar, words.refresh).onclick = send;
      add("button", bar, words.close).onclick = close;
      const stats = add("div", scroll);
      stats.className = "stats";
      summary = words.stats.map((text) => {
        const cell = add("div", stats);
        cell.className = "stat";
        add("span", cell, text);
        return add("b", cell, "—");
      });
      const filters = add("div", scroll);
      filters.className = "filters";
      const search = add("input", filters);
      search.type = "search";
      search.placeholder = words.search;
      search.setAttribute("aria-label", words.search);
      search.value = state.filters.search;
      search.oninput = () => {
        state.filters.search = search.value;
        change();
      };
      groupSelect = add("select", filters);
      groupSelect.multiple = true;
      groupSelect.setAttribute("aria-label", words.groups);
      groupSelect.onchange = () => {
        state.filters.groups = [...groupSelect.selectedOptions].map(
          (o) => o.value,
        );
        change();
      };
      add("button", filters, ru ? "Все группы" : "All groups").onclick = () => {
        state.filters.groups = [];
        for (const option of groupSelect.options) option.selected = false;
        change();
      };
      const status = add("select", filters);
      status.setAttribute("aria-label", words.status);
      for (const value of ["", "online", "offline"])
        add("option", status, value ? words[value] : words.all).value = value;
      status.value = state.filters.status;
      status.onchange = () => {
        state.filters.status = status.value;
        change();
      };
      for (const key of ["high", "lowSpace", "stale", "unmonitored"]) {
        const label = add("label", filters);
        const box = add("input", label);
        box.type = "checkbox";
        box.checked = state.filters[key];
        add("span", label, words[key]);
        box.onchange = () => {
          state.filters[key] = box.checked;
          change();
        };
      }
      const size = add("select", filters);
      size.setAttribute("aria-label", ru ? "Размер страницы" : "Page size");
      for (const n of [25, 50, 100]) add("option", size, n).value = n;
      size.value = state.filters.size;
      size.onchange = () => {
        state.filters.size = Number(size.value);
        change();
      };
      add(
        "p",
        scroll,
        words.semantics +
          " " +
          (ru
            ? "Цвет отражает нагрузку измерения; длительность основана на последовательных наблюдениях."
            : "Colour reflects a measured load; duration uses consecutive observations."),
      ).className = "help";
      notice = add("p", scroll);
      notice.setAttribute("role", "status");
      const table = add("table", scroll),
        head = add("tr", add("thead", table));
      for (const key of [
        "name",
        "group",
        "online",
        "monitored",
        "cpu",
        "ram",
        "disk",
        "free",
        "rx",
        "tx",
        "time",
        "stale",
      ]) {
        const th = add("th", head);
        const button = add("button", th, words[key] || words.status);
        button.onclick = () => {
          state.filters.direction =
            state.filters.sort === key && state.filters.direction === "asc"
              ? "desc"
              : "asc";
          state.filters.sort = key;
          change();
        };
      }
      tbody = add("tbody", table);
      const pager = add("div", scroll);
      pager.className = "pager";
      back = add("button", pager, words.back);
      pageText = add("span", pager);
      next = add("button", pager, words.next);
      back.onclick = () => {
        state.filters.page = Math.max(0, state.filters.page - 1);
        send();
      };
      next.onclick = () => {
        state.filters.page++;
        send();
      };
    }
    api.overviewReceive = (message) => {
      if (!state.open || message.requestId !== pending) return;
      pending = null;
      if (queued) {
        queued = false;
        send();
        return;
      }
      if (message.error) {
        notice.textContent = message.error;
        return;
      }
      const result = message.result,
        position = scroll.scrollTop,
        keys = new Set(result.rows.map((row) => row.id));
      host.toggleAttribute(
        "data-dark",
        document.body.classList.contains("night"),
      );
      [
        "total",
        "online",
        "offline",
        "monitored",
        "high",
        "stale",
        "cpu",
        "ram",
      ].forEach(
        (key, i) =>
          (summary[i].textContent =
            i >= 6 ? pct(result.statistics[key]) : result.statistics[key]),
      );
      const signature = JSON.stringify(result.groups);
      if (groupSelect.dataset.signature !== signature) {
        groupSelect.dataset.signature = signature;
        groupSelect.replaceChildren();
        for (const group of result.groups) {
          const option = add("option", groupSelect, group.name);
          option.value = group.id;
          option.selected = state.filters.groups.includes(group.id);
        }
      }
      for (const [id, row] of rows)
        if (!keys.has(id)) {
          row.tr.remove();
          rows.delete(id);
        }
      for (const [index, data] of result.rows.entries()) {
        let row = rows.get(data.id);
        if (!row) {
          const tr = add("tr", tbody),
            cells = Array.from({ length: 12 }, () => add("td", tr)),
            button = add("button", cells[0]);
          button.onclick = () => {
            close();
            gotoDevice(data.id, 19);
            setTimeout(() => {
              if (pluginHandler.performance.refresh)
                pluginHandler.performance.refresh();
              const tab = document.getElementById("p19ph-meshPerformance");
              if (tab) pluginHandler.callPluginPage("meshPerformance", tab);
            }, 0);
          };
          row = {
            tr,
            cells,
            button,
            cpu: add("span", cells[4]),
            ram: add("span", cells[5]),
            cpuChart: add("canvas", cells[4]),
            ramChart: add("canvas", cells[5]),
          };
          rows.set(data.id, row);
        }
        row.button.textContent = data.name;
        row.cells[1].textContent = data.group;
        row.cells[2].textContent = data.online ? words.online : words.offline;
        row.cells[3].textContent = data.monitored ? words.yes : words.no;
        row.cpu.textContent = pct(data.cpu);
        row.ram.textContent = pct(data.ram);
        row.cells[6].textContent = pct(data.disk);
        row.cells[7].textContent = pct(data.free);
        row.cells[8].textContent = speed(data.rx);
        row.cells[9].textContent = speed(data.tx);
        row.cells[8].title = row.cells[9].title = data.interface?.name || "—";
        row.cells[10].textContent = data.time
          ? new Date(data.time).toLocaleString(ru ? "ru" : "en")
          : "—";
        row.cells[11].textContent = data.stale
          ? data.time
            ? words.old
            : words.missing
          : "✓";
        if (
          data.high &&
          data.highThreshold === result.thresholds.loadHigh &&
          data.highDuration > 0
        )
          row.cells[11].textContent +=
            " · ≥" +
            (data.highDuration < 60000
              ? Math.floor(data.highDuration / 1000) + " s"
              : Math.floor(data.highDuration / 60000) + " min");
        for (const [index, value] of [
          [4, data.cpu],
          [5, data.ram],
          [6, data.disk],
        ])
          row.cells[index].className = data.stale
            ? "muted"
            : value == null
              ? ""
              : value >= result.thresholds.loadHigh
                ? "critical"
                : value >= result.thresholds.loadWarning
                  ? "warning"
                  : "normal";
        row.cells[7].className =
          data.free == null
            ? ""
            : data.free < result.thresholds.freeCritical
              ? "critical"
              : data.free <= result.thresholds.freeWarning
                ? "warning"
                : "normal";
        row.cells[6].title =
          data.high &&
          data.highThreshold === result.thresholds.loadHigh &&
          data.highDuration > 0
            ? words.duration +
              " " +
              (data.highDuration < 60000
                ? Math.floor(data.highDuration / 1000) + " s"
                : Math.floor(data.highDuration / 60000) + " min")
            : "";
        const points = result.sparks.filter((point) => point.node === data.id);
        spark(
          row.cpuChart,
          points.filter((p) => p.category === "cpu"),
          "#2878d7",
        );
        spark(
          row.ramChart,
          points.filter((p) => p.category === "memory"),
          "#a358ce",
        );
        if (tbody.children[index] !== row.tr)
          tbody.insertBefore(row.tr, tbody.children[index] || null);
      }
      state.filters.page = result.page;
      pageText.textContent =
        result.page +
        1 +
        " / " +
        Math.max(1, Math.ceil(result.total / result.size)) +
        " · " +
        result.total;
      back.disabled = result.page === 0;
      next.disabled = (result.page + 1) * result.size >= result.total;
      notice.textContent =
        result.storageError ||
        new Date(result.generated).toLocaleTimeString(ru ? "ru" : "en");
      scroll.scrollTop = position;
    };
    function open() {
      if (!host || !host.isConnected) mount();
      state.open = true;
      host.hidden = false;
      host.toggleAttribute(
        "data-dark",
        document.body.classList.contains("night"),
      );
      scroll.scrollTop = state.scroll;
      send();
      clearInterval(timer);
      timer = setInterval(() => {
        if (state.open && !document.hidden && Date.now() - lastRequest >= 30000)
          send();
      }, 1000);
    }
    function launch() {
      const parent = document.getElementById("p1");
      if (parent && !document.getElementById("performanceOverviewLaunch")) {
        const button = document.createElement("button");
        button.id = "performanceOverviewLaunch";
        button.textContent = words.open;
        button.style.margin = "8px 0";
        button.onclick = open;
        parent.insertBefore(button, parent.firstChild);
      }
    }
    api.overviewGo = (page) => {
      if (page !== 1) close();
      else launch();
    };
    launch();
    function visibility() {
      clearInterval(timer);
      timer = null;
      if (!document.hidden && state.open) {
        send();
        timer = setInterval(() => {
          if (state.open && Date.now() - lastRequest >= 30000) send();
        }, 1000);
      }
    }
    document.addEventListener("visibilitychange", visibility);
    window.__performanceOverviewCleanup = () => {
      const reopen = state.open;
      close();
      state.restoreOpen = reopen;
      document.removeEventListener("visibilitychange", visibility);
      if (host) host.remove();
      document.getElementById("performanceOverviewLaunch")?.remove();
    };
    if (
      (previous?.open || previous?.restoreOpen) &&
      typeof xxcurrentView !== "undefined" &&
      xxcurrentView === 1
    )
      open();
  };
  obj.goPageStart = function (page) {
    if (pluginHandler.performance.overviewGo)
      pluginHandler.performance.overviewGo(page);
  };
  obj.goPageEnd = function (page) {
    if (pluginHandler.performance.overviewGo)
      pluginHandler.performance.overviewGo(page);
  };
};
