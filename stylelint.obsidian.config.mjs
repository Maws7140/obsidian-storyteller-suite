/**
 * CSS rules and Electron mapping from Obsidian Workflows v1.2.3 (`src/lint.ts`).
 * https://github.com/obsidianmd/obsidian-workflows/blob/8167caed39664214d82c86fdfa32e06d8d55f61d/src/lint.ts
 *
 * MIT License
 *
 * Copyright GitHub
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { existsSync, readFileSync } from 'node:fs';

// Stylelint can load these implicitly even with ignoreDisables enabled.
for (const filename of ['.stylelintignore', 'stylelint-suppressions.json']) {
  if (existsSync(new URL(`./${filename}`, import.meta.url))) {
    throw new Error(`The Obsidian CSS gate does not allow ${filename}. Fix the CSS finding instead.`);
  }
}

const SCANNER_STYLELINT_CONFIG = {
  plugins: ['stylelint-no-unsupported-browser-features'],
  ignoreDisables: true,
  ignoreFiles: [
    'node_modules',
    'dist',
    'build',
    'pkg',
    'test-vault',
    '.obsidian',
    '**/.obsidian/**',
    'esbuild.config.mjs',
    'version-bump.mjs',
    '**/*.test.*',
    '**/*.tests.*',
    '**/*.spec.*',
    '**/*.specs.*',
    '**/test/**',
    '**/tests/**',
    '**/__tests__/**',
    '**/mocks/**',
    '**/__mocks__/**',
    '**/*.cjs',
    '**/*.mjs',
    '**/*.cts',
    '**/*.mts',
    '**/vite*',
    '**/scripts/**',
    '**/docs/**',
    '**/i18n/**',
    '**/i18next/**',
    '**/locale/**',
    '**/locales/**',
    '**/translations/**',
    '**/l10n/**',
    '.pnpm-store',
    '**/*.spec.ts',
    '**/testUtils**',
    'automation/**',
    'e2e-tests/**'
  ],
  rules: {
    'function-url-scheme-disallowed-list': [
      ['http', 'https', 'file'],
      {
        severity: 'error',
        message:
          'External URLs are not allowed in themes. To embed images & fonts encode them as base64 <https://docs.obsidian.md/Themes/App+themes/Embed+fonts+and+images+in+your+theme>'
      }
    ],
    'function-url-scheme-allowed-list': ['data'],
    'declaration-no-important': [
      true,
      {
        severity: 'warning',
        message:
          'Avoid !important. Override styles by increasing selector specificity or using CSS variables instead.'
      }
    ],
    'color-named': [
      'never',
      {
        severity: 'warning',
        message:
          'Use hex colors or Obsidian CSS variables instead of named colors to ensure proper light/dark theme support. <https://docs.obsidian.md/Reference/CSS+variables/CSS+variables>'
      }
    ],
    'custom-property-no-missing-var-function': null,
    'no-duplicate-selectors': null,
    'no-duplicate-at-import-rules': null,
    'declaration-block-no-duplicate-properties': [
      true,
      { severity: 'warning' }
    ],
    'shorthand-property-no-redundant-values': null,
    'plugin/no-unsupported-browser-features': [
      true,
      {
        severity: 'warning',
        browsers: ['electron >= 39'],
        ignore: ['css-nesting', 'css-cascade-layers']
      }
    ],
    'selector-pseudo-class-disallowed-list': [
      ['has'],
      {
        severity: 'warning',
        message:
          'Avoid :has(). It can cause significant performance issues due to broad selector invalidation.'
      }
    ],
    'selector-pseudo-class-no-unknown': [
      true,
      {
        ignorePseudoClasses: ['global', 'local'],
        severity: 'warning'
      }
    ],
    'selector-pseudo-element-no-unknown': [true, { severity: 'warning' }],
    'selector-type-no-unknown': [
      true,
      { ignoreTypes: [], severity: 'warning' }
    ],
    'at-rule-no-unknown': [
      true,
      {
        ignoreAtRules: ['layer', 'property', 'container'],
        severity: 'warning'
      }
    ],
    'unit-no-unknown': [true, { severity: 'warning' }],
    'property-disallowed-list': [['all'], { severity: 'warning' }]
  }
}

// Source: community-workers/src/worker/electronVersions.json
const ELECTRON_VERSIONS = {
  25: '1.4.5',
  28: '1.5.8',
  30: '1.6.5',
  31: '1.7.4',
  37: '1.9.12',
  39: '1.11.4'
}

const { minAppVersion } = JSON.parse(readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));
if (typeof minAppVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(minAppVersion)) {
  throw new Error('manifest.json must declare a minimum Obsidian version as X.Y.Z for CSS compatibility checks.');
}

function atOrBefore(version, target) {
  const a = version.split('.').map(Number);
  const b = target.split('.').map(Number);
  const difference = a.map((part, i) => part - b[i]).find(Boolean);
  return difference === undefined || difference < 0;
}

// Use the latest known Electron baseline at or before minAppVersion.
// Include the oldest known Electron version as the fallback, matching upstream.
const pairs = Object.entries(ELECTRON_VERSIONS);
const oldestElectron = Math.min(...pairs.map(([electron]) => Number(electron)));
const minElectron = Math.max(oldestElectron, ...pairs
  .filter(([, version]) => atOrBefore(version, minAppVersion))
  .map(([electron]) => Number(electron)));
SCANNER_STYLELINT_CONFIG.rules['plugin/no-unsupported-browser-features'][1].browsers = [
  `electron >= ${minElectron}`,
];

export default SCANNER_STYLELINT_CONFIG;
