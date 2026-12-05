# Changelog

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
