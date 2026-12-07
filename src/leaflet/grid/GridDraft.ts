import type { Cell, PlacementGrid } from './GridModel';

interface GridDraft {
    base: string;
    locationId: string;
    cells: Cell[];
    label: string;
    labelCell?: Cell;
    presets?: PlacementGrid['presets'];
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCell(value: unknown): value is Cell {
    return typeof value === 'string' && /^\d+,\d+$/.test(value);
}

function isPresets(value: unknown): value is PlacementGrid['presets'] {
    return isRecord(value) && Object.values(value).every(radius =>
        typeof radius === 'number' && Number.isFinite(radius),
    );
}

export function parseGridDraft(text: string): GridDraft | undefined {
    let value: unknown;
    try {
        value = JSON.parse(text);
    } catch {
        return undefined;
    }
    if (!isRecord(value)) return undefined;
    const { base, locationId, cells, label, labelCell, presets } = value;
    if (typeof base !== 'string' || typeof locationId !== 'string' || typeof label !== 'string' ||
        !Array.isArray(cells) || !cells.every(isCell) ||
        (labelCell !== undefined && !isCell(labelCell)) ||
        (presets !== undefined && !isPresets(presets))) return undefined;
    return { base, locationId, cells, label, labelCell, presets };
}
