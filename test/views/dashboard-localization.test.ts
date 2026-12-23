import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { setLocale, t, tPlural } from '../../src/i18n/strings';

const root = resolve(__dirname, '../..');
const dashboardFiles = [
    'src/views/DashboardView.ts',
    'src/views/dashboard/DashboardMutationRunner.ts',
    'src/views/dashboard/rendering/WritingListRenderer.ts',
];
const controllerDir = 'src/views/dashboard/controllers';
const controllerFiles = readdirSync(resolve(root, controllerDir))
    .filter((name) => name.endsWith('.ts') && name !== 'types.ts')
    .map((name) => `${controllerDir}/${name}`);
const allDashboardFiles = [...dashboardFiles, ...controllerFiles];
const sources = allDashboardFiles.map((file) => ({
    file,
    source: readFileSync(resolve(root, file), 'utf8'),
}));
const dashboardSource = sources.map(({ source }) => source).join(String.fromCharCode(10));
const en = JSON.parse(readFileSync(resolve(root, 'src/i18n/locales/en.json'), 'utf8')) as Record<string, string>;
const zh = JSON.parse(readFileSync(resolve(root, 'src/i18n/locales/zh.json'), 'utf8')) as Record<string, string>;

function referencedKeys(source: string): string[] {
    const keys = new Set<string>();
    for (const match of source.matchAll(/\bt\('([A-Za-z][A-Za-z0-9]*)'/g)) keys.add(match[1]);
    for (const match of source.matchAll(/\btPlural\('([A-Za-z0-9]+)',\s*'([A-Za-z0-9]+)'/g)) {
        keys.add(match[1]);
        keys.add(match[2]);
    }
    return [...keys].sort();
}

describe('dashboard localization', () => {
    it('only references translation keys that exist in English', () => {
        const missing = referencedKeys(dashboardSource).filter((key) => !(key in en));
        expect(missing).toEqual([]);
    });

    it('translates the dashboard chrome it renders itself', () => {
        const keys = referencedKeys(dashboardSource);
        for (const key of [
            'compendium', 'created', 'updated', 'delete', 'edit', 'selectOrCreateStoryFirst', 'tryAgain',
            'books', 'campaignTab', 'newBook', 'newSession', 'newEntry', 'maps', 'references',
            'addChapter', 'addScene', 'confirmDeleteTitle', 'viewModeList', 'writingViewMode',
        ]) {
            expect(keys).toContain(key);
        }
    });

    it('leaves no hardcoded dashboard chrome in the source', () => {
        const leftovers = [
            "'Compendium'",
            "'Campaign'",
            "'Select or create a story first.'",
            "'Group note not found",
            "'Open Analytics Dashboard'",
            "'Add Chapter'",
            "'Add scene'",
            "'New Session'",
            "'New Book'",
            "'Delete workflow'",
            "'No sessions found",
            "'Confirm Delete'",
            '"No scenes found for',
            "'Unassigned scenes'",
            "'Edit chapter'",
            "'Click to open note'",
        ];
        expect(leftovers.filter((literal) => dashboardSource.includes(literal))).toEqual([]);
    });

    it('renders plural counts through translated keys', () => {
        const pluralKeys = [
            'sceneCountOne', 'sceneCountOther',
            'chapterCountOne', 'chapterCountOther',
            'currencyCountOne', 'currencyCountOther',
            'tradeRouteCountOne', 'tradeRouteCountOther',
            'locationCountOne', 'locationCountOther',
            'characterCountOne', 'characterCountOther',
            'cultureCountOne', 'cultureCountOther',
        ];
        for (const key of pluralKeys) {
            expect(dashboardSource).toContain(`'${key}'`);
            expect(zh[key], `${key} should be translated`).toBeTruthy();
            expect(zh[key]).not.toBe(en[key]);
        }
    });

    it('localizes every dashboard source file that renders user-facing text', () => {
        for (const { file, source } of sources) {
            if (!/createEl|createSpan|createDiv|new Notice|setText|setTooltip|setAttribute\(.aria-label/.test(source)) continue;
            const usesTranslations = /\bt\(|\btPlural\(/.test(source);
            expect(usesTranslations, `${file} renders text but does not call t()`).toBe(true);
        }
    });

    it('keeps persisted default names untranslated', () => {
        // These strings are written into story data (draft titles, saved compile
        // workflows), so they must stay identical in every locale.
        expect(dashboardSource).toContain("createDraft(activeStory, 'First Draft')");
        expect(dashboardSource).toContain("name: 'Custom Workflow'");
        expect(dashboardSource).toContain("name: `${stored.name} Copy`");
        expect(dashboardSource).toContain("storedWorkflowText(source)");
    });

    it('has a Chinese translation for every dashboard key', () => {
        // Only the pure "{0}. {1}" prefix format is identical in both languages.
        const allowed = new Set(['chapterDotName']);
        const untranslated = referencedKeys(dashboardSource)
            .filter((key) => en[key] === zh[key] && !allowed.has(key));
        expect(untranslated, `zh.json still shows English for: ${untranslated.join(', ')}`).toEqual([]);
    });

    it('renders Chinese dashboard text at runtime', () => {
        try {
            setLocale('zh');
            expect(t('confirmDeleteTitle')).toBe('确认删除');
            expect(t('bookDraftCreated', 'Book', 3)).toContain('Book');
            expect(t('bookDraftCreated', 'Book', 3)).not.toMatch(/\{0\}|\{1\}/);
            expect(tPlural('sceneCountOne', 'sceneCountOther', 1)).not.toBe(en.sceneCountOther);
            expect(tPlural('sceneCountOne', 'sceneCountOther', 5)).not.toBe(tPlural('sceneCountOne', 'sceneCountOther', 1));
        } finally {
            setLocale('en');
        }
    });
});
