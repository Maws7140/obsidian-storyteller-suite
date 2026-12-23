/**
 * Vertical tool strip for Map Ink: the drawing tools, undo and redo, a stamp
 * picker flyout that opens while the Stamp tool is active, and a brush picker
 * flyout that opens while the Path, Freehand or Area tool is active.
 *
 * Plain DOM. Icons come from host.icon (Lucide names).
 */
import type { InkHost } from './host';
import type { InkStoreLike, InkToolId } from './storeTypes';
import { searchSymbols, symbolsByCategory, symbolSvg, type InkSymbol } from './symbols';
import { BRUSHES, brushEnglishText, brushPreviewSvg, brushesByCategory, getBrush } from './brushes';
import type { InkBrush } from './brushes';
import type { InkStyle } from './model';
import { DEFAULT_PATH_STYLE, DEFAULT_STYLE } from './styles';
import { ColorPicker, makeEl } from './ui/ColorPicker';
import { t } from './i18n';

export interface InkToolDef {
	id: InkToolId;
	name: string;
	/** The single-key shortcut, as shown to the user. */
	shortcut: string;
	/** Lucide icon name. */
	icon: string;
}

/** The drawing tools in toolbar order. Pan is also held on Space. */
export const INK_TOOLS: readonly InkToolDef[] = [
	{ id: 'select', get name() { return t('inkToolbarSelect'); }, shortcut: 'V', icon: 'mouse-pointer-2' },
	{ id: 'pan', get name() { return t('inkToolbarPan'); }, shortcut: 'H', icon: 'hand' },
	{ id: 'stamp', get name() { return t('inkToolbarStamp'); }, shortcut: 'S', icon: 'stamp' },
	{ id: 'text', get name() { return t('inkToolbarText'); }, shortcut: 'T', icon: 'type' },
	{ id: 'path', get name() { return t('inkToolbarPath'); }, shortcut: 'L', icon: 'spline' },
	{ id: 'area', get name() { return t('inkToolbarArea'); }, shortcut: 'A', icon: 'pentagon' },
	{ id: 'freehand', get name() { return t('inkToolbarFreehand'); }, shortcut: 'B', icon: 'pen-tool' },
	{ id: 'rect', get name() { return t('inkToolbarRectangle'); }, shortcut: 'R', icon: 'square' },
	{ id: 'ellipse', get name() { return t('inkToolbarEllipse'); }, shortcut: 'E', icon: 'circle' },
];

/** Tools whose style takes a brush, and the item kind each one edits. */
export type BrushKind = 'path' | 'freehand' | 'area';

/** Quick colours in the brush and stamp flyouts: ink, brown, blue, green, red, gold, purple, grey. */
export const QUICK_COLOURS: readonly string[] = ['#2b2118', '#8b5a2b', '#3b6fa8', '#3f7d3a', '#b03a2e', '#c9a227', '#7b4fa0', '#6b6258'];

const BRUSH_KIND: Partial<Record<InkToolId, BrushKind>> = {
	path: 'path',
	freehand: 'freehand',
	area: 'area',
};

/** The width a kind starts with. A brush sets its own width only while the width is still this one. */
function startWidth(kind: BrushKind): number {
	return kind === 'area' ? DEFAULT_STYLE.strokeWidth : DEFAULT_PATH_STYLE.strokeWidth;
}

/**
 * The style patch for picking a brush (or None, when `brushId` is null).
 * Picking a brush sets its id and its default width, but only while the user has
 * not changed the width from the kind's start width. Flip is kept only for a
 * one-sided brush. None clears the brush and the flip.
 */
export function brushStylePatch(kind: BrushKind, current: InkStyle, brushId: string | null): Partial<InkStyle> {
	if (brushId === null) return { brush: undefined, brushFlip: undefined };
	const brush = getBrush(brushId);
	if (!brush) return {};
	const patch: Partial<InkStyle> = {
		brush: brush.id,
		brushFlip: brush.oneSided ? current.brushFlip : undefined,
	};
	// Take the brush's own width and colour unless the user picked their own: a value still at the
	// tool's start value, or at the previous brush's default, counts as not chosen. So a River brush
	// draws blue straight away, and switching River to Cliff turns blue to brown.
	const previous = current.brush ? getBrush(current.brush) : undefined;
	const startStroke = (kind === 'area' ? DEFAULT_STYLE : DEFAULT_PATH_STYLE).stroke;
	const width = brush.defaultStyle.strokeWidth;
	if (width !== undefined && (current.strokeWidth === startWidth(kind) || current.strokeWidth === previous?.defaultStyle.strokeWidth)) {
		patch.strokeWidth = width;
	}
	const stroke = brush.defaultStyle.stroke;
	if (stroke !== undefined && (current.stroke === startStroke || current.stroke === previous?.defaultStyle.stroke)) {
		patch.stroke = stroke;
	}
	return patch;
}

function matchesBrush(brush: InkBrush, query: string): boolean {
	const q = query.toLowerCase();
	const english = brushEnglishText(brush.id);
	return brush.name.toLowerCase().includes(q)
		|| english.name.toLowerCase().includes(q)
		|| brush.keywords.some(k => k.toLowerCase().includes(q))
		|| brush.description.toLowerCase().includes(q)
		|| english.description.toLowerCase().includes(q);
}

export class InkToolbar {
	readonly el: HTMLElement;
	private readonly doc: Document;
	private readonly store: InkStoreLike;
	private readonly host: InkHost;
	private readonly toolButtons = new Map<InkToolId, HTMLButtonElement>();
	private readonly undoButton: HTMLButtonElement;
	private readonly redoButton: HTMLButtonElement;
	private readonly flyout: HTMLElement;
	private readonly search: HTMLInputElement;
	private readonly grid: HTMLElement;
	private readonly brushFlyout: HTMLElement;
	private readonly brushSearch: HTMLInputElement;
	private readonly brushScroll: HTMLElement;
	private brushButtons: Array<{ id: string | null; button: HTMLButtonElement }> = [];
	private symbolButtons: Array<{ id: string; button: HTMLButtonElement }> = [];
	private query = '';
	/** Colour rows at the top of the stamp and brush flyouts, refreshed with the store. */
	private readonly colourRows: Array<{ picker: ColorPicker; swatches: Array<{ colour: string; button: HTMLButtonElement }> }> = [];
	private brushQuery = '';
	private readonly unsubscribe: () => void;

	constructor(parent: HTMLElement, store: InkStoreLike, host: InkHost) {
		this.doc = parent.ownerDocument;
		const doc = this.doc;
		this.store = store;
		this.host = host;

		this.el = makeEl(doc, 'div', 'ink-toolbar', {
			role: 'toolbar',
			'aria-orientation': 'vertical',
			'aria-label': t('inkToolbarMapInkTools'),
		});

		for (const tool of INK_TOOLS) {
			const label = `${tool.name} (${tool.shortcut})`;
			const btn = makeEl(doc, 'button', 'ink-tool', {
				type: 'button',
				'aria-label': label,
				'data-tooltip': label,
				'data-tool': tool.id,
			});
			this.addIcon(btn, tool.icon);
			btn.addEventListener('click', () => this.store.setTool(tool.id));
			this.toolButtons.set(tool.id, btn);
			this.el.appendChild(btn);
		}

		const sep = makeEl(doc, 'div', 'ink-toolbar-sep', { role: 'separator', 'aria-orientation': 'horizontal' });
		this.el.appendChild(sep);

		this.undoButton = makeEl(doc, 'button', 'ink-tool', {
			type: 'button',
			'aria-label': t('inkToolbarUndoCtrlZ'),
			'data-tooltip': t('inkToolbarUndoCtrlZ'),
		});
		this.addIcon(this.undoButton, 'undo-2');
		this.undoButton.addEventListener('click', () => this.store.undo());
		this.el.appendChild(this.undoButton);

		this.redoButton = makeEl(doc, 'button', 'ink-tool', {
			type: 'button',
			'aria-label': t('inkToolbarRedoCtrlShiftZ'),
			'data-tooltip': t('inkToolbarRedoCtrlShiftZ'),
		});
		this.addIcon(this.redoButton, 'redo-2');
		this.redoButton.addEventListener('click', () => this.store.redo());
		this.el.appendChild(this.redoButton);

		this.flyout = makeEl(doc, 'div', 'ink-stamp-flyout', {
			role: 'dialog',
			'aria-label': t('inkToolbarChooseAStamp'),
		});
		this.flyout.hidden = true;
		this.search = makeEl(doc, 'input', 'ink-stamp-search', {
			type: 'search',
			'aria-label': t('inkToolbarSearchStamps'),
			placeholder: t('inkToolbarSearchStamps'),
			autocomplete: 'off',
		});
		this.search.addEventListener('input', () => {
			this.query = this.search.value.trim();
			this.renderGrid();
		});
		this.flyout.appendChild(this.colourRow(t('inkInspectorStampColour')));
		this.flyout.appendChild(this.search);
		this.grid = makeEl(doc, 'div', 'ink-stamp-scroll');
		this.flyout.appendChild(this.grid);
		this.el.appendChild(this.flyout);
		this.renderGrid();

		this.brushFlyout = makeEl(doc, 'div', 'ink-brush-flyout', {
			role: 'dialog',
			'aria-label': t('inkToolbarChooseABrush'),
		});
		this.brushFlyout.hidden = true;
		this.brushSearch = makeEl(doc, 'input', 'ink-brush-search', {
			type: 'search',
			'aria-label': t('inkToolbarSearchBrushes'),
			placeholder: t('inkToolbarSearchBrushes'),
			autocomplete: 'off',
		});
		this.brushSearch.addEventListener('input', () => {
			this.brushQuery = this.brushSearch.value.trim();
			this.renderBrushes();
		});
		this.brushFlyout.appendChild(this.colourRow(t('inkToolbarBrushColour')));
		this.brushFlyout.appendChild(this.brushSearch);
		this.brushScroll = makeEl(doc, 'div', 'ink-brush-scroll');
		this.brushFlyout.appendChild(this.brushScroll);
		this.el.appendChild(this.brushFlyout);
		this.renderBrushes();

		parent.appendChild(this.el);
		this.unsubscribe = this.store.on('change', () => this.refresh());
		this.refresh();
	}

	/** Syncs active tool, undo/redo state, and the stamp flyout with the store. */
	refresh(): void {
		const tool = this.store.tool;
		for (const [id, btn] of this.toolButtons) {
			const active = id === tool;
			btn.setAttribute('aria-pressed', String(active));
			btn.classList.toggle('ink-tool-active', active);
		}
		this.undoButton.disabled = !this.store.canUndo;
		this.redoButton.disabled = !this.store.canRedo;
		this.flyout.hidden = tool !== 'stamp';
		this.syncStamps();
		this.brushFlyout.hidden = BRUSH_KIND[tool] === undefined;
		this.syncBrushes();
		this.syncColour();
	}

	/** The kind whose start style the flyout colour edits: stamp, or the active line tool's kind. */
	private colourKind(): 'stamp' | BrushKind | undefined {
		const tool = this.store.tool;
		return tool === 'stamp' ? 'stamp' : BRUSH_KIND[tool];
	}

	/**
	 * Colour row for a flyout: quick swatches plus the full picker with opacity. Edits the start
	 * style of the active tool, so the next stamp or line is drawn in it. Previews in the flyout
	 * take the same colour.
	 */
	private colourRow(label: string): HTMLElement {
		const row = makeEl(this.doc, 'div', 'ink-flyout-colour');
		const name = makeEl(this.doc, 'span', 'ink-flyout-colour-label');
		name.textContent = t('inkToolbarColour');
		row.appendChild(name);
		const quick = makeEl(this.doc, 'div', 'ink-flyout-swatches');
		const swatches: Array<{ colour: string; button: HTMLButtonElement }> = [];
		for (const colour of QUICK_COLOURS) {
			const button = makeEl(this.doc, 'button', 'ink-flyout-swatch', {
				type: 'button',
				'aria-label': `${label} ${colour}`,
				title: colour,
			});
			button.style.background = colour;
			button.addEventListener('click', () => this.setColour(colour, null));
			swatches.push({ colour, button });
			quick.appendChild(button);
		}
		row.appendChild(quick);
		const picker = new ColorPicker(row, {
			label,
			color: null,
			opacity: null,
			recent: this.store.recentColors(),
			showOpacity: true,
			onChange: (colour, opacity) => this.setColour(colour, opacity),
		});
		this.colourRows.push({ picker, swatches });
		return row;
	}

	private setColour(colour: string | null, opacity: number | null): void {
		if (!this.colourKind()) return;
		const patch: Partial<InkStyle> = {};
		if (colour !== null && colour !== 'none') patch.stroke = colour;
		if (opacity !== null) patch.strokeOpacity = opacity;
		if (Object.keys(patch).length) this.store.setCurrentStyle(patch);
	}

	private syncColour(): void {
		const kind = this.colourKind();
		if (!kind) return;
		const style = this.store.currentStyle(kind);
		for (const { picker, swatches } of this.colourRows) {
			picker.update({ color: style.stroke, opacity: style.strokeOpacity, recent: this.store.recentColors() });
			for (const { colour, button } of swatches) {
				const active = colour.toLowerCase() === String(style.stroke).toLowerCase();
				button.setAttribute('aria-pressed', String(active));
				button.classList.toggle('ink-flyout-swatch-active', active);
			}
		}
		// Thumbnails draw in currentColor, so the previews show the colour the next item will have.
		for (const el of [this.brushScroll, this.grid]) el.style.setProperty?.('--ink-flyout-colour', style.stroke);
	}

	destroy(): void {
		this.unsubscribe();
		for (const { picker } of this.colourRows) picker.destroy();
		this.el.remove();
	}

	private addIcon(btn: HTMLButtonElement, name: string): void {
		const slot = makeEl(this.doc, 'span', 'ink-icon');
		btn.appendChild(slot);
		this.host.icon(slot, name);
	}

	private renderGrid(): void {
		this.grid.replaceChildren();
		this.symbolButtons = [];
		if (this.query) {
			const found = searchSymbols(this.query);
			if (found.length === 0) {
				const none = makeEl(this.doc, 'p', 'ink-hint');
				none.textContent = t('inkToolbarNoStampsMatch0', this.query);
				this.grid.appendChild(none);
			} else {
				this.grid.appendChild(this.symbolGrid(found));
			}
		} else {
			for (const group of symbolsByCategory()) {
				if (group.symbols.length === 0) continue;
				const heading = makeEl(this.doc, 'h4', 'ink-stamp-heading');
				heading.textContent = group.category.name;
				this.grid.appendChild(heading);
				this.grid.appendChild(this.symbolGrid(group.symbols));
			}
		}
		this.syncStamps();
	}

	private symbolGrid(symbols: readonly InkSymbol[]): HTMLElement {
		const cells = makeEl(this.doc, 'div', 'ink-stamp-grid');
		for (const symbol of symbols) {
			const btn = makeEl(this.doc, 'button', 'ink-stamp-btn', {
				type: 'button',
				'aria-label': symbol.name,
				title: symbol.name,
				'data-symbol': symbol.id,
			});
			btn.appendChild(this.host.sanitizeSvg(symbolSvg(symbol.id, { size: 20 })));
			btn.addEventListener('click', () => this.store.setCurrentSymbol(symbol.id));
			this.symbolButtons.push({ id: symbol.id, button: btn });
			cells.appendChild(btn);
		}
		return cells;
	}

	private renderBrushes(): void {
		this.brushScroll.replaceChildren();
		this.brushButtons = [];
		this.brushScroll.appendChild(this.brushOption(null, t('iconNone'), t('inkNoBrush')));
		const query = this.brushQuery;
		if (query) {
			const found = BRUSHES.filter(brush => matchesBrush(brush, query));
			if (found.length === 0) {
				const none = makeEl(this.doc, 'p', 'ink-brush-empty');
				none.textContent = t('inkToolbarNoBrushesMatch0', query);
				this.brushScroll.appendChild(none);
			} else {
				for (const brush of found) this.brushScroll.appendChild(this.brushOption(brush.id, brush.name, brush.name));
			}
		} else {
			for (const group of brushesByCategory()) {
				if (group.brushes.length === 0) continue;
				const heading = makeEl(this.doc, 'h4', 'ink-brush-heading');
				heading.textContent = group.name;
				this.brushScroll.appendChild(heading);
				for (const brush of group.brushes) this.brushScroll.appendChild(this.brushOption(brush.id, brush.name, brush.name));
			}
		}
		this.syncBrushes();
	}

	/** One row of the brush list: a thumbnail and the name. `id` null is None. */
	private brushOption(id: string | null, name: string, label: string): HTMLButtonElement {
		const btn = makeEl(this.doc, 'button', 'ink-brush-btn', {
			type: 'button',
			'aria-label': label,
			title: label,
			'data-brush': id ?? 'none',
		});
		if (id === null) {
			btn.classList.add('ink-brush-none');
		} else {
			const thumb = makeEl(this.doc, 'span', 'ink-brush-thumb');
			thumb.appendChild(this.host.sanitizeSvg(brushPreviewSvg(id, { width: 56, height: 16, color: 'currentColor' })));
			btn.appendChild(thumb);
		}
		const text = makeEl(this.doc, 'span', 'ink-brush-name');
		text.textContent = name;
		btn.appendChild(text);
		btn.addEventListener('click', () => this.pickBrush(id));
		this.brushButtons.push({ id, button: btn });
		return btn;
	}

	/** Sets the brush for the active tool's kind. Does nothing for other tools. */
	private pickBrush(id: string | null): void {
		const kind = BRUSH_KIND[this.store.tool];
		if (!kind) return;
		this.store.setCurrentStyle(brushStylePatch(kind, this.store.currentStyle(kind), id));
	}

	private syncBrushes(): void {
		const kind = BRUSH_KIND[this.store.tool];
		const current = kind ? this.store.currentStyle(kind).brush : undefined;
		for (const { id, button } of this.brushButtons) {
			const active = id === null ? current === undefined : id === current;
			button.setAttribute('aria-pressed', String(active));
			button.classList.toggle('ink-brush-active', active);
		}
	}

	private syncStamps(): void {
		const current = this.store.currentSymbol();
		for (const { id, button } of this.symbolButtons) {
			const active = id === current;
			button.setAttribute('aria-pressed', String(active));
			button.classList.toggle('ink-stamp-active', active);
		}
	}
}
