import { describe, expect, it } from 'vitest';
import es from '../../src/i18n/locales/es.json';
import {
    getAvailableLanguages,
    getLanguageName,
    isLanguageAvailable,
    setLocale,
    t,
    tPlural,
} from '../../src/i18n/strings';

describe('translation runtime', () => {
    it('falls back to English for a key a language has not translated yet', () => {
        const strings = es as Record<string, string>;
        const original = strings.defaultTemplateFor;
        setLocale('es');
        try {
            expect(isLanguageAvailable('es')).toBe(true);
            delete strings.defaultTemplateFor;
            expect(t('defaultTemplateFor', 'characters')).toBe('Default template for characters');
        } finally {
            strings.defaultTemplateFor = original;
            setLocale('en');
        }
    });

    it('replaces numbered placeholders in order', () => {
        setLocale('en');
        expect(t('defaultTemplateSet', 'characters', 'Cast')).toBe(
            'Default template for characters set to "Cast"',
        );
    });

    it('uses the translated template when one exists', () => {
        setLocale('zh');
        expect(t('defaultTemplateFor', 'characters')).toBe('characters 的默认模板');
        setLocale('en');
    });

    it('falls back to English for a language it does not ship', () => {
        setLocale('pt');
        expect(t('defaultTemplateFor', 'characters')).toBe('Default template for characters');
        setLocale('en');
    });

    it('applies the English plural suffix only to English counts', () => {
        setLocale('en');
        expect(t('showingXNodes', 1)).toBe('Showing 1 node');
        expect(t('showingXNodes', 4)).toBe('Showing 4 nodes');
        setLocale('zh');
        expect(t('showingXNodes', 4)).toBe('显示 4 个节点');
        setLocale('en');
    });

    it('lists only the languages it ships, with their display names', () => {
        expect(getAvailableLanguages().sort()).toEqual(['de', 'en', 'es', 'fr', 'zh']);
        expect(getLanguageName('zh')).toBe('Chinese (中文)');
        expect(isLanguageAvailable('pt')).toBe(false);
    });

    it('picks the singular and plural key from the count', () => {
        setLocale('en');
        expect(tPlural('sceneCountOne', 'sceneCountOther', 1)).toBe('1 scene');
        expect(tPlural('sceneCountOne', 'sceneCountOther', 0)).toBe('0 scenes');
        expect(tPlural('sceneCountOne', 'sceneCountOther', 7)).toBe('7 scenes');
    });

    it('uses translated plural forms without English suffixes', () => {
        setLocale('zh');
        expect(tPlural('sceneCountOne', 'sceneCountOther', 1)).toBe('1 个场景');
        expect(tPlural('sceneCountOne', 'sceneCountOther', 3)).toBe('3 个场景');
        setLocale('en');
    });

    it('passes extra arguments after the count', () => {
        setLocale('en');
        expect(tPlural('bookReadyToCompileOne', 'bookReadyToCompileOther', 1, 'Act I'))
            .toBe('"Act I" is ready to compile (1 scene).');
        expect(tPlural('bookReadyToCompileOne', 'bookReadyToCompileOther', 4, 'Act I'))
            .toBe('"Act I" is ready to compile (4 scenes).');
        setLocale('zh');
        expect(tPlural('bookReadyToCompileOne', 'bookReadyToCompileOther', 4, '第一幕'))
            .toBe('「第一幕」可以编译了（4 个场景）。');
        setLocale('en');
    });
});
