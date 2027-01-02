import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(process.cwd());
const localesDir = join(repoRoot, 'src', 'i18n', 'locales');

const readLocale = (code: string): Record<string, string> =>
    JSON.parse(readFileSync(join(localesDir, `${code}.json`), 'utf8'));

const english = readLocale('en');
const englishKeys = Object.keys(english);
const codes = readdirSync(localesDir).filter(file => file.endsWith('.json')).map(file => file.slice(0, -5)).sort();

const placeholders = (value: string): Set<string> =>
    new Set([...value.matchAll(/\{([^{}]*)\}/g)].map(match => match[1]));

function sourceText(dir: string): string {
    const parts: string[] = [];
    for (const entry of readdirSync(dir)) {
        if (entry === 'node_modules' || entry === '.git') continue;
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) parts.push(sourceText(full));
        else if (full.endsWith('.ts') || full.endsWith('.mts')) parts.push(readFileSync(full, 'utf8'));
    }
    return parts.join('\n');
}

const referenced = sourceText(join(repoRoot, 'src')) + sourceText(join(repoRoot, 'test'));

describe('locale files', () => {
    it('ships every locale the code registers and registers every locale it ships', () => {
        const registry = readFileSync(join(repoRoot, 'src', 'i18n', 'strings.ts'), 'utf8');
        const block = registry.match(/const languageRegistry: Record<string, Record<string, string>> = \{([\s\S]*?)\};/);
        expect(block).toBeTruthy();
        const registered = [...block![1].matchAll(/^\s{2}([a-zA-Z-]+):\s/gm)].map(match => match[1]).sort();
        expect(registered).toEqual(codes);
    });

    it('never translates a key that English does not define', () => {
        for (const code of codes) {
            const locale = readLocale(code);
            const stray = Object.keys(locale).filter(key => !(key in english));
            expect(stray, `${code}.json has keys that are not in en.json: ${stray.join(', ')}`).toEqual([]);
        }
    });

    it('keeps every Chinese display string in step with English', () => {
        const zh = readLocale('zh');
        const missing = englishKeys.filter(key => !(key in zh));
        expect(missing, `zh.json is missing: ${missing.join(', ')}`).toEqual([]);
    });

    it('keeps the placeholders of every translation', () => {
        for (const code of codes) {
            const locale = readLocale(code);
            for (const key of Object.keys(locale)) {
                const source = placeholders(english[key] ?? '');
                const translated = placeholders(locale[key]);
                const missing = [...source].filter(token => !translated.has(token));
                const invented = [...translated].filter(token => !source.has(token));
                expect(missing, `${code}.json "${key}" dropped placeholders: ${missing.join(', ')}`).toEqual([]);
                expect(invented, `${code}.json "${key}" uses placeholders English does not have: ${invented.join(', ')}`).toEqual([]);
            }
        }
    });

    it('writes each key once, so JSON parsing cannot silently drop a duplicate', () => {
        for (const code of codes) {
            const raw = readFileSync(join(localesDir, `${code}.json`), 'utf8');
            const duplicates = [...raw.matchAll(/^\s{2}"([^"]+)":/gm)].map(match => match[1]);
            const seen = new Set<string>();
            const repeated = duplicates.filter(key => (seen.has(key) ? true : (seen.add(key), false)));
            expect(repeated, `${code}.json repeats: ${repeated.join(', ')}`).toEqual([]);
        }
    });

    it('gives every English key a caller', () => {
        const unused = englishKeys.filter(key => !referenced.includes(`'${key}'`) && !referenced.includes(`"${key}"`));
        expect(unused, `en.json defines keys nothing uses: ${unused.join(', ')}`).toEqual([]);
    });

    it('documents the real coverage in the README', () => {
        const readme = readFileSync(join(repoRoot, 'README.md'), 'utf8');
        const documented = [...readme.matchAll(/^\|\s*`([a-zA-Z-]+)`\s*\|[^|\n]*\|\s*(\d+)\s*\/\s*(\d+)\s*\(\s*(\d+)%\s*\)\s*\|/gm)]
            .map(([, code, translated, total, percent]) => ({ code, translated: Number(translated), total: Number(total), percent: Number(percent) }))
            .sort((a, b) => a.code.localeCompare(b.code));
        const actual = codes.map(code => {
            const locale = readLocale(code);
            const translated = englishKeys.filter(key => key in locale).length;
            return { code, translated, total: englishKeys.length, percent: Math.round((translated / englishKeys.length) * 100) };
        });
        expect(documented).toEqual(actual);
    });
});
