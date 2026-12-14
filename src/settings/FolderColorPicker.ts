import { Color, SRGBColorSpace } from 'three';

export function createFolderColorPicker(parent: HTMLElement, onChoose: (hex: string) => void): { setColor: (hex: string) => void } {
	const doc = parent.ownerDocument;
	const id = `star-folder-color-${Math.random().toString(36).slice(2)}`;
	const swatch = parent.createEl('button', {
		cls: 'star-folder-swatch',
		attr: { type: 'button', 'aria-label': 'Choose folder color', title: 'Choose folder color', 'aria-controls': id, 'aria-expanded': 'false' },
	});
	const chip = swatch.createSpan({ cls: 'star-folder-swatch-chip' });
	const popover = parent.createDiv({
		cls: 'star-color-picker',
		attr: { id, popover: 'manual', role: 'dialog', 'aria-label': 'Choose folder color' },
	});
	const spectrum = popover.createDiv({
		cls: 'star-color-spectrum',
		attr: { tabindex: '0', role: 'group', 'aria-label': 'Color spectrum. Arrow keys adjust saturation and brightness.' },
	});
	const cursor = spectrum.createSpan({ cls: 'star-color-cursor' });
	const hueControl = popover.createEl('input', {
		type: 'range', cls: 'star-color-hue', attr: { min: '0', max: '360', 'aria-label': 'Hue' },
	});
	const footer = popover.createEl('form', { cls: 'star-color-picker-actions' });
	const hex = footer.createEl('input', {
		type: 'text',
		attr: { 'aria-label': 'Hex color', pattern: '#?[0-9a-fA-F]{6}', maxlength: '7', required: '', spellcheck: 'false' },
	});
	footer.createEl('button', { text: 'Use color', cls: 'mod-cta', attr: { type: 'submit' } });

	const sample = new Color();
	let current = '#808080';
	let hue = 0;
	let saturation = 0;
	let brightness = 0;
	let dismiss: AbortController | undefined;
	let observer: MutationObserver | undefined;
	const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
	const setColor = (value: string) => {
		current = value;
		chip.style.backgroundColor = value;
	};
	setColor(current);

	const normalized = () => `#${hex.value.replace(/^#/, '').toLowerCase()}`;
	const drawCursor = () => {
		hueControl.value = String(Math.round(hue * 360));
		spectrum.style.setProperty('--star-picker-hue', String(hue * 360));
		cursor.style.left = `${saturation * 100}%`;
		cursor.style.top = `${(1 - brightness) * 100}%`;
	};
	const readHex = (value: string) => {
		const hsl = sample.set(value).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
		if (hsl.s > 0) hue = hsl.h;
		brightness = hsl.l + hsl.s * Math.min(hsl.l, 1 - hsl.l);
		saturation = brightness > 0 ? 2 * (1 - hsl.l / brightness) : 0;
		drawCursor();
	};
	const updateHex = () => {
		const lightness = brightness * (1 - saturation / 2);
		const hslSaturation = lightness > 0 && lightness < 1
			? (brightness - lightness) / Math.min(lightness, 1 - lightness)
			: 0;
		hex.value = `#${sample.setHSL(hue, clamp(hslSaturation), lightness, SRGBColorSpace).getHexString()}`;
		drawCursor();
	};
	hex.addEventListener('input', () => {
		if (/^#?[0-9a-f]{6}$/i.test(hex.value)) readHex(normalized());
	});
	hueControl.addEventListener('input', () => {
		hue = hueControl.valueAsNumber / 360;
		updateHex();
	});
	const pointColor = (event: PointerEvent) => {
		const box = spectrum.getBoundingClientRect();
		saturation = clamp((event.clientX - box.left) / box.width);
		brightness = clamp(1 - (event.clientY - box.top) / box.height);
		updateHex();
	};
	spectrum.addEventListener('pointerdown', (event) => {
		spectrum.setPointerCapture(event.pointerId);
		pointColor(event);
	});
	spectrum.addEventListener('pointermove', (event) => {
		if (spectrum.hasPointerCapture(event.pointerId)) pointColor(event);
	});
	spectrum.addEventListener('keydown', (event) => {
		if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
		event.preventDefault();
		const step = event.shiftKey ? 0.1 : 0.02;
		saturation = clamp(saturation + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0));
		brightness = clamp(brightness + (event.key === 'ArrowUp' ? step : event.key === 'ArrowDown' ? -step : 0));
		updateHex();
	});

	const position = () => {
		const anchor = swatch.getBoundingClientRect();
		const viewport = doc.documentElement;
		const width = popover.offsetWidth;
		const height = popover.offsetHeight;
		popover.style.left = `${Math.min(Math.max(anchor.right - width, 8), Math.max(8, viewport.clientWidth - width - 8))}px`;
		popover.style.top = `${anchor.bottom + height + 16 <= viewport.clientHeight ? anchor.bottom + 6 : Math.max(8, anchor.top - height - 6)}px`;
	};
	const close = () => {
		if (popover.matches(':popover-open')) popover.hidePopover();
		dismiss?.abort();
		observer?.disconnect();
		swatch.setAttribute('aria-expanded', 'false');
	};
	swatch.addEventListener('click', () => {
		if (popover.matches(':popover-open')) {
			close();
			return;
		}
		hex.value = current;
		readHex(current);
		popover.showPopover();
		position();
		swatch.setAttribute('aria-expanded', 'true');
		dismiss = new AbortController();
		doc.addEventListener('pointerdown', (event) => {
			const path = event.composedPath();
			if (!path.includes(swatch) && !path.includes(popover)) close();
		}, { capture: true, signal: dismiss.signal });
		doc.addEventListener('keydown', (event) => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			event.stopPropagation();
			close();
			swatch.focus();
		}, { capture: true, signal: dismiss.signal });
		observer = new MutationObserver(() => { if (!popover.isConnected) close(); });
		observer.observe(doc.body, { childList: true, subtree: true });
	});
	popover.addEventListener('toggle', () => {
		if (!popover.matches(':popover-open')) close();
	});
	footer.addEventListener('submit', (event) => {
		event.preventDefault();
		if (!hex.checkValidity()) return;
		const value = normalized();
		setColor(value);
		onChoose(value);
		close();
	});
	return { setColor };
}
