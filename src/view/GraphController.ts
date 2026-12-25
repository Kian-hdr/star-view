import type { GraphNode } from '../types';
import { cycleTitleMode } from '../core/titleMode';
import { renderGraphSettings } from '../settings/GraphOptions';
import { folderHierarchyColorFn } from '../core/folderColors';
import { applySceneAppearance, createScene } from '../core/scene';
import type { App } from 'obsidian';
import { Notice, Platform, debounce } from 'obsidian';
import { Color, Vector3 } from 'three';
import type { StarViewSettings } from '../settings';
import { toLayoutParams } from '../settings';
import { readGraphColorGroups } from '../settings/graphJsonImport';
import { GraphStore } from '../data/GraphStore';
import { neighborhood } from '../data/Adjacency';
import { folderStats } from '../data/noteFilter';
import { seedRadius } from '../data/seed';
import type { LayoutEngine } from '../layout/LayoutEngine';
import { MainThreadForceLayout } from '../layout/MainThreadForceLayout';
import { WorkerForceLayout } from '../layout/WorkerForceLayout';
import { AggregateRenderer } from '../render/AggregateRenderer';
import { makeNodeColorFn, fallbackColorFn, assignFolderHues, folderCoveredByGroups, type NodeColorFn } from '../render/palette';
import { DAYLIGHT, DEEP_SPACE } from '../render/presets';
import { CameraDirector } from '../interactions/CameraDirector';
import { ControlPanel } from '../overlay/ControlPanel';
import { OverlayManager } from '../overlay/OverlayManager';
import { NodeSearchModal } from './SearchModal';
import { t } from '../i18n';
import type { QualityTier } from '../quality/tiers';
import { TIERS } from '../quality/tiers';

const WARM_CACHE_MIN_COVERAGE = 0.8;
const SELECT_DIM = { self: 1, d1: 1, d2: 0.45, d3: 0.27, rest: 0.12 };

export class GraphController {
	readonly store: GraphStore;
	private layout: LayoutEngine = new WorkerForceLayout();
	private renderer: AggregateRenderer | null = null;
	private director: CameraDirector | null = null;
	private overlay: OverlayManager | null = null;
	private panel: ControlPanel | null = null;

	private rafId = 0;
	private lastNow = 0;
	private paused = false;
	private visible = true;
	private selected = -1;
	private graphRadius = 200;
	private wasSettled = false;
	private needsPositionCache = true;
	private openingPending = false;
	private loadingOriginalColors = false;

	private hudFrames: number[] = [];
	private intersection: IntersectionObserver | null = null;
	private boundWin: Window | null = null;
	private onVisChange: (() => void) | null = null;
	private disposeFns: (() => void)[] = [];
	private saveSoon: () => void;

	private saveNow: () => void;

	private filterSoon: (q: string) => void;

	private colorFn: NodeColorFn = fallbackColorFn;
	private tier: QualityTier = TIERS.high;
	private autoLow = false;
	private lowFpsChecks = 0;
	private highFpsChecks = 0;
	private lastWatchdogAt = 0;

	onContextLost: (() => void) | null = null;

	constructor(
		private app: App,
		private contentEl: HTMLElement,
		private settings: StarViewSettings,
		saveSettings: () => void,
	) {
		this.store = new GraphStore(app);
		this.saveNow = saveSettings;
		this.saveSoon = debounce(saveSettings, 800, true);
		this.filterSoon = debounce((q: string) => this.store.setFilterQuery(q), 300, false);
	}

	get counts(): { nodes: number; links: number } {
		return { nodes: this.store.data.nodes.length, links: this.store.data.links.length };
	}

	start(): void {
		this.tier = this.pickTier();
		this.store.init(this.settings.showOrphans, {
			hiddenFolders: this.settings.hiddenFolders,
			query: this.settings.filterQuery,
		}, this.tier.nodeCap, this.tier.linkCap, () => this.onDataChanged());
		const coverage = this.store.rebuild(false, this.settings.positionCache);
		const warm = coverage >= WARM_CACHE_MIN_COVERAGE;
		this.needsPositionCache = !warm;

		const container = this.contentEl.createDiv({ cls: 'star-galaxy-view-canvas' });
		this.graphRadius = seedRadius(this.store.data.nodes.length) * 1.6;
		const renderer = createScene(container, this.store.data);
		this.renderer = renderer;
		this.applyColorFn();
		renderer.setData(this.store.data, this.store.positions);
		this.initLayout(warm ? 0.06 : 1);

		this.director = new CameraDirector(renderer.camera, renderer.renderer.domElement, {
			onFlyToSelected: () => this.flyToSelected(),
			onResetView: () => this.recenter(),
		});
		this.director.setFramingElev(50);

		this.overlay = new OverlayManager(this.contentEl, this.app, renderer, {
			openNote: (id) => void this.app.workspace.openLinkText(id, '', true),
			focusNode: (i) => this.selectNode(i, true),
			getSelectionDepth: () => this.settings.selectionDepth,
			onSelectionDepth: (depth) => {
				this.settings.selectionDepth = depth;
				this.saveSoon();
				if (this.selected >= 0) this.selectNode(this.selected, false);
			},
		});
		this.overlay.setData(this.store.data, this.graphRadius);
		this.overlay.setLabelMode(this.settings.titleMode);

		this.applySettings();
		this.applyPreset();
		this.applyTier();
		this.buildPanel();
		this.bindPicking(renderer.renderer.domElement);
		this.bindContextLost(renderer.renderer.domElement);
		this.bindVisibility();
		this.resize();

		this.loadOriginalColorsIfNeeded();

		const prefersReducedMotion = this.contentEl.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches;
		this.openingPending = !prefersReducedMotion;
		const framing = this.computeFraming();
		this.director.setInitialFraming(framing.center, framing.radius);
		this.revealGraphWhenReady(false);

		this.lastNow = performance.now();
		const loop = (now: number) => {
			const deltaS = Math.min((now - this.lastNow) / 1000, 0.1);
			this.lastNow = now;
			if (!this.paused) {
				if (this.layout.step()) this.renderer?.updatePositions();
				this.checkSettled();
				if (!renderer.revealing) {
					try {
						this.director?.update(now, deltaS);
					} catch {
						this.director?.cancelMotion();
						new Notice('The camera was reset after a navigation error.');
					}
				}
				this.renderer?.render(deltaS);
				const { clientWidth: w, clientHeight: h } = this.contentEl;
				if (!renderer.revealing) this.overlay?.update(w, h, now);
			}
			this.updateHud(now);
			this.watchdog(now);
			this.rafId = (this.boundWin ?? window).requestAnimationFrame(loop);
		};
		this.rafId = window.requestAnimationFrame(loop);
	}

	private bindContextLost(canvas: HTMLElement): void {
		const onLost = (e: Event) => {
			e.preventDefault();
			const mask = this.contentEl.createDiv({ cls: 'star-gx-mask' });
			const btn = mask.createEl('button', { cls: 'star-gx-mask-btn', text: 'Restart rendering' });
			btn.addEventListener('click', () => this.onContextLost?.());
		};
		canvas.addEventListener('webglcontextlost', onLost);
		this.disposeFns.push(() => canvas.removeEventListener('webglcontextlost', onLost));
	}

	resize(): void {
		if (this.contentEl.ownerDocument.defaultView !== this.boundWin) this.rebindVisibility();
		const { clientWidth: w, clientHeight: h } = this.contentEl;
		this.renderer?.resize(w, h);
	}

	private checkSettled(): void {
		const settled = this.layout.isSettled();
		if (settled && !this.wasSettled && this.needsPositionCache) {
			const cache: Record<string, [number, number, number]> = {};
			const pos = this.store.positions;
			this.store.data.nodes.forEach((n, i) => {
				cache[n.id] = [
					Math.round((pos[i * 3] ?? 0) * 10) / 10,
					Math.round((pos[i * 3 + 1] ?? 0) * 10) / 10,
					Math.round((pos[i * 3 + 2] ?? 0) * 10) / 10,
				];
			});
			this.settings.positionCache = cache;
			this.needsPositionCache = false;
			this.saveSoon();
		}
		this.wasSettled = settled;
	}


	private applyColorFn(): void {
		const groups = this.settings.colorGroups;
		if (this.settings.folderColorMode === 'original') {
			assignFolderHues(
				folderStats(this.app.vault.getMarkdownFiles()).map(({ folder }) => folder),
				(folder) => folderCoveredByGroups(folder, groups),
			);
		}
		const original = groups.length > 0 ? makeNodeColorFn(groups) : fallbackColorFn;
		this.colorFn = this.settings.folderColorMode === 'original'
			? original
			: folderHierarchyColorFn(original, this.settings.folderColors);
		this.renderer?.setColorFn(this.colorFn);
	}

	folderHex(folder: string): string {
		if (folder === '') return '#9aa4b2';
		const probe: GraphNode = {
			id: `${folder}/`,
			name: folder,
			folderTop: folder.split('/')[0] ?? '',
			folderPath: folder,
			degree: 0,
			inDegree: 0,
			outDegree: 0,
			fileSize: 0,
			unresolved: false,
			tag: false,
		};
		return `#${this.colorFn(probe).getHexString()}`;
	}

	private onDataChanged(): void {
		if (!this.renderer) return;
		this.clearSelection();
		this.applyColorFn();
		this.renderer.setData(this.store.data, this.store.positions);
		this.overlay?.setData(this.store.data, this.graphRadius);
		this.revealGraphWhenReady();
		this.needsPositionCache = true;
		this.initLayout(0.3);
		this.wasSettled = false;
	}

	private revealGraphWhenReady(refit = true): void {
		if (!this.openingPending || !this.renderer || !this.director || this.counts.nodes === 0) return;
		this.openingPending = false;
		if (refit) {
			const framing = this.computeFraming();
			this.director.setInitialFraming(framing.center, framing.radius);
		}
		this.renderer.playReveal();
	}

	private initLayout(initialAlpha: number): void {
		const params = toLayoutParams(this.settings.physics);
		try {
			this.layout.init(this.store.data, this.store.positions, params, initialAlpha);
		} catch {
			if (this.layout instanceof MainThreadForceLayout) throw new Error('layout init failed');
			this.layout.dispose();
			this.layout = new MainThreadForceLayout();
			this.layout.init(this.store.data, this.store.positions, params, initialAlpha);
			new Notice(t('notice.workerFallback'));
		}
	}


	private pickTier(): QualityTier {
		if (Platform.isMobile) return TIERS.mobile;
		const o = this.settings.qualityOverride;
		if (o === 'high' || o === 'low' || o === 'mobile') return TIERS[o];
		return this.autoLow ? TIERS.low : TIERS.high;
	}

	applyTier(): void {
		const prev = this.tier.id;
		this.tier = this.pickTier();
		this.renderer?.applyTier(this.tier, this.settings.bloom.strength);
		this.overlay?.setBudgets(this.tier.hubLabels, this.tier.id === 'mobile');
		this.contentEl.toggleClass('star-gx-mobile', this.tier.id === 'mobile');
		const total = this.tier.nodeCap !== null ? this.app.vault.getMarkdownFiles().length : 0;
		this.store.setCaps(this.tier.nodeCap, this.tier.linkCap);
		if (this.tier.nodeCap !== null && total > this.tier.nodeCap && prev !== this.tier.id) {
			new Notice(t('notice.mobileCap', { n: this.tier.nodeCap, total }));
		}
	}

	private watchdog(now: number): void {
		if (Platform.isMobile) return;
		if (this.settings.qualityOverride !== 'auto' || !this.layout.isSettled() || this.paused) return;
		if (now - this.lastWatchdogAt < 5000) return;
		this.lastWatchdogAt = now;
		const fps = this.hudFrames.length;
		if (fps <= 0) return;
		if (!this.autoLow) {
			if (fps < 30) {
				this.lowFpsChecks++;
				this.highFpsChecks = 0;
				if (this.lowFpsChecks >= 3) {
					this.autoLow = true;
					this.lowFpsChecks = 0;
					this.applyTier();
					new Notice(t('notice.watchdog'));
				}
			} else {
				this.lowFpsChecks = 0;
			}
		} else {
			if (fps > 55) {
				this.highFpsChecks++;
				this.lowFpsChecks = 0;
				if (this.highFpsChecks >= 4) {
					this.autoLow = false;
					this.highFpsChecks = 0;
					this.applyTier();
				}
			} else {
				this.highFpsChecks = 0;
			}
		}
	}

	private applySettings(): void {
		const s = this.settings;
		if (this.renderer) applySceneAppearance(this.renderer, s);
		this.overlay?.setTitleAppearance(s.titleBackgroundOpacity, s.hoverTitleStyle);
		if (this.director) {
			this.director.cruiseEnabled = s.cruise;
			this.director.cruiseSpeed = s.cruiseSpeed;
			this.director.cruiseResumeDelayMs = s.orbitResumeSeconds * 1000;
		}
	}

	recenter(): void {
		this.clearSelection();
		const f = this.computeFraming();
		this.director?.resetView(f.center, f.radius, () => this.director?.beginFocusOrbit(null));
	}

	private computeFraming(): { center: Vector3; radius: number } {
		const r = this.renderer;
		const n = this.store.data.nodes.length;
		if (!r || n === 0) return { center: new Vector3(), radius: this.graphRadius };
		const tmp = new Vector3();
		const center = new Vector3();
		for (let i = 0; i < n; i++) center.add(r.nodePosition(i, tmp));
		center.divideScalar(n);
		const dists = new Float64Array(n);
		for (let i = 0; i < n; i++) dists[i] = r.nodePosition(i, tmp).distanceTo(center);
		dists.sort();
		const idx = Math.min(n - 1, Math.floor(n * 0.95));
		return { center, radius: Math.max(dists[idx] ?? this.graphRadius, this.graphRadius * 0.3) };
	}

	applyPreset(): void {
		if (!this.renderer) return;
		const isDark = this.contentEl.ownerDocument.body.hasClass('theme-dark');
		const tokens = isDark ? DEEP_SPACE : DAYLIGHT;
		const css = this.contentEl.ownerDocument.defaultView
			?.getComputedStyle(this.contentEl).getPropertyValue('--background-primary').trim() ?? '';
		const background = /^(?:#|rgba?\(|hsla?\()/i.test(css)
			? new Color(css).getHex()
			: tokens.background;
		this.renderer.applyTokens({ ...tokens, background }, this.settings.bloom.strength);
		this.contentEl.toggleClass('star-gx-daylight', tokens.id === 'daylight');
	}

	onCssChange(): void {
		this.applyPreset();
	}

	private loadOriginalColorsIfNeeded(): void {
		if (this.settings.folderColorMode !== 'original' || this.settings.colorGroups.length || this.loadingOriginalColors) return;
		this.loadingOriginalColors = true;
		void readGraphColorGroups(this.app).then((groups) => {
			if (!groups?.length || !this.renderer) return;
			this.settings.colorGroups = groups;
			this.applyColorFn();
			this.renderer.recolor();
			this.saveSoon();
		});
	}

	openSearch(): void {
		new NodeSearchModal(this.app, this.store.data.nodes, (i) => this.selectNode(i, true)).open();
	}

	selectNode(index: number, fly: boolean): void {
		const renderer = this.renderer;
		const director = this.director;
		if (!renderer || !director) return;
		this.selected = index;
		const { depthOf, linkTier1, linkTier2, linkTier3 } = neighborhood(this.store.adjacency, index, this.settings.selectionDepth);
		const ring1: number[] = [];
		for (const [i, dd] of depthOf) if (dd === 1) ring1.push(i);
		renderer.setFocus((i) => {
			const dd = depthOf.get(i);
			return dd === undefined ? SELECT_DIM.rest : dd === 0 ? SELECT_DIM.self : dd === 1 ? SELECT_DIM.d1 : dd === 2 ? SELECT_DIM.d2 : SELECT_DIM.d3;
		});
		renderer.setSelectedLinks(linkTier1, linkTier2, linkTier3);
		this.overlay?.setSelection(index, depthOf);
		if (fly) {
			const pos = renderer.nodePosition(index, new Vector3());
			const density = new Vector3();
			let count = 0;
			const tmp = new Vector3();
			for (const ni of ring1) {
				density.add(renderer.nodePosition(ni, tmp));
				count++;
			}
			const densityDir = count > 0 ? density.divideScalar(count).sub(pos) : null;
			director.flyTo(pos, renderer.nodeRadius(index), () => director.beginFocusOrbit(densityDir));
		}
	}

	cycleSelectionDepth(): void {
		this.settings.selectionDepth = this.settings.selectionDepth === 1 ? 2 : this.settings.selectionDepth === 2 ? 3 : 1;
		this.saveSoon();
		if (this.selected >= 0) this.selectNode(this.selected, false);
	}

	clearSelection(): void {
		this.selected = -1;
		this.renderer?.setFocus(null);
		this.renderer?.setSelectedLinks([], [], []);
		this.overlay?.setSelection(-1, new Map());
	}

	private flyToSelected(): void {
		if (this.selected < 0 || !this.renderer || !this.director) return;
		const pos = this.renderer.nodePosition(this.selected, new Vector3());
		this.director.flyTo(pos, this.renderer.nodeRadius(this.selected));
	}

	private bindPicking(dom: HTMLElement): void {
		let downX = 0;
		let downY = 0;
		const onDown = (e: PointerEvent) => {
			downX = e.clientX;
			downY = e.clientY;
		};
		const onUp = (e: PointerEvent) => {
			if (this.renderer?.revealing) return;
			if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
			if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
			const rect = dom.getBoundingClientRect();
			const i = this.renderer?.pickNearest(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, 14) ?? -1;
			if (i >= 0) this.selectNode(i, true);
			else this.clearSelection();
		};
		let hoverPending = false;
		const onMove = (e: PointerEvent) => {
			if (this.renderer?.revealing) return;
			const throttle = this.tier.hoverThrottleMs;
			if (throttle === null || hoverPending) return;
			hoverPending = true;
			window.setTimeout(() => {
				hoverPending = false;
				const renderer = this.renderer;
				if (!renderer) return;
				const rect = dom.getBoundingClientRect();
				const i = renderer.pickNearest(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, 10);
				this.overlay?.setHover(i);
				dom.style.cursor = i >= 0 ? 'pointer' : 'default';
			}, throttle);
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				this.clearSelection();
				e.preventDefault();
			}
		};
		const onDblClick = (e: MouseEvent) => {
			if (e.button !== 0 || this.selected < 0) return;
			const node = this.store.data.nodes[this.selected];
			if (node && !node.unresolved && !node.tag) void this.app.workspace.openLinkText(node.id, '', true);
		};
		dom.addEventListener('pointerdown', onDown);
		dom.addEventListener('pointerup', onUp);
		dom.addEventListener('pointermove', onMove);
		dom.addEventListener('keydown', onKey);
		dom.addEventListener('dblclick', onDblClick);
		this.disposeFns.push(() => {
			dom.removeEventListener('pointerdown', onDown);
			dom.removeEventListener('pointerup', onUp);
			dom.removeEventListener('pointermove', onMove);
			dom.removeEventListener('keydown', onKey);
			dom.removeEventListener('dblclick', onDblClick);
		});
	}

	private bindVisibility(): void {
		this.rebindVisibility();
	}

	private rebindVisibility(): void {
		const doc = this.contentEl.ownerDocument;
		const win = doc.defaultView ?? window;
		this.intersection?.disconnect();
		if (this.onVisChange && this.boundWin) this.boundWin.document.removeEventListener('visibilitychange', this.onVisChange);
		this.boundWin = win;
		const onVis = () => {
			this.paused = doc.hidden || !this.visible;
		};
		this.onVisChange = onVis;
		doc.addEventListener('visibilitychange', onVis);
		this.intersection = new win.IntersectionObserver((entries) => {
			this.visible = entries[0]?.isIntersecting ?? true;
			onVis();
		});
		this.intersection.observe(this.contentEl);
		onVis();
	}

	private buildPanel(): void {
		this.panel = new ControlPanel(this.contentEl, this.settings.titleMode, {
			search: () => this.openSearch(),
			cycleLabels: () => {
				this.settings.titleMode = cycleTitleMode(this.settings.titleMode);
				this.refreshTitleMode();
				this.saveNow();
			},
			recenter: () => this.recenter(),
			settings: (container) => renderGraphSettings(container, this.app, this.settings, {
				appearance: (layoutChanged) => {
					this.refreshAppearance(layoutChanged);
					this.saveSoon();
				},
				colors: () => {
					this.refreshColors();
					this.saveNow();
				},
				titles: () => {
					this.refreshTitleMode();
					this.saveNow();
				},
				graph: () => {
					this.refreshGraphSettings();
					this.saveSoon();
				},
				folderColor: (folder) => this.folderHex(folder),
			}),
		});
	}

	refreshTitleMode(): void {
		this.overlay?.setLabelMode(this.settings.titleMode);
		this.panel?.setLabelMode(this.settings.titleMode);
	}

	refreshColors(): void {
		this.loadOriginalColorsIfNeeded();
		this.applyColorFn();
		this.renderer?.recolor();
	}

	refreshAppearance(layoutChanged = false): void {
		this.applySettings();
		if (layoutChanged) {
			this.needsPositionCache = true;
			this.layout.updateParams(toLayoutParams(this.settings.physics));
			this.wasSettled = false;
		}
	}

	refreshGraphSettings(): void {
		this.store.setIncludeOrphans(this.settings.showOrphans);
		this.store.setHiddenFolders(this.settings.hiddenFolders);
		this.filterSoon(this.settings.filterQuery);
	}

	private updateHud(now: number): void {
		this.hudFrames.push(now);
		while (this.hudFrames.length > 0 && now - (this.hudFrames[0] ?? 0) > 1000) this.hudFrames.shift();
		if (now % 500 > 250) return;
		const c = this.counts;
		const stats = this.panel?.statsEl;
		const label = t('hud.notes', { n: c.nodes });
		if (stats && stats.textContent !== label) stats.setText(label);
	}

	dispose(): void {
		(this.boundWin ?? window).cancelAnimationFrame(this.rafId);
		this.intersection?.disconnect();
		this.intersection = null;
		if (this.onVisChange && this.boundWin) this.boundWin.document.removeEventListener('visibilitychange', this.onVisChange);
		this.onVisChange = null;
		this.boundWin = null;
		for (const fn of this.disposeFns) fn();
		this.disposeFns = [];
		this.overlay?.dispose();
		this.overlay = null;
		this.director?.dispose();
		this.director = null;
		this.layout.dispose();
		this.renderer?.dispose();
		this.renderer = null;
		this.panel?.dispose();
		this.panel = null;
	}
}
