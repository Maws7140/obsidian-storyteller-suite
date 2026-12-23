import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import en from '../../src/i18n/locales/en.json';
import zh from '../../src/i18n/locales/zh.json';
import { setLocale, t } from '../../src/i18n/strings';

const ROOT = join(__dirname, '..', '..');
const SOURCE = readFileSync(join(ROOT, 'src', 'StorytellerSuiteSettingTab.ts'), 'utf8');

const catalogue = en as Record<string, string>;
const chinese = zh as Record<string, string>;

/** Keys the settings tab asks for through t('...'). */
function referencedKeys(): string[] {
	return [...SOURCE.matchAll(/\bt\('([A-Za-z0-9]+)'/g)].map(match => match[1]);
}

afterEach(() => setLocale('en'));

describe('settings tab localization', () => {
	it('references translation keys that exist in both catalogues', () => {
		const keys = [...new Set(referencedKeys())];
		expect(keys.length).toBeGreaterThan(100);
		const missingEn = keys.filter(key => !(key in catalogue));
		const missingZh = keys.filter(key => !(key in chinese));
		expect(missingEn).toEqual([]);
		expect(missingZh).toEqual([]);
	});

	it('keeps the new settings keys translated into Chinese', () => {
		const settingsKeys = Object.keys(catalogue).filter(key => key.startsWith('settings'));
		expect(settingsKeys.length).toBeGreaterThan(110);
		const untranslated = settingsKeys.filter(key => chinese[key] === catalogue[key]);
		expect(untranslated).toEqual([]);
		const missing = settingsKeys.filter(key => !(key in chinese));
		expect(missing).toEqual([]);
	});

	it('no longer carries the plain English labels it used to', () => {
		const leftovers = [
			"setName('Dating system')",
			"setName('Timeline theme')",
			"setName('Map tiles')",
			"setName('Map drawing')",
			"setName('Writing goal')",
			"setName('Saved presets')",
			"setName('Custom templates')",
			"setName('Gallery scope')",
			"setName('Open getting started guide')",
			"setName('Contact')",
			"setButtonText('Open guide')",
			"setButtonText('Open an issue')",
			"setButtonText('Undo migration')",
			"setTooltip('More info')",
			"new Notice('Calendar share code copied')",
		];
		const stillEnglish = leftovers.filter(fragment => SOURCE.includes(fragment));
		expect(stillEnglish).toEqual([]);
	});

	it('reuses the shared labels instead of adding duplicates', () => {
		expect(SOURCE).toContain(".setTooltip(t('moveUp'))");
		expect(SOURCE).toContain(".setTooltip(t('moveDown'))");
		expect(SOURCE).toContain("setName(t('compile'))");
		expect(SOURCE).toContain("aria-label': t('delete')");
		expect(SOURCE).toContain("aria-label': t('edit')");
	});

	it('formats placeholder numbers and folder notes in the active language', () => {
		setLocale('zh');
		expect(t('settingsMissingFolder', 'Drafts')).toBe('Drafts（缺失）');
		expect(t('settingsTilePxRecommended', '256')).toBe('256 像素（推荐）');
		expect(t('settingsDeletePreset', 'Ink red')).toBe('删除预设 Ink red');
		expect(t('settingsTodayForStoryDesc', 'Ashfall', t('settingsSystemDate')))
			.toContain('Ashfall');
	});

	it('keeps note-facing defaults out of the translation keys', () => {
		// Property names and share-code prefixes are written into notes or pasted back in.
		expect(SOURCE).toContain("setPlaceholder('Timeline-date')");
		expect(SOURCE).toContain("setPlaceholder('Timeline')");
		expect(SOURCE).toContain("setPlaceholder('Storyteller:cal:1:...')");
		expect(SOURCE).toContain("'Drafts\\nmanuscript/scenes'");
	});
});
