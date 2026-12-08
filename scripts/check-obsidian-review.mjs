/** Run the complete recommended Obsidian source rules, with no warnings or inline overrides. */
import { existsSync, readFileSync } from 'node:fs';
import { ESLint, Linter } from 'eslint';
import parser from '@typescript-eslint/parser';
import obsidianmd from 'eslint-plugin-obsidianmd';

for (const filename of ['eslint-suppressions.json', '.eslintignore']) {
    if (existsSync(filename)) throw new Error(`The Obsidian source gate does not allow ${filename}.`);
}

const eslint = new ESLint({
    overrideConfigFile: 'eslint.obsidian.config.mjs',
    overrideConfig: { linterOptions: { noInlineConfig: true } },
});
const results = await eslint.lintFiles(['src/**/*.{ts,cts,mts,tsx,js,cjs,mjs,jsx}']);
const formatter = await eslint.loadFormatter('stylish');
const sourceOutput = await formatter.format(results);
if (sourceOutput) console.error(sourceOutput);

// The recommended TS rules require ESTree + type info. Run the official
// metadata rules separately on the appropriate parsers, as upstream tests do.
const linter = new Linter();
const manifest = linter.verify(readFileSync('manifest.json', 'utf8'), {
    files: ['manifest.json'],
    languageOptions: { parser },
    plugins: { obsidianmd },
    rules: { 'obsidianmd/validate-manifest': 'error' },
}, 'manifest.json');
const pkg = linter.verify(readFileSync('package.json', 'utf8'),
    obsidianmd.configs.recommended.filter(config => config.files?.includes('package.json')),
    'package.json');
for (const [name, messages] of [['manifest.json', manifest], ['package.json', pkg]]) {
    for (const message of messages) {
        console.error(`${name}:${message.line}:${message.column} ${message.message} (${message.ruleId ?? 'parse'})`);
    }
}

const findings = results.reduce((sum, result) => sum + result.warningCount + result.errorCount, 0)
    + manifest.length + pkg.length;
if (findings || results.length === 0) {
    console.error(`Obsidian review failed: ${findings} finding(s) across ${results.length} source files. Zero errors and warnings required.`);
    process.exitCode = 1;
} else {
    console.log(`Obsidian review passed: ${results.length} source files and release metadata, zero errors and warnings.`);
}
