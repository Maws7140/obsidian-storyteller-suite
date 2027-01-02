import { PlatformUtils } from '../../utils/PlatformUtils';

export interface DashboardStateSnapshot {
    searchValue: string;
    searchWasFocused: boolean;
    selectionStart: number | null;
    selectionEnd: number | null;
    selectionDirection: HTMLInputElement['selectionDirection'];
}

export function captureDashboardStateSnapshot(searchInput: HTMLInputElement | null): DashboardStateSnapshot {
    return {
        searchValue: searchInput?.value ?? '',
        searchWasFocused: searchInput?.ownerDocument.activeElement === searchInput,
        selectionStart: searchInput?.selectionStart ?? null,
        selectionEnd: searchInput?.selectionEnd ?? null,
        selectionDirection: searchInput?.selectionDirection ?? null,
    };
}

export function restoreDesktopDashboardSearch(
    snapshot: DashboardStateSnapshot,
    previousInput: HTMLInputElement,
    searchInput: HTMLInputElement | null,
    allowFocus: boolean,
): boolean {
    const doc = previousInput.ownerDocument;
    if (previousInput.isConnected || !searchInput?.isConnected || searchInput.ownerDocument !== doc) return false;
    // An already active or populated replacement belongs to the user, not to the old render.
    if (doc.activeElement === searchInput || searchInput.value !== '') return true;

    // The list already rendered using the live filter. Restore only what was visible in the field.
    searchInput.value = snapshot.searchValue;
    if (allowFocus && snapshot.searchWasFocused && doc.hasFocus() && doc.activeElement === doc.body) {
        searchInput.focus({ preventScroll: true });
        if (snapshot.selectionStart !== null && snapshot.selectionEnd !== null && searchInput.selectionStart !== null) {
            searchInput.setSelectionRange(snapshot.selectionStart, snapshot.selectionEnd, snapshot.selectionDirection ?? undefined);
        }
    }
    return true;
}

export function restoreDashboardStateSnapshot(
    snapshot: DashboardStateSnapshot,
    getSearchInput: () => HTMLInputElement | null,
    onRestoreValue: (value: string) => void,
    shouldRefocus: () => boolean
): void {
    if (!PlatformUtils.isMobile() || (!snapshot.searchValue && !snapshot.searchWasFocused)) {
        return;
    }

    window.setTimeout(() => {
        const searchInput = getSearchInput();
        if (!searchInput) {
            return;
        }

        if (snapshot.searchValue) {
            searchInput.value = snapshot.searchValue;
            onRestoreValue(snapshot.searchValue.toLowerCase());
        }

        if (snapshot.searchWasFocused && shouldRefocus()) {
            searchInput.focus();
        }
    }, 100);
}
