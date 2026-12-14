import type { GraphLink } from '../types';

export function fillLinkPositions(
	output: Float32Array,
	positions: Float32Array,
	links: readonly (GraphLink | undefined)[],
): void {
	for (let i = 0; i < links.length; i++) {
		const link = links[i];
		if (!link) continue;
		const source = link.source * 3;
		const target = link.target * 3;
		const offset = i * 6;
		for (let axis = 0; axis < 3; axis++) {
			output[offset + axis] = positions[source + axis] ?? 0;
			output[offset + 3 + axis] = positions[target + axis] ?? 0;
		}
	}
}
