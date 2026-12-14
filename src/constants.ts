export const VIEW_TYPE_STAR = 'star-view';

export const NODE_BASE_RADIUS = 2.2;
export const NODE_MAX_RADIUS = NODE_BASE_RADIUS * 6;

export const BLOOM_DEFAULTS = { strength: 0.6, radius: 0.4, threshold: 0.18 };

export const CRUISE = {
	angularSpeed: 0.022, // rad/s
	elevationDeg: 8,
	elevationPeriodS: 90,
	radiusBreath: 0.04,
	radiusPeriodS: 60,
	resumeDelayMs: 4_000,
	rampUpMs: 2_000,
};
export const FLY_TO = {
	distancePerRadius: 12,
	minDistance: 40,
	maxDistance: 140,
	azimuthOffsetRad: (15 * Math.PI) / 180,
	minMs: 800,
	maxMs: 1800,
	msPerWorldUnit: 0.45,
};
