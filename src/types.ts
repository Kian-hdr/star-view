export interface GraphNode {
	id: string;
	name: string;
	folderPath?: string; // Complete folder path for host-supplied graph nodes
	folderTop: string;
	degree: number;
	inDegree: number;
	outDegree: number;
	fileSize: number;
	unresolved: boolean;
	tag: boolean;
}

export interface GraphLink {
	source: number;
	target: number;
}

export interface GraphData {
	nodes: GraphNode[];
	links: GraphLink[];
}

export interface LayoutParams {
	charge: number;
	linkDistance: number;
	linkStrength: number;
	centerPull: number;
	flatten: number;
	coreGravity: number;
	spiral: number;
	velocityDecay: number;
}
