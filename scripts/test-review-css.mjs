import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const stylelintPackage = import.meta.resolve('stylelint/package.json');
const { bin } = JSON.parse(readFileSync(new URL(stylelintPackage), 'utf8'));
const cli = fileURLToPath(new URL(bin.stylelint, stylelintPackage));
const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function lintCss(input) {
    // Use the production script's CLI options with a scratch stylesheet on stdin.
    const command = /^stylelint (.+?) "\*\*\/\*\.css" /u.exec(scripts['lint:obsidian:css']);
    assert.ok(command, 'CSS review script should invoke Stylelint with the source CSS glob');
    const result = spawnSync(process.execPath, [cli, ...command[1].split(' '), '--stdin', '--stdin-filename', 'styles.css'], {
        cwd: root,
        input,
        encoding: 'utf8',
    });
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    return { status: result.status, output: result.stderr };
}

test('CSS review accepts normal theme-aware declarations', () => {
    const result = lintCss('.storyteller-probe { color: var(--text-normal); border-color: #c00; }');
    assert.equal(result.status, 0, result.output);
});

test('CSS review rejects warnings even under a disable comment', () => {
    const result = lintCss('/* stylelint-disable */ .storyteller-probe { color: red !important; }');
    assert.equal(result.status, 2, result.output);
    assert.match(result.output, /declaration-no-important/);
    assert.match(result.output, /color-named/);
    assert.match(result.output, /Max warnings exceeded/u);
});

test('CSS review rejects partially supported clipping and duplicate declarations', () => {
    const result = lintCss('.storyteller-probe { clip-path: polygon(50% 0, 100% 100%, 0 100%); color: #000; color: #fff; }');
    assert.equal(result.status, 2, result.output);
    assert.match(result.output, /css-clip-path/);
    assert.match(result.output, /plugin\/no-unsupported-browser-features/);
    assert.match(result.output, /declaration-block-no-duplicate-properties/);
});

test('CSS review rejects external URLs', () => {
    const result = lintCss('.storyteller-probe { background-image: url("https://example.invalid/probe.svg"); }');
    assert.equal(result.status, 2, result.output);
    assert.match(result.output, /function-url-scheme-disallowed-list/);
});

for (const filename of ['.stylelintignore', 'stylelint-suppressions.json']) {
    test(`CSS review rejects ${filename}`, () => {
        const scratch = mkdtempSync(join(tmpdir(), 'storyteller-stylelint-'));
        try {
            const config = join(scratch, 'stylelint.obsidian.config.mjs');
            copyFileSync(join(root, 'stylelint.obsidian.config.mjs'), config);
            copyFileSync(join(root, 'manifest.json'), join(scratch, 'manifest.json'));
            writeFileSync(join(scratch, filename), filename.endsWith('.json') ? '{}' : '**/*.css\n');
            const result = spawnSync(process.execPath, [config], { cwd: scratch, encoding: 'utf8' });
            assert.ifError(result.error);
            assert.equal(result.status, 1, result.stderr);
            assert.ok(result.stderr.includes(`The Obsidian CSS gate does not allow ${filename}.`), result.stderr);
        } finally {
            rmSync(scratch, { recursive: true, force: true });
        }
    });
}
