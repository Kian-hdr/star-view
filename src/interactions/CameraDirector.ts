import { MOUSE, PerspectiveCamera, Spherical, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CRUISE, FLY_TO } from '../constants';

function easeInOutCubic(t: number): number {
	return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

const FRAMING_MARGIN = 1.5;
const DRAG_THRESHOLD_PX = 4;

interface Tween {
	t0: number;
	durMs: number;
	fromPos: Vector3;
	toPos: Vector3;
	fromTarget: Vector3;
	toTarget: Vector3;
	onDone?: () => void;
}

export interface CameraHooks {

	onFlyToSelected: () => void;

	onResetView: () => void;
}

const FLY_KEYS = new Set(['w', 'a', 's', 'd', 'q', 'e']);

export class CameraDirector {
	cruiseEnabled = true;

	cruiseSpeed = 1;
	cruiseResumeDelayMs: number = CRUISE.resumeDelayMs;

	private framingElevDeg = 18;

	private controls: OrbitControls;
	private tween: Tween | null = null;
	private lastInputAt = 0;
	private cruiseAnchor: Spherical | null = null;
	private cruiseT = 0;
	private cruiseAngle = 0;
	private dragging = false;
	private cruiseDir = 1;
	private pendingDensityDir: Vector3 | null = null;
	private pressed = new Set<string>();
	private shiftHeld = false;
	private tmpOffset = new Vector3();
	private tmpSph = new Spherical();
	private tmpDir = new Vector3();
	private tmpRight = new Vector3();
	private disposeFns: (() => void)[] = [];

	constructor(
		private camera: PerspectiveCamera,
		private dom: HTMLElement,
		private hooks: CameraHooks,
	) {
		this.controls = new OrbitControls(camera, dom);
		this.controls.enableDamping = true;
		this.controls.dampingFactor = 0.08;
		this.lastInputAt = performance.now();

		dom.tabIndex = 0;
		this.bindPointer();
		this.bindKeys();
	}

	get target(): Vector3 {
		return this.controls.target;
	}

	private markInput(): void {
		this.lastInputAt = performance.now();
		this.cruiseAnchor = null;
		this.tween = null;
	}

	cancelMotion(): void {
		this.tween = null;
		this.camera.up.set(0, 1, 0);
	}

	private bindPointer(): void {
		let downX = 0;
		let downY = 0;
		let activePointer: number | null = null;
		const onDown = (e: PointerEvent) => {
			this.dom.focus();
			this.controls.mouseButtons.LEFT =
				e.metaKey || e.shiftKey || e.ctrlKey ? MOUSE.PAN : MOUSE.ROTATE;
			downX = e.clientX;
			downY = e.clientY;
			activePointer = e.pointerId;
			this.dragging = false;
		};
		const onMove = (e: PointerEvent) => {
			if (activePointer !== e.pointerId || (e.buttons === 0 && e.pointerType !== 'touch')) return;
			if (!this.dragging && Math.hypot(e.clientX - downX, e.clientY - downY) > DRAG_THRESHOLD_PX) {
				this.dragging = true;
				this.markInput();
			}
		};
		const onEnd = (e: PointerEvent) => {
			if (activePointer !== e.pointerId) return;
			activePointer = null;
			if (this.dragging) this.lastInputAt = performance.now();
			this.dragging = false;
		};
		const onWheel = () => this.markInput();
		const onTouchMove = () => this.markInput();
		this.dom.addEventListener('pointerdown', onDown, { capture: true });
		this.dom.addEventListener('pointermove', onMove);
		const owner = this.dom.ownerDocument;
		owner.addEventListener('pointerup', onEnd, true);
		owner.addEventListener('pointercancel', onEnd, true);
		this.dom.addEventListener('wheel', onWheel, { passive: true });
		this.dom.addEventListener('touchmove', onTouchMove, { passive: true });
		this.disposeFns.push(() => {
			this.dom.removeEventListener('pointerdown', onDown, { capture: true });
			this.dom.removeEventListener('pointermove', onMove);
			owner.removeEventListener('pointerup', onEnd, true);
			owner.removeEventListener('pointercancel', onEnd, true);
			this.dom.removeEventListener('wheel', onWheel);
			this.dom.removeEventListener('touchmove', onTouchMove);
		});
	}

	private bindKeys(): void {
		const onKeyDown = (e: KeyboardEvent) => {
			const k = e.key.toLowerCase();
			this.shiftHeld = e.shiftKey;
			if (FLY_KEYS.has(k)) {
				this.pressed.add(k);
				this.markInput();
				e.preventDefault();
				e.stopPropagation();
			} else if (k === 'f') {
				this.hooks.onFlyToSelected();
				e.preventDefault();
			} else if (k === 'r') {
				this.hooks.onResetView();
				e.preventDefault();
			}
		};
		const onKeyUp = (e: KeyboardEvent) => {
			this.shiftHeld = e.shiftKey;
			if (this.pressed.delete(e.key.toLowerCase()) && this.pressed.size === 0) this.lastInputAt = performance.now();
		};
		const onBlur = () => {
			if (this.pressed.size > 0) this.lastInputAt = performance.now();
			this.pressed.clear();
		};
		this.dom.addEventListener('keydown', onKeyDown);
		this.dom.addEventListener('keyup', onKeyUp);
		this.dom.addEventListener('blur', onBlur);
		this.disposeFns.push(() => {
			this.dom.removeEventListener('keydown', onKeyDown);
			this.dom.removeEventListener('keyup', onKeyUp);
			this.dom.removeEventListener('blur', onBlur);
		});
	}

	private applyFly(deltaS: number): boolean {
		if (this.pressed.size === 0) return false;
		const dist = this.camera.position.distanceTo(this.controls.target);
		const speed = Math.min(Math.max(dist * 0.8, 10), 600) * (this.shiftHeld ? 3 : 1);
		const fwd = this.camera.getWorldDirection(this.tmpDir);
		this.tmpRight.crossVectors(fwd, this.camera.up).normalize();
		const move = new Vector3();
		if (this.pressed.has('w')) move.add(fwd);
		if (this.pressed.has('s')) move.sub(fwd);
		if (this.pressed.has('d')) move.add(this.tmpRight);
		if (this.pressed.has('a')) move.sub(this.tmpRight);
		if (this.pressed.has('e')) move.y += 1;
		if (this.pressed.has('q')) move.y -= 1;
		if (move.lengthSq() < 1e-8) return false;
		move.normalize().multiplyScalar(speed * deltaS);
		this.camera.position.add(move);
		this.controls.target.add(move);
		this.lastInputAt = performance.now();
		return true;
	}

	setInitialFraming(center: Vector3, fitRadius: number): void {
		this.camera.position.copy(this.framingPosition(center, fitRadius));
		this.controls.target.copy(center);
		this.controls.update();
	}

	setFramingElev(deg: number): void {
		this.framingElevDeg = deg;
	}

	private framingPosition(center: Vector3, fitRadius: number): Vector3 {
		const vfov = (this.camera.fov * Math.PI) / 180;
		const dist = (Math.max(fitRadius, 1) / Math.sin(vfov / 2)) * FRAMING_MARGIN;
		const elev = (this.framingElevDeg * Math.PI) / 180;
		return new Vector3(Math.cos(elev), Math.sin(elev), 0.35).normalize().multiplyScalar(dist).add(center);
	}

	resetView(center: Vector3, fitRadius: number, onDone?: () => void): void {
		this.startTween(this.framingPosition(center, fitRadius), center.clone(), 1200, onDone);
	}

	beginFocusOrbit(densityDir: Vector3 | null): void {
		this.pendingDensityDir = densityDir;
		this.cruiseAnchor = null;
		this.lastInputAt = performance.now() - this.cruiseResumeDelayMs - 1;
	}

	flyTo(nodePos: Vector3, nodeRadius: number, onDone?: () => void): void {
		const dist = Math.min(Math.max(nodeRadius * FLY_TO.distancePerRadius, FLY_TO.minDistance), FLY_TO.maxDistance);
		const dir = this.camera.position.clone().sub(nodePos);
		if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
		this.tmpSph.setFromVector3(dir);
		this.tmpSph.theta += FLY_TO.azimuthOffsetRad;
		this.tmpSph.radius = dist;
		const toPos = nodePos.clone().add(new Vector3().setFromSpherical(this.tmpSph));
		const travel = this.camera.position.distanceTo(toPos);
		const durMs = Math.min(Math.max(FLY_TO.minMs + FLY_TO.msPerWorldUnit * travel, FLY_TO.minMs), FLY_TO.maxMs);
		this.startTween(toPos, nodePos.clone(), durMs, onDone);
	}

	private startTween(toPos: Vector3, toTarget: Vector3, durMs: number, onDone?: () => void): void {
		this.tween = {
			t0: performance.now(),
			durMs,
			fromPos: this.camera.position.clone(),
			toPos,
			fromTarget: this.controls.target.clone(),
			toTarget,
		};
		if (onDone) this.tween.onDone = onDone;
	}

	update(now: number, deltaS: number): boolean {
		if (this.tween) {
			const tw = this.tween;
			const t = Math.min((now - tw.t0) / tw.durMs, 1);
			const k = easeInOutCubic(t);
			this.camera.position.lerpVectors(tw.fromPos, tw.toPos, k);
			this.controls.target.lerpVectors(tw.fromTarget, tw.toTarget, k);
			this.controls.update();
			if (t >= 1) {
				this.tween = null;
				tw.onDone?.();
				this.lastInputAt = now;
			}
			return false;
		}

		const flying = this.applyFly(deltaS);

		const idleMs = now - this.lastInputAt;
		if (!this.dragging && !flying && this.cruiseEnabled && idleMs >= this.cruiseResumeDelayMs) {
			const ramp = Math.min((idleMs - this.cruiseResumeDelayMs) / CRUISE.rampUpMs, 1);
			if (!this.cruiseAnchor) {
				this.cruiseAnchor = new Spherical().setFromVector3(
					this.tmpOffset.copy(this.camera.position).sub(this.controls.target),
				);
				this.cruiseT = 0;
				this.cruiseAngle = 0;
				this.cruiseDir = 1;
				if (this.pendingDensityDir && this.pendingDensityDir.lengthSq() > 1e-6) {
					const densityTheta = new Spherical().setFromVector3(this.pendingDensityDir).theta;
					let delta = densityTheta - this.cruiseAnchor.theta;
					while (delta > Math.PI) delta -= 2 * Math.PI;
					while (delta < -Math.PI) delta += 2 * Math.PI;
					this.cruiseDir = delta >= 0 ? 1 : -1;
				}
				this.pendingDensityDir = null;
			}
			this.cruiseT += deltaS * ramp;
			this.cruiseAngle = (this.cruiseAngle + this.cruiseDir * CRUISE.angularSpeed * this.cruiseSpeed * deltaS * ramp) % (2 * Math.PI);
			const t = this.cruiseT;
			const a = this.cruiseAnchor;
			const elev = ((CRUISE.elevationDeg * Math.PI) / 180) * Math.sin((2 * Math.PI * t) / CRUISE.elevationPeriodS);
			const breath = 1 + CRUISE.radiusBreath * Math.sin((2 * Math.PI * t) / CRUISE.radiusPeriodS);
			this.tmpSph.radius = a.radius * breath;
			this.tmpSph.theta = a.theta + this.cruiseAngle;
			this.tmpSph.phi = Math.min(Math.max(a.phi + elev, 0.05), Math.PI - 0.05);
			this.camera.position.setFromSpherical(this.tmpSph).add(this.controls.target);
			this.camera.lookAt(this.controls.target);
			return true;
		}

		this.controls.update();
		return false;
	}

	dispose(): void {
		this.tween = null;
		this.pressed.clear();
		for (const fn of this.disposeFns) fn();
		this.disposeFns = [];
		this.controls.dispose();
	}
}
