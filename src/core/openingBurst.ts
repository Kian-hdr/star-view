export function openingBurst(progress: number): { scale: number; linkOpacity: number } {
	const t = Math.min(Math.max(progress, 0), 1);
	return {
		scale: 0.025 + 0.975 * (1 - (1 - t) ** 3),
		linkOpacity: Math.min(Math.max((t - 0.2) / 0.65, 0), 1),
	};
}
