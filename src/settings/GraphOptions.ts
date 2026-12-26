import { App, Notice, Setting, setIcon } from 'obsidian';
import { applyAppearance, exportAppearance, importAppearance } from '../core/appearancePreset';
import { normalizeFolderPath } from '../core/folderColors';
import { DEFAULT_SETTINGS, type StarViewSettings } from '../settings';
import { createFolderColorPicker } from './FolderColorPicker';

export interface GraphSettingsActions {
	appearance: (layoutChanged?: boolean) => void;
	colors: () => void;
	graph: () => void;
	titles: () => void;
	rerender?: () => void;
	folderColor: (path: string) => string;
}

export const SETTINGS_SECTIONS = {
	appearance: { name: 'Appearance', icon: 'sparkles', aliases: ['Star size', 'Link visibility', 'Star glow'] },
	orbit: { name: 'Orbit', icon: 'orbit', aliases: ['Automatic orbit', 'Orbit speed', 'Resume after'] },
	titles: { name: 'Titles', icon: 'captions', aliases: ['Viewport', 'Hover & connections', 'Background opacity', 'Hover style'] },
	folders: { name: 'Folder colors', icon: 'folder', aliases: ['Subfolders', 'Original groups', 'Folder color'] },
	filters: { name: 'Filters', icon: 'list-filter', aliases: ['Filter notes', 'Notes without links'] },
	preset: { name: 'Appearance preset', icon: 'archive', aliases: ['Import', 'Copy', 'Reset appearance'] },
} as const;

export type SettingsSection = keyof typeof SETTINGS_SECTIONS;

export function renderGraphSettings(root: HTMLElement, app: App, settings: StarViewSettings, actions: GraphSettingsActions): void {
	root.empty();
	root.addClass('star-settings');
	const refresh = actions.rerender ?? (() => renderGraphSettings(root, app, settings, actions));
	for (const key of Object.keys(SETTINGS_SECTIONS) as SettingsSection[]) {
		renderGraphSettingsSection(root, app, settings, { ...actions, rerender: refresh }, key);
	}
}

export function renderGraphSettingsSection(root: HTMLElement, app: App, settings: StarViewSettings, actions: GraphSettingsActions, key: SettingsSection): void {
	const { name, icon } = SETTINGS_SECTIONS[key];
	const group = root.createEl('section', { cls: 'star-settings-section' });
	const header = group.createEl('h3', { cls: 'star-settings-heading' });
	header.id = `star-heading-${key}-${crypto.randomUUID()}`;
	group.setAttribute('aria-labelledby', header.id);
	const glyph = header.createSpan({ cls: 'star-settings-heading-icon', attr: { 'aria-hidden': 'true' } });
	setIcon(glyph, icon);
	header.createSpan({ text: name });
	switch (key) {
		case 'appearance': renderAppearance(group, settings, actions); break;
		case 'orbit': renderOrbit(group, settings, actions); break;
		case 'titles': renderTitles(group, settings, actions); break;
		case 'folders': buildFolderSettings(group, app, settings, actions); break;
		case 'filters': renderFilters(group, settings, actions); break;
		case 'preset': renderPreset(group, settings, actions); break;
	}
}

function renderAppearance(graph: HTMLElement, settings: StarViewSettings, actions: GraphSettingsActions): void {
	new Setting(graph).setName('Star size').addSlider((slider) => slider
		.setLimits(0.3, 2.5, 0.05).setValue(settings.look.nodeSize)
		.onChange((value) => {
			settings.look.nodeSize = value;
			actions.appearance();
		}));
	new Setting(graph).setName('Link visibility').addSlider((slider) => slider
		.setLimits(0, 0.6, 0.01).setValue(settings.look.linkOpacity)
		.onChange((value) => {
			settings.look.linkOpacity = value;
			actions.appearance();
		}));
	new Setting(graph).setName('Star glow').addSlider((slider) => slider
		.setLimits(0, 2.5, 0.05).setValue(settings.bloom.strength)
		.onChange((value) => {
			settings.bloom.strength = value;
			actions.appearance();
		}));
}

function renderOrbit(orbit: HTMLElement, settings: StarViewSettings, actions: GraphSettingsActions): void {
	new Setting(orbit).setName('Orbit automatically').addToggle((toggle) => toggle.setValue(settings.cruise)
		.onChange((value) => {
			settings.cruise = value;
			actions.appearance();
		}));

	new Setting(orbit).setName('Orbit speed (×)').addSlider((slider) => slider
		.setLimits(0.2, 3, 0.1).setValue(settings.cruiseSpeed)
		.onChange((value) => {
			settings.cruiseSpeed = value;
			actions.appearance();
		}));
	new Setting(orbit).setName('Resume after (seconds)').addSlider((slider) => slider
		.setLimits(0, 30, 1).setValue(settings.orbitResumeSeconds)
		.onChange((value) => {
			settings.orbitResumeSeconds = value;
			actions.appearance();
		}));

}

function renderTitles(titles: HTMLElement, settings: StarViewSettings, actions: GraphSettingsActions): void {
	const labelMode = titles.createDiv({ cls: 'star-title-styles', attr: { role: 'group', 'aria-label': 'Title mode' } });
	const modeButtons = ([
		['connections', 'Hover & connections'], ['viewport', 'Viewport'],
	] as const).map(([mode, label]) => {
		const button = labelMode.createEl('button', { text: label, attr: { 'aria-pressed': String(settings.titleMode === mode) } });
		button.addEventListener('click', () => {
			settings.titleMode = mode;
			for (const item of modeButtons) item.setAttribute('aria-pressed', String(item === button));
			actions.titles();
		});
		return button;
	});
	new Setting(titles).setName('Background opacity').setClass('star-opacity-setting').addSlider((slider) => slider
		.setLimits(0, 100, 1).setValue(Math.round(settings.titleBackgroundOpacity * 100))
		.onChange((value) => {
			settings.titleBackgroundOpacity = value / 100;
			actions.appearance();
		}));
	const hover = titles.createDiv({ cls: 'star-title-styles', attr: { role: 'group', 'aria-label': 'Hover style' } });
	const hoverButtons = ([
		['match', 'Match'], ['accent', 'Accent'], ['emphasis', 'Emphasis'],
	] as const).map(([style, name]) => {
		const button = hover.createEl('button', { text: name, attr: { 'aria-pressed': String(settings.hoverTitleStyle === style) } });
		button.addEventListener('click', () => {
			settings.hoverTitleStyle = style;
			for (const item of hoverButtons) item.setAttribute('aria-pressed', String(item === button));
			actions.appearance();
		});
		return button;
	});

}

function renderFilters(filters: HTMLElement, settings: StarViewSettings, actions: GraphSettingsActions): void {
	const search = filters.createEl('input', {
		type: 'search',
		value: settings.filterQuery,
		cls: 'star-settings-input',
		attr: { 'aria-label': 'Filter notes', placeholder: 'Name, path, or tag' },
	});
	search.addEventListener('input', () => {
		settings.filterQuery = search.value;
		actions.graph();
	});
	new Setting(filters).setName('Notes without links').addToggle((toggle) => toggle
		.setValue(settings.showOrphans).onChange((value) => {
			settings.showOrphans = value;
			actions.graph();
		}));
	if (settings.hiddenFolders.length > 0) {
		new Setting(filters).setName('Previously hidden folders').addButton((button) => button
			.setButtonText('Show all folders').onClick(() => {
				settings.hiddenFolders = [];
				actions.graph();
				button.setDisabled(true);
			}));
	}

}

function renderPreset(appearance: HTMLElement, settings: StarViewSettings, actions: GraphSettingsActions): void {
	const buttons = appearance.createDiv({ cls: 'star-settings-actions' });
	const copy = buttons.createEl('button', { text: 'Copy' });
	const importButton = buttons.createEl('button', { text: 'Import', attr: { 'aria-expanded': 'false' } });
	const reset = buttons.createEl('button', { text: 'Reset appearance' });
	const paste = appearance.createDiv({ cls: 'star-preset-input' });
	paste.hidden = true;
	const presetText = paste.createEl('textarea', {
		attr: { rows: '7', 'aria-label': 'Appearance preset JSON', placeholder: 'Paste preset JSON' },
	});
	const status = paste.createDiv({ attr: { role: 'status' } });
	paste.createEl('button', { text: 'Apply', cls: 'mod-cta' }).addEventListener('click', () => {
		try {
			applyAppearance(settings, importAppearance(presetText.value));
			actions.appearance(true);
			actions.rerender?.();
			new Notice('Appearance preset applied.');
		} catch (error) {
			status.setText(error instanceof Error ? error.message : 'Invalid appearance preset.');
		}
	});
	copy.addEventListener('click', () => {
		const handleError = (error: unknown) => new Notice(error instanceof Error ? error.message : 'Unable to copy the preset.');
		try {
			void navigator.clipboard.writeText(exportAppearance(settings)).then(() => new Notice('Appearance preset copied.'), handleError);
		} catch (error) {
			handleError(error);
		}
	});
	importButton.addEventListener('click', () => {
		const open = paste.hidden;
		paste.hidden = !open;
		importButton.setAttribute('aria-expanded', String(open));
		if (open) presetText.focus();
	});
	reset.addEventListener('click', () => {
		applyAppearance(settings, DEFAULT_SETTINGS);
		actions.appearance(true);
		actions.rerender?.();
	});
}

function buildFolderSettings(root: HTMLElement, app: App, settings: StarViewSettings, actions: GraphSettingsActions): void {
	const mode = root.createDiv({ cls: 'star-color-modes', attr: { role: 'group', 'aria-label': 'Color by' } });
	const subfolders = mode.createEl('button', { text: 'Subfolders' });
	const original = mode.createEl('button', { text: 'Original groups' });
	const editor = root.createDiv({ cls: 'star-folder-editor' });
	const controls = editor.createDiv({ cls: 'star-folder-override' });
	const field = controls.createEl('input', {
		type: 'text',
		cls: 'star-settings-input',
		attr: { 'aria-label': 'Folder path', placeholder: 'Find a folder', autocomplete: 'off' },
	});
	const color = createFolderColorPicker(controls, (value) => {
		draft = value;
		if (current) applyColor();
		else updateFolder();
	});
	const reset = controls.createEl('button', { text: 'Inherit' });
	const matches = editor.createDiv({ cls: 'star-folder-matches', attr: { 'aria-label': 'Matching folders' } });
	const feedback = editor.createDiv({ cls: 'star-folder-feedback' });
	const message = feedback.createSpan({ attr: { role: 'status' } });
	const apply = feedback.createEl('button', { text: 'Apply color' });

	const refreshMode = () => {
		const usingSubfolders = settings.folderColorMode === 'subfolders';
		subfolders.setAttribute('aria-pressed', String(usingSubfolders));
		original.setAttribute('aria-pressed', String(!usingSubfolders));
		editor.hidden = !usingSubfolders;
	};
	const selectMode = (value: StarViewSettings['folderColorMode']) => {
		if (settings.folderColorMode === value) return;
		settings.folderColorMode = value;
		refreshMode();
		actions.colors();
	};
	subfolders.addEventListener('click', () => selectMode('subfolders'));
	original.addEventListener('click', () => selectMode('original'));
	refreshMode();

	let current = '';
	let draft: string | null = null;
	let folders: string[] | undefined;
	const pickFolder = (path: string) => {
		field.value = path;
		updateFolder();
		field.focus();
	};
	const updateFolder = () => {
		const path = normalizeFolderPath(field.value);
		const match = path ? app.vault.getAbstractFileByPath(path) : null;
		current = match && 'children' in match ? match.path : '';
		reset.disabled = !current || !Object.prototype.hasOwnProperty.call(settings.folderColors, current);
		apply.hidden = draft === null || !current;
		if (current) color.setColor(draft ?? actions.folderColor(current));
		message.setText(draft
			? current ? 'Apply your chosen color to this folder.' : 'Choose a folder to apply this color.'
			: current ? '' : 'Choose a folder and a color in either order.');
		feedback.hidden = !message.textContent && apply.hidden;
		matches.empty();
		if (!path || current) return;
		const query = path.toLocaleLowerCase();
		folders ??= app.vault.getAllLoadedFiles()
			.filter((file) => file.path !== '/' && 'children' in file)
			.map((file) => file.path).sort((a, b) => a.localeCompare(b));
		for (const option of folders.filter((folder) => folder.toLocaleLowerCase().includes(query)).slice(0, 5)) {
			matches.createEl('button', { text: option, attr: { title: option } })
				.addEventListener('click', () => pickFolder(option));
		}
	};
	const applyColor = () => {
		if (!current || !draft) return;
		settings.folderColors = { ...settings.folderColors, [current]: draft };
		draft = null;
		actions.colors();
		updateFolder();
	};
	field.addEventListener('input', updateFolder);
	field.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter' || !current || !draft) return;
		event.preventDefault();
		applyColor();
	});
	apply.addEventListener('click', applyColor);
	reset.addEventListener('click', () => {
		delete settings.folderColors[current];
		draft = null;
		actions.colors();
		updateFolder();
	});
	updateFolder();
}
