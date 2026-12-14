import { describe, expect, it } from 'vitest';
import { assignFolderHues, folderColor, folderCoveredByGroups } from '../src/render/palette';

const hex = (folder: string) => `#${folderColor(folder, false).getHexString()}`;


const REAL_FOLDERS = [
	{ folder: '04AI', count: 607 },
	{ folder: '99Archive', count: 545 },
	{ folder: 'Cubox', count: 505 },
	{ folder: '80Journal', count: 392 },
	{ folder: '02Work', count: 284 },
	{ folder: '01Études', count: 197 },
	{ folder: '05Reading', count: 133 },
	{ folder: '30Life', count: 113 },
	{ folder: '60Travel', count: 93 },
	{ folder: '06People', count: 92 },
	{ folder: '90Clippings', count: 86 },
	{ folder: 'Readwise', count: 68 },
	{ folder: '03Products', count: 58 },
	{ folder: '00Meta', count: 51 },
];
const REAL_GROUPS = [
	{ query: 'path:01Études', color: '#46d4dc' },
	{ query: 'path:02Work', color: '#ffc35c' },
	{ query: 'path:03Products', color: '#d05a32' },
	{ query: 'path:04AI', color: '#7fd0a0' },
	{ query: 'path:05Reading', color: '#e8d9a0' },
	{ query: 'path:06People', color: '#5a9bd8' },
	{ query: 'path:30Life', color: '#d87fa8' },
	{ query: 'path:Cubox', color: '#9a7fe0' },
	{ query: 'path:00Meta', color: '#cfd8e8' },
];
const ranked = REAL_FOLDERS.map((f) => f.folder);
const covered = (f: string) => folderCoveredByGroups(f, REAL_GROUPS);

describe('folderCoveredByGroups', () => {
	it('Recognizes folders covered by path groups', () => {
		expect(covered('04AI')).toBe(true);
		expect(covered('Cubox')).toBe(true);
	});

	it('Identifies folders that need fallback colors', () => {
		for (const f of ['99Archive', '80Journal', '60Travel', '90Clippings', 'Readwise']) {
			expect(covered(f), f).toBe(false);
		}
	});
});

describe('Folder hue assignment', () => {
	it('Assigns distinct fallback colors', () => {
		assignFolderHues(ranked, covered);
		const fallback = ['99Archive', '80Journal', '60Travel', '90Clippings', 'Readwise'];
		const colors = fallback.map(hex);
		expect(new Set(colors).size).toBe(fallback.length);
	});

	it('Distinguishes the previously colliding folders', () => {
		assignFolderHues(ranked, covered);
		expect(hex('99Archive')).not.toBe(hex('90Clippings'));
		expect(hex('90Clippings')).not.toBe(hex('Readwise'));
		expect(hex('99Archive')).not.toBe(hex('Readwise'));
	});

	it('Skips hue slots occupied by imported groups', () => {
		assignFolderHues(ranked, covered);
		expect(hex('99Archive')).toBe('#eca2a2');
		expect(hex('80Journal')).toBe('#ecd7a2'); // → hue 40
	});

	it('Separates up to nine folders', () => {
		const nine = Array.from({ length: 9 }, (_, i) => `F${i}`);
		assignFolderHues(nine, () => false);
		expect(new Set(nine.map(hex)).size).toBe(9);
	});

	it('Reuses colors after the highest priority folders', () => {
		const twelve = Array.from({ length: 12 }, (_, i) => `F${i}`);
		assignFolderHues(twelve, () => false);
		const top9 = twelve.slice(0, 9).map(hex);
		expect(new Set(top9).size).toBe(9);
		expect(hex('F9')).toBe(hex('F0'));
	});

	it('Excludes the vault root from hue slots', () => {
		assignFolderHues(['', 'A', 'B'], () => false);
		expect(hex('A')).toBe('#eca2a2');
	});

	it('Recomputes the palette without stale assignments', () => {
		assignFolderHues(['X', 'Y'], () => false);
		const before = hex('Y'); // hue 40
		assignFolderHues(['Y', 'X'], () => false);
		expect(hex('Y')).not.toBe(before);
		expect(hex('Y')).toBe('#eca2a2'); // hue 0
	});
});
