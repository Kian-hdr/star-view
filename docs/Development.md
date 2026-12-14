# Develop Star View

Star View uses TypeScript, Three.js and d3-force-3d. Use Node.js 22 for the same toolchain as CI. The Obsidian plugin uses browser APIs and Obsidian’s public plugin API. Development scripts use Node.js.

## Build and test

```sh
npm ci
npm run lint
npm test
npm run package:plugin
npm run example:build
```

- `dist/plugin/` contains the exact files an Obsidian vault loads.
- `npm run dev` watches the source and builds into `dev-vault/.obsidian/plugins/star-view` by default. Set `STAR_VIEW_OUTDIR` to target a different test-vault plugin directory.
- `node examples/create_demo_vault.mjs /path/to/new-vault` creates 480 fictional notes with cross-links. Open that folder as an Obsidian vault and install the build for testing.
- Serve `dist/example` with a local static HTTP server to see the renderer operate independently of Obsidian.

## Architecture

```mermaid
flowchart LR
    Vault[Obsidian vault and metadata cache] --> Adapter[GraphStore]
    Adapter --> Model[GraphData]
    Model --> Layout[Force layout worker]
    Layout --> Scene[Three.js scene]
    Model --> Scene
    Controller[GraphController] --> Layout
    Controller --> Scene
    Controller --> Interface[Toolbar, titles and note card]
    Settings[Shared settings] --> Controller
```

`src/main.ts` owns plugin lifecycle and settings persistence. `src/data/GraphStore.ts` converts Obsidian’s file and link metadata into the graph, preserves positions across changes, and listens for metadata updates. `src/view/GraphController.ts` wires the graph, camera, settings, and overlays together. `src/settings/GraphOptions.ts` backs both the toolbar and native plugin settings page. `src/render/AggregateRenderer.ts` draws the scene without depending on the Obsidian API.

## Use the renderer in another host

Start with [examples/synthetic.ts](../examples/synthetic.ts). The portable source entry is [src/core/scene.ts](../src/core/scene.ts). Import `createScene`, `applySceneAppearance`, and a layout implementation, then supply the graph data and positions.

- A `GraphData` object contains `nodes` and `links`. Link endpoints are indices into the node array. Each node has a stable `id`, a display name, degrees, file size, and folder information. See [src/types.ts](../src/types.ts).
- Layout consumes a `Float32Array` of packed XYZ positions. Call `scene.setData(graph, positions)` and `scene.updatePositions()` as the layout advances. Update the scene size to match its container.
- Call `scene.render(deltaSeconds)` during the animation loop and `scene.dispose()` when the container is removed. The host owns graph indexing, note opening, the animation loop and persistence.
- Folder coloring and appearance presets are in `src/core/folderColors.ts` and `src/core/appearancePreset.ts`. The worker is bundled by `esbuild.config.mjs`. A host with a different bundler can start with the in-process layout from the example.

## Release procedure

1. Test in a fresh Obsidian vault with the fictional notes. Check the startup animation, shortcut, settings page, note card, color picker and plugin reload. Run lint, tests and a clean build.
2. Update `manifest.json`, `versions.json`, the package version and the README download target for the next release. Build from the exact source commit you will tag.
3. Create a GitHub release whose tag equals the manifest version. Attach `main.js`, `manifest.json`, and `styles.css` individually for Obsidian. The optional zip should contain one `star-view/` directory with those same files.
4. Verify anonymous asset downloads and build checks. Manage the Community directory entry through the [Obsidian developer portal](https://community.obsidian.md/) and its [submission guide](https://docs.obsidian.md/Plugins/Releasing/Submit%20your%20plugin).

Keep screenshots of private vaults canvas-only and remove labels. Use fictional data for any screenshot showing note paths, titles, settings or interface details.
