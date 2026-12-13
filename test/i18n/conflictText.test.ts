import { afterEach, describe, expect, it } from 'vitest';
import { setLocale, t } from '../../src/i18n/strings';
import type { Character, Event, Location, TimelineConflict } from '../../src/types';
import {
    ConflictDetector,
    conflictDetailDisplay,
    conflictMessageDisplay,
    storedConflictDescription,
    type DetectedConflict,
} from '../../src/utils/ConflictDetector';

// Conflicts are saved into settings and written into report notes. Both must stay
// English whatever the interface language; only what the reader sees is translated.

const locations: Location[] = [
    { id: 'loc-harbor', name: 'Glass Harbor' },
    { id: 'loc-archive', name: 'Sunken Archive' },
];

const mira: Character = {
    id: 'char-mira',
    name: 'Mira Vale',
    locationHistory: [{
        locationId: 'loc-harbor',
        relationship: 'Present',
        timeRange: { start: '2026-01-01', end: '2026-01-31' },
    }],
};

const events: Event[] = [
    { id: 'e-door', name: 'Archive door opens', dateTime: '2026-01-15', characters: ['Mira Vale'], location: 'loc-archive' },
    { id: 'e-dock', name: 'Dock meeting', dateTime: '2026-01-15', characters: ['Mira Vale'], location: 'loc-harbor' },
    { id: 'e-death', name: 'Death of Oren', dateTime: '2026-02-01', characters: ['Oren'] },
    { id: 'e-feast', name: 'Feast', dateTime: '2026-03-01', characters: ['Oren'] },
    { id: 'e-crown', name: 'Coronation', dateTime: '2026-04-01', dependencies: ['Treaty', 'Lost scroll'] },
    { id: 'e-treaty', name: 'Treaty', dateTime: '2026-05-01' },
    { id: 'e-loop-a', name: 'Loop A', dateTime: '2026-06-01', dependencies: ['Loop B'] },
    { id: 'e-loop-b', name: 'Loop B', dateTime: '2026-06-02', dependencies: ['Loop A'] },
    { id: 'e-m1', name: 'Eclipse', dateTime: '2026-07-01', isMilestone: true },
    { id: 'e-m2', name: 'Comet', dateTime: '2026-07-01', isMilestone: true },
];

function scan(): DetectedConflict[] {
    return ConflictDetector.detectAllConflicts(events, [mira], locations, new Date('2026-12-01'));
}

/** Saved conflicts without the detection stamp, which changes on every call. */
function stored(conflicts: DetectedConflict[]): Omit<TimelineConflict, 'detected'>[] {
    return ConflictDetector.toStorageFormat(conflicts).map(({ detected: _detected, ...rest }) => rest);
}

describe('conflict text stays English in saved data', () => {
    afterEach(() => setLocale('en'));

    it('finds every kind of conflict in the fixture', () => {
        setLocale('en');
        const ids = scan().map(conflict => conflict.id);
        for (const prefix of ['conflict-presence-', 'conflict-death-', 'conflict-dep-missing-', 'conflict-dep-temporal-', 'conflict-dep-circular-', 'conflict-temporal-milestone-']) {
            expect(ids.some(id => id.startsWith(prefix)), prefix).toBe(true);
        }
        expect(scan().some(conflict => conflict.type === 'location' && conflict.events.length === 2)).toBe(true);
    });

    it('produces the same English messages and saved conflicts in Chinese', () => {
        setLocale('en');
        const english = scan();
        setLocale('zh');
        const chinese = scan();
        expect(chinese.map(c => [c.message, c.details.description])).toEqual(english.map(c => [c.message, c.details.description]));
        expect(stored(chinese)).toEqual(stored(english));
        for (const conflict of stored(chinese)) {
            expect(conflict.description).not.toMatch(/[\u4e00-\u9fff]/);
        }
    });

    it('keeps the English wording the plugin saved before localization', () => {
        setLocale('zh');
        const byPrefix = (prefix: string) => scan().find(c => c.id.startsWith(prefix));
        expect(byPrefix('conflict-presence-')?.message).toBe("Mira Vale's event conflicts with their recorded presence");
        expect(byPrefix('conflict-presence-')?.details.description).toBe('Mira Vale is recorded at Glass Harbor, but "Archive door opens" places them at loc-archive.');
        expect(byPrefix('conflict-death-')?.details.description).toBe('Oren died in "Death of Oren" (2026-02-01) but appears in 1 event after death: Feast');
        expect(byPrefix('conflict-dep-temporal-')?.message).toBe('Event "Coronation" occurs before its dependency "Treaty"');
        expect(byPrefix('conflict-temporal-milestone-')?.details.description).toBe('Milestones "Eclipse" and "Comet" occur at the same time (2026-07-01)');
    });

    it('writes an English report whatever the interface language', () => {
        setLocale('en');
        const english = ConflictDetector.generateConflictReport(scan());
        setLocale('zh');
        const chinese = ConflictDetector.generateConflictReport(scan());
        expect(chinese).toBe(english);
        expect(chinese).not.toMatch(/[\u4e00-\u9fff]/);
    });
});

describe('conflict text is translated on screen', () => {
    afterEach(() => setLocale('en'));

    it('shows every message and detail line in Chinese', () => {
        setLocale('zh');
        for (const conflict of scan()) {
            expect(conflictMessageDisplay(conflict), conflict.id).toMatch(/[\u4e00-\u9fff]/);
            expect(conflictDetailDisplay(conflict) ?? '', conflict.id).toMatch(/[\u4e00-\u9fff]/);
        }
    });

    it('shows the English text unchanged in English', () => {
        setLocale('en');
        for (const conflict of scan()) {
            expect(conflictMessageDisplay(conflict)).toBe(conflict.message);
            expect(conflictDetailDisplay(conflict)).toBe(conflict.details.description);
        }
    });

    it('translates a saved conflict and falls back to English for older entries', () => {
        setLocale('en');
        const saved = ConflictDetector.toStorageFormat(scan());
        setLocale('zh');
        const presence = saved.find(c => c.id.startsWith('conflict-presence-'));
        expect(presence).toBeDefined();
        expect(storedConflictDescription(presence!)).toBe(t('conflictDetectorPresence', 'Mira Vale'));

        const { descriptionText: _text, ...older } = presence!;
        expect(storedConflictDescription(older)).toBe(presence!.description);
    });

    it('ignores saved text with an unknown key or malformed values', () => {
        setLocale('zh');
        const base: TimelineConflict = {
            id: 'x', type: 'custom', severity: 'minor', entities: [], events: [],
            description: 'Hand-written note', dismissed: false, detected: '2026-01-01T00:00:00.000Z',
        };
        expect(storedConflictDescription({ ...base, descriptionText: { key: 'settingsMapDrawing', args: [] } })).toBe('Hand-written note');
        expect(storedConflictDescription({ ...base, descriptionText: { key: 'conflictDetectorPresence', args: [{} as unknown as string] } })).toBe('Hand-written note');
    });
});
