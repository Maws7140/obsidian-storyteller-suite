import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Exercise the actual method without loading Obsidian's application runtime.
const source = ts.createSourceFile('DashboardView.ts', readFileSync(new URL('../../src/views/DashboardView.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
const dashboard = source.statements.find((node): node is ts.ClassDeclaration => ts.isClassDeclaration(node) && node.name?.text === 'DashboardView');
const method = dashboard?.members.find(node => ts.isMethodDeclaration(node) && node.name.getText(source) === 'createTabButtonEl');
if (!method) throw new Error('Missing DashboardView.createTabButtonEl');
const compiled = ts.transpileModule(`class Tabs { ${method.getText(source)} }`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;

function tabStyles(layout: string): Record<string, string> {
    const element = () => {
        const styles: Record<string, string> = {};
        return {
            styles, dataset: {}, setAttribute: () => undefined, appendChild: () => undefined, addEventListener: () => undefined,
            setCssStyles: (next: Record<string, string>) => { Object.assign(styles, next); },
        };
    };
    vi.stubGlobal('createEl', element);
    vi.stubGlobal('createSpan', element);
    const Tabs = new Function(`${compiled}; return Tabs;`)() as new () => Record<string, unknown>;
    const view = Object.assign(new Tabs(), { getDashboardLayoutMode: () => layout, isSimplifiedMobileDashboard: () => true });
    return (view.createTabButtonEl as (tab: unknown, mode: string) => ReturnType<typeof element>)({ id: 'network', label: 'Network Graph' }, 'compact').styles;
}

afterEach(() => vi.unstubAllGlobals());

describe('dashboard tab width', () => {
    it.each(['phone', 'tablet-portrait', 'tablet-landscape'])('fits its label on %s', layout => {
        expect(tabStyles(layout)).toMatchObject({ flex: '0 0 auto', minWidth: 'max-content' });
        expect(tabStyles(layout).maxWidth).toBeUndefined();
    });

    it('keeps the bounded desktop width', () => {
        expect(tabStyles('desktop')).toMatchObject({ flex: '0 1 auto', minWidth: '96px', maxWidth: '220px' });
    });
});
