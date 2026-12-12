import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = fileURLToPath(new URL('..', import.meta.url));
export const localesDir = join(repoRoot, 'src', 'i18n', 'locales');

export function readLocale(name) {
    return JSON.parse(readFileSync(join(localesDir, `${name}.json`), 'utf8'));
}

export function localeCodes() {
    return readdirSync(localesDir)
        .filter(file => file.endsWith('.json'))
        .map(file => file.slice(0, -'.json'.length))
        .sort();
}

export function placeholders(value) {
    return new Set([...String(value).matchAll(/\{\w+\}/g)].map(match => match[0]));
}

function sourceFiles(dir) {
    const files = [];
    for (const entry of readdirSync(dir)) {
        if (entry === 'node_modules' || entry === '.git') continue;
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) files.push(...sourceFiles(full));
        else if (full.endsWith('.ts') || full.endsWith('.mts')) files.push(full);
    }
    return files;
}

export function usedKeys() {
    const text = sourceFiles(join(repoRoot, 'src'))
        .concat(sourceFiles(join(repoRoot, 'test')))
        .map(file => readFileSync(file, 'utf8'))
        .join('\n');
    return key => text.includes(`'${key}'`) || text.includes(`"${key}"`);
}

export function coverage(english, locale) {
    const missing = Object.keys(english).filter(key => !(key in locale));
    const stale = Object.keys(locale).filter(key => !(key in english));
    const total = Object.keys(english).length;
    return { total, translated: total - missing.length, missing, stale, percent: Math.round(((total - missing.length) / total) * 100) };
}
