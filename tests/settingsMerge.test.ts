import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, mergeSettings } from '../src/settings';

describe('settings migration', () => {
	it('preserves the active appearance and ignores removed effects and preset lists', () => {
		const saved = {
			look: { nodeSize: 1.5, linkOpacity: 0.2, sizeBy: 'uniform', linkCurve: 0.7, twinkle: 0.5 },
			space: { nebula: 0.9 },
			showStarfield: true,
			showTags: true,
			customPresets: [{ name: 'Legacy preset' }],
		};
		const settings = mergeSettings(saved);
		expect(settings.look).toEqual({ nodeSize: 1.5, linkOpacity: 0.2, sizeBy: 'uniform' });
		expect(settings.bloom).toEqual(DEFAULT_SETTINGS.bloom);
		for (const removed of ['space', 'showStarfield', 'showTags', 'customPresets']) {
			expect(settings).not.toHaveProperty(removed);
		}
	});

	it('preserves note filters and falls back safely for older settings', () => {
		expect(mergeSettings({ showOrphans: false }).showOrphans).toBe(false);
		expect(mergeSettings({ filterQuery: '-file:"Index" path:Daily' }).filterQuery).toBe('-file:"Index" path:Daily');
		expect(mergeSettings({ filterQuery: 42 }).filterQuery).toBe('');
		expect(mergeSettings({ language: 'zh' }).language).toBe('auto');
	});
});
