export interface TitleCandidate {
	index: number;
	x: number;
	y: number;
	size: number;
	depth?: number;
	width: number;
}

export function placeTitles(
	candidates: TitleCandidate[], width: number, height: number, limit: number,
): TitleCandidate[] {
	const selected: TitleCandidate[] = [];
	const occupied = new Set<number>();
	const cellsPerRow = Math.ceil(width / 12);
	for (const title of candidates.sort((a, b) => (a.depth ?? 3) - (b.depth ?? 3) || b.size - a.size || a.index - b.index)) {
		const left = title.x - title.width / 2;
		const right = left + title.width;
		const top = title.y - 24;
		const bottom = top + 18;
		if (left < 4 || right > width - 4 || top < 4 || bottom > height - 4) continue;
		if (left < 255 && top < 56) continue;
		const cells: number[] = [];
		for (let y = Math.floor(top / 12); y <= Math.floor(bottom / 12); y++) {
			for (let x = Math.floor(left / 12); x <= Math.floor(right / 12); x++) {
				cells.push(y * cellsPerRow + x);
			}
		}
		if (cells.some((cell) => occupied.has(cell))) continue;
		for (const cell of cells) occupied.add(cell);
		selected.push(title);
		if (selected.length >= limit) break;
	}
	return selected;
}
