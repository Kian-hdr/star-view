<p align="center"><strong>Star View</strong></p>
<p align="center">Explore your Obsidian notes as a 3D galaxy.</p>
<p align="center"><img src="docs/assets/Icon.svg" width="88" height="88" alt="Star View sparkles icon"></p>
<p align="center"><a href="https://github.com/Kian-hdr/star-view/releases/download/1.1.2/Star_View_1.1.2.zip"><img src="docs/assets/Download_Plugin.svg" width="240" height="48" alt="Download Obsidian plugin"></a></p>
<p align="center">Version 1.1.2 · Obsidian 1.13.0 or later · <a href="https://github.com/Kian-hdr/star-view/releases/tag/1.1.2">Release notes and individual files</a></p>

Star View turns Markdown notes into stars and resolved note links into lines. Explore the graph, focus on a note and its neighbors, and give folders distinct colors. The opening animation uses the note stars themselves. Rendering and settings stay in Obsidian and work offline.

![An unlabeled Star View galaxy with thousands of colored note stars and fine connecting lines](docs/screenshots/Galaxy.webp)

The gallery above uses the creator’s actual 8,690-note graph, captured from the renderer with note labels and vault interface hidden. The feature screenshots below use a fictional vault.

## Install and open

1. Download and extract `Star_View_1.1.2.zip` into your vault’s `.obsidian/plugins/` directory. The resulting directory should be `.obsidian/plugins/star-view/`, with `main.js`, `manifest.json`, and `styles.css` inside.
2. In Obsidian, open **Settings → Community plugins**, enable community plugins for this vault if needed, and enable **Star View**.
3. Open **Star View: Open graph** from the command palette or click the sparkles icon in Obsidian’s ribbon. To assign your own shortcut, search for that command in **Settings → Hotkeys**.

If this vault already has Galaxy View settings, Star View imports them on its first load and keeps its own configuration. The included release targets Obsidian’s browser runtime and was verified on Obsidian desktop for macOS.

## Install with an agent

Copy the prompt below into your agent. You can also [open the prompt on its own](docs/Agent_Setup.md).

```text
Install Star View in my Obsidian vault. If the vault is ambiguous, ask me which one.

Use the official Star View 1.1.2 release:
https://github.com/Kian-hdr/star-view/releases/tag/1.1.2

Check that Obsidian is 1.13.0 or later. Download Star_View_1.1.2.zip and verify it against the SHA256SUMS.txt on that release. Install main.js, manifest.json, and styles.css into the selected vault's plugin configuration directory under plugins/star-view (normally .obsidian/plugins/star-view). Verify the manifest ID is star-view and preserve any existing data.json.

Enable Star View in Obsidian, run “Star View: Open graph,” and confirm the view opens. If enabling community plugins needs my approval, tell me what to click. Report the installed version, vault, and verification result.
```

## Explore the graph

- **Move around.** Drag to orbit, right-drag or Shift-drag to pan, and scroll to zoom. With the graph focused, use **WASD** and **Q/E** to fly, **F** to approach the selected note, and **R** to return to the overview.
- **Follow connections.** Click a star to focus its neighborhood. On the note card, choose 1st, 2nd, or 3rd to highlight notes up to one, two, or three links away. Double-click a star to open its note.
- **Choose what is labeled.** The title button toggles between **Hover & connections** and **Viewport**. Viewport places as many readable labels as fit. Adjust title background opacity and hover styling in settings.
- **Make folders recognizable.** Star View assigns colors to folders and subfolders. Select a full folder path and use the round swatch to set an override. Deeper folders inherit the nearest assigned color.
- **Tune the motion and appearance.** Adjust star size, glow, link visibility, orbit speed, and the delay before automatic orbit resumes after manual input. Copy or import appearance presets to move the look between vaults.

![Star View in dark mode with its expanded graph controls in the upper-left corner](docs/screenshots/Graph_Controls.webp)

![A focused note in a sample graph, with its note card and first- and second-degree connection controls](docs/screenshots/Note_Focus.webp)

The folder-color picker supports both a visual spectrum and a hex value.

![The folder-color spectrum open over Star View’s graph controls](docs/screenshots/Folder_Color_Picker.webp)

The same controls are available under **Settings → Star View**. Obsidian’s settings search indexes the sections and terms such as *orbit speed* and *folder colors*.

![The Star View settings page in Obsidian’s light theme with spaced rows and section icons](docs/screenshots/Obsidian_Settings.webp)

## Develop Star View

```sh
npm ci
npm test
npm run package:plugin
```

The build outputs the three plugin assets in `dist/plugin/`. Read the [developer guide](docs/Development.md) for architecture, the portable renderer interface, the fictional demo vault, and release verification. The repository includes [agent instructions](AGENTS.md) and a [copy-ready setup prompt](docs/Agent_Setup.md).

## License

[MIT](LICENSE). Created by Kian Konrad. Derived from Rick’s MIT-licensed [Galaxy View 0.5.0](https://github.com/Longwind1984/galaxy-view/tree/0.5.0). The upstream notice is retained. See [third-party notices](docs/Third_Party_Notices.md) for bundled libraries and the icon.
