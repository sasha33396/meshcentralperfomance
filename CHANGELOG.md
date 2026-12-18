# Changelog

## 0.5.0 — Process & Service Monitor

- Add read-only process and service modes in the existing Performance tab, independent default-denied permissions and node/domain checks before requests and delivery.
- Read Toolhelp/process-time/memory/I/O and SCM APIs through MeshAgent GenericMarshal, with least-read rights, bounded batches, deadlines, record/message caps and deterministic handle cleanup.
- Normalize process CPU by actual monotonic elapsed time and total logical processors, calculate lossless 64-bit counter deltas and identify reused PIDs by creation time.
- Share per-device/kind streams across viewers with heartbeat leases, agent/token validation, bounded temporary cache, disconnect/revocation cleanup and old-core status.
- Add search/sort/TOP-10, pause/manual refresh, selected-process charts, service filters and important flags, RU/EN and native scrolling. Preserve Live, History, Overview and SQLite schema 2.


## 0.4.0 → Global Performance Dashboard

- Add an authorized fleet overview through native My Devices page hooks, with counters, searchable/filterable/sortable rows and server pagination.
- Batch-read latest samples and visible-page hourly CPU/RAM sparks in the existing SQLite Worker; add transactional schema 1→2 migration and latest-sample persistence.
- Add default-denied dashboard permission and repeated native/domain authorization before delivery; bound request rate, inventory and response size.
- Add configurable load/free-space thresholds, explicit network-interface semantics and observed high-load duration.
- Preserve keyed rows, filters, scroll and RU/EN light/dark styling; stop dashboard requests when closed/hidden. Keep the existing sampler, agent protocol and direct plugin-feed updates.


## 0.3.0 — Performance History

- Add opt-in domain/group background policies sharing the Live sampler, with jitter, concurrency limits, timeouts and backoff.
- Persist filtered metrics in a private SQLite WAL database with Worker-owned SQL, transactional weighted aggregates, configurable retention, bounded queues and consistent backups.
- Add native Performance Settings, Live/History switching, offline-device history, bounded range queries, metric/entity selectors, tooltips and drag-to-zoom.
- Add default-denied History/settings/deletion permissions, node/domain reauthorization, CSRF protection, settings revisions and audit records.
- Preserve the existing collector protocol, Live layout, scrolling and direct plugin-feed updates.


## 0.2.7 — Performance tab scrolling

- Fit a plugin-owned scroll viewport between the actual MeshCentral content boundary and footer, and recalculate it when the window or host layout changes.
- Keep the toolbar sticky, prevent horizontal scrolling, style light/dark scrollbars, and preserve the scroll offset across metrics and device-card reconstruction.
- Leave card design, agent modules and subscription behavior unchanged.


## 0.2.6 — UI redesign

- Add compact overview cards, equal CPU/RAM charts, collapsible logical processors, and full-width disk/network sections.
- Combine read/write and RX/TX traces with shared scales, retain gaps and tooltips, and offer an optional collected-interval axis.
- Preserve selectors, collapsed sections and history across card rebuilds, reuse processor tiles, and support responsive light/dark RU/EN layouts with local SVG icons.
- Keep the existing agent, subscriptions and direct ZIP update feed.


## 0.2.5 — Windows disk and network collection

- Run PDH disk reads asynchronously and return the other measurements if a disk query exceeds its deadline.
- Normalize network interface IDs so MeshAgent builds that emit uppercase hexadecimal IDs report adapters and transfer rates.

## 0.2.4 — Direct plugin downloads

- Serve the archive directly from the plugin feed to avoid signed GitHub Release redirects in MeshCentral 1.3.2. Publish the verified ZIP and the manifest in one Git commit and retain a direct, versioned ZIP for rollback.

## 0.2.3 — Installer archive order

- Write the installed manifest before runtime files and documentation so MeshCentral 1.3.2 can read it after extraction on slower volumes.

## 0.2.2 — Browser startup

- Fall back to the page language while MeshCentral is still loading the user profile. This prevents a null profile from interrupting the Performance startup hook.

## 0.2.1 — Manager upgrades

- Publish a single permanent manifest and a permanent GitHub latest-release ZIP URL for MeshCentral's native Upgrade action.
- GitHub Actions assembles and verifies the public ZIP before updating the manifest, while preserving per-version rollback assets.
- Reload Performance server code during a native upgrade on MeshCentral 1.3.2.

## 0.2.0 — Disk & Network — 2026-12-16

- Experimental Windows disk, fixed-volume and per-interface network monitoring through the existing MeshAgent sample flow.
- Protocol 2 isolates category failures and keeps compatibility with 0.1.1 agents. The shared cache remains limited to five minutes and 150 points per device, with a 32 MiB global serialized-payload budget.
- Disk and Network cards add selectors, bounded graphs and statistics, volume meters and an optional disconnected/virtual adapter view.
- The tag provides a fixed test archive. Stable main stays on 0.1.1 pending live acceptance.

## 0.1.1 — 2026-12-05

- Fix history resets during MeshCentral card refreshes: defer tab visibility checks until the host restores the active plugin tab, and tolerate temporary DOM loss.
- Preserve graph state across DOM reconstruction/bootstrap; merge/deduplicate restored history instead of replacing it with empty snapshots.
- Separate subscription leases from a five-minute cache, capped at 150 points per device, 256 devices and 16 MiB of serialized sample payloads. Stop polling idle nodes; authorize every cached-history response.
- Distinguish lease expiry from access denial, acknowledge heartbeats and restore subscriptions after a control-connection interruption. Clear inaccessible values immediately on denial.
- Add single-point markers, translucent chart fills, hover tooltips, real percentage CPU bars, sample counts and reconnect status; verify light/dark themes.
- Add opt-in sanitized lifecycle diagnostics, ten-minute regression simulations, EventLog-first DOM refresh tests and cache/lifecycle/release tests.
- Publish a stable `main/config.json` feed with archives pinned to release tags. Document the one-time 0.1.0 registration migration and the native 1.3.2 `version_only` upgrade workaround; preserve `v0.1.0` unchanged.

## 0.1.0 — 2026-12-05

- On-demand Windows CPU, logical processor and physical RAM monitoring over MeshAgent.
- Shared per-device sampling, bounded five-minute in-memory history and expiring subscriptions.
- Native device/domain access checks and default-denied `performance.can_view` permission.
- Isolated RU/EN Performance UI with local Canvas charts, light/dark mode and pause/clear controls.
- Automated validation, source integration checks, versioned release packaging and WSL operations guide.
