export type TitleMode = 'connections' | 'viewport';

export function cycleTitleMode(mode: TitleMode): TitleMode {
	return mode === 'viewport' ? 'connections' : 'viewport';
}
