import { requireApiVersion, type App } from 'obsidian';

function legacyKey(app: App, key: string): string {
    // A vault name alone can collide with another vault of the same name.
    // The resource URL path identifies the vault root without a cache buster.
    const path = new URL(app.vault.adapter.getResourcePath('')).pathname;
    return `storyteller-local:${JSON.stringify([app.vault.getName(), path, key])}`;
}

/** Device-local state only. Before 1.8.7 there is no supported vault-local storage API. */
export function writeVaultLocalState(app: App, key: string, value: object | string | null): void {
    if (requireApiVersion('1.8.7')) {
        app.saveLocalStorage(key, value);
        // Obsidian may silently ignore a failed storage write. Preserve the old
        // copy rather than discarding it if the new value was not stored.
        const saved: unknown = app.loadLocalStorage(key);
        if (value === null ? saved != null : JSON.stringify(saved) !== JSON.stringify(value)) {
            throw new Error('Could not save vault-local state.');
        }
        try {
            window.localStorage.removeItem(legacyKey(app, key));
        } catch { /* native storage is already up to date */ }
    } else {
        // Keep a null as a deletion marker across an upgrade, so a previously
        // saved native draft cannot reappear after the user cancels it.
        window.localStorage.setItem(legacyKey(app, key), JSON.stringify(value));
    }
}

export function readVaultLocalState(app: App, key: string): unknown {
    let legacy: object | string | null | undefined;
    try {
        const raw = window.localStorage.getItem(legacyKey(app, key));
        if (raw !== null) {
            const parsed: unknown = JSON.parse(raw);
            if (parsed === null || typeof parsed === 'string' || typeof parsed === 'object') legacy = parsed;
        }
    } catch { /* unavailable storage or invalid legacy JSON */ }

    if (legacy !== undefined) {
        if (requireApiVersion('1.8.7')) {
            try { writeVaultLocalState(app, key, legacy); } catch { /* retry migration on next read */ }
        }
        return legacy;
    }
    if (requireApiVersion('1.8.7')) return app.loadLocalStorage(key);
    return null;
}
