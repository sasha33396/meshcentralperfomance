# Release 0.1.1 validation — 2026-12-05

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
