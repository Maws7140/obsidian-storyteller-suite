import { describe, expect, it } from 'vitest';
import en from '../../src/i18n/locales/en.json';
import zh from '../../src/i18n/locales/zh.json';
import { setLocale } from '../../src/i18n/strings';

/**
 * Module-level tables hold display text. If one reads translations when the
 * module loads, it freezes whichever language was active then. These tests load
 * each table in English, switch to Chinese, and look for any leaf string that is
 * still a catalogue English value the Chinese catalogue translates.
 */
const MODULES: Record<string, () => Promise<Record<string, unknown>>> = {
  styles: () => import('../../src/leaflet/ink/styles'),
  symbols: () => import('../../src/leaflet/ink/symbols'),
  inkToolbar: () => import('../../src/leaflet/ink/InkToolbar'),
  strokePicker: () => import('../../src/leaflet/ink/ui/StrokeStylePicker'),
  graphAppearance: () => import('../../src/utils/GraphAppearance'),
  emoji: () => import('../../src/utils/IconEmojiCatalogue'),
  timelineStyle: () => import('../../src/utils/TimelineStyle'),
  fieldVisibility: () => import('../../src/modals/entity/ModalFieldVisibility'),
  customFields: () => import('../../src/modals/entity/CustomFieldDefinitions'),
  templateLinks: () => import('../../src/templates/TemplateLinkFields'),
  templateRegistry: () => import('../../src/templates/TemplateEntityRegistry'),
  compileSteps: () => import('../../src/compile/steps'),
  lorelog: () => import('../../src/modals/LorelogCycleModal'),
};

const translated = new Set(
  Object.keys(en)
    .filter(key => (en as Record<string, string>)[key] !== (zh as Record<string, string>)[key])
    .map(key => (en as Record<string, string>)[key]),
);

/** Property names that hold text shown to the reader, as opposed to ids and folder names. */
const DISPLAY_KEYS = new Set(['label', 'name', 'description', 'title', 'text', 'placeholder', 'tooltip', 'hint', 'desc']);

function leaves(value: unknown, path: string, seen: WeakSet<object>, out: Array<[string, string]>, depth = 0): void {
  if (typeof value === 'string') { out.push([path, value]); return; }
  if (!value || typeof value !== 'object' || depth > 7 || seen.has(value)) return;
  seen.add(value);
  for (const key of Object.keys(value)) {
    let child: unknown;
    try { child = (value as Record<string, unknown>)[key]; } catch { continue; }
    leaves(child, `${path}.${key}`, seen, out, depth + 1);
  }
}

describe('module level display tables follow the active language', () => {
  for (const [name, load] of Object.entries(MODULES)) {
    it(name, async () => {
      setLocale('en');
      const mod = await load();
      setLocale('zh');
      try {
        const found: Array<[string, string]> = [];
        leaves(mod, name, new WeakSet(), found);
        const frozen = found.filter(([path, text]) => DISPLAY_KEYS.has(path.split('.').pop() ?? '') && translated.has(text)).map(([path, text]) => `${path} = ${text}`);
        expect(frozen).toEqual([]);
      } finally {
        setLocale('en');
      }
    });
  }
});
