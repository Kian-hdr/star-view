import { describe, expect, it } from 'vitest';
import { buildGraph } from '../src/data/buildGraph';

const files = [
	{ path: '01Études/NoteA.md', basename: 'NoteA' },
	{ path: '01Études/Subfolder/NoteB.md', basename: 'NoteB' },
	{ path: '02Work/NoteC.md', basename: 'NoteC' },
	{ path: 'Root note.md', basename: 'Root note' },
];

describe('buildGraph', () => {
	it('Uses note paths and top-level folders', () => {
		const g = buildGraph(files, {}, {}, { includeUnresolved: false, includeOrphans: true });
		expect(g.nodes).toHaveLength(4);
		expect(g.nodes[0]).toMatchObject({ id: '01Études/NoteA.md', folderTop: '01Études', unresolved: false });
		expect(g.nodes[1]?.folderTop).toBe('01Études');
		expect(g.nodes[3]?.folderTop).toBe('');
	});

	it('Builds degree counts for links between notes', () => {
		const resolved = {
			'01Études/NoteA.md': { '01Études/Subfolder/NoteB.md': 3, 'Attachments/Image.png': 1 },
			'02Work/NoteC.md': { '01Études/NoteA.md': 1 },
			'Unindexed Source.md': { '01Études/NoteA.md': 1 },
		};
		const g = buildGraph(files, resolved, {}, { includeUnresolved: false, includeOrphans: true });
		expect(g.links).toEqual([
			{ source: 0, target: 1 },
			{ source: 2, target: 0 },
		]);
		expect(g.nodes[0]?.degree).toBe(2);
		expect(g.nodes[1]?.degree).toBe(1);
		expect(g.nodes[2]?.degree).toBe(1);
		expect(g.nodes[3]?.degree).toBe(0);
	});

	it('Deduplicates repeated references', () => {
		const g = buildGraph(files, { '01Études/NoteA.md': { '02Work/NoteC.md': 99 } }, {}, { includeUnresolved: false, includeOrphans: true });
		expect(g.links).toHaveLength(1);
	});

	it('Deduplicates unresolved link targets', () => {
		const unresolved = {
			'01Études/NoteA.md': { Glossary: 2 },
			'02Work/NoteC.md': { Glossary: 1, OtherMissing: 1 },
		};
		const off = buildGraph(files, {}, unresolved, { includeUnresolved: false, includeOrphans: true });
		expect(off.nodes).toHaveLength(4);
		expect(off.links).toHaveLength(0);

		const on = buildGraph(files, {}, unresolved, { includeUnresolved: true, includeOrphans: true });
		const ghosts = on.nodes.filter((n) => n.unresolved);
		expect(ghosts).toHaveLength(2);
		expect(ghosts[0]).toMatchObject({ id: 'unresolved:Glossary', folderTop: '__unresolved__' });
		expect(on.links).toHaveLength(3);
		expect(on.nodes.find((n) => n.id === 'unresolved:Glossary')?.degree).toBe(2);
	});

	it('Handles an empty vault', () => {
		const g = buildGraph([], {}, {}, { includeUnresolved: true, includeOrphans: true });
		expect(g.nodes).toHaveLength(0);
		expect(g.links).toHaveLength(0);
	});
});

describe('Orphan filtering', () => {
	it('Drops isolated notes and reindexes edges', () => {
		const resolved = { '01Études/NoteA.md': { '02Work/NoteC.md': 1 } };
		const g = buildGraph(files, resolved, {}, { includeUnresolved: false, includeOrphans: false });
		expect(g.nodes.map((n) => n.name)).toEqual(['NoteA', 'NoteC']);
		expect(g.links).toEqual([{ source: 0, target: 1 }]);
	});

	it('Preserves file size', () => {
		const sized = [{ path: 'a.md', basename: 'a', size: 12345 }];
		const g = buildGraph(sized, {}, {}, { includeUnresolved: false, includeOrphans: true });
		expect(g.nodes[0]?.fileSize).toBe(12345);
	});
});

describe('Graph size caps', () => {
	it('Caps notes and links by degree', () => {
		const resolved = {
			'01Études/NoteA.md': { '01Études/Subfolder/NoteB.md': 1, '02Work/NoteC.md': 1, 'Root note.md': 1 },
			'01Études/Subfolder/NoteB.md': { '02Work/NoteC.md': 1 },
		};
		const capped = buildGraph(files, resolved, {}, { includeUnresolved: false, includeOrphans: true, nodeCap: 3 });
		expect(capped.nodes.map((n) => n.name)).toEqual(['NoteA', 'NoteB', 'NoteC']);
		expect(capped.links).toHaveLength(3);
		const linkCapped = buildGraph(files, resolved, {}, { includeUnresolved: false, includeOrphans: true, linkCap: 2 });
		expect(linkCapped.links).toHaveLength(2);
		expect(linkCapped.links.every((l) => l.source !== 3 && l.target !== 3)).toBe(true);
	});
});

describe('Tag nodes', () => {
	const taggedFiles = [
		{ path: 'a.md', basename: 'a', tags: ['#Class Notes', '#Math'] },
		{ path: 'b.md', basename: 'b', tags: ['#Class Notes'] },
	];

	it('Shares tag nodes between notes', () => {
		const g = buildGraph(taggedFiles, {}, {}, { includeUnresolved: false, includeOrphans: true, includeTags: true });
		const tagIdx = g.nodes.findIndex((n) => n.id === 'tag:#Class Notes');
		expect(tagIdx).toBeGreaterThanOrEqual(0);
		expect(g.nodes[tagIdx]?.tag).toBe(true);
		expect(g.nodes[tagIdx]?.folderTop).toBe('__tag__');
		expect(g.nodes[tagIdx]?.degree).toBe(2);
		expect(g.links.filter((l) => l.target === tagIdx)).toHaveLength(2);
		expect(g.nodes.find((n) => n.id === 'tag:#Math')?.degree).toBe(1);
	});

	it('Omits disabled tag nodes', () => {
		const g = buildGraph(taggedFiles, {}, {}, { includeUnresolved: false, includeOrphans: true, includeTags: false });
		expect(g.nodes.every((n) => !n.tag)).toBe(true);
		expect(g.nodes).toHaveLength(2);
	});

	it('Deduplicates repeated tags', () => {
		const dup = [{ path: 'a.md', basename: 'a', tags: ['#x', '#x'] }];
		const g = buildGraph(dup, {}, {}, { includeUnresolved: false, includeOrphans: true, includeTags: true });
		expect(g.links).toHaveLength(1);
		expect(g.nodes.filter((n) => n.tag)).toHaveLength(1);
	});
});
