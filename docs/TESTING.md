# Verification and acceptance

## Automated scope

- `npm test`: unit tests with mocked authenticated sockets, native access and sysinfo. Covers normalization, numeric/size/schema limits, cross-domain/node isolation, default-denied permission, revocation before delivery, authenticated agent/token identity, shared stream/fastest interval, pending-request exclusion, offline/reconnect, malformed replies, timeout, heartbeat, rate limiting, unsubscribe/close/shutdown cleanup and authorization races.
- Bounded history test processes 100,000 samples and verifies 150-item and five-minute limits. This proves the data-structure bound, **not** a live server memory soak.
- `npm run check`: JavaScript/JSON syntax, loader-compatible manifest types, versioned download URL, serialized browser function syntax and agent syntax guard.
- `scripts/source-integration.js`: real installed 1.3.2 plugin handler in a disposable process; official manifest validation, plugin factory, default-denied registration, browser serialization, MeshCore module injection, real yauzl ZIP extraction and extracted plugin loading. Host/session adapters remain fixtures.

## Recorded environment (2026-12-05)

Read-only inspection confirmed WSL Ubuntu, running container `meshcentral`, package version 1.3.2 and existing bind mounts. The working repository had no remote or pre-existing files. No running server configuration, certificate, network, database or agent registration was changed by development checks.

Live authenticated UI installation and sampling on the two Windows PCs require the published manifest and an authenticated administrator session. They are **not claimed as passed** by unit or source contract tests. Real Windows PDH sampling, cross-subnet operation, live EventLog coexistence, recovery and a long-running memory soak remain acceptance checks below. See `docs/VALIDATION.md` for the final command results from this development run.

## Two-PC acceptance checklist

Use the two existing Windows PCs (A/B) in different subnets, two independent administrator browser sessions, and a restricted ordinary account. Preserve all existing agents.

1. Back up. Install using the published fixed manifest through Download Plugin. Restart, refresh and upload default core to A/B. Confirm there is no plugin load error in `docker logs`.
2. Open A → Plugins → Performance. Expect Loading then Online, CPU and RAM in valid ranges, nonempty logical processor tiles and timestamp. Compare approximately with Windows Task Manager, allowing different measurement windows. Verify total RAM and available/used bytes.
3. Exercise 2/3/5/10-second intervals, period 1/3/5 minutes, min/mean/max, Pause/Resume and Clear. Clear must affect only that viewer. Test RU/EN account language and light/dark host themes. Resize the window and navigate by keyboard.
4. Open A with both administrators at different intervals. Both should receive the common fastest stream. Pause/leave one viewer; the other continues. Verify one outstanding sample per A with an instrumented isolated fixture or authorized server debugger; do not infer this only from two moving graphs.
5. Switch repeatedly A ↔ B, Performance ↔ Desktop/Terminal/Files, and Performance ↔ EventLog. Verify data never mixes, other sessions keep working, controls survive repeated device refreshes and EventLog continues its normal operation.
6. Close the last Performance view. Verify no further Performance sampling; close a browser without clean shutdown and verify release within 20 seconds. Repeat 100 subscribe/unsubscribe cycles and check listener/timer counts return to baseline.
7. Disconnect only A using an approved connectivity/service interruption. Expect Offline; B continues. Reconnect A and expect Online after default-core readiness. Check Stale when sample replies are withheld for >12 seconds in an isolated test.
8. Restricted account: default deny; grant can_view plus native rights only to A. Attempt a crafted `subscribe` with B's node ID or another domain. Expect denial/no metrics. Revoke permission while A streams; no further samples should be delivered after the next server authorization check. Existing authorized streams on other devices/users continue.
9. Send malformed metrics only in an isolated agent fixture (not production arbitrary code): NaN/null/negative CPU, invalid RAM bounds, oversized CPU array, wrong token, forged node ID. Expect no accepted data; compare with automated tests.
10. Run 60 minutes with both viewers, record server RSS/heap and subscription/device counts every minute, close all views and observe a further 10 minutes. History must stay ≤150 per node and idle state return to baseline. A bounded data structure alone does not certify heap stability.
11. Disable, restart, upload default core, refresh. Confirm the tab disappears and existing functions/EventLog still work. Remove or reinstall and repeat one sample. Validate rollback using the operations guide.

Record Windows build/agent version, MeshCentral version, browser version, EventLog commit/version, pass/fail, timestamps and any exceptions. Do not mark the MVP accepted for production until these live checks pass.
