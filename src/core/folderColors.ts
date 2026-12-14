import { Color } from 'three';
import { hash32 } from '../data/seed';
import type { NodeColorFn } from '../render/palette';

export function parentFolder(path: string): string {
	return path.slice(0, Math.max(0, path.lastIndexOf('/')));
}

export function normalizeFolderPath(path: string): string {
	return path.trim().split('/').filter(Boolean).join('/');
}

export function folderHierarchyColorFn(
	legacy: NodeColorFn,
	overrides: Readonly<Record<string, string>>,
): NodeColorFn {
	const generated = new Map<string, Color>();
	return (node) => {
		if (node.tag || node.unresolved) return legacy(node);
		const folder = node.folderPath ?? parentFolder(node.id);
		for (let path = folder; path; path = parentFolder(path)) {
			if (Object.prototype.hasOwnProperty.call(overrides, path)) return new Color(overrides[path]);
		}
		const group = folder.split('/').slice(0, 2).join('/');
		if (!group) return legacy(node);
		const cached = generated.get(group);
		if (cached) return cached;
		let hash = hash32(group);
		hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
		hash = Math.imul(hash ^ (hash >>> 15), 0x846ca68b);
		const value = (hash ^ (hash >>> 16)) >>> 0;
		const color = new Color().setHSL(value / 2 ** 32, 0.43 + (value % 7) / 100, 0.49 + (value % 11) / 100);
		generated.set(group, color);
		return color;
	};
}
