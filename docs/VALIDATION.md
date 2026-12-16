# MeshCentral Performance Monitor validation

## Public release acceptance

The GitHub Actions release jobs published versioned assets and advanced the permanent feed only after verifying the downloads. In a separate HTTPS MeshCentral 1.3.2 instance, the browser completed Disable, Delete, Download, Install and Reload using the public feed and ZIP. A subsequent click on the native **Upgrade** button installed public release 0.2.3 over 0.2.1 through the permanent ZIP URL. The registration ID stayed the same and the installed version persisted after refreshing the page. The raw CDN still advertised 0.2.2 while the latest asset already pointed to 0.2.3. No server restart was used during the browser upgrade.

The 0.2.2 attempt on this test bind mount exposed a MeshCentral extraction race. Its loader read the final manifest before the output stream had finished writing. Starting the 0.2.3 archive with the manifest allowed the native installer to read and persist the new registration metadata on the same mount. This validation is separate from collecting Disk & Network telemetry on live endpoints.

## 0.2.1 manager upgrade

The browser used a separate HTTPS MeshCentral 1.3.2 instance with a fresh database and an isolated administrator account. The localhost release fixture served the same permanent manifest URL for both versions and redirected the permanent ZIP URL to the selected version. The native manager installed fixture 0.2.1. After advancing the fixture to 0.2.2, **My Server → Plugins → Upgrade** installed 0.2.2, retained the same registration ID and displayed 0.2.2 on a fresh page load. The test did not require a server restart. A separate unit test replaces installed files in place and verifies that the cached entry factory starts the new implementation and closes the old monitor.

The fixture exercises the real manager and installer without installing anything on the working server. It validates release delivery, independent of Windows Disk & Network collector acceptance.

## 0.2.0 Disk & Network · 2026-12-16

- Windows SDK 10.0.19041.0 compiled the structure assertions for x86 and x64. Both standalone C probes called real Win32 APIs and reported 103 interfaces and two fixed volumes. English wildcard localization, expansion and the PhysicalDisk idle sample worked on both builds.
- The separate copy of the installed MeshAgent executable did not complete even the minimal CLI smoke script. The C probe therefore confirms the Windows API/ABI only. Execution through the real MeshAgent JavaScript bridge, Russian and English Windows 10/11 and Windows Server coverage, reference counter comparison, VPN/hotplug, resource soak and concurrent live EventLog operation remain to be verified.
- Mock native tests cover 64-bit arithmetic, irregular intervals, resets and wrap, reconnect/removal, multiple disks, latency conversion, fixed volumes and cleanup on success and failures. The 0.1.1 coverage remains active.
- `npm test` passed 41 tests, and `npm run check` and `npm run build` passed. Chrome passed 40 assertions with the 1.3.2 tab code, including ten virtual minutes of card refreshes and the new UI controls.
- The standalone Win32 probes ran on the local ru-RU Windows build 26300. In representative serialized result envelopes, eight logical CPUs cost 293 bytes with protocol 1 and 962 bytes with protocol 2 plus one disk, one volume and two NICs. A short-name synthetic sample with 32 disks, 26 volumes and 64 NICs cost 19,574 bytes. These figures exclude WebSocket and TLS overhead.
- CPU and RAM overhead of the managed MeshAgent was not measured. The test release stays separate from the stable feed.

Reproduce the Windows SDK assertions with `cl /nologo /c scripts\windows-abi.c` from the appropriate x86 or x64 developer prompt. Add `/DRUN_PROBE` and link `iphlpapi.lib pdh.lib` to run the read-only Windows API probe. The new acceptance procedure is in [TESTING.md](TESTING.md).

The following sections record the historical 0.1.1 run.

## Reproduced cause and before/after evidence

The real 1.3.2 `pluginHandler.prepExports()` tab implementation was used in Chrome, with a preceding EventLog fixture. The device refresh order from `default.handlebars` was preserved: clear containers → plugin hooks → restore active subtab.

| Code | Points before | Points after | Spurious unsubscribe |
| --- | ---: | ---: | ---: |
| 0.1.0 baseline | 40 | 0 | 1 |
| 0.1.1 fix | 40 | 40 | 0 |

The synchronous visibility check in the old Performance hook ran before the host restored Performance. The resulting unsubscribe removed the last subscriber and its server history; the next empty history replaced the browser buffer. TTL/heartbeat were examined separately: 20-second leases renewed every five seconds do not explain this deterministic refresh-triggered reset. Expiry during asynchronous delivery could also be incorrectly labeled Denied; that secondary lifecycle bug is fixed and covered.

## Executed checks

- `npm test`: **35 passing regression/unit tests** with real client/monitor code and fixture DOM, clocks, sockets, rights and sysinfo. Includes ten simulated minutes with a refresh every minute, moving five-minute history, empty/duplicate snapshots, temporary DOM destruction, lease expiry/reconnect, pause/resume, two viewers, device/domain isolation, agent disconnect, denial, private clear, cache TTL/budgets, timer/listener cleanup, charts and release commands.
- `npm run check`: JavaScript/JSON/agent syntax and release manifest invariants, including stable `configUrl` and fixed version archive.
- `npm run build`: `dist/performance-0.1.1.zip`, with real repository URLs.
- **34 Chrome assertions** over ten **virtual** browser minutes, using the real 1.3.2 exported tab functions: each minute retains history, about 100 points remain after filling, no spurious unsubscribe, real Canvas pixels, single point, tooltip, CPU bar widths, RU/EN and light/dark mode. Screenshot visually inspected. This is not a ten-minute wall-clock server/Windows memory soak.
- Real installed **MeshCentral 1.3.2** source integration in a separate Node process: loader, default-denied permission, exported functions, host refresh ordering, MeshCore module injection and actual yauzl extraction from an in-memory ZIP. HTTP fixtures exercise actual `getPluginConfig`, `getPluginLatest` and installer URL selection: stable feed discovers 0.1.1; tag-pinned 0.1.0 does not; normal Upgrade selects the saved old archive; explicit `version_only` selects 0.1.1.
- The archive-URL probes intentionally stop at HTTP 404 before installation; these are expected fixture responses, not failed release downloads. The plugin filesystem/database are in-memory fixtures. **No live server config, database, certificates, Docker settings, installed plugin or agents were changed.**
- Published `v0.1.0` remains at `bcfa8b32b1183cda41df7b0e20861b817e72d3e8`; it was not moved.

## Reproduce

```bash
npm test
npm run check
npm run build
node scripts/source-integration.js /path/to/meshcentral dist/performance-0.1.1.zip
```

For the existing container, PowerShell can stream the read-only runner without copying files:

```powershell
node scripts/source-integration.js --emit-runner dist/performance-0.1.1.zip | wsl -d Ubuntu -- docker exec -i meshcentral node
```

To generate a browser fixture with real upstream tab code, supply a local copy of the exact 1.3.2 `pluginHandler.js`:

```bash
node scripts/browser-fixture.js /path/to/meshcentral/pluginHandler.js
```

Open `.research/browser-fixture.html`, or run headless Chrome with `--virtual-time-budget=630000 --dump-dom`. The result element must contain 34 passing assertions and no failure/errors. Without an upstream path the fixture uses a reduced tab adapter; the source contract still checks the installed loader separately. Generated browser files/screenshots are ignored by git.

## Live acceptance boundary

The user reports that **0.1.0** was installed successfully and sampled real CPU/RAM/logical processors on the working 1.3.2 server. Version **0.1.1 was not installed or exercised against those live agents during this development turn**, because modifying the working server/DB/Docker/agents requires separate authorization. The tests above are not represented as a live deployment or live EventLog acceptance.

After the administrator installs 0.1.1, run the two-PC checklist in `TESTING.md`, including ten wall-clock minutes, both administrators, real agent interruptions, revoked rights, EventLog coexistence and a longer memory soak. Backup/restore, live migration/update/rollback and alternate UI layouts remain administrator acceptance tasks.
