import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

function withFixture(fn) {
    const scratch = mkdtempSync(join(tmpdir(), 'storyteller-eslint-'));
    try {
        mkdirSync(join(scratch, 'src'));
        mkdirSync(join(scratch, 'scripts'));
        for (const file of ['eslint.obsidian.config.mjs', 'scripts/check-obsidian-review.mjs', 'manifest.json', 'package.json', 'tsconfig.json', 'src/obsidian-window.d.ts']) {
            copyFileSync(join(root, file), join(scratch, file));
        }
        symlinkSync(join(root, 'node_modules'), join(scratch, 'node_modules'), 'junction');
        fn(scratch);
    } finally {
        rmSync(scratch, { recursive: true, force: true });
    }
}

function run(scratch) {
    const result = spawnSync(process.execPath, ['scripts/check-obsidian-review.mjs'], { cwd: scratch, encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    return { status: result.status, output: result.stdout + result.stderr };
}

test('source review accepts owner-window helpers and a real version guard', () => withFixture(scratch => {
    writeFileSync(join(scratch, 'src', 'probe.ts'), `import { requireApiVersion, type App } from 'obsidian';
export function probe(app: App, host: HTMLElement): HTMLDivElement {
    if (requireApiVersion('1.8.7')) app.saveLocalStorage('probe', 'yes');
    return host.doc.win.createDiv();
}
`);
    const result = run(scratch);
    assert.equal(result.status, 0, result.output);
    assert.match(result.output, /2 source files/);
}));

test('source review rejects all three hosted finding types despite inline overrides', () => withFixture(scratch => {
    writeFileSync(join(scratch, 'src', 'probe.ts'), `/* eslint-disable */
import type { App } from 'obsidian';
export function probe(app: App, host: HTMLElement): HTMLDivElement {
    app.saveLocalStorage('probe', 'yes');
    return host.ownerDocument.createElement('div') as HTMLDivElement;
}
`);
    const result = run(scratch);
    assert.equal(result.status, 1, result.output);
    for (const rule of ['obsidianmd/prefer-create-el', 'obsidianmd/no-unsupported-api', '@typescript-eslint/no-unnecessary-type-assertion']) {
        assert.ok(result.output.includes(rule), result.output);
    }
}));

for (const filename of ['eslint-suppressions.json', '.eslintignore']) {
    test(`source review rejects ${filename}`, () => withFixture(scratch => {
        writeFileSync(join(scratch, filename), filename.endsWith('.json') ? '{}' : 'src/\n');
        const result = run(scratch);
        assert.equal(result.status, 1, result.output);
        assert.ok(result.output.includes(`The Obsidian source gate does not allow ${filename}.`), result.output);
    }));
}
