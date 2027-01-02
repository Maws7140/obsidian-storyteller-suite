import { readFileSync, statSync } from 'node:fs';

export const versionPattern = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
export const artifacts = ['main.js', 'manifest.json', 'styles.css'];
export const readJson = file => JSON.parse(readFileSync(file, 'utf8'));

export function changelogSections(markdown, version) {
    return markdown.split(/^## /m).slice(1)
        .map(section => section.trim().split(/\r?\n/))
        .filter(([heading]) => heading === version)
        .map(([, ...lines]) => lines.join('\n').trim());
}

export function checkRelease(expected = undefined, requireArtifacts = false) {
    const manifest = readJson('manifest.json');
    const pkg = readJson('package.json');
    const lock = readJson('package-lock.json');
    const versions = readJson('versions.json');
    const version = expected ?? manifest.version;
    if (!versionPattern.test(version) || !versionPattern.test(manifest.minAppVersion)) {
        throw new Error('Release and minimum Obsidian versions must use X.Y.Z.');
    }
    if (manifest.id !== 'storyteller-suite' || pkg.name !== manifest.id || manifest.isDesktopOnly !== false) {
        throw new Error('Keep the Storyteller Suite plugin ID and mobile compatibility.');
    }
    for (const [file, actual] of [
        ['manifest.json', manifest.version], ['package.json', pkg.version],
        ['package-lock.json', lock.version], ['package-lock.json root package', lock.packages?.['']?.version],
    ]) {
        if (actual !== version) throw new Error(`${file}: expected ${version}, found ${actual}.`);
    }
    if (versions[version] !== manifest.minAppVersion) {
        throw new Error(`versions.json must map ${version} to ${manifest.minAppVersion}.`);
    }
    const notes = changelogSections(readFileSync('CHANGELOG.md', 'utf8'), version);
    if (notes.length !== 1 || !notes[0]) throw new Error(`CHANGELOG.md must contain one nonempty section for ${version}.`);
    if (requireArtifacts) {
        for (const file of artifacts) {
            const stat = statSync(file, { throwIfNoEntry: false });
            if (!stat?.isFile() || stat.size === 0) throw new Error(`Missing or empty release artifact: ${file}.`);
        }
    }
    return { version, notes: notes[0], minAppVersion: manifest.minAppVersion };
}
