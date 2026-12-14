import { parentFolder } from '../core/folderColors';
import type { GraphData, GraphLink, GraphNode } from '../types';

export interface FileRecord {
	path: string;
	basename: string;
	size?: number;
	tags?: string[];
}

export type LinkTable = Record<string, Record<string, number>>;

export interface BuildOptions {
	includeUnresolved: boolean;
	includeOrphans: boolean;

	includeTags?: boolean;

	nodeCap?: number | null;

	linkCap?: number | null;
}

export function topFolder(path: string): string {
	const idx = path.indexOf('/');
	return idx === -1 ? '' : path.slice(0, idx);
}

export function buildGraph(
	files: FileRecord[],
	resolvedLinks: LinkTable,
	unresolvedLinks: LinkTable,
	opts: BuildOptions,
): GraphData {
	const nodes: GraphNode[] = [];
	const indexById = new Map<string, number>();

	for (const f of files) {
		indexById.set(f.path, nodes.length);
		nodes.push({
			id: f.path,
			name: f.basename,
			folderTop: topFolder(f.path),
			folderPath: parentFolder(f.path),
			degree: 0,
			inDegree: 0,
			outDegree: 0,
			fileSize: f.size ?? 0,
			unresolved: false,
			tag: false,
		});
	}

	const links: GraphLink[] = [];
	const addLink = (si: number, ti: number) => {
		links.push({ source: si, target: ti });
		const s = nodes[si];
		const t = nodes[ti];
		if (s) {
			s.degree++;
			s.outDegree++;
		}
		if (t) {
			t.degree++;
			t.inDegree++;
		}
	};

	for (const src of Object.keys(resolvedLinks)) {
		const si = indexById.get(src);
		if (si === undefined) continue;
		const targets = resolvedLinks[src] ?? {};
		for (const dst of Object.keys(targets)) {
			const ti = indexById.get(dst);
			if (ti === undefined) continue;
			addLink(si, ti);
		}
	}

	if (opts.includeUnresolved) {
		for (const src of Object.keys(unresolvedLinks)) {
			const si = indexById.get(src);
			if (si === undefined) continue;
			const targets = unresolvedLinks[src] ?? {};
			for (const name of Object.keys(targets)) {
				const ghostId = `unresolved:${name}`;
				let gi = indexById.get(ghostId);
				if (gi === undefined) {
					gi = nodes.length;
					indexById.set(ghostId, gi);
					nodes.push({
						id: ghostId,
						name,
						folderTop: '__unresolved__',
						degree: 0,
						inDegree: 0,
						outDegree: 0,
						fileSize: 0,
						unresolved: true,
						tag: false,
					});
				}
				addLink(si, gi);
			}
		}
	}

	if (opts.includeTags) {
		for (const f of files) {
			const si = indexById.get(f.path);
			if (si === undefined) continue;
			for (const rawTag of new Set(f.tags ?? [])) {
				const tagId = `tag:${rawTag}`;
				let ti = indexById.get(tagId);
				if (ti === undefined) {
					ti = nodes.length;
					indexById.set(tagId, ti);
					nodes.push({
						id: tagId,
						name: rawTag,
						folderTop: '__tag__',
						degree: 0,
						inDegree: 0,
						outDegree: 0,
						fileSize: 0,
						unresolved: false,
						tag: true,
					});
				}
				addLink(si, ti);
			}
		}
	}

	let result: GraphData = { nodes, links };
	if (!opts.includeOrphans) {
		result = filterNodes(result, (n) => n.degree > 0);
	}
	const nodeCap = opts.nodeCap ?? null;
	if (nodeCap !== null && result.nodes.length > nodeCap) {
		const ranked = [...result.nodes.entries()].sort((a, b) => b[1].degree - a[1].degree || a[0] - b[0]);
		const keepIdx = new Set(ranked.slice(0, nodeCap).map(([i]) => i));
		result = filterNodes(result, (_n, i) => keepIdx.has(i));
	}
	const linkCap = opts.linkCap ?? null;
	if (linkCap !== null && result.links.length > linkCap) {
		const deg = (i: number) => result.nodes[i]?.degree ?? 0;
		result = {
			nodes: result.nodes,
			links: [...result.links.entries()]
				.sort((a, b) => Math.min(deg(b[1].source), deg(b[1].target)) - Math.min(deg(a[1].source), deg(a[1].target)) || a[0] - b[0])
				.slice(0, linkCap)
				.map(([, l]) => l),
		};
	}
	return result;
}

function filterNodes(g: GraphData, keep: (n: GraphNode, i: number) => boolean): GraphData {
	const remap = new Map<number, number>();
	const kept: GraphNode[] = [];
	g.nodes.forEach((n, i) => {
		if (keep(n, i)) {
			remap.set(i, kept.length);
			kept.push(n);
		}
	});
	const links: GraphLink[] = [];
	for (const l of g.links) {
		const s2 = remap.get(l.source);
		const t2 = remap.get(l.target);
		if (s2 !== undefined && t2 !== undefined) links.push({ source: s2, target: t2 });
	}
	return { nodes: kept, links };
}
