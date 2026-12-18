# MeshCentral Performance Monitor 0.2.0 · Disk & Network

## Process and service telemetry (0.5.0)

`win-task-native` is an ES5 MeshAgent module using `_GenericMarshal.CreateNativeProxy`, `CreateVariable`, pointer `Deref` and native buffers. The call mechanism was inspected in upstream [process-manager](https://github.com/Ylianst/MeshAgent/blob/master/modules/process-manager.js) and [service-manager](https://github.com/Ylianst/MeshAgent/blob/master/modules/service-manager.js), then exercised in a standalone real Windows MeshAgent runtime. Windows SDK compile-time assertions cover x86/x64 Toolhelp, process memory, IO_COUNTERS and SCM layouts.

Processes use Toolhelp snapshot enumeration, OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION), GetProcessTimes, GetProcessMemoryInfo and GetProcessIoCounters; every process/snapshot handle closes even on partial failures. QPC provides monotonic measurement intervals. CPU is 100 × delta(kernel+user 100ns ticks) / elapsed 100ns ticks / GetActiveProcessorCount(ALL_PROCESSOR_GROUPS). Counter pairs remain two DWORDs until subtraction; unsafe or decreasing deltas are missing. PID+creation FILETIME identifies a process; first observations, protected processes and long sampling gaps have missing rates. WorkingSetSize and PrivateUsage use separate verified offsets.

Services use OpenSCManagerW(CONNECT|ENUMERATE_SERVICE), EnumServicesStatusExW and OpenServiceW(SERVICE_QUERY_CONFIG). Only the startup DWORD is read from QueryServiceConfigW; command/binary-path/account fields are not extracted or transmitted. QueryServiceConfig2W(SERVICE_CONFIG_DELAYED_AUTO_START_INFO) distinguishes delayed auto-start when readable. State/PID come from the current enumeration; startup metadata is cached ten minutes and can be explicitly refreshed. Handles close in finally paths. Native buffers are GC-owned and bounded; no OS-allocated enumeration buffer or process handle is retained between samples.

Collection yields between small batches and has a two-second work deadline, 2048-record cap and bounded 256-KiB SCM pages. Synchronous OS calls cannot be forcibly interrupted; the deadline is checked between calls. Agent JSON is capped conservatively at 200,000 UTF-16 code units (at most about 600 KiB UTF-8); truncated results carry `incomplete`. Native task collection is independent of CPU/RAM/disk/network collection and does not invoke PowerShell/WMI.

`lib/tasks.js` shares one stream per device/kind over the existing agent connection. It uses opaque random tokens, a single pending request, 20-second viewer leases, heartbeat authorization and reauthorization before each delivery/collection. Results from replaced agents or cancelled tokens are discarded. Requests are whitelisted, size/rate-limited and interval-validated. The server retains only latest snapshots: at most 64 streams, 16 MiB and five-minute idle TTL. It writes no process/service data to SQLite. Task authorization runs independently so it cannot block the existing Live/History scheduler.

The browser reuses the native Performance Shadow DOM, flex scroll viewport and existing lifecycle timer. Shared connection state survives device-card DOM reconstruction without duplicate subscriptions. Each browser retains at most 102 points for its selected PID+creation key; missing/ended processes insert gaps and expire after five minutes. Filters, sort, selection and scroll persist on refresh. Service important flags are browser-session preferences. Closing, pausing, hiding or switching sections/devices unsubscribes; paused manual refresh takes one new sample.

API references: [GetProcessTimes](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-getprocesstimes), [PROCESS_MEMORY_COUNTERS_EX](https://learn.microsoft.com/en-us/windows/win32/api/psapi/ns-psapi-process_memory_counters_ex), [GetProcessIoCounters](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-getprocessiocounters), [EnumServicesStatusExW](https://learn.microsoft.com/en-us/windows/win32/api/winsvc/nf-winsvc-enumservicesstatusexw).


## Dashboard 0.4.0

MeshCentral 1.3.2 exposes device `registerPluginTab` and `goPageStart/goPageEnd` hooks, but no global-page registration API. Overview adds a launcher in My Devices (`#p1`) through those hooks. Its plugin-owned Shadow DOM fills the native relative `#column_l` content area between navigation and footer. Flex/min-height:0/overflow-y:auto contain scrolling; no global stylesheet or MeshCentral source changes are needed.

Overview never starts sampling. It reads the shared Live cache and History Worker. Schema 2 adds a `latest` table transactionally, seeded from existing raw rows, and updated within each History write transaction. Raw/aggregate/entity/settings/audit rows are retained. Devices whose old raw history has already expired may have no latest snapshot until a new measurement, although their aggregates remain readable in History.

A request checks all three device permissions and native domain/node rights in bounded batches. One parameterized SQLite JSON-array query fetches latest values for authorized devices; another fetches capped five-minute CPU/RAM aggregates for only the visible page. Rights are rechecked after each asynchronous stage, including current-user existence, and final rows/groups/statistics are recomputed. Cancellation invalidates later stages. Requests are limited to one in flight per socket, 20 per 30 seconds, 5000 domain inventory nodes and a 1 MiB result. SQL identifiers come from server code, never client input.

The client refreshes every 30 seconds only when open and visible. It reuses keyed rows and canvases, preserves filters and scroll, and cancels pending requests on close. High-load duration tracks consecutive above-threshold samples with a maximum gap of 2.5 policy intervals; threshold changes reset the span. No additional collector, MeshCore module or scheduler is introduced.


## Persistent History architecture (0.3.0)

`Monitor` owns one pending token per authenticated agent connection. Its existing tick services browser subscriptions and the background policy scheduler. Inventory discovery uses MeshCentral's native database API without writing to that database. Only enabled domain/group policies participate. The scheduler staggers initial deadlines, adds bounded jitter, reserves concurrency for due Live requests and backs off failures. Offline agents receive no requests. A server-side agent group change stops collection until inventory and policy agree.

Valid Live results are downsampled into the configured History cadence. Background collection uses the same sampler and token validation. The existing network module rebaselines after a gap longer than 15 seconds. A background cycle with null network rates schedules one shared follow-up after three seconds. The collector protocol and MeshCore are unchanged.

`HistoryStore` owns the Worker RPC boundary, a 1024-item/16-MiB write queue, 32-sample batches and a 32-operation RPC cap. SQL, schema creation, transactions, aggregation, cleanup and consistent backup execute in `history-worker.js`. A write timeout/failure is visible in storage status and write-failure counters. SQLITE_BUSY retries are bounded. Storage and filesystem failures preserve Live.

### Schema version 1

| Table | Key and contents |
| --- | --- |
| `raw` | `(node,time)`, category-filtered JSON sample |
| `aggregate` | `(level,node,category,entity,metric,time)`, count, sum, min, max, first/last observation, interval coverage |
| `entity` | `(node,category,id)`, last known display name and observation time |
| `settings` | domain, optimistic revision, validated JSON policy |
| `audit` | UTC time, domain, actor, settings change or history deletion |

Raw and both aggregate levels commit in the same transaction. Aggregate mean is computed from `sum/count` across original observations. Cleanup deletes bounded batches only after successful aggregation. It checkpoints WAL without running full VACUUM. SQLite reuses free pages. History queries select raw, five-minute or hourly detail according to the requested range and retained data. Per-series bucketing returns at most about 1200 points, scans are bounded and responses are capped at 2 MiB. All user-derived SQL values are bound parameters.

The shared physical storage limit is controlled by root-domain settings. Other domain administrators can configure their own collection and retention policies and see the shared limit as read-only. Defaults are 7/30/365 retention days, 60-second collection, 16 concurrent requests, 20% jitter and 10 GiB for database, WAL, shared memory and generated backups combined. A reserve check includes free filesystem space. SQLite's page limit reserves half the configured budget for WAL/overhead. Exhaustion pauses writes. Cleanup may reclaim reusable pages without reducing the file length. Administrators can increase the budget after reviewing storage health.

Reload/Upgrade closes the prior monitor, drains accepted writes and closes its Worker before the next Worker opens the database. Disable is detected by the existing ownership tick. Normal process exit and SIGTERM request an ordered write drain/checkpoint with a bounded wait. Existing host SIGTERM handlers are preserved; otherwise the default termination signal is restored. Forced termination or power loss can discard the in-memory queue, while committed SQLite transactions remain protected by WAL recovery.

The native administrative route uses `hasAdminPanel`, `handleAdminReq` and `handleAdminPostReq`. Settings are domain scoped and revision checked. Forms use expiring one-use CSRF tokens. Whole-database backup requires a full root-domain administrator because it contains every domain. History deletion is per-node and audited. Device access and the relevant plugin permission are checked before SQL and before asynchronous delivery. A bounded History-viewer registry rechecks access through the existing Monitor tick and clears visible History when access is revoked. Hidden History tabs release this watcher.


The sample request and authorization flow are unchanged. Agents with the new Windows module attach `protocol: 2` and independently nullable disk, volume and network arrays. Old agents keep sending CPU/RAM. A malformed category is discarded independently under the 64 KiB sample limit. The envelope allows 512 extra bytes. The browser groups points by device and selected entity. Gaps and unsupported values are rendered without fabricated zeros.

| Category | Windows API and sampling |
| --- | --- |
| Physical disks | `PdhAddEnglishCounterW` → `PdhGetCounterInfoW` → `PdhExpandWildCardPathW` → `PdhAddCounterW`. Two readings 750 ms apart in one query. Activity is 100 minus valid idle percentage, not capped busy time. The native instance number becomes the ID and its descriptive suffix is the display name. Latency converts seconds to ms. The query closes after success or failure, including when a counter disappears. |
| Fixed logical volumes | `GetLogicalDrives`, `GetDriveTypeW`, `GetDiskFreeSpaceExW`, `GetVolumeInformationW`. Only lettered fixed volumes are read, at most once per 45 seconds. No WMI, BitLocker request or mapping guesses between volumes and disks. |
| Network | `GetIfTable2` and `FreeMibTable`, matched by interface GUID. Rates use the actual elapsed ms and unsigned 64-bit limb subtraction before conversion to Number. First sample, down/up, missing interface, decreasing counter and gaps over 15 seconds rebaseline. Operational status and HardwareInterface flag control filters. Traffic is never summed across adapters. |

The collector uses `_GenericMarshal` NativeProxy, NativeVariable/Deref and UTF-16 paths. Windows SDK compile-time assertions verify offsets for x86/x64 in `scripts/windows-abi.c`. The table pointer is released in a finally block. The agent serializes one collection per node. The server discards a late response after its existing 12-second deadline. Synchronous Win32 calls cannot be interrupted by a JavaScript timer.

The existing server cache now limits aggregate serialized payloads to 32 MiB, still with 256 device states, 150 records per device and five-minute expiry. The protocol admits up to 32 disks, 26 volumes and 64 interfaces. Active hardware interfaces have priority when trimming; unnamed or invalid rows are excluded. Both the permissions checks and the 0.1.1 DOM refresh fix apply to new categories.

Target: MeshCentral **1.3.2**. No core patches, extra service, relay or endpoint executable. Live remains memory-only. History uses a plugin-private SQLite database.

## Verified integration

The following upstream sources were inspected before implementation:

| Source | Integration used |
| --- | --- |
| [pluginHandler.js at 1.3.2](https://github.com/Ylianst/MeshCentral/blob/1.3.2/pluginHandler.js) | `exports` serialized with `.toString()`, `registerPluginTab`, `registerPermissions`, `checkPluginPermission`, `isValidConfig`, ZIP first-directory stripping, `addMeshCoreModules`, `updateMeshCore` after install/disable |
| [meshuser.js at 1.3.2](https://github.com/Ylianst/MeshCentral/blob/1.3.2/meshuser.js) | `action: plugin` → `serveraction(command, meshuser, webserver)`; authenticated `meshuser.user/domain/ws`; no `routeToNode` in our requests |
| [meshagent.js at 1.3.2](https://github.com/Ylianst/MeshCentral/blob/1.3.2/meshagent.js) | Same serveraction hook for agent responses; identity is `dbNodeKey`, authenticated state 2 and exact `webserver.wsagents` connection identity |
| [meshcore.js at 1.3.2](https://github.com/Ylianst/MeshCentral/blob/1.3.2/agents/meshcore.js) | `action: plugin` → `require(data.plugin).consoleaction`; existing `MeshAgent.SendCommand` transport |
| [sysinfo.js at 1.3.2](https://github.com/Ylianst/MeshCentral/blob/1.3.2/agents/modules_meshcore/sysinfo.js) | Windows CPU promise resolves `{total, cpus}` after a 100 ms PDH sample; memory uses GlobalMemoryStatusEx and returns byte strings `MemTotal`, `MemFree`, numeric `percentFree/percentConsumed` |
| [webserver.js at 1.3.2](https://github.com/Ylianst/MeshCentral/blob/1.3.2/webserver.js) | `GetNodeWithRights(domain, user, nodeid, callback(node, rights, visible))` handles direct, mesh and user group links |
| [default.handlebars](https://github.com/Ylianst/MeshCentral/blob/1.3.2/views/default.handlebars) | `onWebUIStartupEnd`, `onDeviceRefreshEnd`, plugin message `method` dispatch, Plugins panel 19, body `night` class |
| [Plugin documentation](https://docs.meshcentral.com/meshcentral/plugins/), [Sample](https://github.com/ryanblenis/MeshCentral-Sample), [EventLog](https://github.com/v3DJG6GL/MeshCentral-EventLog) | Manifest fields, exported browser functions, tab lifecycle and permissions conventions |

There is a runtime `isValidConfig` validator in this version; we match its required fields rather than claiming an invented JSON Schema. `meshCentralCompat` is a minimum-version check in the loader; only 1.3.2 is the target tested here.

## Flow and resource ownership

1. The visible Performance subtab subscribes through the existing authenticated control websocket. UI lives under **device → Plugins → Performance**, which is the standard plugin tab API.
2. The server validates message size/schema/rate, current user, domain, native device visibility/rights and `performance.can_view`.
3. Each browser session owns at most one subscription; each device has one pending sample token. The fastest subscriber interval wins (2/3/5/10 seconds, default 3). Other viewers receive that common stream.
4. The server sends a fixed `sample` operation over the existing authenticated agent socket. The ES5 agent module calls only sysinfo and MeshAgent. It has no repeating timer and refuses overlapping calls; there is no remote command/eval facility.
5. Responses must match the pending random 128-bit token **and** the current authenticated agent connection. Payload node IDs are ignored. Metrics are normalized to numeric bytes and percentages; inconsistent/oversized/nonfinite data are rejected. CPU percentage range is 0–100; maximum 1024 logical processors. Agent timestamps must be within five minutes of server time.
6. Each delivery resolves native device rights again and checks plugin permission. Replies go directly to individual authorized sockets; there are no global broadcasts.

Lease: 20 seconds; visible-browser heartbeat: 5 seconds; visibility/DOM checks: 250 ms; server sweep: 500 ms; sample deadline: 12 seconds; access lookup deadline: 3 seconds. A timeout does not cancel sysinfo's internal PDH operation; the agent busy flag stays set until it settles, preventing overlap even after a timeout. Restart/reconnect of MeshCore clears a stuck operation.

Memory holds at most 150 samples per device, pruned at five minutes by reception age and measurement timestamp. History survives the last subscription until TTL, but no new requests are sent without subscribers. Global limits are 256 device states and 32 MiB of serialized sample payloads (JavaScript object overhead is additional). Inactive devices are evicted first; if all devices are active, their oldest points are trimmed to enforce the byte budget. A full active device-state table refuses new nodes. A restart clears all memory. Clear changes only the browser's timestamp cutoff, not the shared cache. Limits also include 30 user requests per 10 seconds per session, 4096 subscriptions, 256 viewers per node, 1 KiB request and 64 KiB sample. Rate state uses weak references. Closing a socket releases its subscription immediately; a lost unsubscribe is covered by lease expiry. Every cached-history response is authorized using the same native device/domain/plugin checks as a fresh subscription.

## Permissions and lifecycle

`can_view` is registered under plugin `performance`, default `denied`; full administrators bypass the plugin permission check but still need native device/domain access. Ordinary users need an explicit native permission grant. Missing APIs/registration fail closed. Native permission precedence is delegated to MeshCentral; this plugin does not override its allow/deny semantics.

`pluginHandler` does not invoke a destructor when disabling/removing a plugin. The sweep compares its owner against `parent.plugins.performance`, closes a detached instance and removes listeners. A reload closes the previous monitor before creating a new one. Startup registers permissions again, including the synchronous development `plugins.list` loading path. The browser bootstrap also cleans up its previous instance on a plugin-handler refresh.

## UI and EventLog

Self-contained exported functions create a Shadow DOM, Canvas graphs, CPU tiles, accessible statuses, period/interval controls and RU/EN text. Host night mode is read from body class `night`. All data text uses `textContent`; no values from metrics enter HTML. There are no CDN requests or runtime dependencies.

MeshCentral's `registerPluginTab` reparses `p19pages` via `innerHTML +=`, which destroys earlier Shadow DOMs and handlers. Its card refresh clears both plugin containers, calls every `onDeviceRefreshEnd`, and only then restores `_curPluginPage`. In 0.1.0, synchronous `sync()` during registration observed an earlier plugin (such as EventLog) as active, unsubscribed, deleted the last viewer's server buffer and replaced local history with the subsequent empty snapshot. The upstream ordering was reproduced in Chrome: 40 points became 0 with one spurious unsubscribe. Version 0.1.1 retains all 40 and sends none.

Registration now schedules a single cancellable deferred visibility check. The sweep tolerates missing DOM/active classes for one second, while actual node/panel/page visibility changes stop the subscription. Graph data and per-node clear cutoffs are separate from DOM references. Snapshot/sample merges sort and deduplicate by timestamp within the current full node/domain ID. Bootstrap retains current graph state and disposes the prior timers/listeners. Missing heartbeats/control transport trigger idempotent resubscribe; `expired` is distinct from `denied`. Denial clears graph values, CPU tiles and tooltip immediately. No host or EventLog function is patched. Live EventLog coexistence still requires acceptance on the deployed UI.

## Release feed

`getPluginLatest()` requests the stored `configUrl` and matches the returned URL to that registration. The permanent feed is `plugin-feed/config.json`. The manager sends `installplugin` with `version_only: false`, and `installPlugin()` uses the stored `downloadUrl`. It passes only the pathname when following redirects, so signed URLs that rely on query parameters are unreliable on 1.3.2. The permanent ZIP is served directly from `plugin-feed/performance.zip`. GitHub Actions verifies the release assets and publishes the manifest and ZIP together, with versioned copies for reinstall and rollback.

MeshCentral's native installer requires a cached entry module when upgrading in place. The small `performance.js` bootstrap discards only this plugin's config, `lib` and `views` from the Node cache before loading the new implementation. The factory closes the previous monitor. The one-time migration uses the manager's Disable, Delete, Download, Install and Reload controls to clear an older cached factory and store both permanent URLs. Later upgrades use Upgrade alone. See [operations](docs/OPERATIONS.md).

## Validation boundaries

Unit tests use mocked sockets, authorization, DOM and sysinfo. The browser fixture also runs the actual serialized 1.3.2 tab functions in Chrome over ten virtual minutes. `scripts/source-integration.js` executes the installed 1.3.2 loader in a separate process with a virtual filesystem, in-memory ZIP, fixture database and ephemeral loopback HTTP feed. It tests loading, permissions, exports, core injection, ZIP extraction, update discovery and archive URL selection without writing live state. These checks are distinct from real Windows PDH sampling, a wall-clock memory soak or live EventLog coexistence; see `docs/TESTING.md`.
