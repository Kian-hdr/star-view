import type { App } from 'obsidian';
import { Component, debounce } from 'obsidian';
import type { GraphData } from '../types';
import { buildGraph } from './buildGraph';
import { applyFilter, parseFilterQuery, type FilterQuery, type NoteFilter } from './noteFilter';
import { buildAdjacency } from './Adjacency';
import type { Adjacency } from './Adjacency';
import { seedPosition, seedRadius } from './seed';

export class GraphStore extends Component {
	data: GraphData = { nodes: [], links: [] };

	positions = new Float32Array(0);

	adjacency: Adjacency = { offset: new Int32Array(1), neighbor: new Int32Array(0), linkOf: new Int32Array(0) };

	private includeOrphans = true;

	private filter: NoteFilter = { hiddenFolders: new Set(), query: [] };
	private nodeCap: number | null = null;
	private linkCap: number | null = null;
	private onChanged: (() => void) | null = null;

	constructor(private app: App) {
		super();
	}

	init(
		includeOrphans: boolean,
		filter: { hiddenFolders: string[]; query: string },
		nodeCap: number | null,
		linkCap: number | null,
		onChanged: () => void,
	): void {
		this.includeOrphans = includeOrphans;
		this.nodeCap = nodeCap;
		this.linkCap = linkCap;
		this.filter = { hiddenFolders: new Set(filter.hiddenFolders), query: parseFilterQuery(filter.query) };
		this.onChanged = onChanged;
		const rebuildSoon = debounce(() => this.rebuild(true), 800, true);
		this.register(() => rebuildSoon.cancel());
		// Render from the current index; Obsidian refreshes it when ready.
		this.registerEvent(this.app.metadataCache.on('resolved', rebuildSoon));
		this.registerEvent(this.app.vault.on('rename', rebuildSoon));
		this.registerEvent(this.app.vault.on('delete', rebuildSoon));
	}

	setCaps(nodeCap: number | null, linkCap: number | null): void {
		if (nodeCap === this.nodeCap && linkCap === this.linkCap) return;
		this.nodeCap = nodeCap;
		this.linkCap = linkCap;
		this.rebuild(true);
	}

	setIncludeOrphans(v: boolean): void {
		if (v === this.includeOrphans) return;
		this.includeOrphans = v;
		this.rebuild(true);
	}

	setFilterQuery(raw: string): void {
		const next = parseFilterQuery(raw);
		if (sameQuery(next, this.filter.query)) return;
		this.filter = { hiddenFolders: this.filter.hiddenFolders, query: next };
		this.rebuild(true);
	}

	setHiddenFolders(hidden: readonly string[]): void {
		const next = new Set(hidden);
		const cur = this.filter.hiddenFolders;
		if (next.size === cur.size && [...next].every((f) => cur.has(f))) return;
		this.filter = { hiddenFolders: next, query: this.filter.query };
		this.rebuild(true);
	}

	/** Reuse the current coordinates or, on first load, the saved layout. */
	rebuild(preservePositions: boolean, savedPositions: Record<string, [number, number, number]> = {}): number {
		const files = applyFilter(this.app.vault.getMarkdownFiles(), this.filter)
			.map((file) => ({ path: file.path, basename: file.basename, size: file.stat.size }));
		const next = buildGraph(files, this.app.metadataCache.resolvedLinks, {}, {
			includeUnresolved: false,
			includeOrphans: this.includeOrphans,
			nodeCap: this.nodeCap,
			linkCap: this.linkCap,
		});

		const oldIndexById = new Map<string, number>();
		if (preservePositions) {
			this.data.nodes.forEach((n, i) => oldIndexById.set(n.id, i));
		}
		const oldPositions = this.positions;

		const radius = seedRadius(next.nodes.length);
		const positions = new Float32Array(next.nodes.length * 3);
		let restored = 0;
		next.nodes.forEach((n, i) => {
			const oi = oldIndexById.get(n.id);
			if (oi !== undefined && oi * 3 + 2 < oldPositions.length) {
				positions[i * 3] = oldPositions[oi * 3] ?? 0;
				positions[i * 3 + 1] = oldPositions[oi * 3 + 1] ?? 0;
				positions[i * 3 + 2] = oldPositions[oi * 3 + 2] ?? 0;
			} else {
				const cached = savedPositions[n.id];
				const saved = Array.isArray(cached) && cached.length === 3 && cached.every(Number.isFinite) ? cached : undefined;
				if (saved) restored++;
				const [x, y, z] = saved ?? seedPosition(n.id, radius);
				positions[i * 3] = x;
				positions[i * 3 + 1] = y;
				positions[i * 3 + 2] = z;
			}
		});

		this.data = next;
		this.positions = positions;
		this.adjacency = buildAdjacency(next);
		this.onChanged?.();
		return next.nodes.length ? restored / next.nodes.length : 0;
	}
}

function sameQuery(a: FilterQuery, b: FilterQuery): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) {
		const x = a[i];
		const y = b[i];
		if (!x || !y || x.field !== y.field || x.value !== y.value || x.negate !== y.negate) return false;
	}
	return true;
}
