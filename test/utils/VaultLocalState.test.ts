import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { requireApiVersion, type App } from 'obsidian';
import { readVaultLocalState, writeVaultLocalState } from '../../src/utils/VaultLocalState';

vi.mock('obsidian', () => ({ requireApiVersion: vi.fn() }));

const supported = vi.mocked(requireApiVersion);
const key = 'draft';
const fallback = new Map<string, string>();

function vault(path: string) {
    const native = new Map<string, unknown>();
    const saveLocalStorage = vi.fn((k: string, value: unknown) => {
        if (value == null) native.delete(k);
        else native.set(k, JSON.parse(JSON.stringify(value)));
    });
    const loadLocalStorage = vi.fn((k: string) => native.get(k) ?? null);
    const app = {
        vault: { getName: () => 'Same name', adapter: { getResourcePath: () => `app://vault/${path}?${Date.now()}` } },
        saveLocalStorage, loadLocalStorage,
    } as unknown as App;
    return { app, saveLocalStorage, loadLocalStorage, native };
}

beforeEach(() => {
    supported.mockReset().mockReturnValue(false);
    fallback.clear();
    vi.stubGlobal('window', { localStorage: {
        getItem: (k: string) => fallback.get(k) ?? null,
        setItem: (k: string, v: string) => fallback.set(k, v),
        removeItem: (k: string) => fallback.delete(k),
    } });
});

afterEach(() => vi.unstubAllGlobals());

describe('vault-local drafts and layout', () => {
    it('keeps older-host state through reopen without leaking to a same-named vault', () => {
        const first = vault('first/Same%20name');
        writeVaultLocalState(first.app, key, 'unsaved draft');
        writeVaultLocalState(first.app, 'layout', { railTab: 'log' });
        const reopened = vault('first/Same%20name');
        expect(readVaultLocalState(reopened.app, key)).toBe('unsaved draft');
        expect(readVaultLocalState(reopened.app, 'layout')).toEqual({ railTab: 'log' });
        expect(readVaultLocalState(vault('second/Same%20name').app, key)).toBeNull();
        expect(reopened.loadLocalStorage).not.toHaveBeenCalled();
        expect(first.saveLocalStorage).not.toHaveBeenCalled();
    });

    it('reads existing native state and migrates fallback edits only once after an upgrade', () => {
        const { app, native, saveLocalStorage } = vault('first');
        native.set('layout', { railTab: 'party' });
        writeVaultLocalState(app, key, 'offline draft');
        supported.mockReturnValue(true);
        expect(readVaultLocalState(app, 'layout')).toEqual({ railTab: 'party' });
        expect(readVaultLocalState(app, key)).toBe('offline draft');
        expect(readVaultLocalState(app, key)).toBe('offline draft');
        expect(saveLocalStorage).toHaveBeenCalledOnce();
        expect(saveLocalStorage).toHaveBeenCalledWith(key, 'offline draft');
        expect(fallback.size).toBe(0);
    });

    it('does not resurrect a cleared draft on upgrade', () => {
        const { app, native } = vault('first');
        native.set(key, 'older native draft');
        writeVaultLocalState(app, key, null);
        supported.mockReturnValue(true);
        expect(readVaultLocalState(app, key)).toBeNull();
        expect(native.has(key)).toBe(false);
        expect(fallback.size).toBe(0);
    });

    it('retains a fallback draft if the native write silently fails', () => {
        const { app, saveLocalStorage } = vault('first');
        writeVaultLocalState(app, key, 'keep me');
        supported.mockReturnValue(true);
        saveLocalStorage.mockImplementationOnce(() => {});
        expect(readVaultLocalState(app, key)).toBe('keep me');
        expect(fallback.size).toBe(1);
        expect(readVaultLocalState(app, key)).toBe('keep me');
        expect(fallback.size).toBe(0);
    });

    it('falls back to native state when old storage is malformed or unavailable', () => {
        const { app, native } = vault('first');
        writeVaultLocalState(app, key, 'first');
        for (const k of fallback.keys()) fallback.set(k, '{invalid JSON');
        native.set(key, 'native');
        supported.mockReturnValue(true);
        expect(readVaultLocalState(app, key)).toBe('native');
        vi.unstubAllGlobals();
        expect(readVaultLocalState(app, key)).toBe('native');
    });
});
