import { Color } from 'three';
import { hash32 } from '../data/seed';
import type { GraphNode } from '../types';
import type { ColorGroup } from '../settings/graphJsonImport';

export type NodeColorFn = (node: GraphNode) => Color;

export function makeNodeColorFn(groups: ColorGroup[]): NodeColorFn {
	const parsed = groups.map((g) => ({
		prefix: g.query.startsWith('path:') ? g.query.slice(5).trim() : null,
		raw: g.query,
		color: new Color(g.color),
	}));
	return (node) => {
		if (node.tag) return TAG;
		if (node.unresolved) return UNRESOLVED;
		for (const g of parsed) {
			if (g.prefix !== null ? node.id.startsWith(g.prefix) : node.id.includes(g.raw)) return g.color;
		}
		return folderColor(node.folderTop, false);
	};
}

export const fallbackColorFn: NodeColorFn = (node) =>
	node.tag ? TAG : folderColor(node.folderTop, node.unresolved);

const HUES = [0, 40, 80, 120, 160, 200, 240, 280, 320];

const NEUTRAL = new Color('#9aa4b2');
const UNRESOLVED = new Color('#7a8499');
const TAG = new Color('#d8a94b');

const cache = new Map<string, Color>();

export function assignFolderHues(foldersByCount: readonly string[], covered: (folder: string) => boolean): void {
	cache.clear();
	let i = 0;
	for (const f of foldersByCount) {
		if (f === '' || covered(f)) continue;
		const hue = HUES[i % HUES.length] ?? 0;
		cache.set(f, new Color().setHSL(hue / 360, 0.6, 0.6));
		i++;
	}
}

export function folderCoveredByGroups(folder: string, groups: readonly ColorGroup[]): boolean {
	return groups.some((g) => {
		const q = g.query.startsWith('path:') ? g.query.slice(5).trim() : null;
		if (q === null) return folder.includes(g.query);
		return `${folder}/`.startsWith(q) || folder === q.replace(/\/$/, '');
	});
}

export function folderColor(folderTop: string, unresolved: boolean): Color {
	if (unresolved) return UNRESOLVED;
	if (folderTop === '') return NEUTRAL;
	let c = cache.get(folderTop);
	if (!c) {
		const hue = HUES[hash32(folderTop) % HUES.length] ?? 0;
		c = new Color().setHSL(hue / 360, 0.6, 0.6);
		cache.set(folderTop, c);
	}
	return c;
}

export function linkColor(a: Color, b: Color): Color {
	const c = a.clone().lerp(b, 0.5);
	const hsl = { h: 0, s: 0, l: 0 };
	c.getHSL(hsl);
	c.setHSL(hsl.h, hsl.s * 0.4, Math.min(hsl.l, 0.35));
	return c;
}
