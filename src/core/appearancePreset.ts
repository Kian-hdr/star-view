import { DEFAULT_SETTINGS, type StarViewSettings } from '../settings';
import type { SceneAppearance } from './scene';

type Appearance = SceneAppearance & Pick<StarViewSettings, 'physics' | 'cruise' | 'cruiseSpeed' | 'orbitResumeSeconds' | 'titleBackgroundOpacity' | 'hoverTitleStyle'>;
const ranges = {
	bloom: { strength: [0, 2.5], radius: [0, 1.2], threshold: [0, 1] },
	look: { nodeSize: [0.3, 2.5], linkOpacity: [0, 0.6] },
	physics: { repel: [20, 400], linkDistance: [20, 200], linkStrength: [0.1, 2], centerPull: [0, 0.2], flatten: [0, 0.8], coreGravity: [-0.1, 0.3], spiral: [0, 0.1] },
} as const;

function object(value: unknown): Record<string, unknown> {
	if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
	throw new Error('This preset is missing a settings section.');
}

function readAppearance(value: unknown): Appearance {
	const input = object(value);
	function numbers<K extends keyof typeof ranges>(group: K): Record<keyof (typeof ranges)[K], number> {
		const values = object(input[group]);
		return Object.fromEntries(Object.entries(ranges[group]).map(([key, range]) => {
			const [min, max] = range as readonly [number, number];
			const value = values[key];
			if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
				throw new Error(`Invalid value for ${group}.${key}.`);
			}
			return [key, value];
		})) as Record<keyof (typeof ranges)[K], number>;
	}
	const { cruise, cruiseSpeed } = input;
	const orbitResumeSeconds = input.orbitResumeSeconds ?? DEFAULT_SETTINGS.orbitResumeSeconds;
	const titleBackgroundOpacity = input.titleBackgroundOpacity ?? DEFAULT_SETTINGS.titleBackgroundOpacity;
	const hoverTitleStyle = input.hoverTitleStyle ?? DEFAULT_SETTINGS.hoverTitleStyle;
	const { sizeBy } = object(input.look);
	if (
		typeof cruise !== 'boolean' || typeof cruiseSpeed !== 'number' || !(cruiseSpeed >= 0.2 && cruiseSpeed <= 3) ||
		typeof orbitResumeSeconds !== 'number' || !(orbitResumeSeconds >= 0 && orbitResumeSeconds <= 30) ||
		typeof titleBackgroundOpacity !== 'number' || !(titleBackgroundOpacity >= 0 && titleBackgroundOpacity <= 1) ||
		(hoverTitleStyle !== 'match' && hoverTitleStyle !== 'accent' && hoverTitleStyle !== 'emphasis') ||
		(sizeBy !== 'degree' && sizeBy !== 'fileSize' && sizeBy !== 'uniform')
	) throw new Error('Invalid display or camera setting.');
	return {
		bloom: numbers('bloom'), look: { ...numbers('look'), sizeBy },
		physics: numbers('physics'), cruise, cruiseSpeed, orbitResumeSeconds, titleBackgroundOpacity, hoverTitleStyle,
	};
}

export function exportAppearance(settings: Appearance): string {
	return JSON.stringify({ format: 'star-view-appearance', version: 1, appearance: readAppearance(settings) }, null, 2);
}

export function importAppearance(text: string): Appearance {
	if (text.length > 16_384) throw new Error('An appearance preset must be smaller than 16 KB.');
	const document = object(JSON.parse(text));
	if (document.format !== 'star-view-appearance' || document.version !== 1) {
		throw new Error('Choose a Star View appearance preset, version 1.');
	}
	return readAppearance(document.appearance);
}

export function applyAppearance(settings: StarViewSettings, appearance: Appearance): void {
	Object.assign(settings.bloom, appearance.bloom);
	Object.assign(settings.look, appearance.look);
	Object.assign(settings.physics, appearance.physics);
	settings.cruise = appearance.cruise;
	settings.cruiseSpeed = appearance.cruiseSpeed;
	settings.orbitResumeSeconds = appearance.orbitResumeSeconds;
	settings.titleBackgroundOpacity = appearance.titleBackgroundOpacity;
	settings.hoverTitleStyle = appearance.hoverTitleStyle;
}
