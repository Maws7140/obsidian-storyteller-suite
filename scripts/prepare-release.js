#!/usr/bin/env node

// Usage: npm run release:prepare -- X.Y.Z path/to/release-notes.md
// Only updates local metadata. Does not change the minimum app version, tag, or push.
const { readFileSync, writeFileSync } = require('node:fs');

async function prepare() {
    const { checkRelease, readJson, changelogSections, versionPattern } = await import('./check-release.mjs');
    const [version, notesPath] = process.argv.slice(2);
    if (!versionPattern.test(version) || !notesPath) {
        throw new Error('Usage: npm run release:prepare -- X.Y.Z path/to/release-notes.md');
    }
    const notes = readFileSync(notesPath, 'utf8').trim();
    if (!notes || /^## /m.test(notes)) throw new Error('Provide nonempty notes with no level-two headings.');
    const changelog = readFileSync('CHANGELOG.md', 'utf8').replace(/\r\n/g, '\n');
    if (!changelog.startsWith('# Changelog\n\n') || changelogSections(changelog, version).length) {
        throw new Error('Unexpected changelog format or version already present.');
    }
    const manifest = readJson('manifest.json');
    const pkg = readJson('package.json');
    const lock = readJson('package-lock.json');
    const versions = readJson('versions.json');
    if (Object.hasOwn(versions, version)) throw new Error('Version is already in versions.json.');
    const { version: currentVersion } = checkRelease();
    const current = currentVersion.split('.').map(BigInt);
    const next = version.split('.').map(BigInt);
    const firstChange = next.findIndex((part, index) => part !== current[index]);
    if (firstChange < 0 || next[firstChange] < current[firstChange]) {
        throw new Error(`Release version must be newer than ${currentVersion}.`);
    }

    pkg.version = manifest.version = lock.version = lock.packages[''].version = version;
    versions[version] = manifest.minAppVersion;
    for (const [file, data] of Object.entries({
        'package.json': pkg, 'package-lock.json': lock, 'manifest.json': manifest, 'versions.json': versions,
    })) {
        writeFileSync(file, JSON.stringify(data, null, file === 'package-lock.json' ? 2 : '\t') + '\n');
    }
    writeFileSync('CHANGELOG.md', changelog.replace('# Changelog\n\n', () => `# Changelog\n\n## ${version}\n\n${notes}\n\n`));
    checkRelease(version);
    console.log(`Prepared ${version} locally. Run npm run check:release before committing. Nothing was tagged or pushed.`);
}

prepare().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
