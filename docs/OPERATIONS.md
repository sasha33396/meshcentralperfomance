# Operations: existing WSL/Docker installation

All shell commands below run in **WSL Ubuntu**, not PowerShell. No network, port, TLS, device or database migration is needed. The observed container is `meshcentral`, version 1.3.2, with `/opt/meshcentral/data` bound to `/opt/meshcentral/meshcentral-data`. Do not replace existing configuration files.

## Backup

Schedule a short interruption, finish Desktop/Terminal/Files sessions and run:

```bash
cd /mnt/c/Users/a.lifanov/Documents/MeshCentral-Performance
bash scripts/backup-wsl.sh
```

Keep the printed backup path. The archive contains credentials/certificates and is readable only by root. Back up the Compose file and `.env` privately, using their actual existing names. If a separate database is configured, use its consistent backup procedure as well; this script only snapshots bind-mounted data/files/web. It verifies the tar archive list, not an actual restore.

## Install

First publish the real repository and tag as described in README. In WSL, set the actual URL and check availability:

```bash
MANIFEST='https://raw.githubusercontent.com/<OWNER>/<REPOSITORY>/v0.1.0/config.json'
curl --fail --location "$MANIFEST"
```

The angle-bracket fields must be replaced with actual values. At `https://mesh.test:8443`, use a full administrator account: **My Server → Plugins → Download Plugin**, paste `MANIFEST`, download, then install/enable the plugin. Do not try to install the local placeholder ZIP via a public URL. If plugins are not enabled, merge `"plugins": { "enabled": true }` into existing `settings` after backup, preserving every other property. Existing EventLog installations normally already enable plugins.

```bash
cd /opt/meshcentral
docker restart meshcentral
docker logs --since 2m --tail 100 meshcentral
```

Refresh the browser. Under each target computer's **Console → Change Core → Upload default server core**, upload the default core. This maps to the verified 1.3.2 `uploadagentcore` action, rebuilds the default core and sends it to that device. Installation itself rebuilds the server-side default core but does **not** forcibly redistribute it to every already-connected agent. A normal reconnect also negotiates the current core hash. Never use Clear/Recovery/Tiny/Custom core for this installation.

For administrators who need the exact native action, this can be run in the developer console of an already authenticated MeshCentral page, using real permitted node IDs:

```javascript
meshserver.send({ action: 'uploadagentcore', type: 'default', nodeids: ['node/<DOMAIN>/<PC1>', 'node/<DOMAIN>/<PC2>'] });
```

This replaces only MeshCore, not the MeshAgent binary. Expect a brief loss of active agent sessions. No reinstall, agent deletion or Windows service renaming is needed. Open **Plugins → Performance** and wait for the first sample. For ordinary users, explicitly grant `performance.can_view` through the native plugin permission controls in addition to native device access.

## Update

1. Make another backup. Review release notes and record the old immutable manifest URL.
2. Obtain the new fixed-version manifest from the release. Its `downloadUrl` must point to the matching tag archive. Never reuse/move an old tag or edit files inside MeshCentral itself.
3. Use the plugin manager's install/update controls. A versioned config URL will not change automatically to a new version: if necessary remove/re-add only the plugin registration with the new manifest, then install. Recheck permission grants.
4. Restart and refresh, then upload default core to both devices as above. Rerun the two-device acceptance checklist.

```bash
cd /opt/meshcentral
docker restart meshcentral
docker logs --since 2m --tail 100 meshcentral
```

## Disable, remove, roll back

**Disable:** My Server → Plugins → Performance → Disable. **Remove:** Disable, then Remove in the same manager. Restart in either case:

```bash
cd /opt/meshcentral
docker restart meshcentral
docker logs --since 2m --tail 100 meshcentral
```

Refresh the browser and upload default core to both devices so their module list drops `performance`. The module has no repeating agent timer, so an old core does not continue monitoring on its own. Server subscriptions/buffers are released on disable within the sweep; restart also clears everything. Remove deletes plugin files and registration through the standard manager. Saved native permission records may remain in MeshCentral; use the native permissions UI to clear grants if needed, rather than deleting database documents by hand.

**Roll back:** Disable/remove only Performance, then download/install the previous immutable manifest URL and run the same restart commands and default-core upload. For the first release, rollback means disabling/removing Performance. EventLog and device registrations stay in place.

The backup is a disaster-recovery snapshot, not an update rollback mechanism. Restoring it would overwrite subsequent MeshCentral changes and is intentionally not automated here. To inspect it without changing live data:

```bash
sudo tar -tzf /opt/meshcentral/backup/pre-performance-<TIMESTAMP>/state.tar.gz
```

## Troubleshooting

- **Denied:** check native device/domain rights and `performance.can_view`, including saved defaults and node/mesh overrides. Ordinary users have no default grant.
- **Loading → Stale:** ensure the default core was uploaded; check agent connectivity and logs. A missing module cannot answer requests.
- **Error:** check CPU counter health, synchronize the Windows clock (five-minute tolerance), and inspect the server log. Values outside valid ranges are rejected instead of displayed.
- **Unsupported:** Windows only in 0.1.0.
- **Offline:** verify MeshAgent connectivity using the device's ordinary MeshCentral status.
- **No immediate update after reconnect:** wait up to the selected interval or reopen the tab. Browser heartbeat resubscribes after an expired server lease.
- **No automatic future-version discovery:** expected with immutable manifest URLs; use the new release's URL explicitly.
