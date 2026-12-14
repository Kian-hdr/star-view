import { openingBurst } from '../src/core/openingBurst';
import { compactNoteFolder, notePreview } from '../src/core/noteCardText';
import { cycleTitleMode } from '../src/core/titleMode';
import { describe, expect, it } from 'vitest';
import { placeTitles } from '../src/core/labelPlacement';
import { Color } from 'three';
import { applyAppearance, exportAppearance, importAppearance } from '../src/core/appearancePreset';
import { folderHierarchyColorFn } from '../src/core/folderColors';
import { buildGraph } from '../src/data/buildGraph';
import { mergeSettings } from '../src/settings';
import type { GraphNode } from '../src/types';

const legacy = () => new Color('#ffffff');
const note = (path: string): GraphNode => buildGraph(
	[{ path, basename: 'Note' }], {}, {}, { includeUnresolved: false, includeOrphans: true },
).nodes[0]!;

describe('hierarchical folder colors', () => {
	it('assigns stable colors by full path and inherits beyond the second level', () => {
		const color = folderHierarchyColorFn(legacy, {});
		const first = note('Projects/Design/Note.md');
		expect(color(first).getHex()).not.toBe(color(note('Projects/Review/Note.md')).getHex());
		expect(color(first).getHex()).not.toBe(color(note('Archive/Design/Note.md')).getHex());
		expect(color(first).getHex()).toBe(color(note('Projects/Design/Drafts/Note.md')).getHex());
		expect(folderHierarchyColorFn(legacy, {})(first).getHex()).toBe(color(first).getHex());
		expect(color(note('Note.md')).getHexString()).toBe('ffffff');
	});

	it('honors the nearest explicit ancestor without matching a partial segment', () => {
		const color = folderHierarchyColorFn(legacy, { Projects: '#aa0000', 'Projects/Design/Drafts': '#00aa00' });
		expect(color(note('Projects/Design/Note.md')).getHexString()).toBe('aa0000');
		expect(color(note('Projects/Design/Drafts/Older/Note.md')).getHexString()).toBe('00aa00');
		expect(color(note('Projects/Design/Drafts 2/Note.md')).getHexString()).toBe('aa0000');
	});

	it('round-trips overrides while ignoring invalid colors', () => {
		const settings = mergeSettings({ folderColorMode: 'original', folderColors: { 'Projects/Test': '#abcdef', Bad: 'invalid' } });
		expect(mergeSettings(JSON.parse(JSON.stringify(settings))).folderColors).toEqual({ 'Projects/Test': '#abcdef' });
		expect(settings.folderColorMode).toBe('original');
	});
});

describe('appearance transfer', () => {
	it('preserves the Minimal look and keeps vault-specific state out of the transfer', () => {
		const settings = mergeSettings({
			filterQuery: 'secret-marker',
			colorGroups: [{ query: 'path:secret-marker', color: '#999999' }],
			folderColors: { 'secret-marker': '#ffffff' },
			positionCache: { 'secret-marker.md': [0, 0, 0] },
			look: { secret: 'secret-marker', nodeSize: 1.25 },
		});
		const text = exportAppearance(settings);
		expect(text).not.toContain('secret-marker');
		const destination = mergeSettings({ filterQuery: 'existing filter' });
		applyAppearance(destination, importAppearance(text));
		expect(destination.look).toEqual(settings.look);
		expect(destination.physics).toEqual(settings.physics);
		expect(destination.filterQuery).toBe('existing filter');
	});

	it('rejects malformed schemas and invalid dimensions', () => {
		expect(() => importAppearance('{"version":20}')).toThrow();
		const doc = JSON.parse(exportAppearance(mergeSettings(null))) as { appearance: { look: { nodeSize: number } } };
		doc.appearance.look.nodeSize = 999999;
		expect(() => importAppearance(JSON.stringify(doc))).toThrow('look.nodeSize');
	});
});

describe('label placement', () => {
	it('prefers the larger star, avoids collisions and respects the toolbar and screen bounds', () => {
		const title = (index: number, x: number, y: number, size: number) => ({ index, x, y, size, width: 90 });
		const candidates = [
			title(1, 350, 180, 4), title(2, 350, 180, 8), title(3, 530, 180, 5),
			title(4, 100, 65, 50), title(5, 798, 110, 20),
		];
		expect(placeTitles(candidates, 800, 600, 80).map(({ index }) => index)).toEqual([2, 3]);
		expect(placeTitles(candidates, 800, 600, 1).map(({ index }) => index)).toEqual([2]);
	});
});

describe('title modes', () => {
	it('defaults to Connections and keeps a saved Viewport choice', () => {
		expect(cycleTitleMode('connections')).toBe('viewport');
		expect(cycleTitleMode('viewport')).toBe('connections');
		expect(mergeSettings(null).titleMode).toBe('connections');
		expect(mergeSettings({ titleMode: 'nearby' }).titleMode).toBe('connections');
		expect(mergeSettings({ titleMode: 'viewport' }).titleMode).toBe('viewport');
		expect(mergeSettings({ titleMode: 'connections' }).titleMode).toBe('connections');
	});
});

describe('orbit and title preferences', () => {
	it('defaults to a soft glow and respects an explicit setting of zero', () => {
		expect(mergeSettings(null).bloom.strength).toBe(0.25);
		expect(mergeSettings({ bloom: { strength: 0 } }).bloom.strength).toBe(0);
	});

	it('transfers orbit delay and title appearance and opens older presets', () => {
		const source = mergeSettings({ orbitResumeSeconds: 12, titleBackgroundOpacity: 0.52, hoverTitleStyle: 'accent' });
		const target = mergeSettings(null);
		const json = exportAppearance(source);
		applyAppearance(target, importAppearance(json));
		expect(target.orbitResumeSeconds).toBe(12);
		expect(target.titleBackgroundOpacity).toBe(0.52);
		expect(target.hoverTitleStyle).toBe('accent');
		const legacy = JSON.parse(json) as { appearance: { orbitResumeSeconds?: number; titleBackgroundOpacity?: number; hoverTitleStyle?: string } };
		delete legacy.appearance.orbitResumeSeconds;
		delete legacy.appearance.titleBackgroundOpacity;
		delete legacy.appearance.hoverTitleStyle;
		applyAppearance(target, importAppearance(JSON.stringify(legacy)));
		expect(target.orbitResumeSeconds).toBe(4);
		expect(target.hoverTitleStyle).toBe('match');
	});
});

describe('note card text', () => {
	it('shows the trailing folders and omits the note filename from the compact path', () => {
		expect(compactNoteFolder('One/Two/Three/Four/Note.md')).toBe('…/Three/Four');
		expect(compactNoteFolder('One/Two/Note.md')).toBe('One/Two');
		expect(compactNoteFolder('Root.md')).toBe('');
	});

	it('omits ellipsis-only and comment-only previews', () => {
		expect(notePreview('...')).toBe('');
		expect(notePreview('<!-- generated -->\n…')).toBe('');
	});

	it('strips hidden MDX comments, frontmatter, HTML and code blocks from the preview', () => {
		const note = '---\r\ntitle: hiding\r\n---\r\n{/* generated */}\n<!-- private -->\n# Heading\n```js\nconst hidden = true;\n```\n<p>Keep [[Reference|the label]].</p>';
		expect(notePreview(note)).toBe('Heading Keep the label.');
	});
});

describe('opening burst', () => {
	it('starts compact, expands monotonically and fades the links into the final graph', () => {
		expect(openingBurst(0)).toEqual({ scale: 0.025, linkOpacity: 0 });
		expect(openingBurst(0.25).scale).toBeLessThan(openingBurst(0.75).scale);
		expect(openingBurst(0.25).linkOpacity).toBeLessThan(openingBurst(0.75).linkOpacity);
		expect(openingBurst(1.1)).toEqual({ scale: 1, linkOpacity: 1 });
	});
});
