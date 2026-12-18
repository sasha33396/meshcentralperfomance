# Installation, upgrade and rollback in MeshCentral 1.3.2

## Process & Service Monitor upgrade (0.5.0)

Use the existing **My Server → Plugins → Upgrade**, then refresh the browser. The permanent manifest and direct ZIP mechanism remain unchanged. Back up History using its existing consistent backup button as normal maintenance. SQLite stays at schema 2 and process/service lists are never persisted there. A rollback to pinned 0.4.0 can use the same schema-2 History directory; 0.3.0 still needs its pre-schema-2 backup as documented below.

This release changes `performance.js` and adds `win-task-native.js` in MeshCore. The manager rebuilds the default core during installation. A Windows agent must receive this new default core on reconnect or through the native **Refresh Agent Cores** action when an administrator intends to update agents. Verify on a test endpoint before expanding scope. Old cores continue using the unchanged existing metric protocol; the new sections report **Agent MeshCore update required** after a request timeout, rather than altering the old core or Windows themselves. No shell command, repository checkout or browser-console code is required.

Grant `performance.can_view_processes` and/or `performance.can_view_services` to ordinary viewers for the relevant devices/groups. Native MeshCentral domain/device visibility is also mandatory. There are no management permissions or process/service control actions in 0.5.0. Open the device **Plugins → Performance** selector. Process intervals are 3/5/10/30 seconds (default 5), services 15/30 (default 30). Pause stops the subscription; Refresh while paused obtains one sample. Service configuration refresh requests only startup metadata. Important-service flags last for the current browser session.

Stopped automatic services are a review hint: trigger-start and other services may stop normally. Unknown metadata stays unavailable. I/O is total process I/O, not physical-disk-only throughput. An incomplete list is marked explicitly; protected processes retain their enumerated identity with unavailable counters. Monitoring does not enable debug privilege or read process command lines/environment/memory contents.

Pinned rollback manifest: `https://raw.githubusercontent.com/sasha33396/meshcentralperfomance/plugin-feed/versions/v0.4.0/config.json`. Reinstall through Disable/Delete/Download Plugin/Install/Reload and recheck custom registration permissions. A newer agent module remains backward compatible with 0.4.0 Live requests, so a core downgrade is unnecessary for that rollback.


## Dashboard upgrade and schema rollback (0.4.0)

Before upgrading 0.3.0, use **Performance Settings → Consistent SQLite backup** and keep the downloaded schema-1 snapshot. Then select **Upgrade** in the native manager and refresh the browser. The private History database is migrated transactionally to schema 2; policies and historical rows remain. Enable `performance.can_view_dashboard` alongside Live/History permissions for ordinary users. Open **My Devices → Performance Overview**. No agent-core upload is required.

For a complete rollback to 0.3.0 History, a **pre-upgrade schema-1 backup is required**. The 0.3.0 Worker rejects schema 2. Disable the plugin, preserve the current schema-2 history directory with its WAL/SHM together, restore the verified standalone schema-1 backup while no Worker is using it, and reinstall the pinned 0.3.0 manifest through Disable/Delete/Download Plugin/Install/Reload. Do not mix the preserved WAL with the restored backup. Restored History ends at the backup time; preserve the newer directory for returning to 0.4.0. A schema-2 backup alone cannot restore 0.3.0 History. This offline file restoration is an administrator maintenance operation; routine upgrades still use only the manager.

Pinned rollback manifest: `https://raw.githubusercontent.com/sasha33396/meshcentralperfomance/plugin-feed/versions/v0.3.0/config.json`. Recheck custom registration permissions after reinstall. Live-only 0.2.x leaves the schema-2 directory intact. Never change published tags.


## History operations (0.3.0)

Upgrade through **My Server → Plugins → Performance Monitor → Upgrade**, then reload the browser. The agent module is unchanged. History starts disabled. Open the linked plugin name to reach **Performance Settings**, choose groups and save an enabled policy. Verify storage status and collection counters. New permissions must be granted explicitly to ordinary users.

The database path is `<MeshCentral datapath>/performance-history/history.sqlite`. Reinstalling or deleting the plugin entry leaves this directory intact. The main MeshCentral database is never migrated by this plugin. Settings persist in the private SQLite database.

### Consistent backup

A full administrator in the root domain opens Performance Settings and selects **Consistent SQLite backup**. The Worker uses Node SQLite's online backup API, which reads a consistent snapshot including committed WAL data. The resulting `backup-<UTC epoch ms>.sqlite` is downloaded and retained beside the database. Backups count toward the storage budget. Archive downloaded copies using your normal backup system and remove obsolete server-side backup files during an approved maintenance window. The plugin never copies an open main SQLite file as its backup mechanism.

For an offline restore, disable the plugin and wait for its Worker to close. Preserve the existing history directory as a rollback copy, then restore a verified backup as `history.sqlite` in the same directory while no Worker is using it. Move the old database together with its matching `-wal` and `-shm` files. Keep those files with the old copy, and restore the standalone backup without the old WAL. Preserve ownership and permissions, then enable/reload the plugin and check storage status. Restore is an administrator maintenance operation.

### Rollback

Create a consistent backup first. Disable/delete the registration and reinstall a pinned older manifest through the manager. The History directory remains intact. Versions 0.2.x use Live and leave SQLite untouched. Reinstalling 0.3.0 reopens schema version 1. A plugin that encounters a newer schema refuses to open History and keeps Live available. Published tags and versioned archives remain immutable.

### Storage warnings

`storage-limit` pauses writes and preserves committed data. Inspect database/WAL/backup sizes, write failures and retention settings. Cleanup runs in bounded transactions, reuses free pages and avoids full VACUUM. Disk/SQL/Worker errors appear in Settings. A failed measurement is not a zero-valued sample. Loss of queued measurements during forced process termination is possible. Only committed records are durable.


## One-time migration to the permanent feed

Open **My Server → Plugins** as a full administrator. Record any custom Performance permissions before replacing the registration.

1. Select **Disable** for the old Performance installation, then **Delete** its disabled entry. Confirm each dialog. Skip this step on a new installation.
2. Select **Download Plugin** and paste the published manifest:

   ```text
   https://raw.githubusercontent.com/sasha33396/meshcentralperfomance/plugin-feed/config.json
   ```

3. Select **Install** and wait for the installed version. For a migrated registration, select **Reload** once on the new Performance entry and refresh the browser. MeshCentral 1.3.2 may still hold the old entry module in memory after Delete and Install. **Reload** clears that cache through the manager. Verify any custom permissions.

## Regular upgrades

Open **My Server → Plugins**, select **Upgrade** on the Performance entry and confirm. Refresh the browser to load the updated interface if it still shows the old view. The archived bootstrap reloads the Performance server implementation in the same process, so regular upgrades require no console, checkout, Node commands or server restart.

GitHub serves manifests through a cache. After a release the manager can briefly show an earlier version while the permanent ZIP URL already serves the latest release. Reopen Plugins after the cache refreshes if the new version is not yet listed.

When a release changes the agent module, MeshCentral rebuilds its default MeshCore during installation. A connected test PC can receive it via **Console → Change Core → Upload default server core**, or receive the current default on reconnect. Use **Refresh Agent Cores** in the manager if an administrator intends to update all agents in scope.

## Rollback through the manager

MeshCentral 1.3.2 hides the Downgrade action in this UI. To roll back, **Disable → Delete** the Performance entry and use **Download Plugin** with its pinned raw manifest. Then **Install → Reload** and refresh. Record/recheck any custom permissions. For example, the pinned 0.2.1 manifest is:

```text
https://raw.githubusercontent.com/sasha33396/meshcentralperfomance/plugin-feed/versions/v0.2.4/config.json
```

The pinned manifest downloads that version's ZIP. The archive embeds both permanent URLs. Use versioned manifests from 0.2.4 onward for direct downloads. Older releases retain their original release assets and tag archives. Registrations from 0.2.1–0.2.3 that still point to GitHub Releases can adopt the new URLs by upgrading once if the download succeeds. If the manager reports HTTP 618, reinstall via the 0.2.4 pinned manifest instead.

## How releases are published

Tag a commit whose package and `release-config.json` both contain the release version. GitHub Actions tests and builds it, stages `performance.zip` and the rollback manifest in a draft release, publishes the release, and verifies public downloads against the built bytes. It then pushes the new `config.json` and the same ZIP in one commit to `plugin-feed`, along with the pinned copies. The manager downloads the ZIP directly from GitHub Raw. MeshCentral 1.3.2 omits query parameters when following ZIP redirects, which can break signed GitHub Release URLs. GitHub Releases keeps versioned mirrors for manual downloads. The old `main/config.json` remains frozen for older registrations.

If publication stalls, inspect the **Publish plugin** Actions run and retry against the same tag. The workflow retains uploaded assets and checks their contents before updating the feed. Keep published tags and assets immutable.
