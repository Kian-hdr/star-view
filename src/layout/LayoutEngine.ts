import type { GraphData, LayoutParams } from '../types';

export interface LayoutEngine {

	readonly positions: Float32Array;

	readonly ticks: number;

	init(data: GraphData, positions: Float32Array, params: LayoutParams, initialAlpha?: number): void;

	step(): boolean;
	isSettled(): boolean;

	reheat(alpha?: number): void;

	updateParams(params: LayoutParams): void;
	dispose(): void;
}
