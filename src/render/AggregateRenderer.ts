import { openingBurst } from '../core/openingBurst';
import {
	ACESFilmicToneMapping,
	BufferAttribute,
	BufferGeometry,
	Color,
	LineBasicMaterial,
	LineSegments,
	NoToneMapping,
	PerspectiveCamera,
	Points,
	Scene,
	ShaderMaterial,
	Vector2,
	Vector3,
	WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { GraphData } from '../types';
import { BLOOM_DEFAULTS, NODE_BASE_RADIUS, NODE_MAX_RADIUS } from '../constants';
import { NODE_FRAGMENT_SHADER, NODE_VERTEX_SHADER } from './shaders';
import { linkColor, fallbackColorFn } from './palette';
import type { NodeColorFn } from './palette';
import { fillLinkPositions } from './linkPositions';
import { fitGraphPositions, GRAPH_FIT_RADIUS_FACTOR } from './graphTransform';
import type { VisualTokens } from './presets';
import type { QualityTier } from '../quality/tiers';
import { DEEP_SPACE } from './presets';

export interface ProjectedNode {
	x: number;
	y: number;
	behind: boolean;
	sizePx: number;
}
const FOCUS_FADE_S = 0.28;

export class AggregateRenderer {
	readonly camera: PerspectiveCamera;
	readonly renderer: WebGLRenderer;

	private scene = new Scene();
	private composer: EffectComposer;
	private bloomPass: UnrealBloomPass;
	private outputPass: OutputPass;
	private renderPass: RenderPass;

	private nodePoints: Points | null = null;
	private nodeMaterial: ShaderMaterial | null = null;
	private nodeGeometry: BufferGeometry | null = null;
	private linkSegments: LineSegments | null = null;
	private linkGeometry: BufferGeometry | null = null;
	private linkMaterial: LineBasicMaterial | null = null;
	private selSegments: LineSegments | null = null;
	private selGeometry: BufferGeometry | null = null;
	private selMaterial: LineBasicMaterial | null = null;
	private selLinkIdx: number[] = [];
	private selLinks: ({ source: number; target: number } | undefined)[] = [];
	private selTier1: number[] = [];
	private selTier2: number[] = [];
	private selTier3: number[] = [];
	private reveal: { elapsed: number; duration: number } | null = null;
	private revealLinkOpacity = 1;

	private data: GraphData = { nodes: [], links: [] };

	private positions: Float32Array = new Float32Array(0);

	private renderPositions: Float32Array = new Float32Array(0);

	private fitWeights: Float32Array = new Float32Array(0);
	private sizes: Float32Array = new Float32Array(0);
	private dimCurrent: Float32Array = new Float32Array(0);
	private dimTarget: Float32Array = new Float32Array(0);
	private dimAnimating = false;

	private colorFn: NodeColorFn = fallbackColorFn;
	private tokens: VisualTokens = DEEP_SPACE;
	private tierBloomAllowed = true;
	private lastW = 2;
	private lastH = 2;
	private baseLinkOpacity = 0.16;
	private focusActive = false;
	private graphRadiusEstimate: number;

	private projVec = new Vector3();
	private pixelScale = 1;
	private nodeScale = 1;
	projectionRevision = 0;

	constructor(container: HTMLElement, graphRadiusEstimate: number) {
		this.graphRadiusEstimate = graphRadiusEstimate;
		this.renderer = new WebGLRenderer({ antialias: false, alpha: false });
		this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
		this.renderer.toneMapping = ACESFilmicToneMapping;
		this.renderer.toneMappingExposure = 1.05;
		this.renderer.info.autoReset = false;
		container.appendChild(this.renderer.domElement);

		this.scene.background = new Color(this.tokens.background);
		this.camera = new PerspectiveCamera(60, 1, 0.5, 50_000);

		this.composer = new EffectComposer(this.renderer);
		this.renderPass = new RenderPass(this.scene, this.camera);
		this.bloomPass = new UnrealBloomPass(
			new Vector2(2, 2),
			BLOOM_DEFAULTS.strength,
			BLOOM_DEFAULTS.radius,
			BLOOM_DEFAULTS.threshold,
		);
		this.outputPass = new OutputPass();
		this.composer.addPass(this.renderPass);
		this.composer.addPass(this.bloomPass);
		this.composer.addPass(this.outputPass);
	}

	setColorFn(fn: NodeColorFn): void {
		this.colorFn = fn;
	}

	setData(data: GraphData, positions: Float32Array): void {
		this.data = data;
		this.positions = positions;
		this.disposeGraphObjects();

		const n = data.nodes.length;

		this.renderPositions = new Float32Array(n * 3);
		this.fitWeights = new Float32Array(n);
		const ghost = new Float32Array(n);
		this.sizes = new Float32Array(n);
		this.dimCurrent = new Float32Array(n).fill(1);
		this.dimTarget = new Float32Array(n).fill(1);
		for (let i = 0; i < n; i++) {
			const node = data.nodes[i];
			if (!node) continue;
			ghost[i] = node.unresolved ? 1 : 0;
			this.fitWeights[i] = node.degree;
			this.sizes[i] = this.computeSize(node);
		}
		this.nodeGeometry = new BufferGeometry();
		this.nodeGeometry.setAttribute('position', new BufferAttribute(this.renderPositions, 3));
		this.nodeGeometry.setAttribute('color', new BufferAttribute(new Float32Array(n * 3), 3));
		this.nodeGeometry.setAttribute('aSize', new BufferAttribute(this.sizes, 1));
		this.nodeGeometry.setAttribute('aGhost', new BufferAttribute(ghost, 1));
		this.nodeGeometry.setAttribute('aDim', new BufferAttribute(this.dimCurrent, 1));
		this.nodeMaterial = new ShaderMaterial({
			vertexShader: NODE_VERTEX_SHADER,
			fragmentShader: NODE_FRAGMENT_SHADER,
			vertexColors: true,
			transparent: true,
			depthWrite: false,
			uniforms: {
				uPixelScale: { value: this.pixelScale },
				uSizeMul: { value: this.nodeScale },
				uLightMode: { value: this.tokens.lightMode ? 1 : 0 },
				uMaxPoint: { value: 110 * this.renderer.getPixelRatio() },
			},
		});
		this.nodePoints = new Points(this.nodeGeometry, this.nodeMaterial);
		this.nodePoints.renderOrder = 1;
		this.nodePoints.frustumCulled = false;
		this.scene.add(this.nodePoints);

		this.buildLinkLayer();

		this.recolor();
		this.updatePositions();
		this.buildSelLayer();
	}

	/** One straight segment per connection. */
	private buildLinkLayer(): void {
		if (this.linkSegments) {
			this.scene.remove(this.linkSegments);
			this.linkGeometry?.dispose();
			this.linkMaterial?.dispose();
		}
		const m = this.data.links.length;
		this.linkGeometry = new BufferGeometry();
		this.linkGeometry.setAttribute('position', new BufferAttribute(new Float32Array(m * 2 * 3), 3));
		this.linkGeometry.setAttribute('color', new BufferAttribute(new Float32Array(m * 2 * 3), 3));
		this.linkMaterial = new LineBasicMaterial({
			vertexColors: true,
			transparent: true,
			opacity: this.effectiveLinkOpacity(),
			depthWrite: false,
		});
		this.linkSegments = new LineSegments(this.linkGeometry, this.linkMaterial);
		this.linkSegments.renderOrder = 0;
		this.linkSegments.frustumCulled = false;
		this.scene.add(this.linkSegments);
	}

	private sizeMode: 'degree' | 'fileSize' | 'uniform' = 'degree';

	private computeSize(node: import('../types').GraphNode): number {
		switch (this.sizeMode) {
			case 'fileSize':
				return Math.min(Math.max(NODE_BASE_RADIUS * (0.7 + 1.1 * Math.cbrt(node.fileSize / 4096)), 1.6), NODE_MAX_RADIUS);
			case 'uniform':
				return NODE_BASE_RADIUS * 1.3;
			default:
				return Math.min(NODE_BASE_RADIUS * (1 + 0.5 * Math.sqrt(node.degree)), NODE_MAX_RADIUS);
		}
	}

	setSizeMode(mode: 'degree' | 'fileSize' | 'uniform'): void {
		if (mode === this.sizeMode) return;
		this.sizeMode = mode;
		if (!this.nodeGeometry) return;
		for (let i = 0; i < this.data.nodes.length; i++) {
			const node = this.data.nodes[i];
			if (node) this.sizes[i] = this.computeSize(node);
		}
		(this.nodeGeometry.getAttribute('aSize') as BufferAttribute).needsUpdate = true;
	}

	/** Expand the rendered scene as a unit and leave the graph coordinates intact. */
	playReveal(): void {
		if (this.data.nodes.length === 0) return;
		this.reveal = { elapsed: 0, duration: 1.45 };
		this.stepReveal(0);
	}

	private stepReveal(deltaS: number): void {
		const reveal = this.reveal;
		if (!reveal) return;
		reveal.elapsed += deltaS;
		const t = reveal.elapsed / reveal.duration;
		const { scale, linkOpacity } = openingBurst(t);
		this.scene.scale.setScalar(scale);
		this.revealLinkOpacity = linkOpacity;
		if (this.linkMaterial) this.linkMaterial.opacity = this.effectiveLinkOpacity();
		if (t >= 1) this.reveal = null;
	}

	get revealing(): boolean {
		return this.reveal !== null;
	}

	recolor(): void {
		if (!this.nodeGeometry || !this.linkGeometry) return;
		const n = this.data.nodes.length;
		const nodeColAttr = this.nodeGeometry.getAttribute('color') as BufferAttribute;
		const nodeCol = nodeColAttr.array as Float32Array;
		const resolved: Color[] = new Array<Color>(n);
		const hsl = { h: 0, s: 0, l: 0 };
		for (let i = 0; i < n; i++) {
			const node = this.data.nodes[i];
			if (!node) continue;
			let c = this.colorFn(node).clone();
			if (this.tokens.nodeLightness !== null) {
				c.getHSL(hsl);
				c = c.setHSL(hsl.h, hsl.s * 0.95, this.tokens.nodeLightness);
			}
			resolved[i] = c;
			nodeCol[i * 3] = c.r;
			nodeCol[i * 3 + 1] = c.g;
			nodeCol[i * 3 + 2] = c.b;
		}
		nodeColAttr.needsUpdate = true;

		const linkColAttr = this.linkGeometry.getAttribute('color') as BufferAttribute;
		const linkCol = linkColAttr.array as Float32Array;
		const ink = this.tokens.linkInk ? new Color(this.tokens.linkInk) : null;
		const fallback = new Color('#7a87a8');
		const vertsPerLink = 2;
		for (let li = 0; li < this.data.links.length; li++) {
			const l = this.data.links[li];
			if (!l) continue;
			const c = ink ?? linkColor(resolved[l.source] ?? fallback, resolved[l.target] ?? fallback);
			for (let v = 0; v < vertsPerLink; v++) {
				linkCol[(li * vertsPerLink + v) * 3] = c.r;
				linkCol[(li * vertsPerLink + v) * 3 + 1] = c.g;
				linkCol[(li * vertsPerLink + v) * 3 + 2] = c.b;
			}
		}
		linkColAttr.needsUpdate = true;
	}

	private fitPositions(): void {
		fitGraphPositions(
			this.positions,
			this.renderPositions,
			this.data.nodes.length,
			this.graphRadiusEstimate * GRAPH_FIT_RADIUS_FACTOR,
			this.fitWeights,
		);
	}

	updatePositions(): void {
		this.projectionRevision++;
		if (!this.nodeGeometry || !this.linkGeometry) return;
		this.fitPositions();
		const nodeAttr = this.nodeGeometry.getAttribute('position') as BufferAttribute;
		nodeAttr.needsUpdate = true;

		const linkAttr = this.linkGeometry.getAttribute('position') as BufferAttribute;
		fillLinkPositions(linkAttr.array as Float32Array, this.renderPositions, this.data.links);
		linkAttr.needsUpdate = true;
		this.updateSelPositions();
	}


	setFocus(weightOf: ((i: number) => number) | null): void {
		const n = this.data.nodes.length;
		this.focusActive = weightOf !== null;
		for (let i = 0; i < n; i++) {
			this.dimTarget[i] = weightOf ? weightOf(i) : 1;
		}
		this.dimAnimating = true;
		if (this.linkMaterial) this.linkMaterial.opacity = this.effectiveLinkOpacity();
	}

	setSelectedLinks(tier1: number[], tier2: number[], tier3: number[]): void {
		this.selTier1 = tier1;
		this.selTier2 = tier2;
		this.selTier3 = tier3;
		this.buildSelLayer();
	}

	private buildSelLayer(): void {
		this.selLinkIdx = [...this.selTier1, ...this.selTier2, ...this.selTier3];
		this.selLinks = this.selLinkIdx.map((i) => this.data.links[i]);
		if (this.selSegments) {
			this.scene.remove(this.selSegments);
			this.selGeometry?.dispose();
			this.selMaterial?.dispose();
			this.selSegments = null;
			this.selGeometry = null;
			this.selMaterial = null;
		}
		const m = this.selLinkIdx.length;
		if (m === 0) return;
		const t1 = this.selTier1.length;
		const vertsPerLink = 2;
		const pos = new Float32Array(m * vertsPerLink * 3);
		const col = new Float32Array(m * vertsPerLink * 3);
		const hsl = { h: 0, s: 0, l: 0 };
		for (let k = 0; k < m; k++) {
			const l = this.data.links[this.selLinkIdx[k] ?? -1];
			if (!l) continue;
			const sNode = this.data.nodes[l.source];
			const c = sNode ? this.colorFn(sNode).clone() : new Color('#9aa4b2');
			c.getHSL(hsl);
			const isT2 = k >= t1;
			const light = this.tokens.lightMode ? (isT2 ? 0.34 : 0.42) : isT2 ? 0.46 : 0.62;
			const sat = isT2 ? hsl.s * 0.9 : Math.min(hsl.s * 1.2, 1);
			c.setHSL(hsl.h, sat, light);
			const dim = k >= t1 + this.selTier2.length ? 0.32 : isT2 ? 0.55 : 1;
			for (let v = 0; v < vertsPerLink; v++) {
				col[(k * vertsPerLink + v) * 3] = c.r * dim;
				col[(k * vertsPerLink + v) * 3 + 1] = c.g * dim;
				col[(k * vertsPerLink + v) * 3 + 2] = c.b * dim;
			}
		}
		this.selGeometry = new BufferGeometry();
		this.selGeometry.setAttribute('position', new BufferAttribute(pos, 3));
		this.selGeometry.setAttribute('color', new BufferAttribute(col, 3));
		this.selMaterial = new LineBasicMaterial({
			vertexColors: true,
			transparent: true,
			opacity: 0.85,
			depthWrite: false,
		});
		this.selSegments = new LineSegments(this.selGeometry, this.selMaterial);
		this.selSegments.renderOrder = 2;
		this.selSegments.frustumCulled = false;
		this.scene.add(this.selSegments);
		this.updateSelPositions();
	}

	private updateSelPositions(): void {
		if (!this.selGeometry || this.selLinks.length === 0) return;
		const attr = this.selGeometry.getAttribute('position') as BufferAttribute;
		fillLinkPositions(attr.array as Float32Array, this.renderPositions, this.selLinks);
		attr.needsUpdate = true;
	}

	private effectiveLinkOpacity(): number {
		const base = this.baseLinkOpacity * this.tokens.linkOpacityScale * this.revealLinkOpacity;
		return this.focusActive ? base * 0.25 : base;
	}

	applyTokens(tokens: VisualTokens, bloomStrengthFromSettings: number): void {
		const recolor = tokens.lightMode !== this.tokens.lightMode
			|| tokens.nodeLightness !== this.tokens.nodeLightness
			|| tokens.linkInk !== this.tokens.linkInk;
		this.tokens = tokens;
		this.scene.background = new Color(tokens.background);
		this.renderer.toneMapping = tokens.lightMode ? NoToneMapping : ACESFilmicToneMapping;
		if (this.nodeMaterial) {
			this.nodeMaterial.uniforms['uLightMode']!.value = tokens.lightMode ? 1 : 0;
		}
		this.bloomPass.enabled = tokens.bloomEnabled && this.tierBloomAllowed && bloomStrengthFromSettings > 0.001;
		if (this.linkMaterial) this.linkMaterial.opacity = this.effectiveLinkOpacity();
		if (recolor) {
			this.recolor();
			this.buildSelLayer();
		}
	}

	get currentTokens(): VisualTokens {
		return this.tokens;
	}

	render(deltaS: number): void {
		if (this.dimAnimating) this.stepDim(deltaS);
		if (this.reveal) this.stepReveal(deltaS);
		this.renderer.info.reset();
		this.composer.render();
	}

	private stepDim(deltaS: number): void {
		const k = Math.min(deltaS / FOCUS_FADE_S, 1);
		let active = false;
		for (let i = 0; i < this.dimCurrent.length; i++) {
			const cur = this.dimCurrent[i] ?? 1;
			const tgt = this.dimTarget[i] ?? 1;
			const next = cur + (tgt - cur) * k;
			this.dimCurrent[i] = Math.abs(next - tgt) < 0.005 ? tgt : next;
			if (this.dimCurrent[i] !== tgt) active = true;
		}
		this.dimAnimating = active;
		if (this.nodeGeometry) {
			(this.nodeGeometry.getAttribute('aDim') as BufferAttribute).needsUpdate = true;
		}
	}

	get drawCalls(): number {
		return this.renderer.info.render.calls;
	}

	setBloomParams(p: { strength: number; radius: number; threshold: number }): void {
		this.bloomPass.strength = p.strength;
		this.bloomPass.radius = p.radius;
		this.bloomPass.threshold = p.threshold;
		this.bloomPass.enabled = this.tokens.bloomEnabled && this.tierBloomAllowed && p.strength > 0.001;
	}

	getBloomStrength(): number {
		return this.bloomPass.enabled ? this.bloomPass.strength : 0;
	}


	applyTier(tier: QualityTier, bloomStrengthFromSettings: number): void {
		this.tierBloomAllowed = tier.bloomAllowed;
		this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, tier.pixelRatioCap));
		this.bloomPass.enabled = this.tokens.bloomEnabled && this.tierBloomAllowed && bloomStrengthFromSettings > 0.001;
		this.resize(this.lastW, this.lastH);
		const u = this.nodeMaterial?.uniforms['uMaxPoint'];
		if (u) u.value = 110 * this.renderer.getPixelRatio();
	}

	setLinkOpacity(v: number): void {
		this.baseLinkOpacity = v;
		if (this.linkMaterial) this.linkMaterial.opacity = this.effectiveLinkOpacity();
	}

	setNodeScale(v: number): void {
		if (v === this.nodeScale) return;
		this.nodeScale = v;
		this.projectionRevision++;
		const u = this.nodeMaterial?.uniforms['uSizeMul'];
		if (u) u.value = v;
	}

	resize(w: number, h: number): void {
		if (w < 2 || h < 2) return;
		this.lastW = w;
		this.lastH = h;
		this.camera.aspect = w / h;
		this.camera.updateProjectionMatrix();
		this.renderer.setSize(w, h);
		this.composer.setSize(w, h);
		this.bloomPass.resolution.set(w, h);
		const physH = h * this.renderer.getPixelRatio();
		this.pixelScale = physH / (2 * Math.tan(((this.camera.fov / 2) * Math.PI) / 180));
		const u = this.nodeMaterial?.uniforms['uPixelScale'];
		if (u) u.value = this.pixelScale;
	}


	projectNode(i: number, w: number, h: number, out: ProjectedNode = { x: 0, y: 0, behind: false, sizePx: 0 }): ProjectedNode {
		this.projVec.set(
			this.renderPositions[i * 3] ?? 0,
			this.renderPositions[i * 3 + 1] ?? 0,
			this.renderPositions[i * 3 + 2] ?? 0,
		);
		this.projVec.applyMatrix4(this.camera.matrixWorldInverse);
		const depth = -this.projVec.z;
		const scale = this.camera.projectionMatrix.elements[5] ?? 1;
		const sizePx = this.nodeRadius(i) * this.nodeScale * h * scale / (2 * Math.max(1, depth));
		this.projVec.applyMatrix4(this.camera.projectionMatrix);
		out.x = ((this.projVec.x + 1) / 2) * w;
		out.y = ((1 - this.projVec.y) / 2) * h;
		out.behind = depth < this.camera.near || depth > this.camera.far;
		out.sizePx = sizePx;
		return out;
	}

	pickNearest(px: number, py: number, w: number, h: number, maxPx: number): number {
		let best = -1;
		let bestDist = maxPx * maxPx;
		const projected = { x: 0, y: 0, behind: false, sizePx: 0 };
		for (let i = 0; i < this.data.nodes.length; i++) {
			const p = this.projectNode(i, w, h, projected);
			if (p.behind) continue;
			const dx = p.x - px, dy = p.y - py;
			const d = dx * dx + dy * dy;
			if (d < bestDist) {
				bestDist = d;
				best = i;
			}
		}
		return best;
	}

	nodeRadius(i: number): number {
		return this.sizes[i] ?? NODE_BASE_RADIUS;
	}

	nodePosition(i: number, out: Vector3): Vector3 {
		return out.set(
			this.renderPositions[i * 3] ?? 0,
			this.renderPositions[i * 3 + 1] ?? 0,
			this.renderPositions[i * 3 + 2] ?? 0,
		);
	}

	nodeColorHex(i: number): string {
		const node = this.data.nodes[i];
		return node ? `#${this.colorFn(node).getHexString()}` : '#9aa4b2';
	}

	private disposeGraphObjects(): void {
		if (this.nodePoints) this.scene.remove(this.nodePoints);
		if (this.linkSegments) this.scene.remove(this.linkSegments);
		if (this.selSegments) {
			this.scene.remove(this.selSegments);
			this.selGeometry?.dispose();
			this.selMaterial?.dispose();
			this.selSegments = null;
			this.selGeometry = null;
			this.selMaterial = null;
		}
		this.nodeGeometry?.dispose();
		this.nodeMaterial?.dispose();
		this.linkGeometry?.dispose();
		this.linkMaterial?.dispose();
		this.nodePoints = null;
		this.linkSegments = null;
		this.nodeGeometry = null;
		this.linkGeometry = null;
		this.nodeMaterial = null;
		this.linkMaterial = null;
	}

	dispose(): void {
		this.disposeGraphObjects();
		this.bloomPass.dispose();
		this.outputPass.dispose();
		this.renderPass.dispose();
		this.composer.dispose();
		this.renderer.dispose();
		try {
			this.renderer.forceContextLoss();
		} catch {
			// Disposal still removes the canvas if the context is already unavailable.
		}
		this.renderer.domElement.remove();
	}
}
