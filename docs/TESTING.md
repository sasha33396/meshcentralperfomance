# Verification and acceptance

## Process and service verification (0.5.0)

Run `npm test`, `npm run check`, `npm run build`. `tests/task-native.test.js` checks x86/x64 layouts, exact high/low DWORD deltas above JavaScript's safe integer range, PID reuse, missing first samples, protected-process failures, record truncation and balanced handles. `tests/tasks.test.js` checks independent grants, default deny/domain isolation, malformed payloads/commands, two viewers sharing a stream, token binding, disconnect/reconnect, lease expiry, cancellation and old-core timeout. Existing tests remain intact.

Compile `scripts/windows-abi.c` against the Windows SDK for x64 and x86. Run `node scripts/tasks-native-probe.js <standalone-MeshAgent.exe>` from the repository root to reproduce the six-cycle read-only probe. It writes only under `.research`. Native runtime probes load `win-task-native` into a standalone MeshAgent executable using `addModule`, call both collectors, and compare independent process counters while keeping returned timer objects reachable. They must not install a service or connect to production. Six local read-only cycles on Windows 11 and their CPU/handle/memory observations are recorded in VALIDATION.md and tasks-native-results.json.

`node scripts/tasks-browser.js <path-to-playwright-core>` targets only an isolated loopback MeshCentral on ports 49100–49999, with the candidate feed at 49173 and a controlled synthetic transport for the existing `Synthetic PC 000`. It replaces only that fixture's plugin registration and checks real native loader/DOM behavior. The transport fixture supplies 500 processes and 120 services; screenshots are synthetic. Test search, TOP-10, pause, one-shot refresh, selected history, card refresh/scroll, both themes, three resolutions, service filters/important flags/config refresh, two sessions and final-view cleanup. This browser fixture does not establish a real Windows-agent network round trip.


## Dashboard checks (0.4.0)

Run `npm test`, `npm run check`, `npm run build`, then `node scripts/overview-load.js` using Node with built-in SQLite. For the native browser acceptance use `node scripts/overview-browser.js <path-to-playwright-core>` with `FIXTURE_URL` pointing to an isolated loopback MeshCentral on ports 49100–49999 and `scripts/history-feed.js` running on 49173. The browser test replaces only the local test plugin registration, creates 55 synthetic agentless nodes and seeds its private SQLite directory. Do not point it at production. Use the existing fixture account and `.research/scroll-data` setup described by the History fixture.

Check ordinary-user grants, domains, revocation during pending SQL and group moves through `tests/overview.test.js`. Native browser checks cover both themes, three desktop sizes, resize, scrolling, row identity, search/pagination, device navigation, RU/EN and no requests for 31 seconds after closing or hiding the dashboard. Synthetic load results and limitations are recorded in VALIDATION.md.


## History tests

Run `npm test`, `npm run check` and `npm run build`. Tests that exercise History need Node with `node:sqlite` and `worker_threads`. Production capability was verified on Node.js 24.22.1. Live remains supported when those optional facilities are absent.

`tests/history.test.js` runs real SQLite Workers in temporary directories, tests consistent backup and retention, and injects revocation, corruption, Worker termination and capacity failures. `scripts/history-load.js` runs separate synthetic storage and scheduler workloads for 50/100/300/500/1000 devices plus 30-day/year datasets. It writes `.research/history-load-results.json`.

The optional Playwright acceptance harness is `node scripts/history-browser.js <path-to-playwright-core>`. Set `FIXTURE_URL` to an isolated loopback server on a port in 49100–49999. Build the candidate and run `node scripts/history-feed.js` for its loopback feed. `HISTORY_DATA_DIR` points to the test server’s private History directory. The harness replaces its test registration, creates a clearly named synthetic offline node and seeds only that node. It uses a dedicated test account. Browser acceptance uses an isolated MeshCentral 1.3.2 with a test administrator and synthetic node. Install the candidate ZIP with the actual manager, open an offline node's Performance → History, check graph values and selectors, drag a range, test RU/EN and both themes, resize through 1280×720, 1920×1080 and 2560×1440, and verify scrolling during graph redraw and card reconstruction. Open the native plugin administration link, save a disabled policy, reload it, reject a POST without a valid CSRF token, and create/download a consistent backup. Repeat Disable/Enable/Reload and Upgrade while checking private database continuity. Production fleet policy is kept disabled during acceptance.


## Experimental 0.2.0 acceptance

1. Follow the versioned upgrade procedure in OPERATIONS.md. Verify CPU/RAM on a 0.1.1 core and the unavailable indication for Disk and Network. Upgrade only the chosen test agent in an approved test environment.
2. Compare physical-disk values against Windows Performance Monitor using the same counters and comparable sampling intervals. Check multiple disks, hotplug/removal, idle time, IOPS, latency and queue length. Verify C: usage against Explorer and no network/removable volume reads.
3. Compare interfaces against Task Manager or diagnostic counters. Confirm first-sample gaps, Ethernet/Wi-Fi, physical and virtual adapters, VPN, disconnect/reconnect, interface removal and high 64-bit counters. Check that the selected interface stays selected across card refresh.
4. Repeat with Russian and English Windows 10/11 and Windows Server, including supported agent architectures. Check both browser themes, private clear and permissions revocation with two simultaneous viewers and EventLog enabled.
5. Run ten real minutes with card refresh and an extended resource test. Compare agent CPU time, working set and native handle count with idle baseline, when running at two-second cadence, and after the last viewer leaves. Track category failures and verify bounded server/browser memory.

Version 0.1.1 fixes the card-refresh history reset. See `VALIDATION.md` for before/after reproduction and exact source/browser test boundaries.

## Automated scope

- `npm test`: unit tests with mocked authenticated sockets, native access and sysinfo. Covers normalization, numeric/size/schema limits, cross-domain/node isolation, default-denied permission, revocation before delivery, authenticated agent/token identity, shared stream/fastest interval, pending-request exclusion, offline/reconnect, malformed replies, timeout, heartbeat, rate limiting, unsubscribe/close/shutdown cleanup and authorization races.
- Bounded history test processes 100,000 samples and verifies 150-item and five-minute limits. This proves the data-structure bound, **not** a live server memory soak.
- `npm run check`: JavaScript/JSON syntax, loader-compatible manifest types, versioned download URL, serialized browser function syntax and agent syntax guard.
- Client/monitor regression tests simulate ten minutes at a 3-second interval and rebuild the card every 60 seconds. They assert a moving approximately 100-point window, no unsolicited unsubscribe, idempotent subscriptions, empty-history merging, expiry vs denial, reconnection, EventLog-first DOM ordering, independent clear, bounded cache and single timer/listener ownership.
- `scripts/source-integration.js`: actual installed 1.3.2 handler in a separate process with virtual files and a fixture database. Tests loading, permissions, exports, core injection, in-memory yauzl extraction, actual HTTP config fetch/update discovery and fixed-archive URL selection. No live database or installed files are changed.

## Recorded environment (2026-12-05)

Read-only inspection confirmed WSL Ubuntu, container `meshcentral` and MeshCentral 1.3.2. The origin is now `https://github.com/sasha33396/meshcentralperfomance`; 0.1.0 was live-tested successfully according to the user. No working server configuration, certificate, network, database, Docker settings or agent registration was changed by this development turn.

Live 0.1.1 installation and acceptance need administrator authorization. They are **not claimed as passed** by unit/source/virtual-browser checks. Real Windows PDH sampling with 0.1.1, cross-subnet operation, live EventLog coexistence, recovery and a long-running memory soak remain checks below.

## Two-PC acceptance checklist

Use the two existing Windows PCs (A/B) in different subnets, two independent administrator browser sessions, and a restricted ordinary account. Preserve all existing agents.

1. Back up. Follow `OPERATIONS.md` to migrate the 0.1.0 registration with the fixed 0.1.1 archive. Restart/hard-refresh in a maintenance window; the agent module is unchanged, so working agents do not need forced core redistribution. Confirm installed 0.1.1 and no plugin load error.
2. Open A → Plugins → Performance. Expect Loading then Online, CPU and RAM in valid ranges, nonempty logical processor tiles and timestamp. Compare approximately with Windows Task Manager, allowing different measurement windows. Verify total RAM and available/used bytes.
3. Exercise 2/3/5/10-second intervals, period 1/3/5 minutes, min/mean/max, Pause/Resume and Clear. Clear must affect only that viewer. Test RU/EN account language and light/dark host themes. Resize the window and navigate by keyboard.
4. Open A with both administrators at different intervals. Both should receive the common fastest stream. Pause/leave one viewer; the other continues. Verify one outstanding sample per A with an instrumented isolated fixture or authorized server debugger; do not infer this only from two moving graphs.
5. Switch repeatedly A ↔ B, Performance ↔ Desktop/Terminal/Files, and Performance ↔ EventLog. Verify data never mixes, other sessions keep working, controls survive repeated device refreshes and EventLog continues its normal operation.
6. Watch for ten wall-clock minutes with Performance continuously selected. Enable browser debug if needed. Observe card refresh every minute and confirm no `unsubscribe` just for DOM recreation, no whole-buffer reset, and about 100 points at a 3-second interval after five minutes. Close the last view: no further sampling; its cached points expire within five minutes. A lost browser shutdown must release the subscription within 20 seconds. Repeat 100 subscribe/unsubscribe cycles and check timer/listener counts return to baseline, allowing the bounded idle cache TTL.
7. Disconnect only A using an approved connectivity/service interruption. Expect Offline; B continues. Reconnect A and expect Online after default-core readiness. Check Stale when sample replies are withheld for >12 seconds in an isolated test.
8. Restricted account: default deny; grant can_view plus native rights only to A. Attempt a crafted `subscribe` with B's node ID or another domain. Expect denial/no metrics. Revoke permission while A streams; no further samples should be delivered after the next server authorization check. Existing authorized streams on other devices/users continue.
9. Send malformed metrics only in an isolated agent fixture (not production arbitrary code): NaN/null/negative CPU, invalid RAM bounds, oversized CPU array, wrong token, forged node ID. Expect no accepted data; compare with automated tests.
10. Run 60 minutes with both viewers, record RSS/heap and subscription/device counts every minute, close all views and observe a further 10 minutes. History must stay ≤150 per node, cached nodes ≤256 and serialized sample payloads ≤16 MiB. Idle caches expire after five minutes; subscriptions/listeners release earlier. A bounded data structure alone does not certify heap stability.
11. Disable, restart, upload default core, refresh. Confirm the tab disappears and existing functions/EventLog still work. Remove or reinstall and repeat one sample. Validate rollback using the operations guide.

Record Windows build/agent version, MeshCentral version, browser version, EventLog commit/version, pass/fail, timestamps and any exceptions. Do not mark the MVP accepted for production until these live checks pass.
