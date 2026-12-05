# MeshCentral Performance Monitor 0.1.0

Target: MeshCentral **1.3.2**. No core patches, extra service, relay, database or endpoint executable.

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

Memory holds at most 150 samples per subscribed device, pruned by server reception age at five minutes. No history survives the last subscription or a restart. Paused/hidden pages release their subscription. Browser graphs freeze/age naturally and retain only their own bounded recent history. Clear affects only the viewing browser. Limits: 30 user requests per 10 seconds per session, 4096 subscriptions total, 256 viewers per node, 1 KiB request and 64 KiB sample. Rate state uses weak references. Closing a websocket releases its subscription immediately; a lost unsubscribe is covered by lease expiry.

## Permissions and lifecycle

`can_view` is registered under plugin `performance`, default `denied`; full administrators bypass the plugin permission check but still need native device/domain access. Ordinary users need an explicit native permission grant. Missing APIs/registration fail closed. Native permission precedence is delegated to MeshCentral; this plugin does not override its allow/deny semantics.

`pluginHandler` does not invoke a destructor when disabling/removing a plugin. The sweep compares its owner against `parent.plugins.performance`, closes a detached instance and removes listeners. A reload closes the previous monitor before creating a new one. Startup registers permissions again, including the synchronous development `plugins.list` loading path. The browser bootstrap also cleans up its previous instance on a plugin-handler refresh.

## UI and EventLog

Self-contained exported functions create a Shadow DOM, Canvas graphs, CPU tiles, accessible statuses, period/interval controls and RU/EN text. Host night mode is read from body class `night`. All data text uses `textContent`; no values from metrics enter HTML. There are no CDN requests or runtime dependencies.

MeshCentral's `registerPluginTab` reparses `p19pages` via `innerHTML +=`, which destroys earlier Shadow DOMs and handlers. The visibility sweep remounts our own detached view, preserving state, without replacing `callPluginPage`, `go` or another plugin's hooks. The module name `performance` is separate from EventLog. Live coexistence and host theme/layout variants still require the manual acceptance checks.

## Validation boundaries

Unit tests use mocked sockets, authorization and sysinfo. `scripts/source-integration.js` executes the real installed 1.3.2 plugin handler in a disposable process and tests manifest validation, server loading, export serialization, MeshCore module injection and yauzl extraction. Neither is proof of real Windows PDH sampling, browser rendering or EventLog coexistence; see `docs/TESTING.md` for the acceptance checklist and recorded execution status.
