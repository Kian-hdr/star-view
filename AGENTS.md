# Working on Star View

Star View is an MIT-licensed Obsidian plugin. Start with [Development](docs/Development.md) for the graph model, renderer boundary, settings wiring and release checks.

- Preserve the plugin ID `star-view`, the command IDs `open` and `search`, and settings migration for existing vaults.
- Keep Obsidian-specific work in the host adapter and view. The renderer and layout should remain usable in a browser without an Obsidian import.
- Use shared controls for the graph toolbar and the searchable native settings page. Use Obsidian theme variables for controls, colors and focus.
- Keep rendering local. Do not add network calls, telemetry or automatic updates.
- Use fictional vaults for development, tests and any screenshots showing note text or paths. Keep local configuration, real vault files, layout caches, and credentials out of Git and release packages.
- Run `npm ci`, `npm run lint`, `npm test`, `npm run package:plugin` and `npm run example:build`. Verify changes in a real Obsidian window when they affect startup, navigation or settings.
- Follow [the release procedure](docs/Development.md#release-procedure) when publishing. Preserve the upstream license notice and build the tagged source.

The [agent setup prompt](docs/Agent_Setup.md) is intended for someone installing this plugin in a vault.
