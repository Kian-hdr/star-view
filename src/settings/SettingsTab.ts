import { App, PluginSettingTab, type SettingDefinitionItem } from 'obsidian';
import type StarViewPlugin from '../main';
import { VIEW_TYPE_STAR } from '../constants';
import { StarView } from '../view/StarView';
import { renderGraphSettingsSection, SETTINGS_SECTIONS, type GraphSettingsActions, type SettingsSection } from './GraphOptions';
import type { GraphController } from '../view/GraphController';

export class StarViewSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: StarViewPlugin) {
		super(app, plugin);
	}

	private get actions(): GraphSettingsActions {
		const controllers = () => this.app.workspace.getLeavesOfType(VIEW_TYPE_STAR)
			.flatMap(({ view }) => view instanceof StarView && view.controller ? [view.controller] : []);
		const apply = (change: (controller: GraphController) => void) => {
			for (const controller of controllers()) change(controller);
			void this.plugin.saveSettings();
		};
		return {
			appearance: (layoutChanged) => apply((controller) => controller.refreshAppearance(layoutChanged)),
			colors: () => apply((controller) => controller.refreshColors()),
			graph: () => apply((controller) => controller.refreshGraphSettings()),
			titles: () => apply((controller) => controller.refreshTitleMode()),
			folderColor: (path) => controllers()[0]?.folderHex(path) ?? this.plugin.settings.folderColors[path] ?? '#888888',
		};
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return (Object.keys(SETTINGS_SECTIONS) as SettingsSection[]).map((key) => ({
			name: SETTINGS_SECTIONS[key].name,
			aliases: [...SETTINGS_SECTIONS[key].aliases],
			render: (setting) => {
				setting.settingEl.addClass('star-settings-host-row');
				setting.infoEl.hide();
				const root = setting.controlEl.createDiv({ cls: 'star-settings star-settings-page' });
				renderGraphSettingsSection(root, this.app, this.plugin.settings, { ...this.actions, rerender: () => this.update() }, key);
			},
		}));
	}
}
