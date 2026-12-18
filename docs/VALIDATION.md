# MeshCentral Performance Monitor validation

## Process & Service Monitor 0.5.0 validation

Public release acceptance on 2026-12-18: immutable tag `v0.5.0` points to `9362013c3e58db4c70c490378598d577826ab67a`. [Actions run 50269935895](https://github.com/sasha33396/meshcentralperfomance/actions/runs/50269935895) completed successfully. The permanent manifest advertises 0.5.0. Permanent and pinned ZIPs are identical, 1,864,463 bytes, SHA-256 `38d69f99d1e63495928b27664c39bf2e3dba02059d4d01e4197c2a1a835f4f55`. All 79 archived files were compared byte-for-byte to the immutable tag; config reports 0.5.0 and the new native MeshCore module is included. Local Windows and CI archive bytes can differ because checkout line endings differ; the published ZIP was verified against tagged Git blobs.

A genuine public 0.4.0 baseline installed through its pinned manifest was upgraded with the native **Upgrade** action to public 0.5.0. Registration ID survived and the installed version persisted on browser refresh. After Upgrade and again after restarting the isolated MeshCentral process, SQLite remained schema 2 with exactly 2745 raw rows, 6424 aggregates, 280 entities, 6 audit rows and the same complete settings value/revision. Published Processes/Services received the controlled synthetic transport, and Live/History/Overview plus EventLog 0.9.1 opened successfully. No real Windows-agent network connection or production agent-core rollout is implied by this native manager test.

Baseline was clean main `77431a4` and public plugin-feed 0.4.0. Dashboard 0.4.0 publication/Upgrade acceptance is retained below. Production, Docker, firewall, certificates, agents and the production MeshCentral database were not changed.

The real standalone Windows MeshAgent runtime exercised GenericMarshal and the implemented Windows APIs on Windows 11 Pro 10.0.26300 (x64). Six paired process/service cycles observed 380–389 processes and 324 services, with no truncation. First process enumeration took 1282 ms; subsequent enumerations took 218–428 ms. Service enumeration/config access took 379–492 ms. Native process handles stayed at 194 for all six observations. The probe's private bytes rose from about 23.5 to 26.2 MiB and stabilized in the last two observations; this short test does not prove a long-running absence of leaks. Measured whole-machine-normalized cumulative probe CPU ranged from 2.28% to 3.11% during paired polling roughly every four seconds, including startup, marshalling, both collectors and logging. Production defaults poll services less often (30 seconds) and processes every five seconds, so these numbers are measurements of the stated probe, not a fleet capacity guarantee. Raw observations are in [tasks-native-results.json](tasks-native-results.json).

Windows SDK layout assertions compiled successfully for x86 and x64. Native fixtures verified Working Set and Private Bytes offsets independently, CPU normalization, lossless 64-bit delta calculation, PID+creation identity and missing protected-process counters. No process command lines, environment or memory contents were transmitted. No process/service controls are implemented.

The 81 automated tests pass, including the original 68. A real isolated MeshCentral 1.3.2 installed the candidate ZIP through Download/Install/Reload. Native UI acceptance uses a controlled synthetic transport (500 processes / 120 services), not a Windows agent network connection. Processes passed search, TOP-10, pause, one-shot manual refresh, selected-process history including injected end/PID-reuse gaps, preserved selection/scroll on native card refresh, both themes at 1280×720 / 1920×1080 / 2560×1440, resize and no horizontal overflow. Services passed state/startup filters, important flags and manual config refresh. Live, History, Overview and EventLog 0.9.1 remained available. Two independent native browser sessions shared one five-second process stream; closing both stopped further task collection. Screenshots identify synthetic records.

Not yet verified: real Windows 10 and Windows Server agents, a real multi-administrator Windows-agent network round trip, direct visual CPU comparison with Task Manager, controlled process creation/termination on those OS versions, a long-running memory/handle soak and production agent-core rollout. Mocked lifecycle/PID-reuse tests and local Windows 11 API execution do not establish those scenarios. The real runtime probe ran with ordinary current-process privileges and did not install a service or elevate itself.


## Dashboard 0.4.0 validation

Public release acceptance on 2026-12-18: [Actions run 50253351050](https://github.com/sasha33396/meshcentralperfomance/actions/runs/50253351050) completed successfully for immutable tag `v0.4.0`, source commit `7b6651e086dc488e8c5cbbf7b569e2ffcb8c1d1d`. The permanent manifest advertises 0.4.0. Permanent and pinned ZIPs are identical, 1,323,067 bytes, SHA-256 `8ca4d71132f6a5536c4e656b624e630c57dd76b43b2e9cb7e76cab27145bfc36`. All 67 archived source/documentation files were compared byte-for-byte to the tag; the archive config also reports 0.4.0. Published older tags were not changed.

A genuine public 0.3.0 installation was installed using its pinned manifest in the isolated native manager. The test schema-1 baseline was constructed from the existing synthetic fixture by removing only the new latest table and restoring user_version=1 while the plugin was disabled. Native **Upgrade** advertised and installed 0.4.0 from the permanent feed, retained the same registration ID and persisted after a browser refresh. Schema 1→2 preserved exactly 2745 raw rows, 6424 aggregate rows, 280 entity rows, 6 audit rows and the complete settings revision/value. Latest snapshots were backfilled. After restarting the local MeshCentral process, the same counts/settings remained and Overview, Live, History and Settings opened successfully alongside EventLog 0.9.1. No new synthetic measurements were seeded between those checks. This is native manager acceptance with synthetic history, not a production upgrade.

The starting local main and public feed were 0.3.0. Production was not changed. The 68-test suite covers migration without raw-row loss, last-sample persistence, batched sparks, missing/zero values, offline means, ordinary-user default deny, cross-domain exclusion, cancellation, revocation after SQLite and group movement. Existing Live/History, sampler, scrolling and bootstrap tests remain passing.

An isolated **real MeshCentral 1.3.2**, Node 24.22.1 and Chrome installed the candidate via its native plugin manager. Its native inventory contains 55 synthetic offline devices plus an earlier test device. Overview passed both themes at 1280x720, 1920x1080 and 2560x1440, resize, search, pagination, device-to-Performance navigation, stable scrolling and keyed row retention on refresh. Screenshots show synthetic offline data, not a real monitored fleet. RU/EN and two real 31-second observation windows verified no dashboard requests after close or visibility loss. EventLog 0.9.1 was installed through the native manager alongside Performance and Overview opened successfully. Candidate Disable/Delete/Install/Reload passed. The existing History native browser acceptance was rerun on 0.4.0 with EventLog installed: RU/EN, both themes, all three desktop sizes, stable scroll during graph/card refresh, Settings save, CSRF rejection and consistent backup download/open passed.

Synthetic benchmark, Node 24.22.1, real SQLite Worker, mocked native ACL, no real agents: each inventory runs three full dashboard reads at page sizes 25/50/100, with two Worker operations per read. This is a short local benchmark, not a production capacity guarantee or memory soak.

| Devices | Mean read ms | Max event-loop delay ms | Main heap MiB | Worker heap MiB | Max response bytes |
| --- | --- | --- | --- | --- | --- |
| 100 | 11.06 | 21.18 | 7.37 | 7.35 | 338481 |
| 300 | 19.76 | 18.97 | 8.82 | 9.36 | 340482 |
| 500 | 28.43 | 18.66 | 9.97 | 10.28 | 340847 |
| 1000 | 30.20 | 25.40 | 6.99 | 10.06 | 341085 |

CPU usage, shared process RSS, Worker CPU, database/WAL sizes and point counts are in [overview-load-results.json](overview-load-results.json). Worker RSS is shared with the host process; CPU totals include benchmark setup/aggregation and should not be read as sustained utilization. Repeat with `node scripts/overview-load.js`. For 1000 devices the visible 100-row response stays below 350 KiB; only visible-page sparks are returned.

Migration seeds latest values from retained raw history. Old offline devices with only aggregate history can initially show no latest metrics until the next sample. Aggregate History is preserved. Native testing uses offline synthetic nodes, not a live 1000-agent fleet. Real-fleet throughput, production restart and prolonged leak testing remain operational checks.


## Performance History 0.3.0 validation

The running production image was inspected read-only. It reports Node.js 24.22.1 and exposes `node:sqlite.DatabaseSync` and `worker_threads.Worker`. The installed plugin was 0.2.7. No production service, database, Docker configuration, firewall, certificates or installed agent was modified.

A separate local MeshCentral 1.3.2 instance installed the candidate ZIP through its native plugin manager. History was queried for a native, offline agentless test node populated with synthetic performance data. Native Settings loaded through `pluginadmin.ashx`. A consistent backup was downloaded using its button and opened as SQLite to verify committed rows. A form POST without a valid CSRF token returned HTTP 403. The local server was restarted on Node.js 24.22.1 and the same private database reopened. Screenshots identify the node as synthetic.

The automated suite has 59 passing tests. History tests cover WAL backup, schema reopen, weighted aggregates, retention, optimistic settings revisions, background collection without a browser, one pending agent request, backoff, network warmup, disabled policy, revocation during SQL, corruption, Worker termination, storage limits and bounded write queues. Existing Live, authorization, MeshCore, refresh and scrolling tests are retained.

### Synthetic load results

These runs measure local synthetic workloads, not 50–1000 real workstations or network traffic. Storage tests write three samples per simulated device. Scheduler tests advance 180 seconds of virtual time with one Live viewer at a three-second interval. The benchmarks use Node.js v24.22.1.

| Devices | Samples/s | Query ms | Max event-loop delay ms | Peak scheduled requests | Worker heap MiB |
| --- | --- | --- | --- | --- | --- |
| 50 | 1790 | 1.64 | 16.78 | 6 | 6.94 |
| 100 | 2234 | 1.02 | 16.15 | 10 | 7.08 |
| 300 | 2608 | 2.08 | 20.79 | 13 | 8.36 |
| 500 | 2283 | 2.88 | 24.58 | 16 | 8.21 |
| 1000 | 1065 | 2.48 | 45.58 | 16 | 8.52 |

The raw report includes process CPU, Worker thread CPU, main and Worker heaps, shared process RSS, payload bytes, write queue and database/WAL sizes. Worker threads share process RSS, so separate RSS values cannot be attributed to each thread. Index pages are included in database size. Payload byte counts describe generated records, with transport/TLS overhead excluded.

Thirty days at one-minute intervals plus one year at hourly intervals generated 51,960 synthetic samples for two test nodes. Thirty-day queries returned 721 points in 11.42 ms. Year queries returned 1199 points in 80.32 ms. These are bounded-query tests, not a year-long production soak or a full 1000-device annual database.

Raw measurements are in [history-load-results.json](history-load-results.json). The benchmark can be repeated with `node scripts/history-load.js`.

### Remaining operational verification

A real 50–1000-agent network fleet, a long-running production memory soak, a production container restart, real disk exhaustion, power-loss fault injection and EventLog installed alongside History have not been exercised. The actual image capability probe and local server restart do not establish those scenarios. Existing EventLog-first DOM-refresh regressions remain covered by the browser fixture. Background policy enablement on the user's fleet remains an administrator action after Upgrade. Chrome checks cover RU/EN, both themes, all three desktop resolutions, stable scrolling across redraws and native device-card refresh, Settings persistence and rejection of a POST without a valid CSRF token.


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
