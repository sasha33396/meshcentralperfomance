"use strict";
module.exports.attach = function (obj) {
  obj.tasksMount = function (s, stop, sync) {
    const api = pluginHandler.performance,
      ru = /^ru/i.test(
        typeof userinfo !== "undefined" &&
          userinfo.lang &&
          userinfo.lang !== "*"
          ? userinfo.lang
          : navigator.language,
      );
    const w = ru
      ? {
          processes: "Процессы",
          services: "Службы",
          search: "Поиск имени / PID",
          pause: "Пауза",
          resume: "Продолжить",
          refresh: "Обновить",
          config: "Обновить конфигурацию",
          all: "Все",
          cpu: "TOP-10 CPU",
          ram: "TOP-10 RAM",
          name: "Имя",
          threads: "Потоки",
          ws: "Working Set",
          private: "Private Bytes",
          read: "I/O чтение",
          write: "I/O запись",
          start: "Запуск",
          uptime: "Время работы",
          state: "Состояние",
          type: "Тип запуска",
          pin: "Важная",
          onlyPins: "Только важные",
          unknown: "Недоступно",
          partial: "Неполный список: достигнут лимит записей или времени",
          ended:
            "Процесс завершён или недоступен. История сохраняется 5 минут.",
          select: "Выберите процесс для графиков CPU и Working Set за 5 минут.",
          core: "Требуется обновление MeshCore агента",
          unsupported: "Поддерживается только Windows",
          offline: "Агент отключён",
          denied: "Доступ запрещён",
          loading: "Загрузка",
          error: "Ошибка чтения",
          busy: "Агент занят; повторяем",
          hint: "CPU — доля мощности всех логических процессоров. I/O включает все операции процесса, а не только физический диск. Первое измерение скорости — без значения.",
          review: "Проверить: автоматическая служба остановлена",
          readonly: "Только просмотр",
        }
      : {
          processes: "Processes",
          services: "Services",
          search: "Search name / PID",
          pause: "Pause",
          resume: "Resume",
          refresh: "Refresh",
          config: "Refresh configuration",
          all: "All",
          cpu: "TOP-10 CPU",
          ram: "TOP-10 RAM",
          name: "Name",
          threads: "Threads",
          ws: "Working Set",
          private: "Private Bytes",
          read: "I/O read",
          write: "I/O write",
          start: "Started",
          uptime: "Uptime",
          state: "State",
          type: "Startup",
          pin: "Important",
          onlyPins: "Important only",
          unknown: "Unavailable",
          partial: "Incomplete list: record or time limit reached",
          ended:
            "Process ended or inaccessible. History remains for 5 minutes.",
          select: "Select a process for 5-minute CPU and Working Set charts.",
          core: "Agent MeshCore update required",
          unsupported: "Windows only",
          offline: "Agent offline",
          denied: "Access denied",
          loading: "Loading",
          error: "Read error",
          busy: "Agent busy; retrying",
          hint: "CPU uses total capacity of all logical processors. I/O includes all process I/O, not only physical disk activity. First rate measurement has no value.",
          review: "Review: automatic service is stopped",
          readonly: "Read only",
        };
    const mode = s.root.querySelector('select[aria-label="Live / History"]');
    if (!mode) return;
    const previousChange = mode.onchange,
      shell = s.root.querySelector(".shell"),
      bar = s.root.querySelector(".toolbar");
    const live = [...shell.children].filter(
      (e) => e !== bar && !e.classList.contains("history-section"),
    );
    const controls = [...bar.children].filter(
      (e) =>
        e !== mode &&
        !e.classList.contains("brand") &&
        !e.classList.contains("status"),
    );
    function add(tag, p, text) {
      const e = document.createElement(tag);
      if (text !== undefined) e.textContent = text;
      p.appendChild(e);
      return e;
    }
    for (const kind of ["processes", "services"])
      add("option", mode, w[kind]).value = kind;
    const state =
      s.taskUI ||
      (s.taskUI = {
        node: null,
        mode: s.historyMode ? "history" : "live",
        paused: false,
        intervals: { processes: 5, services: 30 },
        search: "",
        sort: "cpu",
        direction: -1,
        top: "all",
        serviceState: "",
        serviceType: "",
        pins: {},
        onlyPins: false,
        selected: null,
        history: [],
        data: null,
        lastSeen: 0,
      });
    const connection =
      s.taskConnection ||
      (s.taskConnection = { sent: null, heartbeat: 0, responseAt: 0 });
    let oneShot = false,
      after = 0,
      forceConfig = false;
    const section = add("section", shell);
    section.className = "tasks-section";
    section.hidden = true;
    add("style", s.root).textContent =
      ".tasks-section{min-width:0}.tasks-controls input:not([type=checkbox]){background:var(--panel);color:inherit;border:1px solid var(--line);border-radius:7px;padding:7px;min-width:0;max-width:100%}.tasks-controls{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:12px 0}.tasks-section table{table-layout:fixed;width:100%;border-collapse:collapse;font-size:12px}.tasks-section th,.tasks-section td{padding:9px 5px;text-align:left;overflow-wrap:anywhere;border-bottom:1px solid var(--line);vertical-align:top}.tasks-section td button,.tasks-section th button{padding:0;border:0;background:none;color:inherit;text-align:left;cursor:pointer}.tasks-section tr.selected{background:var(--panel)}.tasks-section .warning{color:#c38917}.tasks-section .task-charts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin:12px 0}.task-charts canvas{height:150px}.tasks-section .muted{color:var(--muted)}";
    const tools = add("div", section);
    tools.className = "tasks-controls";
    const search = add("input", tools);
    search.placeholder = w.search;
    search.setAttribute("aria-label", w.search);
    search.value = state.search;
    search.oninput = () => {
      state.search = search.value;
      render();
    };
    const interval = add("select", tools);
    interval.setAttribute(
      "aria-label",
      ru ? "Интервал опроса" : "Polling interval",
    );
    const pause = add("button", tools);
    pause.onclick = () => {
      state.paused = !state.paused;
      oneShot = false;
      updateControls();
      sync();
    };
    const refresh = add("button", tools, w.refresh);
    refresh.onclick = () => {
      oneShot = state.paused;
      after = state.data?.timestamp || 0;
      if (!connection.sent) sync();
      else command("tasks-refresh");
    };
    const configuration = add("button", tools, w.config);
    configuration.onclick = () => {
      forceConfig = true;
      oneShot = state.paused;
      after = state.data?.timestamp || 0;
      if (!connection.sent) sync();
      else command("tasks-refresh", true);
    };
    const top = add("select", tools);
    top.setAttribute("aria-label", "TOP");
    for (const [v, t] of [
      ["all", w.all],
      ["cpu", w.cpu],
      ["ram", w.ram],
    ])
      add("option", top, t).value = v;
    top.value = state.top;
    top.onchange = () => {
      state.top = top.value;
      if (state.top !== "all") {
        state.sort = state.top === "cpu" ? "cpu" : "ws";
        state.direction = -1;
      }
      render();
    };
    const states = [
      "",
      "Stopped",
      "Start Pending",
      "Stop Pending",
      "Running",
      "Continue Pending",
      "Pause Pending",
      "Paused",
    ];
    const serviceState = add("select", tools);
    serviceState.setAttribute("aria-label", w.state);
    add("option", serviceState, w.all).value = "";
    for (let i = 1; i < states.length; i++)
      add("option", serviceState, states[i]).value = i;
    serviceState.value = state.serviceState;
    serviceState.onchange = () => {
      state.serviceState = serviceState.value;
      render();
    };
    const serviceType = add("select", tools);
    serviceType.setAttribute("aria-label", w.type);
    for (const [v, t] of [
      ["", w.all],
      ["auto", "Auto"],
      ["delayed", "Delayed Auto"],
      ["manual", "Manual"],
      ["disabled", "Disabled"],
      ["unknown", w.unknown],
    ])
      add("option", serviceType, t).value = v;
    serviceType.value = state.serviceType;
    serviceType.onchange = () => {
      state.serviceType = serviceType.value;
      render();
    };
    const pinsLabel = add("label", tools),
      pins = add("input", pinsLabel);
    pins.type = "checkbox";
    pins.checked = state.onlyPins;
    add("span", pinsLabel, w.onlyPins);
    pins.onchange = () => {
      state.onlyPins = pins.checked;
      render();
    };
    const notice = add("div", section),
      hint = add("p", section, w.hint);
    hint.className = "detail";
    const selection = add("div", section, w.select),
      charts = add("div", section);
    charts.className = "task-charts";
    const cpuPanel = add("div", charts),
      ramPanel = add("div", charts);
    add("span", cpuPanel, "CPU %");
    add("span", ramPanel, w.ws + " MiB");
    const cpu = add("canvas", cpuPanel),
      ram = add("canvas", ramPanel);
    const table = add("table", section),
      head = add("tr", add("thead", table)),
      body = add("tbody", table),
      rows = new Map();
    let columns = [];
    function bytes(n) {
      return Number.isFinite(n) ? (n / 1048576).toFixed(1) + " MiB" : "—";
    }
    function rate(n) {
      return Number.isFinite(n) ? (n / 1024).toFixed(1) + " KiB/s" : "—";
    }
    function key(row) {
      return row.pid + ":" + row.created;
    }
    function startup(row) {
      return row.startType === 2
        ? row.delayed === true
          ? "Delayed Auto"
          : row.delayed === false
            ? "Auto"
            : "Auto (" + w.unknown + ")"
        : row.startType === 3
          ? "Manual"
          : row.startType === 4
            ? "Disabled"
            : w.unknown;
    }
    function type(row) {
      return row.startType === 2
        ? row.delayed === true
          ? "delayed"
          : "auto"
        : row.startType === 3
          ? "manual"
          : row.startType === 4
            ? "disabled"
            : "unknown";
    }
    function command(op, refreshConfig = forceConfig) {
      if (!state.node) return;
      try {
        meshserver.send({
          action: "plugin",
          plugin: "performance",
          op,
          nodeid: state.node,
          kind: state.mode,
          interval: state.intervals[state.mode],
          refreshConfig,
        });
        forceConfig = false;
      } catch {
        notice.textContent = w.offline;
      }
    }
    function close() {
      if (connection.sent) {
        try {
          meshserver.send({
            action: "plugin",
            plugin: "performance",
            op: "tasks-unsubscribe",
            nodeid: connection.sent.node,
            kind: connection.sent.kind,
          });
        } catch {}
        connection.sent = null;
      }
      forceConfig = false;
    }
    s.taskClose = close;
    function updateControls() {
      pause.textContent = state.paused ? w.resume : w.pause;
      interval.replaceChildren();
      for (const n of state.mode === "services" ? [15, 30] : [3, 5, 10, 30])
        add("option", interval, n + " s").value = n;
      interval.value = state.intervals[state.mode] || 5;
      top.hidden = state.mode !== "processes";
      configuration.hidden = state.mode !== "services";
      serviceState.hidden =
        serviceType.hidden =
        pinsLabel.hidden =
          state.mode !== "services";
      charts.hidden = selection.hidden = state.mode !== "processes";
      hint.textContent = state.mode === "processes" ? w.hint : w.readonly;
    }
    interval.onchange = () => {
      state.intervals[state.mode] = Number(interval.value);
      close();
      sync();
    };
    function headers() {
      head.replaceChildren();
      columns =
        state.mode === "services"
          ? ["pin", "name", "displayName", "state", "type", "pid"]
          : [
              "name",
              "pid",
              "ppid",
              "threads",
              "cpu",
              "ws",
              "private",
              "read",
              "write",
              "start",
              "uptime",
            ];
      for (const column of columns) {
        const th = add("th", head),
          b = add(
            "button",
            th,
            (column === "cpu" ? "CPU %" : w[column]) ||
              {
                cpu: "CPU %",
                pid: "PID",
                ppid: "PPID",
                displayName: ru ? "Отображаемое имя" : "Display name",
              }[column],
          );
        b.onclick = () => {
          state.direction = state.sort === column ? -state.direction : -1;
          state.sort = column;
          render();
        };
      }
      body.replaceChildren();
      rows.clear();
    }
    function plot(canvas, field, color) {
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.max(200, canvas.clientWidth) * ratio;
      canvas.height = 150 * ratio;
      const c = canvas.getContext("2d");
      c.scale(ratio, ratio);
      const width = canvas.width / ratio,
        max =
          field === "cpu"
            ? 100
            : Math.max(1, ...state.history.map((p) => p[field] || 0));
      c.clearRect(0, 0, width, 150);
      c.strokeStyle = color;
      c.lineWidth = 1.5;
      c.beginPath();
      let last = null;
      for (const p of state.history) {
        if (!Number.isFinite(p[field])) {
          last = null;
          continue;
        }
        const x =
            8 + ((p.time - (Date.now() - 300000)) / 300000) * (width - 16),
          y = 140 - (p[field] / max) * 125;
        if (last && p.time - last.time <= state.intervals.processes * 2500)
          c.lineTo(x, y);
        else c.moveTo(x, y);
        last = p;
      }
      c.stroke();
      c.fillStyle = color;
      c.font = "11px system-ui";
      c.fillText(field === "cpu" ? "100%" : bytes(max), 8, 12);
    }
    function render() {
      if (!section.isConnected) return;
      const position = s.viewport.scrollTop;
      let list = state.data?.rows || [];
      if (state.selected && Date.now() - state.lastSeen > 300000) {
        state.selected = null;
        state.history = [];
      }
      const needle = state.search.toLocaleLowerCase();
      list = list.filter(
        (r) =>
          (r.name.toLocaleLowerCase().includes(needle) ||
            String(r.pid || "").includes(needle) ||
            r.displayName?.toLocaleLowerCase().includes(needle)) &&
          (state.mode !== "services" ||
            ((!state.serviceState || r.state === Number(state.serviceState)) &&
              (!state.serviceType || type(r) === state.serviceType) &&
              (!state.onlyPins ||
                (state.pins[state.node] || []).includes(r.name)))),
      );
      const value = (r, col) =>
        col === "ws"
          ? r.workingSet
          : col === "private"
            ? r.privateBytes
            : col === "type"
              ? startup(r)
              : col === "pin"
                ? Number((state.pins[state.node] || []).includes(r.name))
                : r[col];
      if (state.mode === "processes" && state.top !== "all") {
        list = list
          .filter((r) =>
            Number.isFinite(r[state.top === "cpu" ? "cpu" : "workingSet"]),
          )
          .sort(
            (a, b) =>
              b[state.top === "cpu" ? "cpu" : "workingSet"] -
              a[state.top === "cpu" ? "cpu" : "workingSet"],
          )
          .slice(0, 10);
      }
      list.sort((a, b) => {
        const av = value(a, state.sort),
          bv = value(b, state.sort);
        if (av == null && bv != null) return 1;
        if (bv == null && av != null) return -1;
        return (
          (typeof av === "string"
            ? av.localeCompare(bv)
            : (av || 0) - (bv || 0)) * state.direction ||
          a.name.localeCompare(b.name)
        );
      });
      const visible = new Set(
        list.map((r) => (state.mode === "services" ? r.name : key(r))),
      );
      for (const [id, tr] of rows)
        if (!visible.has(id)) {
          tr.remove();
          rows.delete(id);
        }
      for (const [index, r] of list.entries()) {
        const id = state.mode === "services" ? r.name : key(r);
        let tr = rows.get(id);
        if (!tr) {
          tr = add("tr", body);
          for (const col of columns) add("td", tr);
          rows.set(id, tr);
        }
        tr.className = id === state.selected ? "selected" : "";
        columns.forEach((col, i) => {
          const cell = tr.children[i];
          if (col === "name" || col === "pin") {
            let b = cell.firstElementChild;
            if (!b) b = add("button", cell);
            b.textContent =
              col === "name"
                ? r.name
                : (state.pins[state.node] || []).includes(r.name)
                  ? "★"
                  : "☆";
            b.setAttribute(
              "aria-label",
              col === "pin" ? w.pin + " " + r.name : r.name,
            );
            b.onclick = () => {
              if (col === "pin") {
                const set = new Set(state.pins[state.node] || []);
                if (set.has(r.name)) set.delete(r.name);
                else if (set.size < 128) set.add(r.name);
                state.pins[state.node] = [...set];
              } else if (state.mode === "processes") {
                if (state.selected !== id) {
                  state.selected = id;
                  state.history = [];
                }
                state.lastSeen = Date.now();
                remember(state.data);
              }
              render();
            };
          } else
            cell.textContent =
              col === "cpu"
                ? r.cpu === null
                  ? "—"
                  : r.cpu.toFixed(1) + "%"
                : col === "ws"
                  ? bytes(r.workingSet)
                  : col === "private"
                    ? bytes(r.privateBytes)
                    : col === "read" || col === "write"
                      ? rate(r[col])
                      : col === "start"
                        ? r.start
                          ? new Date(r.start).toLocaleString(ru ? "ru" : "en")
                          : "—"
                        : col === "uptime"
                          ? r.uptime === null
                            ? "—"
                            : Math.floor(r.uptime) + " s"
                          : col === "state"
                            ? states[r.state]
                            : col === "type"
                              ? startup(r)
                              : (r[col] ?? "—");
        });
        if (state.mode === "services" && r.state === 1 && r.startType === 2) {
          tr.className += " warning";
          tr.title = w.review;
        } else tr.title = "";
        if (body.children[index] !== tr)
          body.insertBefore(tr, body.children[index] || null);
      }
      if (state.mode === "processes") {
        const selected = state.data?.rows.find(
          (r) => key(r) === state.selected,
        );
        selection.textContent = state.selected
          ? selected
            ? selected.name +
              " · PID " +
              selected.pid +
              (selected.created ? "" : " · " + w.unknown)
            : w.ended
          : w.select;
        plot(cpu, "cpu", "#2878d7");
        plot(ram, "workingSet", "#a358ce");
      }
      s.viewport.scrollTop = position;
    }
    function remember(data) {
      if (!state.selected || !data || state.mode !== "processes") return;
      const r = data.rows.find((r) => key(r) === state.selected);
      const point = {
        time: data.timestamp,
        cpu: r?.created ? r.cpu : null,
        workingSet: r?.created ? r.workingSet : null,
      };
      if (r) state.lastSeen = Date.now();
      if (state.history.at(-1)?.time !== point.time) state.history.push(point);
      state.history = state.history
        .filter((p) => p.time >= Date.now() - 300000)
        .slice(-102);
    }
    s.taskAccept = (message) => {
      if (
        !connection.sent ||
        message.nodeid !== connection.sent.node ||
        message.kind !== connection.sent.kind
      )
        return;
      connection.responseAt = Date.now();
      if (message.status === "denied") {
        state.data = null;
        state.history = [];
        state.selected = null;
        state.paused = true;
        close();
        updateControls();
      } else if (message.status === "expired") {
        close();
      }
      if (message.data && message.status !== "denied") {
        state.data = message.data;
        remember(message.data);
        if (oneShot && message.data.timestamp > after) {
          oneShot = false;
          close();
        }
      }
      notice.textContent =
        (message.data
          ? new Date(message.data.timestamp).toLocaleTimeString(
              ru ? "ru" : "en",
            ) + " · "
          : "") +
        (message.status === "online"
          ? w.readonly
          : {
              offline: w.offline,
              denied: w.denied,
              "core-update-required": w.core,
              unsupported: w.unsupported,
              loading: w.loading,
              busy: w.busy,
            }[message.status] || w.error) +
        (message.data?.incomplete ? " · " + w.partial : "");
      render();
    };
    s.taskSync = (visible, node) => {
      if (state.node !== node) {
        close();
        state.node = node;
        state.data = null;
        state.selected = null;
        state.history = [];
        state.lastSeen = 0;
        render();
      }
      if (!["processes", "services"].includes(state.mode)) return false;
      stop("tab-switch");
      if (!visible || document.hidden || (state.paused && !oneShot)) {
        close();
        return true;
      }
      const connected =
        typeof meshserver !== "undefined" && meshserver.State === 2;
      if (!connected) {
        close();
        notice.textContent = w.offline;
        return true;
      }
      if (connection.sent && Date.now() - connection.responseAt > 25000)
        close();
      if (!connection.sent) {
        connection.sent = { node: state.node, kind: state.mode };
        connection.heartbeat = connection.responseAt = Date.now();
        command("tasks-subscribe");
      } else if (Date.now() - connection.heartbeat >= 5000) {
        connection.heartbeat = Date.now();
        command("tasks-heartbeat");
      }
      return true;
    };
    mode.onchange = () => {
      close();
      oneShot = false;
      const task = ["processes", "services"].includes(mode.value);
      state.mode = mode.value;
      if (!task) {
        s.statusEl.hidden = false;
        section.hidden = true;
        previousChange();
        sync();
        return;
      }
      s.historyMode = false;
      s.statusEl.hidden = true;
      previousChange();
      for (const e of live) e.hidden = true;
      for (const e of controls) e.hidden = true;
      const history = shell.querySelector(".history-section");
      if (history) history.hidden = true;
      meshserver.send({
        action: "plugin",
        plugin: "performance",
        op: "history-close",
      });
      s.historyWatching = false;
      section.hidden = false;
      headers();
      updateControls();
      state.data = null;
      sync();
      render();
    };
    mode.value =
      state.mode === "history" && !s.historyMode ? "live" : state.mode;
    if (["processes", "services"].includes(state.mode)) {
      s.statusEl.hidden = true;
      for (const e of live) e.hidden = true;
      for (const e of controls) e.hidden = true;
      section.hidden = false;
      headers();
      updateControls();
      notice.textContent = state.data ? new Date(state.data.timestamp).toLocaleTimeString(ru ? "ru" : "en") + " · " + w.readonly : w.loading;
      render();
    } else state.mode = mode.value;
  };
};
