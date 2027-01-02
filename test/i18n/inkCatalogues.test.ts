import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../src/i18n/strings';
import { BRUSHES, brushEnglishText, brushesByCategory } from '../../src/leaflet/ink/brushes';
import { SYMBOLS, searchSymbols, symbolEnglishName } from '../../src/leaflet/ink/symbols';

describe('Map Ink brush and symbol catalogues', () => {
  afterEach(() => setLocale('en'));

  it('keeps ids and stored brush styles identical in every language', () => {
    const before = JSON.stringify(BRUSHES.map(brush => [brush.id, brush.category, brush.oneSided, brush.defaultStyle]));
    setLocale('zh');
    const after = JSON.stringify(BRUSHES.map(brush => [brush.id, brush.category, brush.oneSided, brush.defaultStyle]));
    expect(after).toBe(before);
    for (const brush of BRUSHES) expect(brush.defaultStyle.brush).toBe(brush.id);
  });

  it('shows brush names, descriptions and categories in Chinese and English', () => {
    const english = BRUSHES.map(brush => [brush.name, brush.description]);
    expect(brushesByCategory().map(group => group.name)).toEqual(['Natural', 'Man-made', 'Edges']);
    setLocale('zh');
    BRUSHES.forEach((brush, index) => {
      expect(brush.name, brush.id).not.toBe(english[index][0]);
      expect(brush.description, brush.id).not.toBe(english[index][1]);
      expect(brushEnglishText(brush.id)).toEqual({ name: english[index][0], description: english[index][1] });
    });
    expect(brushesByCategory().map(group => group.name)).not.toEqual(['Natural', 'Man-made', 'Edges']);
  });

  it('finds symbols by English name, stable id and Chinese name in Chinese', () => {
    setLocale('zh');
    const door = SYMBOLS.find(symbol => symbol.id === 'door');
    expect(door).toBeDefined();
    expect(door?.name).not.toBe('Door');
    expect(symbolEnglishName('door')).toBe('Door');
    expect(searchSymbols('Double door').map(symbol => symbol.id)).toContain('double');
    expect(searchSymbols('door').map(symbol => symbol.id)).toContain('door');
    expect(searchSymbols(door?.name ?? '').map(symbol => symbol.id)).toContain('door');
  });
});
