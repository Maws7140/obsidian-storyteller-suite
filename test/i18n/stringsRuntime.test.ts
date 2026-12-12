import { describe, expect, it } from 'vitest';
import {
    getAvailableLanguages,
    getLanguageName,
    isLanguageAvailable,
    setLocale,
    t,
} from '../../src/i18n/strings';

describe('translation runtime', () => {
    it('falls back to English for a key a language has not translated yet', () => {
        setLocale('es');
        expect(isLanguageAvailable('es')).toBe(true);
        expect(t('defaultTemplateFor', 'characters')).toBe('Default template for characters');
        setLocale('en');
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
});
