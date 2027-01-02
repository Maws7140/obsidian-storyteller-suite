/*
 * Campaign view localization: the chrome it draws itself goes through the locale files, the
 * Chinese catalogue actually differs from English, and the values that end up on disk
 * (Partylog roll outcomes, the session-closed line) keep their canonical English spelling.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setLocale, t } from '../../src/i18n/strings';
import { GREGORIAN_CALENDAR } from '../../src/calendar/builtins';
import { durationProblem } from '../../src/campaign/CampaignTime';
import { campaignSetupProblem } from '../../src/campaign/CampaignSetup';
import { CAMPAIGN_THREAD_STATES } from '../../src/utils/CampaignModel';

vi.mock('obsidian', async (importOriginal) => {
    const mod = await importOriginal<Record<string, unknown>>();
    class Stub { constructor(..._args: unknown[]) {} open() {} close() {} }
    return new Proxy(mod, {
        get: (target, prop) => (prop in target ? Reflect.get(target, prop) : typeof prop === 'string' && prop !== 'then' ? Stub : undefined),
        has: () => true,
    });
});

const root = resolve(__dirname, '../..');
const source = readFileSync(resolve(root, 'src/views/CampaignView.ts'), 'utf8');
const en = JSON.parse(readFileSync(resolve(root, 'src/i18n/locales/en.json'), 'utf8')) as Record<string, string>;
const zh = JSON.parse(readFileSync(resolve(root, 'src/i18n/locales/zh.json'), 'utf8')) as Record<string, string>;

function referencedKeys(text: string): string[] {
    const keys = new Set<string>();
    for (const match of text.matchAll(/\bt\('([A-Za-z][A-Za-z0-9]*)'/g)) keys.add(match[1]);
    // Descriptor tables hold the key instead of calling t() at module load.
    for (const match of text.matchAll(/\b(?:labelKey|hintKey): '([A-Za-z][A-Za-z0-9]*)'/g)) keys.add(match[1]);
    return [...keys].sort();
}

afterEach(() => setLocale('en'));

describe('campaign view localization', () => {
    it('only references translation keys that exist', () => {
        const missing = referencedKeys(source).filter((key) => !(key in en));
        expect(missing).toEqual([]);
    });

    it('translates the rail, quick entry and sidebar chrome it renders itself', () => {
        const keys = referencedKeys(source);
        for (const key of [
            'campaignRailScene', 'campaignRailParty', 'campaignRailProgress', 'campaignRailWorld', 'campaignRailLog',
            'campaignQuickWho', 'campaignQuickType', 'campaignQuickTag', 'campaignQuickWrites',
            'campaignTrackerHeader', 'campaignResources', 'campaignLootStash', 'campaignGear',
            'campaignEndCombat', 'campaignShowToPlayers', 'campaignAddCondition',
            'campaignSceneKindNext', 'campaignSceneKindFlashback',
        ]) {
            expect(keys).toContain(key);
        }
    });

    it('leaves no hardcoded campaign chrome in the source', () => {
        for (const leftover of [
            "' Clocks and threads'",
            "'Loot stash'",
            "'Nothing in the stash.'",
            "'No resources yet.'",
            "'Add party resource'",
            "'Resource and value'",
            "'Set any state'",
            "'Remove thread ",
            "'Kind of the next scene header'",
            "'Next scene'",
            "'Split thread 1'",
            "'Tags update HP, clocks, items and factions.'",
            "'Add an actor not in the party'",
            "'Could not write to the session log'",
            "'The session has no note to write to.'",
        ]) {
            expect(source).not.toContain(leftover);
        }
    });

    it('has a Chinese string for every campaign chrome key it draws, and it is not the English one', () => {
        const keys = referencedKeys(source);
        const campaignKeys = keys.filter((key) => key.startsWith('campaign'));
        expect(campaignKeys.length).toBeGreaterThan(200);
        const untranslated = campaignKeys.filter((key) => zh[key] === en[key]);
        // Names, bare numbers and symbols read the same in both languages; anything else is a miss.
        expect(untranslated.filter((key) => /[A-Za-z]{4,}/.test(en[key]))).toEqual([]);
    });

    it('renders the same Chinese label the catalogue gives', () => {
        setLocale('zh');
        expect(t('campaignRailProgress')).toBe(zh.campaignRailProgress);
        expect(t('campaignResources')).toBe(zh.campaignResources);
        expect(t('campaignQuickWho')).toBe(zh.campaignQuickWho);
        expect(t('campaignSceneKindFlashback')).toBe(zh.campaignSceneKindFlashback);
        expect(t('campaignRailProgress')).not.toBe(en.campaignRailProgress);
    });

    it('keeps the Partylog roll outcome in English, whatever the interface language', () => {
        // The outcome seeds the quick-entry roll field and is written into the log line, so it must
        // stay the canonical words the line format and the parsers expect.
        expect(source).toContain("outcome: outcome === 'success' ? 'Success' : 'Fail',");
        expect(source).toContain('this.lastDiceResult.outcome');
        setLocale('zh');
        // The translated word exists for display, which is exactly why the stored value cannot use it.
        expect(t('campaignSuccess')).not.toBe('Success');
    });

    it('keeps the session closed line in English, whatever the interface language', () => {
        expect(source).toContain("SESSION_CLOSED_LINE = 'Session closed.'");
        setLocale('zh');
        expect(t('campaignSessionNotSaved')).not.toBe('Session not saved');
    });

    it('reports campaign setup and duration problems in the interface language', () => {
        const setup = { recording: { kind: 'new' as const, name: 'X' }, startDate: '', timeMoves: false };
        expect(campaignSetupProblem(setup, GREGORIAN_CALENDAR)).toMatch(/Set the in-world date/);
        setLocale('zh');
        expect(campaignSetupProblem(setup, GREGORIAN_CALENDAR)).toMatch(/世界内日期/);
        expect(durationProblem('whenever', GREGORIAN_CALENDAR)).toBe(zh.campaignDurationFormatHint);
    });

    it('keeps the stored thread and goal states English while the menus translate them', () => {
        // The states are written into thread frontmatter and matched again later, so the canonical
        // list stays English; only the labels the menus draw go through the catalogue.
        expect(CAMPAIGN_THREAD_STATES.thread).toEqual(['Open', 'Closed']);
        expect(CAMPAIGN_THREAD_STATES.goal).toEqual(['Active', 'Done', 'Failed']);
        expect(CAMPAIGN_THREAD_STATES.quest).toEqual(['Main', 'Side', 'Active', 'Done']);
        setLocale('zh');
        expect(t('campaignThreadStateOpen')).not.toBe('Open');
    });
});
