import { t, type TranslationKey } from './strings';

/**
 * Display labels for values that notes store in English. Only the text on screen
 * changes with the language. A value that is not listed, such as one the writer
 * typed, is shown exactly as it is.
 */
const RELATION_KEYS: Readonly<Record<string, TranslationKey>> = {
    'lives here': 'relationLivesHere',
    'works here': 'relationWorksHere',
    'born here': 'relationBornHere',
    'died here': 'relationDiedHere',
    visited: 'relationVisited',
    imprisoned: 'relationImprisoned',
    rules: 'relationRules',
    'occurred here': 'relationOccurredHere',
    'started here': 'relationStartedHere',
    'ended here': 'relationEndedHere',
    'located here': 'relationLocatedHere',
    'created here': 'relationCreatedHere',
    'hidden here': 'relationHiddenHere',
    'sold here': 'relationSoldHere',
    'discovered here': 'relationDiscoveredHere',
    'originates here': 'relationOriginatesHere',
    'dominant here': 'relationDominantHere',
    'minority here': 'relationMinorityHere',
    'practiced here': 'relationPracticedHere',
    'influences here': 'relationInfluencesHere',
    'based here': 'relationBasedHere',
    'operates here': 'relationOperatesHere',
    'controls trade here': 'relationControlsTradeHere',
    'markets here': 'relationMarketsHere',
    'originated here': 'relationOriginatedHere',
    'forbidden here': 'relationForbiddenHere',
    'taught here': 'relationTaughtHere',
    'strongest here': 'relationStrongestHere',
    'headquartered here': 'relationHeadquarteredHere',
    'founded here': 'relationFoundedHere',
    'controls here': 'relationControlsHere',
    'meets here': 'relationMeetsHere',
    'set here': 'relationSetHere',
    'takes place here': 'relationTakesPlaceHere',
    'filmed here': 'relationFilmedHere',
    'documented here': 'relationDocumentedHere',
    'stored here': 'relationStoredHere',
    'mentioned here': 'relationMentionedHere',
    'researched here': 'relationResearchedHere',
};

const DND_TERM_KEYS: Readonly<Record<string, TranslationKey>> = {
    Blinded: 'dndTermBlinded',
    Charmed: 'dndTermCharmed',
    Deafened: 'dndTermDeafened',
    Exhaustion: 'dndTermExhaustion',
    Frightened: 'dndTermFrightened',
    Grappled: 'dndTermGrappled',
    Incapacitated: 'dndTermIncapacitated',
    Invisible: 'dndTermInvisible',
    Paralyzed: 'dndTermParalyzed',
    Petrified: 'dndTermPetrified',
    Poisoned: 'dndTermPoisoned',
    Prone: 'dndTermProne',
    Restrained: 'dndTermRestrained',
    Stunned: 'dndTermStunned',
    Unconscious: 'dndTermUnconscious',
    Acrobatics: 'dndTermAcrobatics',
    'Animal Handling': 'dndTermAnimalHandling',
    Arcana: 'dndTermArcana',
    Athletics: 'dndTermAthletics',
    Deception: 'dndTermDeception',
    History: 'dndTermHistory',
    Insight: 'dndTermInsight',
    Intimidation: 'dndTermIntimidation',
    Investigation: 'dndTermInvestigation',
    Medicine: 'dndTermMedicine',
    Nature: 'dndTermNature',
    Perception: 'dndTermPerception',
    Performance: 'dndTermPerformance',
    Persuasion: 'dndTermPersuasion',
    Religion: 'dndTermReligion',
    'Sleight of Hand': 'dndTermSleightOfHand',
    Stealth: 'dndTermStealth',
    Survival: 'dndTermSurvival',
    STR: 'dndTermSTR',
    DEX: 'dndTermDEX',
    CON: 'dndTermCON',
    INT: 'dndTermINT',
    WIS: 'dndTermWIS',
    CHA: 'dndTermCHA',
};

const HEALTH_KEYS: Readonly<Record<string, TranslationKey>> = {
    Down: 'healthDown',
    Bloodied: 'healthBloodied',
    Hurt: 'healthHurt',
    Unhurt: 'healthUnhurt',
};

/** Links the graph works out itself, such as an item and its owner. */
const GRAPH_EDGE_KEYS: Readonly<Record<string, TranslationKey>> = {
    involved: 'graphEdgeInvolved',
    involves: 'graphEdgeInvolves',
    associated: 'graphEdgeAssociated',
    within: 'graphEdgeWithin',
    owns: 'graphEdgeOwns',
    includes: 'graphEdgeIncludes',
    uses: 'graphEdgeUses',
    'member of': 'graphEdgeMemberOf',
    'occurred at': 'graphEdgeOccurredAt',
    'owned by': 'graphEdgeOwnedBy',
    'located at': 'graphEdgeLocatedAt',
    'featured in': 'graphEdgeFeaturedIn',
    'belongs to': 'graphEdgeBelongsTo',
    'present in': 'graphEdgePresentIn',
    'related to': 'graphEdgeRelatedTo',
    'active in': 'graphEdgeActiveIn',
    'practiced in': 'graphEdgePracticedIn',
    'used by': 'graphEdgeUsedBy',
    'associated with': 'graphEdgeAssociatedWith',
};

const SHEET_TEXT: Readonly<Record<string, { name: TranslationKey; description: TranslationKey }>> = {
    'classic': { name: 'sheetClassicName', description: 'sheetClassicDescription' },
    'manuscript': { name: 'sheetManuscriptName', description: 'sheetManuscriptDescription' },
    'minimal': { name: 'sheetMinimalName', description: 'sheetMinimalDescription' },
    'dossier': { name: 'sheetDossierName', description: 'sheetDossierDescription' },
    'neon': { name: 'sheetNeonName', description: 'sheetNeonDescription' },
    'dnd': { name: 'sheetDndName', description: 'sheetDndDescription' },
    'adventurer-panel': { name: 'sheetAdventurerName', description: 'sheetAdventurerDescription' },
    'callout-sheet': { name: 'sheetCalloutName', description: 'sheetCalloutDescription' },
    'field-journal': { name: 'sheetJournalName', description: 'sheetJournalDescription' },
};

function labelFor(keys: Readonly<Record<string, TranslationKey>>, value: string): string {
    return Object.prototype.hasOwnProperty.call(keys, value) ? t(keys[value]) : value;
}

/** How an entity relates to a location, such as "lives here". */
export function relationLabel(value: string): string {
    return labelFor(RELATION_KEYS, value);
}

/** A D&D condition, skill or ability. */
export function dndTermLabel(value: string): string {
    return labelFor(DND_TERM_KEYS, value);
}

/** The text on a line in the network graph. */
export function graphEdgeLabel(value: string): string {
    return labelFor(GRAPH_EDGE_KEYS, value);
}

/** The name and description to show for a built-in character sheet template. */
export function sheetTemplateText(template: { id: string; name: string; description: string }): { name: string; description: string } {
    const keys = Object.prototype.hasOwnProperty.call(SHEET_TEXT, template.id) ? SHEET_TEXT[template.id] : undefined;
    return keys ? { name: t(keys.name), description: t(keys.description) } : { name: template.name, description: template.description };
}

/** How hurt a combatant looks on the player screen. */
export function healthLabel(value: string): string {
    return labelFor(HEALTH_KEYS, value);
}
