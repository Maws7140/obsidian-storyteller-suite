import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { checkRelease, readJson } from './check-release.mjs';

const prepare = fileURLToPath(new URL('prepare-release.js', import.meta.url));
const json = (file, value) => writeFileSync(file, JSON.stringify(value));

test('prepare updates all version files without raising the Obsidian floor; verify rejects stale or empty output', () => {
    const cwd = process.cwd();
    const dir = mkdtempSync(path.join(tmpdir(), 'storyteller-release-'));
    try {
        process.chdir(dir);
        json('manifest.json', { id: 'storyteller-suite', version: '2.0.1', minAppVersion: '1.7.2', isDesktopOnly: false });
        json('package.json', { name: 'storyteller-suite', version: '2.0.1' });
        json('package-lock.json', { version: '2.0.1', packages: { '': { version: '2.0.1' } } });
        json('versions.json', { '2.0.1': '1.7.2' });
        writeFileSync('CHANGELOG.md', '# Changelog\n\n## 2.0.1\n\n- Previous release.\n');
        writeFileSync('notes.md', '- Literal `$&`, quotes, and backticks.\n');
        const run = (...args) => spawnSync(process.execPath, [prepare, ...args], { encoding: 'utf8' });
        assert.equal(run('v2.0.2', 'notes.md').status, 1);
        assert.equal(run('1.9.9', 'notes.md').status, 1);
        const result = run('2.0.2', 'notes.md');
        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(checkRelease('2.0.2'), {
            version: '2.0.2', minAppVersion: '1.7.2', notes: '- Literal `$&`, quotes, and backticks.',
        });
        assert.equal(readJson('versions.json')['2.0.1'], '1.7.2');
        assert.equal(run('2.0.2', 'notes.md').status, 1);
        assert.throws(() => checkRelease('2.0.1'), /expected 2\.0\.1/);
        assert.throws(() => checkRelease('2.0.2', true), /main\.js/);
        writeFileSync('main.js', '/* artifact */');
        writeFileSync('styles.css', '');
        assert.throws(() => checkRelease('2.0.2', true), /styles\.css/);
        writeFileSync('styles.css', '/* artifact */');
        checkRelease('2.0.2', true);
        json('versions.json', { '2.0.2': '1.8.0' });
        assert.throws(() => checkRelease('2.0.2'), /versions\.json must map/);
    } finally {
        process.chdir(cwd);
        rmSync(dir, { recursive: true, force: true });
    }
});
