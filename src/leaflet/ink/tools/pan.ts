/**
 * Pan tool: the map drags normally. Nothing is drawn and no clicks are taken.
 *
 * Pure TypeScript: no Obsidian imports.
 */
import type { InkToolId } from '../storeTypes';
import type { InkTool, InkToolContext } from './types';

export class PanTool implements InkTool {
	readonly id: InkToolId = 'pan';
	private ctx: InkToolContext | undefined;
	private dragWas = true;

	activate(ctx: InkToolContext): void {
		this.deactivate();
		this.ctx = ctx;
		// The grab cursor is a CSS class (.ink-pan-active), not an inline style.
		ctx.map.getContainer().classList.add('ink-pan-active');
		this.dragWas = ctx.map.dragging.enabled();
		ctx.map.dragging.enable();
	}

	deactivate(): void {
		const ctx = this.ctx;
		if (!ctx) return;
		ctx.map.dragging[this.dragWas ? 'enable' : 'disable']();
		ctx.map.getContainer().classList.remove('ink-pan-active');
		this.ctx = undefined;
	}
}
