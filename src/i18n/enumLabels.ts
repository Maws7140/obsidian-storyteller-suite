import { t, type TranslationKey } from './strings';

/**
 * Display names for stored enum values (era type, track type, genre and so on).
 * The stored value stays English; only what the reader sees follows the interface language.
 */

const ERATYPE: Readonly<Record<string, TranslationKey>> = {
    'act': 'enumEraTypeAct',
    'arc': 'enumEraTypeArc',
    'period': 'enumEraTypePeriod',
    'season': 'enumEraTypeSeason',
    'chapter': 'enumEraTypeChapter',
    'custom': 'enumEraTypeCustom',
};

const TRACKTYPE: Readonly<Record<string, TranslationKey>> = {
    'global': 'enumTrackTypeGlobal',
    'character': 'enumTrackTypeCharacter',
    'location': 'enumTrackTypeLocation',
    'group': 'enumTrackTypeGroup',
    'custom': 'enumTrackTypeCustom',
};

const GENRE: Readonly<Record<string, TranslationKey>> = {
    'fantasy': 'enumGenreFantasy',
    'scifi': 'enumGenreScifi',
    'mystery': 'enumGenreMystery',
    'horror': 'enumGenreHorror',
    'romance': 'enumGenreRomance',
    'historical': 'enumGenreHistorical',
    'western': 'enumGenreWestern',
    'thriller': 'enumGenreThriller',
    'custom': 'enumGenreCustom',
};

const TEMPLATECATEGORY: Readonly<Record<string, TranslationKey>> = {
    'full-world': 'enumTemplateCategoryFullWorld',
    'entity-set': 'enumTemplateCategoryEntitySet',
    'single-entity': 'enumTemplateCategorySingleEntity',
};

const ITEMTYPE: Readonly<Record<string, TranslationKey>> = {
    'weapon': 'enumItemTypeWeapon',
    'armor': 'enumItemTypeArmor',
    'consumable': 'enumItemTypeConsumable',
    'tool': 'enumItemTypeTool',
    'key': 'enumItemTypeKey',
    'treasure': 'enumItemTypeTreasure',
    'other': 'enumItemTypeOther',
};

const RARITY: Readonly<Record<string, TranslationKey>> = {
    'common': 'enumRarityCommon',
    'uncommon': 'enumRarityUncommon',
    'rare': 'enumRarityRare',
    'very rare': 'enumRarityVeryRare',
    'legendary': 'enumRarityLegendary',
    'artifact': 'enumRarityArtifact',
};

const COMPILESTEPKIND: Readonly<Record<string, TranslationKey>> = {
    'scene': 'enumCompileStepKindScene',
    'join': 'enumCompileStepKindJoin',
    'manuscript': 'enumCompileStepKindManuscript',
};

const CONFLICTSEVERITY: Readonly<Record<string, TranslationKey>> = {
    'error': 'enumConflictSeverityError',
    'warning': 'enumConflictSeverityWarning',
    'info': 'enumConflictSeverityInfo',
};

const CONFLICTKIND: Readonly<Record<string, TranslationKey>> = {
    'location': 'enumConflictKindLocation',
    'character': 'enumConflictKindCharacter',
    'temporal': 'enumConflictKindTemporal',
    'dependency': 'enumConflictKindDependency',
    'death': 'enumConflictKindDeath',
    'age': 'enumConflictKindAge',
    'causality': 'enumConflictKindCausality',
    'custom': 'enumConflictKindCustom',
};

const MAPSCALE: Readonly<Record<string, TranslationKey>> = {
    'world': 'enumMapScaleWorld',
    'region': 'enumMapScaleRegion',
    'city': 'enumMapScaleCity',
    'building': 'enumMapScaleBuilding',
    'custom': 'enumMapScaleCustom',
};

const SCENESTATUS: Readonly<Record<string, TranslationKey>> = {
    'Outline': 'sceneStatusOutline',
    'Draft': 'draft',
    'WIP': 'sceneStatusWip',
    'Revised': 'sceneStatusRevised',
    'Final': 'sceneStatusFinal',
};

const GROUPS = {
    eraType: ERATYPE,
    trackType: TRACKTYPE,
    genre: GENRE,
    templateCategory: TEMPLATECATEGORY,
    itemType: ITEMTYPE,
    rarity: RARITY,
    compileStepKind: COMPILESTEPKIND,
    conflictSeverity: CONFLICTSEVERITY,
    conflictKind: CONFLICTKIND,
    mapScale: MAPSCALE,
    sceneStatus: SCENESTATUS,
} as const;

export type EnumLabelGroup = keyof typeof GROUPS;

function capitalise(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
}

/** The translated label for a stored value, or the capitalised value when it has no entry (for example a value from a newer version). */
export function enumLabel(group: EnumLabelGroup, value: string): string {
    const key = GROUPS[group][value];
    return key ? t(key) : capitalise(value);
}
