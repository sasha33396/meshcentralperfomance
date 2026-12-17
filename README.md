# MeshCentral Performance Monitor

![Performance Monitor — light theme](docs/images/performance-light.png)

![Performance Monitor — dark theme](docs/images/performance-dark.png)

[Русский](README.ru.md) · [Architecture](ARCHITECTURE.md) · [Operations](docs/OPERATIONS.md) · [Verification](docs/VALIDATION.md)

Apache-2.0 plugin **0.2.4** for **MeshCentral 1.3.2**, Windows 10/11/Server. Live CPU, logical processors and RAM use built-in `sysinfo` over the existing MeshAgent connection. No separate agent/service, external telemetry or CDN.

Open device → **Plugins → Performance**. Refresh defaults to 3 seconds (2/3/5/10 available). Viewers share one stream at the fastest requested interval. Charts show five minutes, at most 150 points, with 1/3/5-minute views, min/mean/max, fills, single-point markers, hover tooltips, pause/clear, sample count and percentage CPU bars. RU/EN and host light/dark themes are supported.

**0.1.1 fixes the periodic history reset.** Device-card DOM refreshes preserve the subscription and graph state. Restored snapshots merge with local history. Closing/hiding/pausing a view stops its subscription; the server keeps already collected points until their five-minute TTL, without polling idle devices. Cache limits: 256 devices and 32 MiB of serialized sample payloads, with inactive devices evicted first. Clear affects only the viewing browser. A restart clears the in-memory cache.

Ordinary users need explicit **performance → can_view**, plus native device/domain access. Every request, cached-history response and metric delivery is authorized on the server. Lease expiry triggers reconnection; revoked access immediately clears that viewer's metrics.

## Install and update

Open **My Server → Plugins → Download Plugin** and enter the [permanent manifest](https://raw.githubusercontent.com/sasha33396/meshcentralperfomance/plugin-feed/config.json). Migrate an old entry once using **Disable → Delete → Download Plugin → Install → Reload**. Use **Upgrade** for later releases. See [operations](docs/OPERATIONS.md) for rollback.

## Development / release

Runtime dependencies: none. Tests/build need Node >=18; production must meet MeshCentral's own Node requirement. On Windows use `npm.cmd` if PowerShell blocks `npm.ps1`.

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
