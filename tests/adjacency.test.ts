import { describe, expect, it } from 'vitest';
import type { GraphData } from '../src/types';
import { buildAdjacency, neighborhood } from '../src/data/Adjacency';

//   0 — 1 — 2 — 3
//       |
//       4
function chain(): GraphData {
	return {
		nodes: [0, 1, 2, 3, 4].map((i) => ({
			id: `${i}`,
			name: `${i}`,
			folderTop: '',
			degree: 0,
			inDegree: 0,
			outDegree: 0,
			fileSize: 0,
			unresolved: false,
			tag: false,
		})),
		links: [
			{ source: 0, target: 1 },
			{ source: 1, target: 2 },
			{ source: 2, target: 3 },
			{ source: 1, target: 4 },
		],
	};
}

describe('buildAdjacency (CSR)', () => {
	it('Stores two incidences per edge with ordered offsets', () => {
		const adj = buildAdjacency(chain());
		expect(adj.offset).toHaveLength(6); // n+1
		expect(adj.neighbor).toHaveLength(8); // 2m
		expect(adj.linkOf).toHaveLength(8);
		const deg1 = (adj.offset[2] ?? 0) - (adj.offset[1] ?? 0);
		expect(deg1).toBe(3);
	});

	it('Indexes neighbors and their links', () => {
		const adj = buildAdjacency(chain());
		const start = adj.offset[1] ?? 0;
		const end = adj.offset[2] ?? 0;
		const neigh = new Set<number>();
		for (let e = start; e < end; e++) neigh.add(adj.neighbor[e] ?? -1);
		expect(neigh).toEqual(new Set([0, 2, 4]));
	});

	it('Handles an empty graph', () => {
		const adj = buildAdjacency({ nodes: [], links: [] });
		expect(adj.offset).toHaveLength(1);
		expect(adj.neighbor).toHaveLength(0);
	});
});

describe('neighborhood (depth-limited BFS)', () => {
	it('First-degree selection excludes indirect links', () => {
		const { depthOf, linkTier1, linkTier2 } = neighborhood(buildAdjacency(chain()), 1, 1);
		expect(depthOf.get(1)).toBe(0);
		expect(depthOf.get(0)).toBe(1);
		expect(depthOf.get(2)).toBe(1);
		expect(depthOf.get(4)).toBe(1);
		expect(depthOf.has(3)).toBe(false);
		expect(linkTier1).toHaveLength(3); // 1-0, 1-2, 1-4
		expect(linkTier2).toHaveLength(0);
	});

	it('Second-degree selection includes indirect links', () => {
		const { depthOf, linkTier2 } = neighborhood(buildAdjacency(chain()), 1, 2);
		expect(depthOf.get(3)).toBe(2);
		expect(linkTier2.length).toBeGreaterThan(0);
	});

	it('Stops at three links and keeps both routes to a shared neighbor', () => {
		const graph = chain();
		graph.nodes.push({ ...graph.nodes[0]!, id: '5' });
		graph.links.push({ source: 3, target: 5 }, { source: 4, target: 3 });
		const { depthOf, linkTier3 } = neighborhood(buildAdjacency(graph), 0, 3);
		expect([...depthOf]).toEqual([[0, 0], [1, 1], [2, 2], [4, 2], [3, 3]]);
		expect(linkTier3).toEqual([2, 5]);
	});

	it('Finds indirect neighbors starting at a leaf', () => {
		const { depthOf } = neighborhood(buildAdjacency(chain()), 0, 2);
		expect(depthOf.get(0)).toBe(0);
		expect(depthOf.get(1)).toBe(1);
		expect(depthOf.get(2)).toBe(2);
		expect(depthOf.get(4)).toBe(2);
		expect(depthOf.has(3)).toBe(false);
	});
});
