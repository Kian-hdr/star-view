// Browser-compatible graph input and scene controls. Note actions and persistence belong to the host.
import type { GraphData } from '../types';
import type { StarViewSettings } from '../settings';
import { toLayoutParams } from '../settings';
import { AggregateRenderer } from '../render/AggregateRenderer';
import { seedRadius } from '../data/seed';
export { MainThreadForceLayout } from '../layout/MainThreadForceLayout';
export { toLayoutParams };
export type { GraphData, GraphNode, GraphLink, LayoutParams } from '../types';
export type { LayoutEngine } from '../layout/LayoutEngine';

export type SceneAppearance = Pick<StarViewSettings, 'bloom' | 'look'>;

export function createScene(container: HTMLElement, graph: GraphData): AggregateRenderer {
	return new AggregateRenderer(container, seedRadius(graph.nodes.length) * 1.6);
}

export function applySceneAppearance(scene: AggregateRenderer, appearance: SceneAppearance): void {
	scene.setBloomParams(appearance.bloom);
	scene.setNodeScale(appearance.look.nodeSize);
	scene.setLinkOpacity(appearance.look.linkOpacity);
	scene.setSizeMode(appearance.look.sizeBy);
}
