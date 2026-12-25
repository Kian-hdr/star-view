import { CRUISE } from './constants';
import { normalizeFolderPath } from './core/folderColors';
import type { TitleMode } from './core/titleMode';
import type { LangPref } from './i18n';
import type { ColorGroup } from './settings/graphJsonImport';
import type { LayoutParams } from './types';

export interface BloomSettings {
	strength: number;
	radius: number;
	threshold: number;
}

export interface PhysicsSettings {
	repel: number;
	linkDistance: number;
	linkStrength: number;
	centerPull: number;
	flatten: number;
	coreGravity: number;
	spiral: number;
}

export type SizeBy = 'degree' | 'fileSize' | 'uniform';
export type HoverTitleStyle = 'match' | 'accent' | 'emphasis';

export interface LookSettings {
	nodeSize: number;
	linkOpacity: number;
	sizeBy: SizeBy;
}

export interface StarViewSettings {
	bloom: BloomSettings;
	physics: PhysicsSettings;
	look: LookSettings;
	cruise: boolean;
	cruiseSpeed: number;
	orbitResumeSeconds: number;
	showOrphans: boolean;
	hiddenFolders: string[];
	filterQuery: string;
	folderColorMode: 'subfolders' | 'original';
	folderColors: Record<string, string>;
	qualityOverride: 'auto' | 'high' | 'low' | 'mobile';
	language: LangPref;
	titleMode: TitleMode;
	titleBackgroundOpacity: number;
	hoverTitleStyle: HoverTitleStyle;
	selectionDepth: 1 | 2 | 3;
	colorGroups: ColorGroup[];
	positionCache: Record<string, [number, number, number]>;
}

export const DEFAULT_SETTINGS: StarViewSettings = {
	bloom: { strength: 0.25, radius: 0.3, threshold: 0.3 },
	physics: { repel: 230, linkDistance: 80, linkStrength: 1, centerPull: 0.04, flatten: 0, coreGravity: 0, spiral: 0 },
	look: { nodeSize: 0.8, linkOpacity: 0.07, sizeBy: 'degree' },
	cruise: true,
	cruiseSpeed: 1,
	orbitResumeSeconds: CRUISE.resumeDelayMs / 1000,
	showOrphans: true,
	hiddenFolders: [],
	filterQuery: '',
	folderColorMode: 'subfolders',
	folderColors: {},
	qualityOverride: 'auto',
	language: 'auto',
	titleMode: 'connections',
	titleBackgroundOpacity: 0.94,
	hoverTitleStyle: 'match',
	selectionDepth: 1,
	colorGroups: [],
	positionCache: {},
};

export function mergeSettings(saved: unknown): StarViewSettings {
	const d = DEFAULT_SETTINGS;
	const s = (saved ?? {}) as Partial<StarViewSettings> & { showVisibleTitles?: unknown };
	const number = (value: unknown, fallback: number) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
	const capped = (value: unknown, fallback: number, min: number, max: number) => Math.min(max, Math.max(min, number(value, fallback)));
	return {
		bloom: {
			strength: capped(s.bloom?.strength, d.bloom.strength, 0, 2.5),
			radius: capped(s.bloom?.radius, d.bloom.radius, 0, 1.2),
			threshold: capped(s.bloom?.threshold, d.bloom.threshold, 0, 1),
		},
		physics: {
			repel: number(s.physics?.repel, d.physics.repel),
			linkDistance: number(s.physics?.linkDistance, d.physics.linkDistance),
			linkStrength: number(s.physics?.linkStrength, d.physics.linkStrength),
			centerPull: number(s.physics?.centerPull, d.physics.centerPull),
			flatten: number(s.physics?.flatten, d.physics.flatten),
			coreGravity: number(s.physics?.coreGravity, d.physics.coreGravity),
			spiral: number(s.physics?.spiral, d.physics.spiral),
		},
		look: {
			nodeSize: capped(s.look?.nodeSize, d.look.nodeSize, 0.3, 2.5),
			linkOpacity: capped(s.look?.linkOpacity, d.look.linkOpacity, 0, 0.6),
			sizeBy: s.look?.sizeBy === 'fileSize' || s.look?.sizeBy === 'uniform' ? s.look.sizeBy : d.look.sizeBy,
		},
		cruise: typeof s.cruise === 'boolean' ? s.cruise : d.cruise,
		cruiseSpeed: capped(s.cruiseSpeed, d.cruiseSpeed, 0.2, 3),
		orbitResumeSeconds: capped(s.orbitResumeSeconds, d.orbitResumeSeconds, 0, 30),
		showOrphans: typeof s.showOrphans === 'boolean' ? s.showOrphans : d.showOrphans,
		hiddenFolders: Array.isArray(s.hiddenFolders) ? s.hiddenFolders.filter((folder) => typeof folder === 'string') : [],
		filterQuery: typeof s.filterQuery === 'string' ? s.filterQuery : '',
		folderColorMode: s.folderColorMode === 'original' ? 'original' : d.folderColorMode,
		folderColors: Object.fromEntries(Object.entries(s.folderColors ?? {}).flatMap(([path, color]) => {
			const folder = normalizeFolderPath(path);
			return folder && typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? [[folder, color]] : [];
		})),
		qualityOverride: s.qualityOverride === 'high' || s.qualityOverride === 'low' || s.qualityOverride === 'mobile'
			? s.qualityOverride : 'auto',
		language: s.language === 'en' || s.language === 'de' || s.language === 'es' || s.language === 'it' || s.language === 'pt'
			? s.language : 'auto',
		titleMode: s.titleMode === 'viewport' || (s.titleMode === undefined && s.showVisibleTitles === true)
			? 'viewport' : 'connections',
		titleBackgroundOpacity: capped(s.titleBackgroundOpacity, d.titleBackgroundOpacity, 0, 1),
		hoverTitleStyle: s.hoverTitleStyle === 'accent' || s.hoverTitleStyle === 'emphasis' ? s.hoverTitleStyle : 'match',
		selectionDepth: s.selectionDepth === 2 || s.selectionDepth === 3 ? s.selectionDepth : 1,
		colorGroups: Array.isArray(s.colorGroups)
			? s.colorGroups.filter((g) => typeof g?.query === 'string' && typeof g?.color === 'string')
			: [],
		positionCache: s.positionCache && typeof s.positionCache === 'object' && !Array.isArray(s.positionCache) ? s.positionCache : {},
	};
}

export interface SettingsHost {
	settings: StarViewSettings;
	saveSettings(): Promise<void>;
}

export function toLayoutParams(physics: PhysicsSettings): LayoutParams {
	return {
		charge: -physics.repel,
		linkDistance: physics.linkDistance,
		linkStrength: physics.linkStrength,
		centerPull: physics.centerPull,
		flatten: physics.flatten,
		coreGravity: physics.coreGravity,
		spiral: physics.spiral,
		velocityDecay: 0.6,
	};
}
