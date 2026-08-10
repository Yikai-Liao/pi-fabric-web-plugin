# Pi Fabric Web

A Pi package that adapts **pi-fabric 0.44.6** to Pi Web without replacing Fabric with prompt insertion.

The package has two parts:

- `extension.js` is a companion Pi extension. It imports this package's exact `pi-fabric@0.44.6` dependency once, patches that dependency's `FabricUiController` lifecycle before startup, and runs the original Fabric extension. The patch captures the real `FabricState` and builds snapshots with Fabric's own `createDashboardSnapshot`.
- `pi-web-plugin.js` is a browser custom element. It reads those snapshots and provides Activity, Topology, agents/actors, details and transcript paging, participant messaging/stopping, prewalk, the complete `/fabric` console, and project/global JSON settings with runtime reload.

The original `fabric_exec` tool, hooks, commands, approvals, agents, actors, mesh, compaction, prewalk, and provider runtime are unchanged.

## Install

Install this repository as a Pi package from **Pi Web → Settings → Pi packages**, then enable **Pi Fabric** under **Settings → Pi Web plugins**:

```text
git:github.com/Yikai-Liao/pi-fabric-web-plugin
```

For local development:

```sh
mkdir -p ~/.pi-web/plugins
ln -s "$PWD" ~/.pi-web/plugins/pi-fabric
```

After installation, run `/reload` in each **idle** session and hard-reload the browser tab. A service restart is not required.

## Critical: load exactly one Fabric extension

This wrapper already runs its own exact `pi-fabric@0.44.6` runtime dependency. Do **not** also load a standalone `pi-fabric` extension in the same session. Duplicate Fabric instances can register duplicate commands/tools, compete for tool ownership, and create separate meshes/controllers.

Safest deployment: replace the standalone Fabric package entry with this package. If the standalone package must remain installed for another profile, filter out only its extension in the settings used by Pi Web:

```json
{
  "packages": [
    "git:github.com/Yikai-Liao/pi-fabric-web-plugin",
    {
      "source": "npm:pi-fabric@0.44.6",
      "extensions": []
    }
  ]
}
```

Also remove or exclude direct entries that point to `pi-fabric/dist/index.js` under `extensions`. Package filters are profile/scope specific: check both global `~/.pi/agent/settings.json` and trusted project `.pi/settings.json`. The project package entry wins when the same source exists at both scopes.

The wrapper's dependency is not listed as a Pi resource in this package manifest; only `./extension.js` is. It is imported as a library through the wrapper's separate module root.

## Browser UI

- **Activity:** real Fabric runs, phases, calls, activity details, agents, actors, and runtime metrics.
- **Topology:** Main, sessions, agents, actors, mesh state, and recent traffic.
- **Participant controls:** transcript tail/older-page loading, steer/follow-up messaging, and safe stop.
- **Prewalk:** arm with an optional task, inspect status, or cancel.
- **Console:** every pi-fabric 0.44.6 subcommand plus arbitrary `/fabric ...` input.
- **Settings:** editable normalized project/global Fabric JSON. Save uses Fabric's own config writer; **Reload Fabric runtime** rebuilds sections that are not live-applied.

## Bridge and trust model

Pi Web plugins cannot access server-side extension objects. The companion writes mode-`0600` snapshots under:

```text
.pi/fabric/web/<session-id>.json
```

Browser controls use a per-session request file in the same directory. Files are workspace-local, removed on clean session shutdown, and ignored by this repository's `.gitignore`. Add `.pi/fabric/web/` to consuming repositories' ignore rules if `.pi/` is otherwise tracked.

Snapshots contain the same potentially sensitive arguments, results, state, and redacted transcript data visible in Fabric's TUI dashboard. Pi Web plugins are trusted code; do not expose Pi Web to untrusted users.

## Private Pi Web API boundary

All private Pi Web usage is isolated in `pi-web-private-api.js`:

- selected-session `id` extraction from the documented-but-opaque `selectedSession` value;
- `POST .../sessions/:id/commands/run` for the original slash-command console.

Workspace file reads/writes, panel rendering, actions, and machine routing otherwise use documented v1 plugin helpers. Remote command URLs use Pi Web's machine gateway prefix.

## Checks

```sh
pnpm check
```

The check validates package metadata, the browser contribution contract, exact Fabric dependency, wrapper import, bridge path safety, and local/remote private command routing.

## Known gaps

- Pi Web has no stable extension-state/event bridge, selected-session shape, or command runner. Snapshot delivery therefore polls workspace files, while command execution is explicitly version-sensitive private API.
- Updates are near-live (750 ms browser polling and Fabric's configured refresh interval), not pushed over the session WebSocket.
- Transcript loading follows Fabric's bounded 40-line reader pages; it is not a full-text log search UI.
- The JSON editors expose normalized scope configurations and save them through Fabric's merge writer. Removing an unknown/deprecated raw key requires editing the underlying file directly.
- TUI-only custom overlays invoked manually from the console (`dashboard`, `settings`) cannot render in the browser; the Activity/Topology and Settings tabs are their web equivalents.
