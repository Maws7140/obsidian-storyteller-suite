import en from '../../src/i18n/locales/en.json';

/**
 * Source-scan tests used to look for English text in quotes. The sources now call
 * t('key'), so these helpers accept either the literal or any key whose English
 * text is exactly that wording.
 */
export function sourceHasText(source: string, prefix: string, english: string): boolean {
    if (source.includes(`${prefix}'${english}'`)) return true;
    return Object.entries(en as Record<string, string>)
        .filter(([, value]) => value === english)
        .some(([key]) => source.includes(`${prefix}t('${key}'`));
}
