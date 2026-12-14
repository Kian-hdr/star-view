import type { App } from 'obsidian';
import { SuggestModal, prepareFuzzySearch } from 'obsidian';
import type { GraphNode } from '../types';
import { t } from '../i18n';

interface Hit {
	index: number;
	node: GraphNode;
	score: number;
}

export class NodeSearchModal extends SuggestModal<Hit> {
	constructor(
		app: App,
		private nodes: GraphNode[],
		private onPick: (index: number) => void,
		placeholder?: string,
	) {
		super(app);
		this.setPlaceholder(placeholder ?? t('search.placeholder'));
	}

	getSuggestions(query: string): Hit[] {
		const q = query.trim();
		if (!q) {
			return [...this.nodes.entries()]
				.filter(([, n]) => !n.unresolved)
				.sort((a, b) => b[1].degree - a[1].degree)
				.slice(0, 20)
				.map(([index, node]) => ({ index, node, score: 0 }));
		}
		const fuzzy = prepareFuzzySearch(q);
		const hits: Hit[] = [];
		for (let i = 0; i < this.nodes.length; i++) {
			const node = this.nodes[i];
			if (!node) continue;
			const m = fuzzy(node.name) ?? fuzzy(node.id);
			if (m) hits.push({ index: i, node, score: m.score });
		}
		return hits.sort((a, b) => b.score - a.score || b.node.degree - a.node.degree).slice(0, 50);
	}

	renderSuggestion(hit: Hit, el: HTMLElement): void {
		el.createDiv({ text: hit.node.name });
		el.createDiv({
			cls: 'star-gx-search-path',
			text: t('search.hit', { path: hit.node.unresolved ? t('search.unresolved') : hit.node.id, n: hit.node.degree }),
		});
	}

	onChooseSuggestion(hit: Hit): void {
		this.onPick(hit.index);
	}
}
