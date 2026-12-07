import { checkRelease } from './check-release.mjs';

try {
    const { version, minAppVersion } = checkRelease(process.env.RELEASE_TAG, process.argv.includes('--artifacts'));
    console.log(`Verified release metadata: ${version} (Obsidian ${minAppVersion}+).`);
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
