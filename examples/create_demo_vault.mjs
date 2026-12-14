import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const target = resolve(process.argv[2] ?? 'dev-vault');
await mkdir(target);

const areas = {
	Research: ['Optics', 'Astronomy', 'Materials'],
	Design: ['Instruments', 'Interfaces', 'Sketches'],
	Engineering: ['Mechanisms', 'Controls', 'Testing'],
	Archive: ['Field Notes', 'References', 'Milestones'],
};
const sampleWords = ['Survey', 'Diagrams', 'Notebook', 'Reference', 'Review', 'Observations'];
const folders = Object.entries(areas).flatMap(([area, children]) => children.map(child => ({
	path: area + '/' + child,
	hub: child + ' Index',
	notes: Array.from({ length: 39 }, (_, i) => child + ' ' + sampleWords[i % sampleWords.length] + ' ' + String(i + 1).padStart(2, '0')),
})));
await Promise.all(folders.map(async ({ path, hub, notes }, group) => {
	const folder = join(target, path);
	await mkdir(folder, { recursive: true });
	const next = folders[(group + 1) % folders.length];
	const bridge = folders[(group + 3) % folders.length];
	await writeFile(join(folder, hub + '.md'), '# ' + hub + '\n\nA fictional notebook about a small observatory and the instruments used for its nightly surveys.\n\n#demo\n\n' + [next.hub, bridge.hub, ...notes].map(note => '[[' + note + ']]').join('\n'));
	await Promise.all(notes.map(async (title, i) => {
		const links = [hub, notes[(i + 1) % notes.length], notes[(i + 7) % notes.length]];
		if (i % 9 === 0) links.push(next.notes[i]);
		await writeFile(join(folder, title + '.md'), '# ' + title + '\n\nFictional project notes for a sample Star View vault.\n\n' + links.map(note => '[[' + note + ']]').join('\n'));
	}));
}));
console.log('Created ' + folders.reduce((count, entry) => count + entry.notes.length + 1, 0) + ' fictional notes.');
