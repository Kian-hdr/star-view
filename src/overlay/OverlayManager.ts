import { compactNoteFolder, notePreview } from '../core/noteCardText';
import type { App } from 'obsidian';
import { TFile, getAllTags } from 'obsidian';
import type { GraphData, GraphNode } from '../types';
import type { AggregateRenderer } from '../render/AggregateRenderer';
import { getLang, t } from '../i18n';
import { placeTitles, type TitleCandidate } from '../core/labelPlacement';
import type { TitleMode } from '../core/titleMode';
import type { HoverTitleStyle } from '../settings';
import { Matrix4 } from 'three';

export interface OverlayCallbacks {
	openNote: (id: string) => void;
	focusNode: (index: number) => void;

	getSelectionDepth: () => 1 | 2 | 3;
	onSelectionDepth: (depth: 1 | 2 | 3) => void;
}

export class OverlayManager {
	private root: HTMLElement;
	private titles = new Map<number, HTMLElement>();
	private lastTitleScan = -Infinity;
	private titleMode: TitleMode = 'connections';
	private lastCamera = new Matrix4();
	private lastProjection = new Matrix4();
	private lastScanW = 0;
	private lastScanH = 0;
	private lastRevision = -1;
	private projected = { x: 0, y: 0, behind: false, sizePx: 0 };
	private titleBudget = 85;
	private connectionDepth: ReadonlyMap<number, number> = new Map();
	private hoverEl: HTMLElement;
	private hoverIndex = -1;
	private card: HTMLElement;
	private cardIndex = -1;
	private pathExpanded = false;
	private cardPos: { x: number; y: number } | null = null;
	private data: GraphData = { nodes: [], links: [] };
	private graphRadius = 200;
	private snippetToken = 0;
	private mobileCard = false;

	constructor(
		parent: HTMLElement,
		private app: App,
		private renderer: AggregateRenderer,
		private cb: OverlayCallbacks,
	) {
		this.root = parent.createDiv({ cls: 'star-gx-overlay' });
		this.hoverEl = this.root.createDiv({ cls: 'star-gx-label star-note-title star-gx-label-hover' });
		this.hoverEl.hide();
		this.card = this.root.createDiv({ cls: 'star-gx-card' });
		this.card.hide();
	}

	setBudgets(hub: number, mobileCard: boolean): void {
		this.titleBudget = Math.round(hub * 6);
		this.mobileCard = mobileCard;
		this.setData(this.data, this.graphRadius);
	}

	setData(data: GraphData, graphRadius: number): void {
		this.data = data;
		this.graphRadius = graphRadius;
		for (const title of this.titles.values()) title.remove();
		this.titles.clear();
		this.lastTitleScan = -Infinity;
		this.setHover(-1);
		this.setSelection(-1, new Map());
	}

	setHover(index: number): void {
		if (this.hoverIndex !== index) this.lastTitleScan = -Infinity;
		this.hoverIndex = index;
		if (index < 0) {
			this.hoverEl.hide();
			return;
		}
		const node = this.data.nodes[index];
		if (!node) return;
		this.hoverEl.setText(node.name);
		this.hoverEl.show();
	}

	private refreshBottomInset(): void {
		let inset = 0;
		const navbar = activeDocument.querySelector('.mobile-navbar');
		if (navbar) {
			const nb = navbar.getBoundingClientRect();
			const ce = this.root.getBoundingClientRect();
			inset = Math.max(0, Math.round(ce.bottom - nb.top));
		}
		this.root.setCssProps({ '--gx-bottom-inset': `${inset}px` });
	}

	setSelection(index: number, depths: ReadonlyMap<number, number>): void {
		this.connectionDepth = depths;
		if (index !== this.cardIndex) {
			this.cardPos = null;
			this.pathExpanded = false;
			this.snippetToken++;
		}
		this.cardIndex = index;
		this.lastTitleScan = -Infinity;
		if (index < 0) {
			this.card.hide();
			return;
		}
		const node = this.data.nodes[index];
		if (node) {
			if (this.mobileCard) {
				this.refreshBottomInset();
				this.card.style.removeProperty('transform');
			}
			this.buildCard(node, index);
		}
	}

	private buildCard(node: GraphNode, index: number): void {
		this.card.empty();
		this.card.show();

		const head = this.card.createDiv({ cls: 'star-gx-card-head' });
		head.createDiv({ cls: 'star-gx-card-title', text: node.name });
		if (!this.mobileCard) this.bindCardDrag(head);

		const body = this.card.createDiv({ cls: 'star-gx-card-body' });
		const meta = body.createDiv({ cls: 'star-gx-card-meta' });
		const dot = meta.createSpan({ cls: 'star-gx-card-dot' });
		dot.style.background = this.renderer.nodeColorHex(index);
		if (node.tag || node.unresolved) {
			meta.createSpan({ text: node.tag ? t('card.tag') : t('card.unresolved') });
		} else {
			const path = meta.createEl('button', {
				cls: 'star-gx-card-path',
				attr: { title: node.id },
			});
			const refreshPath = () => {
				path.toggleClass('is-expanded', this.pathExpanded);
				path.setAttribute('aria-expanded', String(this.pathExpanded));
				path.setAttribute('aria-label', `${this.pathExpanded ? 'Shorten' : 'Show'} file path: ${node.id}`);
				path.setText(this.pathExpanded ? node.id : compactNoteFolder(node.id) || t('card.root'));
			};
			path.addEventListener('click', () => {
				this.pathExpanded = !this.pathExpanded;
				refreshPath();
			});
			refreshPath();
		}

		const file = node.unresolved || node.tag ? null : this.app.vault.getAbstractFileByPath(node.id);
		const tfile = file instanceof TFile ? file : null;

		if (tfile) {
			const cache = this.app.metadataCache.getFileCache(tfile);
			const tags = cache ? (getAllTags(cache) ?? []) : [];
			if (tags.length > 0) {
				const tagRow = body.createDiv({ cls: 'star-gx-card-tags' });
				for (const t of tags.slice(0, 5)) tagRow.createSpan({ cls: 'star-gx-card-tag', text: t });
			}
		}

		const stats = body.createDiv({ cls: 'star-gx-card-stats' });
		const mdate = tfile
			? ` · ${new Date(tfile.stat.mtime).toLocaleDateString(getLang(), { year: 'numeric', month: 'short', day: 'numeric' })}`
			: '';
		stats.setText(node.tag ? t('card.tagNotes', { n: node.degree }) : t('card.stats', { in: node.inDegree, out: node.outDegree }) + mdate);

		const actions = body.createDiv({ cls: 'star-gx-card-actions' });
		if (!node.unresolved && !node.tag) {
			const openBtn = actions.createEl('button', { text: t('card.open') });
			openBtn.addEventListener('click', () => this.cb.openNote(node.id));
		}
		if (tfile) {
			const token = ++this.snippetToken;
			void this.app.vault.cachedRead(tfile).then((text) => {
				if (token !== this.snippetToken) return;
				const preview = notePreview(text);
				if (!preview) return;
				const snippet = body.createDiv({ cls: 'star-gx-card-snippet', text: preview });
				body.insertBefore(snippet, actions);
			}, () => {});
		}

		const focusBtn = actions.createEl('button', { text: t('card.focus') });
		focusBtn.addEventListener('click', () => this.cb.focusNode(index));

		const depthRow = body.createDiv({ cls: 'star-gx-card-depth' });
		depthRow.createSpan({ cls: 'gx-card-depth-label', text: t('card.links') });
		const mini = depthRow.createDiv({ cls: 'star-gx-card-depth-mini' });
		const cur = this.cb.getSelectionDepth();
		const mkDepth = (depth: 1 | 2 | 3, label: string) => {
			const b = mini.createEl('button', { text: label });
			b.toggleClass('is-on', cur === depth);
			b.setAttribute('aria-pressed', String(cur === depth));
			b.addEventListener('click', () => this.cb.onSelectionDepth(depth));
		};
		mkDepth(1, t('card.d1'));
		mkDepth(2, t('card.d2'));
		mkDepth(3, t('card.d3'));
	}

	private bindCardDrag(handle: HTMLElement): void {
		handle.addEventListener('pointerdown', (e) => {
			e.preventDefault();
			handle.setPointerCapture(e.pointerId);
			const rootRect = this.root.getBoundingClientRect();
			const cardRect = this.card.getBoundingClientRect();
			const baseX = cardRect.left - rootRect.left;
			const baseY = cardRect.top - rootRect.top;
			const startX = e.clientX;
			const startY = e.clientY;
			const move = (ev: PointerEvent) => {
				this.cardPos = { x: baseX + (ev.clientX - startX), y: baseY + (ev.clientY - startY) };
				this.positionCard(this.cardPos.x, this.cardPos.y, this.root.clientWidth, this.root.clientHeight);
			};
			const up = (ev: PointerEvent) => {
				handle.releasePointerCapture(ev.pointerId);
				handle.removeEventListener('pointermove', move);
				handle.removeEventListener('pointerup', up);
			};
			handle.addEventListener('pointermove', move);
			handle.addEventListener('pointerup', up);
		});
	}

	setLabelMode(mode: TitleMode): void {
		this.titleMode = mode;
		this.lastTitleScan = -Infinity;
	}

	setTitleAppearance(opacity: number, hoverStyle: HoverTitleStyle): void {
		this.root.style.setProperty('--star-title-opacity', `${opacity * 100}%`);
		this.hoverEl.dataset.hoverStyle = hoverStyle;
	}

	private scanTitles(w: number, h: number): void {
		const candidates: TitleCandidate[] = [];
		const indices = this.titleMode === 'connections'
			? this.connectionDepth.keys()
			: this.data.nodes.keys();
		for (const index of indices) {
			const node = this.data.nodes[index];
			if (!node || node.unresolved || node.tag || index === this.hoverIndex) continue;
			const p = this.renderer.projectNode(index, w, h, this.projected);
			if (p.behind || p.x < 4 || p.x > w - 4 || p.y < 24 || p.y > h - 4) continue;
			const depth = this.connectionDepth.get(index);
			candidates.push({ index, x: p.x, y: p.y, size: p.sizePx, depth, width: Math.min(220, Math.max(30, node.name.length * 7.5 + 12)) });
		}
		const selected = placeTitles(candidates, w, h, this.titleBudget);
		const next = new Set(selected.map(({ index }) => index));
		for (const [index, label] of this.titles) {
			if (next.has(index)) continue;
			label.remove();
			this.titles.delete(index);
		}
		for (const { index, width } of selected) {
			if (this.titles.has(index)) continue;
			const title = this.root.createDiv({
				cls: 'star-gx-label star-note-title',
				text: this.data.nodes[index]?.name ?? '',
				attr: { 'data-note-index': String(index) },
			});
			title.style.maxWidth = `${width}px`;
			this.titles.set(index, title);
		}
	}

	update(w: number, h: number, now = performance.now()): void {
		if (w <= 0 || h <= 0) return;
		const camera = this.renderer.camera;
		const projectionChanged = this.lastRevision !== this.renderer.projectionRevision
			|| w !== this.lastScanW || h !== this.lastScanH
			|| !this.lastCamera.equals(camera.matrixWorldInverse)
			|| !this.lastProjection.equals(camera.projectionMatrix);
		if (this.lastTitleScan === -Infinity || (projectionChanged && now - this.lastTitleScan >= 120)) {
			this.scanTitles(w, h);
			this.lastCamera.copy(camera.matrixWorldInverse);
			this.lastProjection.copy(camera.projectionMatrix);
			this.lastScanW = w;
			this.lastScanH = h;
			this.lastRevision = this.renderer.projectionRevision;
			this.lastTitleScan = now;
		}
		for (const [index, label] of this.titles) this.positionTitle(label, index, w, h);
		if (this.hoverIndex >= 0) this.positionTitle(this.hoverEl, this.hoverIndex, w, h);
		if (this.cardIndex >= 0 && !this.mobileCard) {
			if (this.cardPos) {
				this.positionCard(this.cardPos.x, this.cardPos.y, w, h);
			} else {
				const p = this.renderer.projectNode(this.cardIndex, w, h);
				const width = this.card.offsetWidth;
				if (p.behind) {
					this.positionCard(w - width - 12, 16, w, h);
				} else {
					const x = p.x + width + 24 > w ? p.x - width - 16 : p.x + 16;
					this.positionCard(x, p.y - 40, w, h);
				}
			}
		}
	}

	private positionCard(x: number, y: number, width: number, height: number): void {
		const left = Math.min(Math.max(x, 8), Math.max(width - this.card.offsetWidth - 8, 8));
		const top = Math.min(Math.max(y, 8), Math.max(height - this.card.offsetHeight - 8, 8));
		this.card.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`;
	}

	private positionTitle(label: HTMLElement, index: number, w: number, h: number): void {
		const p = this.renderer.projectNode(index, w, h, this.projected);
		label.style.visibility = p.behind || p.x < 0 || p.x > w || p.y < 0 || p.y > h ? 'hidden' : 'visible';
		label.style.transform = `translate3d(${p.x.toFixed(1)}px, ${(p.y - 24).toFixed(1)}px, 0) translateX(-50%)`;
	}

	dispose(): void {
		this.snippetToken++;
		this.root.remove();
		this.titles.clear();
	}
}
