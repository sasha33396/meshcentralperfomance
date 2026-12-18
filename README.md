# MeshCentral Performance Monitor

## Process & Service Monitor 0.5.0

The existing device Performance mode selector now offers **Live, History, Processes and Services**. Processes includes executable name, PID/PPID, threads, CPU normalized across all logical processors, Working Set, separate Private Bytes, total process I/O read/write rates, start time and uptime. Search, sorting, CPU/memory TOP-10, pause, manual refresh and 3/5/10/30-second polling are available; the default is 5 seconds. Select a process for five-minute CPU/Working Set charts. Identity uses PID plus creation time, so reused PIDs do not inherit another process's history. Unavailable counters and the first rate sample remain missing.

Services shows system/display names, actual state, startup configuration and associated PID. Filter state/startup, mark important services for this browser session and refresh configuration manually. State polling defaults to 30 seconds, with 15 seconds available; configuration is cached for ten minutes. Stopped automatic services are marked for review, not declared incidents. Unknown delayed-start configuration stays unknown.

Ordinary viewers need explicit `performance.can_view_processes` / `performance.can_view_services` and native node/domain rights. These grants default to denied and are independent of Live/History grants. Both features are **read only**: no process termination, commands, service control or Windows configuration changes. Command lines, environment, credentials and process memory contents are not collected. Process I/O includes filesystem, network and device I/O; it is not a physical-disk-only metric.

Upgrade through the permanent plugin feed. **0.5.0 changes MeshCore modules**: let MeshCentral deliver its rebuilt default core on reconnect, or use its native **Refresh Agent Cores** action when an administrator intends to update agents. An older core continues serving existing Live metrics; Processes/Services reports that a core update is required. No browser-console scripts or server shell commands are needed. SQLite schema and background collection policies are unchanged.

![Processes, synthetic fixture, light theme](docs/images/processes-light.png)
![Services, synthetic fixture, dark theme](docs/images/services-dark.png)


## Global Performance Dashboard 0.4.0

Open **My Devices → Performance Overview** for an authorized fleet overview, fresh-only CPU/RAM means, online/offline and monitoring counts, sortable metrics, multi-group filters, 25/50/100-row server pagination and CPU/RAM sparklines for the last hour. Data refreshes every 30 seconds while the dashboard is visible. Rows retain DOM identity and scroll position. Click a computer to open its existing Performance tab.

Ordinary users need all three grants on each device: `performance.can_view_dashboard`, `performance.can_view` and `performance.can_view_history`, plus native device/domain access. The new dashboard grant defaults to denied. Statistics and group choices include only authorized devices. The entry uses MeshCentral 1.3.2 page hooks without changing its source or global styles.

CPU/RAM/disk warning/high defaults are 75/90%; free-space warning/critical defaults are 20/10%. Administrators can change them in Performance Settings. Network RX/TX uses the busiest active physical interface by RX+TX, identified in the row tooltip, without percentage coloring. Offline/stale metrics retain their measurement time and do not enter current means. High-load duration describes consecutive observed samples, not a confirmed incident.

Upgrade normally through **My Server → Plugins → Upgrade**. MeshCore is unchanged. Before upgrading from 0.3.0, download a consistent SQLite backup for rollback: 0.4.0 adds schema 2; 0.3.0 cannot open schema 2. See [operations](docs/OPERATIONS.md) and [validation](docs/VALIDATION.md).

![Overview, synthetic offline devices, light theme](docs/images/overview-light.png)
![Overview, synthetic offline devices, dark theme](docs/images/overview-dark.png)


## Performance History 0.3.0

The plugin supports independent Live and persistent History views. Continuous collection starts disabled. A full administrator opens **My Server → Plugins**, selects the **MeshCentral Performance Monitor** name, and configures **Performance Settings**. Select device groups, exclusions, categories and a 30/60/120/300-second interval. Save to enable background sampling. Closing all browser tabs leaves this policy active.

History is stored in `performance-history/history.sqlite` under MeshCentral's actual data directory. SQLite and WAL files stay outside the installed plugin folder. Node's built-in `node:sqlite` and `worker_threads` are required for History. Their absence disables History while retaining Live. No extra npm package is required by the plugin.

Open **Performance → History** for offline or online computers. Choose a preset or custom local date/time range. Storage timestamps use UTC. Each category offers a metric selector, disk/interface identities include previously observed hardware, and dragging across a graph selects a smaller time range. Tooltips show minimum, maximum, weighted mean, valid count and coverage. Coverage is capped interval-weighted sampling coverage, with first/last observation times retained. Missing observations remain gaps.

The new permissions `performance.can_view_history`, `performance.can_manage_settings` and `performance.can_delete_history` default to denied for ordinary users. Full administrators retain access within their current domain. Native node visibility and rights are checked before querying and again before returning the result. Live uses the existing `performance.can_view` permission.

![History with synthetic offline-device data](docs/images/history-light.png)

![Performance Settings](docs/images/settings.png)


![Performance Monitor — light theme](docs/images/performance-light.png)

![Performance Monitor — dark theme](docs/images/performance-dark.png)

[Русский](README.ru.md) · [Architecture](ARCHITECTURE.md) · [Operations](docs/OPERATIONS.md) · [Verification](docs/VALIDATION.md)

Apache-2.0 plugin **0.5.0** for **MeshCentral 1.3.2**, Windows 10/11/Server. Live CPU, logical processors and RAM use built-in `sysinfo` over the existing MeshAgent connection. No separate agent/service, external telemetry or CDN.

Open device → **Plugins → Performance**. Refresh defaults to 3 seconds (2/3/5/10 available). Viewers share one stream at the fastest requested interval. Charts show five minutes, at most 150 points, with 1/3/5-minute views, min/mean/max, fills, single-point markers, hover tooltips, pause/clear, sample count and percentage CPU bars. RU/EN and host light/dark themes are supported.

**0.1.1 fixes the periodic history reset.** Device-card DOM refreshes preserve the subscription and graph state. Restored snapshots merge with local history. Closing/hiding/pausing a view stops its subscription; the server keeps already collected points until their five-minute TTL, without polling idle devices unless an enabled History policy includes them. Cache limits: 256 devices and 32 MiB of serialized sample payloads, with inactive devices evicted first. Clear affects only the viewing browser. A restart clears the in-memory cache.

Ordinary users need explicit **performance → can_view**, plus native device/domain access. Every request, cached-history response and metric delivery is authorized on the server. Lease expiry triggers reconnection; revoked access immediately clears that viewer's metrics.

## Install and update

Open **My Server → Plugins → Download Plugin** and enter the [permanent manifest](https://raw.githubusercontent.com/sasha33396/meshcentralperfomance/plugin-feed/config.json). Migrate an old entry once using **Disable → Delete → Download Plugin → Install → Reload**. Use **Upgrade** for later releases. See [operations](docs/OPERATIONS.md) for rollback.

## Development / release

Runtime dependencies: none. The full History test suite needs built-in SQLite and Workers, and is verified on Node.js 24.22.1; production must meet MeshCentral's own Node requirement. On Windows use `npm.cmd` if PowerShell blocks `npm.ps1`.

```bash
npm test
npm run check
npm run build
node scripts/source-integration.js /path/to/meshcentral dist/performance-0.2.4.zip
```

Publication is triggered by a new version tag. GitHub Actions builds and verifies the ZIP before updating the permanent manifest.

## Diagnostics / limits

Browser diagnostics: `pluginHandler.performance.debug = true` (set false to stop). Server diagnostics: `MESHCENTRAL_PERFORMANCE_DEBUG=1` in the server process environment, enabled only when you choose to configure/restart it. Debug is off by default and logs only event names, reasons and counts, not node/session IDs, passwords or tokens. See [diagnostic events and acceptance tests](docs/TESTING.md).

The PC clock must be within five minutes of server time. Unsupported OS, Offline, Stale, loading, no-data and collection errors have separate states. The disk and network collectors still need live MeshAgent acceptance. The plugin has no persisted history or background polling. Recorded unit/browser/source checks are distinct from live Windows-agent acceptance; see [VALIDATION.md](docs/VALIDATION.md).
