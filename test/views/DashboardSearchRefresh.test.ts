import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    captureDashboardStateSnapshot,
    restoreDashboardStateSnapshot,
    restoreDesktopDashboardSearch,
} from '../../src/views/dashboard/DashboardStateSnapshot';
import { PlatformUtils } from '../../src/utils/PlatformUtils';

function fixture(value = 'Harbor') {
    const body = {};
    const doc = { body, activeElement: body, hasFocus: vi.fn(() => true) };
    const input = (text: string, isConnected: boolean) => {
        const el = {
            ownerDocument: doc, value: text, isConnected,
            selectionStart: Math.min(3, text.length), selectionEnd: Math.min(3, text.length), selectionDirection: 'none',
            focus: vi.fn(() => { doc.activeElement = el; }),
            setSelectionRange: vi.fn(),
        };
        return el;
    };
    const previous = input(value, true);
    const replacement = input('', false);
    doc.activeElement = previous;
    const asInput = (el: typeof previous) => el as unknown as HTMLInputElement;
    const capture = () => captureDashboardStateSnapshot(asInput(previous));
    const swap = () => {
        if (doc.activeElement === previous) doc.activeElement = body;
        previous.isConnected = false;
        replacement.isConnected = true;
    };
    const restore = (snapshot: ReturnType<typeof capture>, allowFocus = true) =>
        restoreDesktopDashboardSearch(snapshot, asInput(previous), asInput(replacement), allowFocus);
    return { previous, replacement, doc, capture, swap, restore, asInput };
}

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('desktop dashboard search during a refresh', () => {
    it.each(['Harbor', ''])('keeps focus and the caret for query %j', value => {
        const { replacement, swap, capture, restore, doc } = fixture(value);
        const snapshot = capture();
        swap();
        expect(restore(snapshot)).toBe(true);
        expect(replacement.value).toBe(value);
        expect(doc.activeElement).toBe(replacement);
        expect(replacement.focus).toHaveBeenCalledWith({ preventScroll: true });
        expect(replacement.setSelectionRange).toHaveBeenCalledWith(Math.min(3, value.length), Math.min(3, value.length), 'none');
    });

    it('keeps edits made during the read and preserves a backward selection', () => {
        const { previous, replacement, swap, capture, restore } = fixture();
        previous.value = 'Harbor Watch';
        previous.selectionStart = 2;
        previous.selectionEnd = 7;
        previous.selectionDirection = 'backward';
        const snapshot = capture();
        swap();
        restore(snapshot);
        expect(replacement.value).toBe('Harbor Watch');
        expect(replacement.setSelectionRange).toHaveBeenCalledWith(2, 7, 'backward');
    });

    it.each([false, true])('leaves the editor focused when focus moves (after capture: %s)', afterCapture => {
        const { replacement, swap, capture, restore, doc } = fixture();
        const editor = {};
        if (!afterCapture) doc.activeElement = editor;
        const snapshot = capture();
        swap();
        if (afterCapture) doc.activeElement = editor;
        restore(snapshot);
        expect(doc.activeElement).toBe(editor);
        expect(replacement.value).toBe('Harbor');
        expect(replacement.focus).not.toHaveBeenCalled();
    });

    it('does not refocus a background window or a late legacy replacement', () => {
        const { replacement, swap, capture, restore, doc } = fixture();
        const snapshot = capture();
        swap();
        doc.hasFocus.mockReturnValue(false);
        restore(snapshot);
        expect(replacement.focus).not.toHaveBeenCalled();
        replacement.value = '';
        doc.hasFocus.mockReturnValue(true);
        restore(snapshot, false);
        expect(replacement.value).toBe('Harbor');
        expect(replacement.focus).not.toHaveBeenCalled();
    });

    it('ignores uncommitted and foreign-window replacements, and never overwrites a new query', () => {
        const { replacement, swap, capture, restore } = fixture();
        const snapshot = capture();
        expect(restore(snapshot)).toBe(false);
        swap();
        const doc = replacement.ownerDocument;
        replacement.ownerDocument = { ...doc };
        expect(restore(snapshot)).toBe(false);
        replacement.ownerDocument = doc;
        replacement.value = 'New query';
        expect(restore(snapshot)).toBe(true);
        expect(replacement.value).toBe('New query');
        expect(replacement.focus).not.toHaveBeenCalled();
    });
});

it('still restores mobile search without reopening the simplified mobile keyboard', () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { setTimeout });
    vi.spyOn(PlatformUtils, 'isMobile').mockReturnValue(true);
    const { replacement, capture, asInput, swap } = fixture();
    const snapshot = capture();
    swap();
    const setFilter = vi.fn();
    restoreDashboardStateSnapshot(snapshot, () => asInput(replacement), setFilter, () => false);
    vi.runAllTimers();
    expect(replacement.value).toBe('Harbor');
    expect(setFilter).toHaveBeenCalledWith('harbor');
    expect(replacement.focus).not.toHaveBeenCalled();
});
