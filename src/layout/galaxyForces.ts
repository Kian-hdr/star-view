import type { Force, SimNode } from 'd3-force-3d';

const CORE_R = 200;
const SPIRAL_R = 160;

export function forceRadialCore(strength: number, degrees: ArrayLike<number>): Force<SimNode> {
	let nodes: SimNode[] = [];
	let meanDeg = 1;
	const force: Force<SimNode> = (alpha: number) => {
		if (strength === 0) return;
		for (const n of nodes) {
			const x = n.x ?? 0;
			const z = n.z ?? 0;
			const r = Math.hypot(x, z);
			if (r < 1e-4) continue;
			const degW = Math.min(Math.max((degrees[n.index ?? 0] || 1) / meanDeg, 0.3), 3);
			const pull = (strength * degW * alpha * r) / CORE_R;
			n.vx = (n.vx ?? 0) - (x / r) * pull;
			n.vz = (n.vz ?? 0) - (z / r) * pull;
		}
	};
	force.initialize = (ns: SimNode[]) => {
		nodes = ns;
		let sum = 0;
		for (const n of ns) sum += degrees[n.index ?? 0] || 1;
		meanDeg = ns.length ? sum / ns.length : 1;
	};
	return force;
}

export function forceSpiral(strength: number): Force<SimNode> {
	let nodes: SimNode[] = [];
	const force: Force<SimNode> = (alpha: number) => {
		if (strength === 0) return;
		for (const n of nodes) {
			const x = n.x ?? 0;
			const z = n.z ?? 0;
			const r = Math.hypot(x, z);
			if (r < 1e-3) continue;
			const swirl = 1 / (1 + r / SPIRAL_R);
			const k = strength * alpha * swirl;
			n.vx = (n.vx ?? 0) + (-z / r) * k * r;
			n.vz = (n.vz ?? 0) + (x / r) * k * r;
		}
	};
	force.initialize = (ns: SimNode[]) => {
		nodes = ns;
	};
	return force;
}
