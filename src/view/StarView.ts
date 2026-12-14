import { ItemView, WorkspaceLeaf } from 'obsidian';
import { VIEW_TYPE_STAR } from '../constants';
import type { SettingsHost } from '../settings';
import { GraphController } from './GraphController';

export class StarView extends ItemView {
	navigation = true;
	controller: GraphController | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private host: SettingsHost,
	) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_STAR;
	}

	getDisplayText(): string {
		return 'Star View';
	}

	getIcon(): string {
		return 'sparkles';
	}

	get counts(): { nodes: number; links: number } {
		return this.controller?.counts ?? { nodes: 0, links: 0 };
	}

	async onOpen(): Promise<void> {
		this.contentEl.empty();
		this.contentEl.addClass('star-view-content', 'star-galaxy-view-content');
		this.registerEvent(this.app.workspace.on('css-change', () => this.controller?.onCssChange()));
		this.tryInit();
	}

	onResize(): void {
		if (!this.controller) {
			this.tryInit();
			return;
		}
		this.controller.resize();
	}

	private tryInit(): void {
		if (this.controller) return;
		const { clientWidth: w, clientHeight: h } = this.contentEl;
		if (w < 10 || h < 10) return;
		const controller = new GraphController(this.app, this.contentEl, this.host.settings, () => void this.host.saveSettings());
		controller.onContextLost = () => this.rebuild();
		this.controller = controller;
		this.addChild(controller.store);
		controller.start();
	}

	private rebuild(): void {
		this.disposeController();
		this.contentEl.empty();
		this.tryInit();
	}

	async onClose(): Promise<void> {
		this.disposeController();
		this.contentEl.empty();
	}

	private disposeController(): void {
		const controller = this.controller;
		if (!controller) return;
		this.controller = null;
		this.removeChild(controller.store);
		controller.dispose();
	}
}
