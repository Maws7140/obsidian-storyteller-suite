import { afterEach, describe, expect, it } from 'vitest';
import { App } from 'obsidian';
import { CompileEngine } from '../../src/compile/CompileEngine';
import { LEGACY_PRESET_NAMES, storedWorkflowText } from '../../src/compile/presetText';
import { setLocale } from '../../src/i18n/strings';

function createEngine(): CompileEngine {
  const plugin: any = { settings: { compileWorkflows: [] } };
  return new CompileEngine(new App(), plugin);
}

/**
 * Presets show translated names on screen. A copy the user saves is stored data
 * and has to stay in English, or it would freeze whichever language was active.
 */
describe('compile preset text', () => {
  afterEach(() => setLocale('en'));

  it('shows preset names in the active language', () => {
    const engine = createEngine();
    setLocale('en');
    const english = engine.getPresetWorkflows().map(workflow => workflow.name);
    setLocale('zh');
    const chinese = engine.getPresetWorkflows().map(workflow => workflow.name);
    expect(chinese).not.toEqual(english);
  });

  it('gives every preset a stable English name and description in any language', () => {
    const engine = createEngine();
    setLocale('en');
    const english = engine.getPresetWorkflows().map(workflow => ({ id: workflow.id, name: workflow.name, description: workflow.description }));
    setLocale('zh');
    for (const preset of engine.getPresetWorkflows()) {
      const expected = english.find(entry => entry.id === preset.id);
      const stored = storedWorkflowText(preset);
      expect(stored.name).toBe(expected?.name);
      expect(stored.description).toBe(expected?.description);
      expect(LEGACY_PRESET_NAMES[preset.id]).toBe(expected?.name);
    }
  });

  it('leaves a user workflow untouched', () => {
    setLocale('zh');
    expect(storedWorkflowText({ id: 'workflow-1', name: '我的流程', description: '自定义' })).toEqual({ name: '我的流程', description: '自定义' });
  });
});
