# Development validation — 2026-12-05

## Passed

| Check | Result and boundary |
| --- | --- |
| `npm.cmd run check` | JavaScript/JSON syntax, required loader manifest types, versioned archive URL, browser export syntax and agent syntax guard |
| `npm.cmd test` | 19 unit tests; mocked sysinfo/sockets/rights, real plugin/monitor implementations; includes reload/disable cleanup |
| `node scripts/build.js --allow-placeholder` | Local `dist/performance-0.1.0.zip`; explicit unpublished repository placeholders |
| Real MeshCentral source contract | Installed container package is **1.3.2**; its actual `pluginHandler.js` accepted the manifest, instantiated the plugin, denied ordinary users by default, serialized browser exports, injected the MeshCore module, and extracted/loaded the ZIP with its actual `yauzl` dependency. Executed in a separate Node process and temporary directory, using fixture parent/session state. |
| Headless Chrome offline fixture | 17 assertions: history/Canvas pixels/CPU tiles, pause/resume, interval, clear, tab DOM reconstruction, selected-tab gating, leave/return, node switch/late-response isolation, permission denial/data clearing, Russian account language, dark mode and no uncaught errors. Mock transport and metric data. Screenshot visually inspected. |
| WSL `bash -n scripts/backup-wsl.sh` | Syntax valid; backup was not executed, so no production interruption occurred. |
| `git diff --check` | No whitespace errors |

Reproduce the source contract with a local MeshCentral installation:

```bash
node scripts/source-integration.js /path/to/meshcentral dist/performance-0.1.0.zip
```

The actual checked container path was `/opt/meshcentral/meshcentral`. Validation files were copied only to `/tmp/performance-validation-20261205` and temporary test directories. No active server files, settings, network, ports, certificates, database or agents were changed. The source contract uses the installed loader with fixture parent state; it is not an authenticated end-to-end installation test.

Reproduce the browser fixture:

```powershell
node scripts/browser-fixture.js
```

Open `.research/browser-fixture.html` in Chrome, or use headless Chrome with `--virtual-time-budget=9000 --dump-dom` and inspect the JSON in `<pre id="result">`. It must contain 17 passed assertions and no `failed` field or errors. The generated fixture/screenshot are ignored by git and are not runtime resources.

## Not executed / remaining acceptance

- Download Plugin installation against the running server (no published repository/manifest yet, no authenticated administrator browser session supplied).
- Real Windows PDH/GlobalMemoryStatusEx sampling through the two installed agents.
- Real live graphs and lifecycle in an authenticated MeshCentral page, including its light theme and alternate UI layouts.
- Two real simultaneous administrators, cross-subnet operation, actual agent disconnect/reconnect, revoked rights on the running server.
- Live MeshCentral-EventLog coexistence; only its source conventions and the DOM reparse behavior were examined/tested.
- A real long-duration server memory soak; the buffer bound was unit-tested with 100,000 samples.
- Backup restore, live install/update/remove/rollback. Commands and acceptance steps are documented; no production state was restored.
- GitHub push/publication: no `origin` remote exists; `OWNER/REPOSITORY` are explicit placeholders.

The code includes an actual MeshAgent module and server transport integration, not only a UI mockup. The MVP implementation is present; live acceptance is pending and must not be inferred from these checks.

## Created project files

```text
.github/workflows/ci.yml
.gitattributes
.gitignore
ARCHITECTURE.md
CHANGELOG.md
LICENSE
README.md
README.ru.md
config.json
package.json
performance.js
lib/access.js
lib/buffer.js
lib/monitor.js
lib/validation.js
modules_meshcore/performance.js
views/client.js
scripts/backup-wsl.sh
scripts/browser-fixture.js
scripts/build.js
scripts/check.js
scripts/prepare-release.js
scripts/source-integration.js
tests/access.test.js
tests/agent.test.js
tests/lifecycle.test.js
tests/monitor.test.js
tests/validation.test.js
docs/OPERATIONS.md
docs/TESTING.md
docs/VALIDATION.md
```
