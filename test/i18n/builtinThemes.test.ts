import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../src/i18n/strings';
import { BUILTIN_TIMELINE_THEMES, themeDisplayDescription, themeDisplayName } from '../../src/calendar/themes';
import { makeThemeDocument } from '../../src/calendar/TimelineDocuments';

/**
 * Built-in themes are copied into exports, share codes and duplicates, so the
 * theme objects must stay canonical English. Only the display helpers translate.
 */
describe('built-in timeline themes', () => {
  afterEach(() => setLocale('en'));

  it('keeps stored and exported names in English in every language', () => {
    const english = BUILTIN_TIMELINE_THEMES.map(theme => [theme.id, theme.name, theme.description]);
    setLocale('zh');
    expect(BUILTIN_TIMELINE_THEMES.map(theme => [theme.id, theme.name, theme.description])).toEqual(english);
    for (const theme of BUILTIN_TIMELINE_THEMES) {
      const document = JSON.parse(JSON.stringify(makeThemeDocument(theme))) as { theme: { name: string } };
      expect(document.theme.name).toBe(theme.name);
      expect(/[\u4e00-\u9fff]/.test(JSON.stringify(document))).toBe(false);
    }
  });

  it('shows built-in names in the active language and user themes verbatim', () => {
    for (const theme of BUILTIN_TIMELINE_THEMES) {
      setLocale('en');
      expect(themeDisplayName(theme)).toBe(theme.name);
      expect(themeDisplayDescription(theme)).toBe(theme.description ?? '');
      setLocale('zh');
      expect(themeDisplayName(theme)).not.toBe(theme.name);
      expect(themeDisplayDescription(theme)).not.toBe(theme.description ?? '');
    }
    setLocale('zh');
    const custom = { id: 'theme-mine', name: 'My theme', description: 'Mine' };
    expect(themeDisplayName(custom as never)).toBe('My theme');
    expect(themeDisplayDescription(custom as never)).toBe('Mine');
  });
});
