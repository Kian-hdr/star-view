# Agent setup prompt

Copy this prompt into an agent that can access your Obsidian vault.

```text
Install Star View in my Obsidian vault. If the vault is ambiguous, ask me which one.

Use the official Star View 1.0.0 release:
https://github.com/Kian-hdr/star-view/releases/tag/1.0.0

Check that Obsidian is 1.13.0 or later. Download Star_View_1.0.0.zip and verify it against the SHA256SUMS.txt on that release. Install main.js, manifest.json, and styles.css into the selected vault's plugin configuration directory under plugins/star-view (normally .obsidian/plugins/star-view). Verify the manifest ID is star-view and preserve any existing data.json.

Enable Star View in Obsidian, run “Star View: Open graph,” and confirm the view opens. If enabling community plugins needs my approval, tell me what to click. Report the installed version, vault, and verification result.
```

## Optional setup

- Set a shortcut only if the vault owner specifies one. Check before reassigning an occupied shortcut.
- For a vault that already uses Galaxy View, Star View imports compatible settings into its own configuration on first load. Keep the prior plugin available for rollback.
- Use a sample vault to test folder coloring and the title modes without sharing private notes or screenshots.
