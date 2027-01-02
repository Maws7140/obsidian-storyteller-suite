import { describe, expect, it } from 'vitest';
import type { Event } from '../../src/types';
import { ConflictDetector } from '../../src/utils/ConflictDetector';

/** Characters reported dead by `first` when everyone on it also attends a later event. */
function reportedDead(first: Partial<Event>, characters = ['Mira Vale', 'Bran Holt']): string[] {
    const events: Event[] = [
        { id: 'first', name: 'The feast', dateTime: '1420-01-01', characters, ...first },
        { id: 'later', name: 'The voyage', dateTime: '1421-01-01', characters },
    ];
    return ConflictDetector.detectDeathConflicts(events).map(conflict => conflict.character ?? '');
}

describe('appearing after death (#155)', () => {
    it.each([
        'Mira studied the bodies of water while skilled remedies were made',
        'Hundreds died in the siege',
        "Mira's brother died that winter",
        "They learn of the death of Mira's father",
        'The death of Mira Stone shakes the city',
        'Mira killed the dragon',
        'Bran nearly died',
    ])('does not treat attendees as dead: %s', description => {
        expect(reportedDead({ description })).toEqual([]);
    });

    it('does not treat attendees as dead because of a title or tag', () => {
        expect(reportedDead({ name: 'Raid on the Death Star' })).toEqual([]);
        expect(reportedDead({ name: 'Death of the King' })).toEqual([]);
        expect(reportedDead({ tags: ['death'] })).toEqual([]);
    });

    it.each([
        'Mira Vale dies',
        'Mira died at dawn',
        'Mira was killed by the tide',
        'mira vale has been murdered',
        '[[Mira Vale]] dies in the harbor',
        '[[Mira Vale|Mira]] died',
        'Bran killed Mira.',
        'The death of Mira Vale',
        'Everyone mourns Mira\u2019s death',
    ])('reports only the character who died: %s', description => {
        expect(reportedDead({ description })).toEqual(['Mira Vale']);
    });

    it('reads the title, wikilinked characters and a death tag on a single character', () => {
        expect(reportedDead({ name: "Mira Vale's Death" })).toEqual(['Mira Vale']);
        expect(reportedDead({ name: 'Mira dies' }, ['[[Characters/Mira Vale]]'])).toEqual(['[[Characters/Mira Vale]]']);
        expect(reportedDead({ tags: ['#death'] }, ['Mira Vale'])).toEqual(['Mira Vale']);
    });

    it('does not guess between two characters who share a first name', () => {
        expect(reportedDead({ description: 'Mira died' }, ['Mira Vale', 'Mira Stone'])).toEqual([]);
        expect(reportedDead({ description: 'Mira Stone died' }, ['Mira Vale', 'Mira Stone'])).toEqual(['Mira Stone']);
    });
});
