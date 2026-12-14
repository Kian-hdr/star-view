
export interface VisualTokens {
	id: 'deep-space' | 'daylight';
	background: number;
	bloomEnabled: boolean;
	lightMode: boolean;

	nodeLightness: number | null;
	linkInk: string | null;
	linkOpacityScale: number;
}

export const DEEP_SPACE: VisualTokens = {
	id: 'deep-space',
	background: 0x000003,
	bloomEnabled: true,
	lightMode: false,
	nodeLightness: null,
	linkInk: null,
	linkOpacityScale: 1,
};

export const DAYLIGHT: VisualTokens = {
	id: 'daylight',
	background: 0xf6f4ef,
	bloomEnabled: false,
	lightMode: true,
	nodeLightness: 0.44,
	linkInk: '#2e2a24',
	linkOpacityScale: 0.65,
};
