# Installation, upgrade and rollback in MeshCentral 1.3.2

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
https://raw.githubusercontent.com/sasha33396/meshcentralperfomance/plugin-feed/versions/v0.2.1/config.json
```

The pinned manifest downloads that release's own ZIP. Its embedded manifest restores the permanent URLs for future upgrades. Applying Upgrade again will install the latest published version. Use the raw manifest URL in the manager because 1.3.2 follows redirects for archives only. Releases preceding the new pipeline retain their tag archives and versioned manifests. A rollback to a pre-migration version requires the one-time migration again for future normal upgrades.

## How releases are published

Tag a commit whose package and `release-config.json` both contain the release version. GitHub Actions tests and builds it, stages `performance.zip` and the rollback manifest in a draft release, publishes the release, and verifies public downloads against the built bytes. Only then does it push the new `config.json` to `plugin-feed`. The branch contains generated manifests for one release channel. The old `main/config.json` remains frozen for older registrations until they are migrated. Every GitHub release retains its separately addressable assets.

If publication stalls, inspect the **Publish plugin** Actions run and retry against the same tag. The workflow retains uploaded assets and checks their contents before updating the feed. Keep published tags and assets immutable.
