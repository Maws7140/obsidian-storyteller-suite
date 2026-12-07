import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Exercise the actual method without loading Obsidian's application runtime.
const source = ts.createSourceFile('DashboardView.ts', readFileSync(new URL('../../src/views/DashboardView.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
const dashboard = source.statements.find((node): node is ts.ClassDeclaration => ts.isClassDeclaration(node) && node.name?.text === 'DashboardView');
const method = dashboard?.members.find(node => ts.isMethodDeclaration(node) && node.name.getText(source) === 'restoreTabScroll');
if (!method) throw new Error('Missing DashboardView.restoreTabScroll');
const compiled = ts.transpileModule(`class NativeNavigation { ${method.getText(source)} }`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
const NativeNavigation = new Function(`${compiled}; return NativeNavigation;`)() as new () => {
    activeTabId: string;
    renderSeq: number;
    tabContentContainer: { scrollTop: number; querySelector: (selector: string) => { scrollTop: number } | null };
    _tabScrollPositions: Map<string, { top: number; targetSelector?: string }>;
    restoreTabScroll: (tabId: string) => Promise<void>;
};

function fixture() {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('window', {
        requestAnimationFrame: (callback: FrameRequestCallback) => frames.push(callback),
    });
    const nested = { scrollTop: 0 };
    const view = new NativeNavigation();
    view.activeTabId = 'characters';
    view.renderSeq = 1;
    view._tabScrollPositions = new Map([['characters', { top: 75, targetSelector: '.results' }]]);
    view.tabContentContainer = { scrollTop: 0, querySelector: selector => selector === '.results' ? nested : null };
    const flushFrame = () => frames.shift()?.(0);
    return { view, nested, flushFrame };
}

afterEach(() => vi.unstubAllGlobals());

describe('dashboard navigation ownership', () => {
    it('restores scroll for the current tab', async () => {
        const { view, nested, flushFrame } = fixture();
        const pending = view.restoreTabScroll('characters');
        expect(nested.scrollTop).toBe(0);
        flushFrame();
        await pending;
        expect(nested.scrollTop).toBe(75);
    });

    it.each(['locations', 'characters'])('discards a stale scroll callback after navigation ends on %s', async activeTabId => {
        const { view, nested, flushFrame } = fixture();
        const pending = view.restoreTabScroll('characters');
        view.activeTabId = activeTabId;
        view.renderSeq += activeTabId === 'characters' ? 2 : 1; // A → B → A also invalidates the callback.
        nested.scrollTop = 40;
        flushFrame();
        await pending;
        expect(nested.scrollTop).toBe(40);
        expect(view.tabContentContainer.scrollTop).toBe(0);
    });
});
