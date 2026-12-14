

import { topFolder } from './buildGraph';

export type FilterField = 'file' | 'path';

export interface FilterTerm {
	field: FilterField;

	value: string;
	negate: boolean;
}

export type FilterQuery = FilterTerm[];

export interface FilterableRecord {
	path: string;
	basename: string;
}

const FIELDS: Record<string, FilterField> = { file: 'file', path: 'path' };

export function parseFilterQuery(raw: string): FilterQuery {
	const terms: FilterQuery = [];
	let i = 0;
	const n = raw.length;

	while (i < n) {
		while (i < n && raw[i] === ' ') i++;
		if (i >= n) break;

		let negate = false;
		if (raw[i] === '-') {
			negate = true;
			i++;
		}

		let field: FilterField = 'path';
		const colon = raw.indexOf(':', i);
		if (colon > i) {
			const head = raw.slice(i, colon).toLowerCase();
			const known = FIELDS[head];
			if (known && !head.includes(' ') && !head.includes('"')) {
				field = known;
				i = colon + 1;
			}
		}

		let value = '';
		if (raw[i] === '"') {
			i++;
			const close = raw.indexOf('"', i);
			if (close === -1) {
				value = raw.slice(i);
				i = n;
			} else {
				value = raw.slice(i, close);
				i = close + 1;
			}
		} else {
			const start = i;
			while (i < n && raw[i] !== ' ') i++;
			value = raw.slice(start, i);
		}

		if (value.length > 0) terms.push({ field, value: value.toLowerCase(), negate });
	}

	return terms;
}

export function matchesFilter(rec: FilterableRecord, query: FilterQuery): boolean {
	for (const term of query) {
		const hay = (term.field === 'file' ? rec.basename : rec.path).toLowerCase();
		if (hay.includes(term.value) === term.negate) return false;
	}
	return true;
}

export interface NoteFilter {

	hiddenFolders: ReadonlySet<string>;
	query: FilterQuery;
}

export const EMPTY_FILTER: NoteFilter = { hiddenFolders: new Set(), query: [] };

export function isFilterActive(f: NoteFilter): boolean {
	return f.hiddenFolders.size > 0 || f.query.length > 0;
}

export function passesFilter(rec: FilterableRecord, f: NoteFilter): boolean {
	if (f.hiddenFolders.size > 0 && f.hiddenFolders.has(topFolder(rec.path))) return false;
	return matchesFilter(rec, f.query);
}

export function applyFilter<T extends FilterableRecord>(files: T[], f: NoteFilter): T[] {
	if (!isFilterActive(f)) return files;
	return files.filter((rec) => passesFilter(rec, f));
}

export function folderStats(files: readonly FilterableRecord[]): { folder: string; count: number }[] {
	const by = new Map<string, number>();
	for (const f of files) {
		const top = topFolder(f.path);
		by.set(top, (by.get(top) ?? 0) + 1);
	}
	return [...by.entries()]
		.map(([folder, count]) => ({ folder, count }))
		.sort((a, b) => b.count - a.count || a.folder.localeCompare(b.folder));
}
