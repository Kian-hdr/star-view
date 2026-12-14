import { normalizePath, Notice, Plugin } from 'obsidian';
import { VIEW_TYPE_STAR } from './constants';
import type { StarViewSettings } from './settings';
import { DEFAULT_SETTINGS, mergeSettings } from './settings';
import { resolveLang, setLang } from './i18n';
import { StarViewSettingTab } from './settings/SettingsTab';
import { StarView } from './view/StarView';

export default class StarViewPlugin extends Plugin {
	settings: StarViewSettings = DEFAULT_SETTINGS;
	private openingView: Promise<StarView | null> | null = null;

	async onload(): Promise<void> {
		const saved: unknown = await this.loadData();
		if (saved == null) {
			const adapter = this.app.vault.adapter;
			const legacy = normalizePath(`${this.app.vault.configDir}/plugins/galaxy-view/data.json`);
			try {
				this.settings = mergeSettings(await adapter.exists(legacy) ? JSON.parse(await adapter.read(legacy)) : null);
			} catch (error) {
				this.settings = mergeSettings(null);
				console.warn('Star View could not read the original settings', error);
				new Notice('Could not import the previous graph settings. Minimal is active.');
			}
			await this.saveSettings();
		} else {
			this.settings = mergeSettings(saved);
		}
		setLang(resolveLang(this.settings.language));
		this.registerView(VIEW_TYPE_STAR, (leaf) => new StarView(leaf, this));
		this.addSettingTab(new StarViewSettingTab(this.app, this));

		this.addRibbonIcon('sparkles', 'Open Star View', () => {
			void this.activateView();
		});

		this.addCommand({
			id: 'open',
			name: 'Open graph',
			callback: () => void this.activateView(),
		});

		this.addCommand({
			id: 'search',
			name: 'Search notes',
			callback: () => {
				void this.activateView().then((view) => view?.controller?.openSearch());
			},
		});

	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	activateView(): Promise<StarView | null> {
		this.openingView ??= this.openView().finally(() => {
			this.openingView = null;
		});
		return this.openingView;
	}

	private async openView(): Promise<StarView | null> {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(VIEW_TYPE_STAR)[0] ?? null;
		if (!leaf) {
			const current = workspace.getLeaf(false);
			leaf = current.view.getViewType() === 'empty' ? current : workspace.getLeaf('tab');
			await leaf.setViewState({ type: VIEW_TYPE_STAR, active: true });
		}
		if (leaf.isDeferred) await leaf.loadIfDeferred();
		await workspace.revealLeaf(leaf);
		workspace.setActiveLeaf(leaf, { focus: true });
		return leaf.view instanceof StarView ? leaf.view : null;
	}

}
