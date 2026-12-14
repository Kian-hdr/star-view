
export type TierId = 'high' | 'low' | 'mobile';

export interface QualityTier {
	id: TierId;
	pixelRatioCap: number;
	bloomAllowed: boolean;
	nodeCap: number | null;
	linkCap: number | null;
	hubLabels: number;
	hoverThrottleMs: number | null;
}

export const TIERS: Record<TierId, QualityTier> = {
	high: {
		id: 'high',
		pixelRatioCap: 2,
		bloomAllowed: true,
		nodeCap: null,
		linkCap: null,
		hubLabels: 14,
		hoverThrottleMs: 30,
	},
	low: {
		id: 'low',
		pixelRatioCap: 1,
		bloomAllowed: true,
		nodeCap: null,
		linkCap: null,
		hubLabels: 8,
		hoverThrottleMs: 80,
	},
	mobile: {
		id: 'mobile',
		pixelRatioCap: 1.5,
		bloomAllowed: false,
		nodeCap: 1500,
		linkCap: 12_000,
		hubLabels: 6,
		hoverThrottleMs: null,
	},
};
