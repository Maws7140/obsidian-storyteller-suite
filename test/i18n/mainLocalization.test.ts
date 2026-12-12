import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import en from '../../src/i18n/locales/en.json';
import zh from '../../src/i18n/locales/zh.json';
import { setLocale, t, tPlural } from '../../src/i18n/strings';

const ROOT = join(__dirname, '..', '..');
const SOURCE = readFileSync(join(ROOT, 'src', 'main.ts'), 'utf8');

const catalogue = en as Record<string, string>;
const chinese = zh as Record<string, string>;

/** Every key main.ts looks up, through t('...') or tPlural('...', '...'). */
function referencedKeys(): string[] {
	const single = [...SOURCE.matchAll(/\bt\('([A-Za-z0-9]+)'/g)].map(match => match[1]);
	const plural = [...SOURCE.matchAll(/\btPlural\('([A-Za-z0-9]+)',\s*'([A-Za-z0-9]+)'/g)]
		.flatMap(match => [match[1], match[2]]);
	return [...single, ...plural];
}

/** Command registrations whose name is still a hard-coded string. */
function literalCommandNames(): string[] {
	const found: string[] = [];
	let insideCommand = false;
	for (const line of SOURCE.split('\n')) {
		const trimmed = line.trim();
		if (trimmed.startsWith('//')) continue;
		if (trimmed.includes('this.addCommand({')) insideCommand = true;
		if (insideCommand && /\bname:\s*'/.test(line)) found.push(trimmed);
		if (insideCommand && trimmed.startsWith('});')) insideCommand = false;
	}
	return found;
}

afterEach(() => setLocale('en'));

describe('main plugin class localization', () => {
	it('references translation keys that exist in both catalogues', () => {
		const keys = [...new Set(referencedKeys())];
		expect(keys.length).toBeGreaterThan(200);
		expect(keys.filter(key => !(key in catalogue))).toEqual([]);
		expect(keys.filter(key => !(key in chinese))).toEqual([]);
	});

	it('keeps translated command names out of English literals', () => {
		expect(literalCommandNames()).toEqual([]);
		expect(SOURCE).toContain("name: t('cmdOpenDashboard')");
		expect(SOURCE).toContain("name: t('createNewCharacter')");
		expect(SOURCE).toContain("name: t('cmdExportPartylog', PARTYLOG_NAME)");
	});

	it('reports every notice through the translation layer', () => {
		const literalNotices = [...SOURCE.matchAll(/new Notice\(\s*['"`]/g)].map(match => match[0]);
		expect(literalNotices).toEqual([]);
		expect(SOURCE).toContain("new Notice(t('startupTimelineFailed'), 10000)");
		expect(SOURCE).toContain("new Notice(tPlural('linksUpdatedOne', 'linksUpdatedOther', updatedCount))");
	});

	it('translates the ribbon tooltips and the status bar tooltip', () => {
		expect(SOURCE).toContain("this.addRibbonIcon('swords', t('cmdOpenCampaign'), () => {");
		expect(SOURCE).toContain("this.addRibbonIcon('layers', t('cmdApplyTemplate'), async () => {");
		expect(SOURCE).toContain("t('ribbonOpenDashboard')");
		expect(SOURCE).toContain("this.statusBarWordCountEl.title = t('statusBarAnalyticsTitle');");
	});

	it('leaves stored names, headings and session syntax in English', () => {
		const preserved = [
			"'Single Story'",
			'## Session Log',
			"'Characters Involved'",
			"'Behavior & Ecology'",
			"'History & Lore'",
			"'Default Workflow'",
			"'My First Story'",
		];
		expect(preserved.filter(fragment => !SOURCE.includes(fragment))).toEqual([]);
	});

	it('renders commands, notices and plurals in Chinese', () => {
		setLocale('zh');
		expect(t('cmdOpenDashboard')).toBe('打开仪表板');
		expect(t('cmdExportPartylog', 'Partylog')).toBe('把战役导出为 Partylog');
		expect(t('fileMovedToTrash', t('character'), 'Aria.md')).toBe('角色文件「Aria.md」已移入回收站。');
		expect(t('sensoryProfileSaved', 'Ashfall')).toBe('Ashfall 的感官档案已保存。');
		expect(t('statusBarAnalyticsTitle')).toContain('写作分析');
	});

	it('counts entities in the active language', () => {
		setLocale('zh');
		expect(tPlural('linksUpdatedOne', 'linksUpdatedOther', 1)).toContain('1');
		expect(tPlural('linksUpdatedOne', 'linksUpdatedOther', 4)).toContain('4');
		expect(tPlural('linksUpdatedOne', 'linksUpdatedOther', 1))
			.not.toBe(tPlural('linksUpdatedOne', 'linksUpdatedOther', 4));
	});

	it('falls back to English for a locale without these keys', () => {
		setLocale('de');
		expect(t('cmdOpenDashboard')).toBe('Open dashboard');
		expect(t('fileMovedToTrash', 'Character', 'Aria.md')).toBe('Character file "Aria.md" moved to trash.');
	});
});
