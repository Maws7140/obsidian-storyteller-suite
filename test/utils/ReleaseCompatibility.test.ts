import { describe, expect, it, vi } from 'vitest';
import { requireApiVersion, type ButtonComponent } from 'obsidian';

vi.mock('obsidian', async (importOriginal) => ({
    ...await importOriginal<typeof import('obsidian')>(),
    requireApiVersion: vi.fn(() => false),
}));
import { parseGridDraft } from '../../src/leaflet/grid/GridDraft';
import { setButtonDestructive } from '../../src/utils/ButtonStyles';
import { removeFrontmatterEntryById } from '../../src/utils/FrontmatterFields';

it('uses the supported destructive button API or falls back to its legacy class', () => {
    const supported = vi.mocked(requireApiVersion);
    const addClass = vi.fn();
    const legacy = { buttonEl: { addClass } } as unknown as ButtonComponent;
    expect(setButtonDestructive(legacy)).toBe(legacy);
    expect(addClass).toHaveBeenCalledWith('mod-warning');
    addClass.mockClear();
    const modern = { buttonEl: { addClass }, setDestructive: vi.fn(() => modern) };
    expect(setButtonDestructive(modern as unknown as ButtonComponent)).toBe(modern);
    expect(modern.setDestructive).not.toHaveBeenCalled();
    expect(addClass).toHaveBeenCalledWith('mod-warning');
    addClass.mockClear();
    supported.mockReturnValueOnce(true);
    expect(setButtonDestructive(modern as unknown as ButtonComponent)).toBe(modern);
    expect(supported).toHaveBeenCalledWith('1.13.0');
    expect(modern.setDestructive).toHaveBeenCalledOnce();
    expect(addClass).not.toHaveBeenCalled();
});

describe('saved grid drafts', () => {
    const draft = { base: 'abc', locationId: 'port', cells: ['1,2'], label: 'Port', labelCell: '1,2', presets: { port: 2 } };
    it('round trips a draft from local storage', () => {
        expect(parseGridDraft(JSON.stringify(draft))).toEqual(draft);
    });
    it.each([null, { cells: ['bad'] }, { labelCell: 3 }, { presets: { port: 'bad' } }])('rejects malformed drafts: %j', (patch) => {
        const input = patch ? { ...draft, ...patch } : patch;
        expect(parseGridDraft(JSON.stringify(input))).toBeUndefined();
    });
});

it('removes only the matching map binding and preserves other entries', () => {
    const other = { mapId: 'b', coordinates: [1, 2] };
    const fm = { mapBindings: [null, { mapId: 'a' }, other], unknown: 'keep' };
    removeFrontmatterEntryById(fm, 'mapBindings', 'a', 'mapId');
    expect(fm).toEqual({ mapBindings: [null, other], unknown: 'keep' });
});
