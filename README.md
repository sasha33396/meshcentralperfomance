# MeshCentral Performance Monitor

[Русский](README.ru.md) · [Architecture and verified APIs](ARCHITECTURE.md) · [Acceptance tests](docs/TESTING.md)

Open source Apache-2.0 plugin, **0.1.0**, targeting **MeshCentral 1.3.2** and Windows 10/11/Server. Live CPU, logical processors and physical RAM travel through your existing MeshAgent connection. No separate agent, service, external telemetry or CDN.

Open a device → **Plugins → Performance** to start sampling. Close the tab, switch devices, hide the browser page or pause to release the subscription. Refresh defaults to 3 seconds (2/3/5/10 available). Multiple viewers share the fastest requested interval. History is in RAM only: five minutes, at most 150 samples per active device. Charts include period selection (1/3/5 minutes), min/mean/max, clear and per-CPU tiles. RU/EN and MeshCentral night mode are supported.

Ordinary users are denied by default. Grant **performance → can_view** using MeshCentral's plugin permissions UI, together with native access to the device. Full administrators still need native device/domain access. Each request and data delivery checks authorization on the server.

## Publish a fixed version

This repository initially has no origin. `OWNER/REPOSITORY` in `config.json` is an explicit unpublished placeholder, not a usable installation URL. Substitute your actual repository before release:

```powershell
git remote add origin https://github.com/<OWNER>/<REPOSITORY>.git
node scripts/prepare-release.js
npm.cmd run check
npm.cmd test
npm.cmd run build
git add config.json
git commit -m "Set published repository URLs"
git tag v0.1.0
git push -u origin main
git push origin v0.1.0
```

The immutable manifest is `https://raw.githubusercontent.com/<OWNER>/<REPOSITORY>/v0.1.0/config.json`. The manager downloads the tag archive, not main. `prepare-release` accepts an explicit real GitHub URL as its first argument if origin is not set. `build` refuses placeholder URLs; `node scripts/build.js --allow-placeholder` produces a **local validation ZIP only**. Never move a published tag.

## WSL installation, update and rollback

See the exact commands and maintenance details in [OPERATIONS.md](docs/OPERATIONS.md). Start with a consistent backup:

```bash
cd /mnt/c/Users/a.lifanov/Documents/MeshCentral-Performance
bash scripts/backup-wsl.sh
```

The backup briefly stops/starts `meshcentral` and copies data/files/web with restrictive permissions. It never rewrites configuration or certificates. Back up Compose configuration and any external database separately.

At `https://mesh.test:8443`, sign in as full administrator → **My Server → Plugins → Download Plugin** → enter the published versioned manifest URL → install. If plugin support is disabled, merge only `settings.plugins.enabled: true` into the existing configuration after backup; do not replace the config. Restart the container in a maintenance window, refresh the browser, then distribute the default MeshCore to the two target agents as described in the operations guide. No agent reinstall is needed.

For updates: back up, use the new versioned manifest in the manager and its update/install controls, restart, refresh and upload default MeshCore again. A fixed `v0.1.0` config URL intentionally cannot advertise future versions; remove/re-add **the plugin registration only** with a new version URL if the manager retains the old config URL. Permissions may need to be granted again. Never remove devices or agents.

For disable/remove: use the plugin manager and restart the container; redistribute default MeshCore to remove the module from existing agents. The plugin has no metric database to delete. Roll back to a previously published fixed manifest, restart and redistribute default MeshCore. Do not restore the entire MeshCentral database just to roll back this plugin.

## Development and validation

Runtime dependencies: none. Tests/build tools need Node >=18; use the Node version required by your actual MeshCentral installation (the inspected 1.3.2 container declares >=22.21.1). On Windows use `npm.cmd` if PowerShell blocks `npm.ps1`.

```bash
npm run check
npm test
node scripts/build.js --allow-placeholder
node scripts/source-integration.js /path/to/meshcentral dist/performance-0.1.0.zip
```

Source integration runs a separate process with a temporary plugin directory, never the active server database. Unit tests mock sysinfo and sessions. Neither substitutes for the Windows-agent/browser acceptance checks. See [recorded verification and remaining limitations](docs/TESTING.md).

Unsupported OSes show an explicit status. Sample errors, offline connections, stale data and denied permissions have separate states. A missing agent module typically appears as a sample timeout: upload default server core. A PC clock skew over five minutes is rejected; synchronize its clock. This version does not provide persisted history, background monitoring, alerts or multi-server subscription sharing.
