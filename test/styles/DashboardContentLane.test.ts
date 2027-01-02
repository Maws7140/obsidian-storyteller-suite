import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, it } from 'vitest';

/**
 * The header and tab bar pad their contents inward. The content area under them
 * (filter row, entity list) has to start on the same line, or the list looks
 * shifted left of the tabs. This kept drifting because the gutter is set in
 * several places, so check each place the tab gutter is set.
 */

interface Block { prelude: string; body: string; children: Block[] }

function parseBlocks(css: string): Block[] {
    const blocks: Block[] = [];
    let i = 0;
    while (i < css.length) {
        const open = css.indexOf('{', i);
        if (open === -1) break;
        const semi = css.lastIndexOf(';', open);
        const close = css.lastIndexOf('}', open);
        const start = Math.max(semi, close, i - 1) + 1;
        let depth = 1;
        let j = open + 1;
        while (j < css.length && depth > 0) {
            if (css[j] === '{') depth++;
            else if (css[j] === '}') depth--;
            j++;
        }
        const prelude = css.slice(start, open).trim();
        const body = css.slice(open + 1, j - 1);
        blocks.push({ prelude, body, children: prelude.startsWith('@') ? parseBlocks(body) : [] });
        i = j;
    }
    return blocks;
}

/** Last value of `prop` across rules whose selector is exactly `selector`. */
function lastValue(blocks: Block[], selector: string, prop: string): string | undefined {
    let value: string | undefined;
    for (const block of blocks) {
        if (block.prelude.startsWith('@') || block.prelude !== selector) continue;
        for (const decl of block.body.split(';')) {
            const [name, ...rest] = decl.split(':');
            if (name?.trim() === prop) value = rest.join(':').trim();
        }
    }
    return value;
}

/** Inline-start value from a `padding` shorthand. */
function inlineStartOf(padding: string | undefined): string | undefined {
    if (!padding) return undefined;
    const parts = padding.split(/\s+/);
    return parts.length === 1 ? parts[0] : parts.length === 4 ? parts[3] : parts[1];
}

const css = readFileSync(resolve(__dirname, '../../styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const top = parseBlocks(css);

describe('dashboard content lane', () => {
    it('starts the content area on the same gutter as the tab bar', () => {
        const tabs = inlineStartOf(lastValue(top, '.storyteller-dashboard-tabs', 'padding'));
        const content = lastValue(top, '.storyteller-dashboard-content', 'padding-inline-start');
        expect(tabs).toBeDefined();
        expect(content).toBe(tabs);
    });

    it('keeps them matched in the narrow dashboard container query', () => {
        const narrow = top.filter(b => /^@container\s+storyteller-dashboard\s*\(max-width:\s*560px\)$/.test(b.prelude));
        expect(narrow.length).toBeGreaterThan(0);
        for (const query of narrow) {
            const tabs = lastValue(query.children, '.storyteller-dashboard-tabs', 'padding-inline');
            if (!tabs) continue;
            expect(lastValue(query.children, '.storyteller-dashboard-content', 'padding-inline-start')).toBe(tabs);
        }
    });
});
