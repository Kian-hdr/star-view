import type { GraphData } from '../types';

export interface Adjacency {

	offset: Int32Array;

	neighbor: Int32Array;

	linkOf: Int32Array;
}

export function buildAdjacency(data: GraphData): Adjacency {
	const n = data.nodes.length;
	const m = data.links.length;
	const offset = new Int32Array(n + 1);
	for (const l of data.links) {
		offset[l.source + 1] = (offset[l.source + 1] ?? 0) + 1;
		offset[l.target + 1] = (offset[l.target + 1] ?? 0) + 1;
	}
	for (let i = 0; i < n; i++) offset[i + 1] = (offset[i + 1] ?? 0) + (offset[i] ?? 0);
	const neighbor = new Int32Array(2 * m);
	const linkOf = new Int32Array(2 * m);
	const cursor = new Int32Array(n);
	for (let i = 0; i < n; i++) cursor[i] = offset[i] ?? 0;
	for (let li = 0; li < m; li++) {
		const l = data.links[li];
		if (!l) continue;
		const s = l.source;
		const t = l.target;
		const cs = cursor[s] ?? 0;
		neighbor[cs] = t;
		linkOf[cs] = li;
		cursor[s] = cs + 1;
		const ct = cursor[t] ?? 0;
		neighbor[ct] = s;
		linkOf[ct] = li;
		cursor[t] = ct + 1;
	}
	return { offset, neighbor, linkOf };
}

export interface Neighborhood {

	depthOf: Map<number, number>;

	linkTier1: number[];

	linkTier2: number[];
	linkTier3: number[];
}

export function neighborhood(adj: Adjacency, seed: number, maxDepth: 1 | 2 | 3): Neighborhood {
	const depthOf = new Map<number, number>([[seed, 0]]);
	const linkTier1: number[] = [];
	const linkTier2: number[] = [];
	const linkTier3: number[] = [];
	let frontier: number[] = [seed];
	for (let d = 1; d <= maxDepth; d++) {
		const next: number[] = [];
		for (const u of frontier) {
			const start = adj.offset[u] ?? 0;
			const end = adj.offset[u + 1] ?? 0;
			for (let e = start; e < end; e++) {
				const v = adj.neighbor[e] ?? 0;
				const li = adj.linkOf[e] ?? 0;
				const dv = depthOf.get(v);
				if (d === 1) linkTier1.push(li);
				else if (dv === undefined || dv === d) {
					if (d === 2) linkTier2.push(li);
					else linkTier3.push(li);
				}
				if (dv === undefined) {
					depthOf.set(v, d);
					if (d < maxDepth) next.push(v);
				}
			}
		}
		frontier = next;
	}
	return { depthOf, linkTier1, linkTier2, linkTier3 };
}
