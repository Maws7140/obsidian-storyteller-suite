import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Lists, modals and the graph share this class. Absolute positioning outside
// the graph draws one message over another.
describe('empty state positioning', () => {
    it('is absolute only inside the network graph', () => {
        const css = readFileSync('styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        const absolute = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
            .filter(([, , body]) => /position:\s*absolute/.test(body))
            .flatMap(([, selectors]) => selectors.split(',').map(s => s.trim()))
            .filter(s => /\.storyteller-empty-state(?![\w-])/.test(s));
        expect(absolute).toEqual(['.storyteller-graph-container > .storyteller-empty-state']);
    });
});
