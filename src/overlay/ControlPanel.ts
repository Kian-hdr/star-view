import { setIcon } from 'obsidian';
import { cycleTitleMode, type TitleMode } from '../core/titleMode';

const TITLE_BUTTONS = {
	connections: { icon: 'git-fork', name: 'Hover & connections' },
	viewport: { icon: 'captions', name: 'Viewport' },
} satisfies Record<TitleMode, { icon: string; name: string }>;

interface ToolbarActions {
	search: () => void;
	cycleLabels: () => void;
	recenter: () => void;
	settings: (container: HTMLElement) => void;
}

export class ControlPanel {
	readonly statsEl: HTMLElement;
	private readonly root: HTMLElement;
	private readonly labelButton: HTMLButtonElement;

	constructor(parent: HTMLElement, titleMode: TitleMode, actions: ToolbarActions) {
		this.root = parent.createDiv({ cls: 'star-controls-shell' });
		const card = this.root.createDiv({ cls: 'star-control-card' });
		const toolbar = card.createDiv({
			cls: 'star-toolbar',
			attr: { role: 'group', 'aria-label': 'Star View controls' },
		});
		this.statsEl = toolbar.createSpan({ cls: 'star-toolbar-count' });
		const button = (icon: string, label: string, action: () => void) => {
			const el = toolbar.createEl('button', {
				cls: 'clickable-icon star-toolbar-button',
				attr: { 'aria-label': label, title: label, type: 'button' },
			});
			setIcon(el, icon);
			el.addEventListener('click', action);
			return el;
		};
		button('search', 'Search notes', actions.search);
		this.labelButton = button('tag', 'Note titles', actions.cycleLabels);
		this.setLabelMode(titleMode);
		button('scan', 'Return to overview', actions.recenter);
		const drawer = card.createDiv({
			cls: 'star-settings-drawer',
			attr: { role: 'region', 'aria-label': 'Graph settings' },
		});
		drawer.id = `star-view-settings-${Math.random().toString(36).slice(2)}`;
		drawer.hidden = true;
		const setExpanded = (expanded: boolean) => {
			if (!expanded) drawer.querySelector<HTMLElement>(':popover-open')?.hidePopover();
			drawer.hidden = !expanded;
			toggle.setAttribute('aria-expanded', String(expanded));
			toggle.title = expanded ? 'Collapse Star View settings' : 'Expand Star View settings';
			setIcon(toggle, expanded ? 'minus' : 'plus');
		};
		const toggle = button('plus', 'Star View settings', () => {
			const expanded = drawer.hidden;
			if (expanded) actions.settings(drawer);
			setExpanded(expanded);
		});
		toggle.setAttribute('aria-controls', drawer.id);
		setExpanded(false);
		this.root.addEventListener('keydown', (event) => {
			if (event.key !== 'Escape' || drawer.hidden) return;
			event.preventDefault();
			event.stopPropagation();
			const picker = drawer.querySelector<HTMLElement>(':popover-open');
			if (picker) {
				picker.hidePopover();
				drawer.querySelector<HTMLElement>('.star-folder-swatch')?.focus();
				return;
			}
			setExpanded(false);
			toggle.focus();
		});
	}

	setLabelMode(mode: TitleMode): void {
		const current = TITLE_BUTTONS[mode];
		const next = TITLE_BUTTONS[cycleTitleMode(mode)];
		const label = `Note titles: ${current.name}. Switch to ${next.name}`;
		this.labelButton.dataset.titleMode = mode;
		this.labelButton.setAttribute('aria-pressed', String(mode === 'viewport'));
		this.labelButton.setAttribute('aria-label', label);
		this.labelButton.title = label;
		setIcon(this.labelButton, current.icon);
	}

	dispose(): void {
		this.root.remove();
	}
}
