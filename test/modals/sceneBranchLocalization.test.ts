/*
 * Scene and branch modal localization: the labels these two dialogs draw go through the
 * catalogue, while the values they write to disk (scene status, mood, branch failure mode,
 * encounter trigger) keep their canonical English spelling so stored data and the parsers
 * keep working.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setLocale, t } from '../../src/i18n/strings';
import { serializeBranches, extractBranchesFromMarkdown } from '../../src/utils/BranchParser';
import type { SceneBranch } from '../../src/types';

const root = resolve(__dirname, '../..');
const sceneSource = readFileSync(resolve(root, 'src/modals/SceneModal.ts'), 'utf8');
const branchSource = readFileSync(resolve(root, 'src/modals/BranchEditorModal.ts'), 'utf8');
const en = JSON.parse(readFileSync(resolve(root, 'src/i18n/locales/en.json'), 'utf8')) as Record<string, string>;
const zh = JSON.parse(readFileSync(resolve(root, 'src/i18n/locales/zh.json'), 'utf8')) as Record<string, string>;

function referencedKeys(text: string): string[] {
    const keys = new Set<string>();
    for (const match of text.matchAll(/\btr?\('([A-Za-z][A-Za-z0-9]*)'/g)) keys.add(match[1]);
    return [...keys].sort();
}

afterEach(() => setLocale('en'));

describe('scene modal localization', () => {
    it('only references translation keys that exist', () => {
        expect(referencedKeys(sceneSource).filter((key) => !(key in en))).toEqual([]);
    });

    it('translates the labels it draws itself', () => {
        const keys = referencedKeys(sceneSource);
        for (const key of [
            'scenePovSection', 'scenePovCharacter', 'sceneEmotion', 'sceneIntensityLabel',
            'sceneSynopsis', 'sceneLength', 'sceneLengthHelp', 'sceneBranches',
            'sceneEditBranches', 'sceneSetupSection', 'sceneCampaignSection',
        ]) {
            expect(keys).toContain(key);
        }
    });

    it('leaves no hardcoded modal chrome in the source', () => {
        for (const leftover of [
            "'Point of view and mood'",
            "'Pov character'",
            "'Emotional tone'",
            "'Scene length'",
            "'Setup and payoff'",
            "'Paid off by scenes'",
            "'Start from template'",
            "'Choose template'",
            "'Edit branches & encounter table'",
            "'This template does not contain any scenes'",
        ]) {
            expect(sceneSource).not.toContain(leftover);
        }
    });

    it('keeps the stored scene status set in English while the menu shows it translated', () => {
        // The frontmatter value stays 'Draft', 'Outline', …; only the dropdown labels change.
        expect(sceneSource).toContain("status: 'Draft'");
        expect(sceneSource).toContain(
            ".addOptions({ Draft: t('draft'), Outline: t('sceneStatusOutline'), WIP: t('sceneStatusWip'), Revised: t('sceneStatusRevised'), Final: t('sceneStatusFinal') })",
        );
        setLocale('zh');
        expect(t('sceneStatusOutline')).not.toBe('Outline');
        expect(t('sceneStatusFinal')).not.toBe('Final');
    });

    it('keeps the stored mood values in English while the menu shows them translated', () => {
        for (const value of ['tense', 'joyful', 'sorrowful', 'mysterious', 'hopeful', 'fearful', 'angry', 'romantic', 'melancholic', 'neutral']) {
            expect(sceneSource).toContain(`${value}: t('sceneEmotion`);
        }
        setLocale('zh');
        expect(t('sceneEmotionTense')).toBe('紧张');
    });

    it('formats the intensity label with the catalogue text', () => {
        expect(t('sceneIntensityLabel', '4')).toBe('Intensity: 4');
        setLocale('zh');
        expect(t('sceneIntensityLabel', '-3')).toBe('强度：-3');
    });
});

describe('branch editor localization', () => {
    it('only references translation keys that exist', () => {
        expect(referencedKeys(branchSource).filter((key) => !(key in en))).toEqual([]);
    });

    it('translates the labels it draws itself', () => {
        const keys = referencedKeys(branchSource);
        for (const key of [
            'branchTitle', 'branchTabChoices', 'branchTabEncounter', 'branchDiceCondition',
            'branchFailMode', 'branchTrigger', 'branchOutcomes', 'branchEffects',
            'branchTimeTaken', 'branchAddRow', 'branchRemoveTable',
        ]) {
            expect(keys).toContain(key);
        }
    });

    it('leaves no hardcoded modal chrome in the source', () => {
        for (const leftover of [
            "'Branch & encounter editor'",
            "'Encounter table'",
            "'Dice condition'",
            "'Manual (DM rolls)'",
            "'On enter (auto-roll)'",
            "'Remove encounter table'",
            "'Roll table rows'",
            "'Branches saved.'",
        ]) {
            expect(branchSource).not.toContain(leftover);
        }
    });

    it('keeps every stored value the parser writes in English', () => {
        // Failure modes, encounter triggers and the new-choice default are serialized into the
        // scene file, so their values stay canonical English.
        expect(branchSource).toContain("dd.addOption('loop', tr('branchFailModeLoop'));");
        expect(branchSource).toContain("dd.addOption('scene', tr('branchFailModeScene'));");
        expect(branchSource).toContain("dd.addOption('continue', tr('branchFailModeContinue'));");
        expect(branchSource).toContain("dd.addOption('manual', tr('branchTriggerManual'));");
        expect(branchSource).toContain("dd.addOption('on-enter', tr('branchTriggerOnEnter'));");
        expect(branchSource).toContain("label: 'New choice'");
        expect(branchSource).toContain("target: 'continue'");
        expect(branchSource).toContain("this.upsertSection(updated, 'Choices', branchBlock)");
        expect(branchSource).toContain("this.upsertSection(updated, 'Encounter Table', encounterBlock)");
    });

    it('round-trips a Chinese branch label without touching the stored value', () => {
        const branches: SceneBranch[] = [
            { id: 'branch-1', label: '从后门溜走', target: '厨房', failMode: 'loop', hidden: true },
        ];
        const block = '```branch\n' + serializeBranches(branches) + '\n```';
        const parsed = extractBranchesFromMarkdown(block);
        expect(parsed).toHaveLength(1);
        expect(parsed[0].label).toBe('从后门溜走');
        expect(parsed[0].target).toBe('厨房');
        expect(parsed[0].failMode).toBe('loop');
        expect(parsed[0].hidden).toBe(true);
    });

    it('shows the Chinese dialog title and tab labels in Chinese', () => {
        setLocale('zh');
        expect(t('branchTitle')).toBe(zh.branchTitle);
        expect(t('branchTabEncounter')).toBe(zh.branchTabEncounter);
        expect(t('branchTitle')).not.toBe(en.branchTitle);
    });
});
