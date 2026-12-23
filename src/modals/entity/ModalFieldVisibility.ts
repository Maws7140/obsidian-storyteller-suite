import { t } from '../../i18n/strings';
/**
 * Optional fields in the entity modals, and which of them a vault has chosen to
 * hide.
 *
 * Hiding is presentation only. A hidden field is not rendered, but the modal
 * submits the entity object it loaded, so any value already stored in a hidden
 * field is preserved untouched. Nothing here deletes data.
 */

/** An entity modal field that can be turned off. */
export interface ModalFieldDef {
    /** Stable key. Persisted in settings, so never rename one of these. */
    key: string;
    /** Shown in the settings list. */
    label: string;
    /** Optional grouping for the settings list. */
    group?: string;
    /** Optional explanation shown under the label in settings. */
    description?: string;
}

/** Settings help for the free-form switch. Defined fields are not affected by it. */
const FREE_FORM_DESCRIPTION = () => t('modalFieldVisibilityNameAndValueRowsYou');

/**
 * Character modal fields that may be hidden. Name is deliberately absent: it is
 * required to save, so it can never be turned off.
 */
export const CHARACTER_MODAL_FIELDS: ModalFieldDef[] = [
    { key: 'profileImage', get label() { return t('modalFieldVisibilityProfileImage'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'description', get label() { return t('modalFieldVisibilityDescription'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'traits', get label() { return t('modalFieldVisibilityTraits'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'backstory', get label() { return t('modalFieldVisibilityBackstory'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'status', get label() { return t('modalFieldVisibilityStatus'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'affiliation', get label() { return t('modalFieldVisibilityAffiliation'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'physicalAttributes', get label() { return t('modalFieldVisibilityPhysicalAttributesGenderRaceAgeHeight'); }, get group() { return t('modalFieldVisibilityDetail'); } },
    { key: 'quirks', get label() { return t('modalFieldVisibilityQuirks'); }, get group() { return t('modalFieldVisibilityDetail'); } },
    { key: 'location', get label() { return t('modalFieldVisibilityCurrentLocationAndLocationHistory'); }, get group() { return t('modalFieldVisibilityDetail'); } },
    { key: 'cultures', get label() { return t('modalFieldVisibilityCultures'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'inventory', get label() { return t('modalFieldVisibilityInventoryAndBalance'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'economies', get label() { return t('modalFieldVisibilityEconomies'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'groups', get label() { return t('modalFieldVisibilityGroups'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'connections', get label() { return t('modalFieldVisibilityConnections'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'customFields', get label() { return t('modalFieldVisibilityFreeFormCustomFields'); }, get group() { return t('modalFieldVisibilityAdvanced'); }, get description() { return FREE_FORM_DESCRIPTION(); } },
    { key: 'dndStats', get label() { return t('modalFieldVisibilityDDStats'); }, get group() { return t('modalFieldVisibilityAdvanced'); } },
];

/**
 * Item modal fields that may be hidden. Name is absent for the same reason it is
 * absent from the character set.
 */
export const ITEM_MODAL_FIELDS: ModalFieldDef[] = [
    { key: 'profileImage', get label() { return t('modalFieldVisibilityItemImage'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'description', get label() { return t('modalFieldVisibilityDescription'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'history', get label() { return t('modalFieldVisibilityHistory'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'whereToFind', get label() { return t('modalFieldVisibilityWhereToFind'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'owners', get label() { return t('modalFieldVisibilityCurrentOwners'); }, get group() { return t('modalFieldVisibilityOwnership'); } },
    { key: 'creator', get label() { return t('modalFieldVisibilityCreator'); }, get group() { return t('modalFieldVisibilityOwnership'); } },
    { key: 'quantity', get label() { return t('modalFieldVisibilityQuantity'); }, get group() { return t('modalFieldVisibilityOwnership'); } },
    { key: 'pastOwners', get label() { return t('modalFieldVisibilityPastOwners'); }, get group() { return t('modalFieldVisibilityOwnership'); } },
    { key: 'location', get label() { return t('modalFieldVisibilityCurrentLocation'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'associatedEvents', get label() { return t('modalFieldVisibilityAssociatedEvents'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'associatedCharacters', get label() { return t('modalFieldVisibilityAssociatedCharacters'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'groups', get label() { return t('modalFieldVisibilityGroups'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'customFields', get label() { return t('modalFieldVisibilityFreeFormCustomFields'); }, get group() { return t('modalFieldVisibilityAdvanced'); }, get description() { return FREE_FORM_DESCRIPTION(); } },
    { key: 'campaignUse', get label() { return t('modalFieldVisibilityCampaignUse'); }, get group() { return t('modalFieldVisibilityAdvanced'); } },
];

/**
 * Event modal sections that may be hidden. Name is the only required field and
 * therefore is deliberately absent. The larger specialist areas are section
 * switches rather than dozens of individual toggles: that keeps the Settings
 * page understandable while the modal itself owns the field layout.
 */
export const EVENT_MODAL_FIELDS: ModalFieldDef[] = [
    { key: 'dateTime', get label() { return t('modalFieldVisibilityDateOrRange'); }, get group() { return t('modalFieldVisibilityCore'); } },
    { key: 'status', get label() { return t('modalFieldVisibilityStatus'); }, get group() { return t('modalFieldVisibilityCore'); } },
    { key: 'description', get label() { return t('modalFieldVisibilityDescription'); }, get group() { return t('modalFieldVisibilityCore'); } },
    { key: 'outcome', get label() { return t('modalFieldVisibilityOutcome'); }, get group() { return t('modalFieldVisibilityCore'); } },
    { key: 'characters', get label() { return t('modalFieldVisibilityCharactersInvolved'); }, get group() { return t('modalFieldVisibilityCore'); } },
    { key: 'location', get label() { return t('modalFieldVisibilityLocation'); }, get group() { return t('modalFieldVisibilityCore'); } },
    { key: 'narrative', get label() { return t('modalFieldVisibilityNarrativeFlashbacksAndFlashForwards'); }, get group() { return t('modalFieldVisibilitySections'); } },
    { key: 'timeline', get label() { return t('modalFieldVisibilityTimelineOptions'); }, get group() { return t('modalFieldVisibilitySections'); } },
    { key: 'provenance', get label() { return t('modalFieldVisibilityProvenance'); }, get group() { return t('modalFieldVisibilitySections'); } },
    { key: 'icon', get label() { return t('modalFieldVisibilityTimelineIcon'); }, get group() { return t('modalFieldVisibilitySections'); } },
    { key: 'media', get label() { return t('modalFieldVisibilityMedia'); }, get group() { return t('modalFieldVisibilitySections'); } },
    { key: 'organization', get label() { return t('modalFieldVisibilityOrganizationTagsGroupsBranches'); }, get group() { return t('modalFieldVisibilitySections'); } },
    { key: 'customFields', get label() { return t('modalFieldVisibilityFreeFormCustomFields'); }, get group() { return t('modalFieldVisibilitySections'); }, get description() { return FREE_FORM_DESCRIPTION(); } },
];

/**
 * Location modal fields that may be hidden. Name is required, so it is absent.
 */
export const LOCATION_MODAL_FIELDS: ModalFieldDef[] = [
    { key: 'profileImage', get label() { return t('modalFieldVisibilityImage'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'description', get label() { return t('modalFieldVisibilityDescription'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'history', get label() { return t('modalFieldVisibilityHistory'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'locationType', get label() { return t('modalFieldVisibilityType'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'type', get label() { return t('modalFieldVisibilityHierarchyType'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'region', get label() { return t('modalFieldVisibilityRegion'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'status', get label() { return t('modalFieldVisibilityStatus'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'parentLocationId', get label() { return t('modalFieldVisibilityParentLocation'); }, get group() { return t('modalFieldVisibilityPlace'); } },
    { key: 'childLocationIds', get label() { return t('modalFieldVisibilityChildLocations'); }, get group() { return t('modalFieldVisibilityPlace'); } },
    { key: 'images', get label() { return t('modalFieldVisibilityAssociatedImages'); }, get group() { return t('modalFieldVisibilityPlace'); } },
    { key: 'mapBindings', get label() { return t('modalFieldVisibilityMapBindings'); }, get group() { return t('modalFieldVisibilityPlace'); } },
    { key: 'entityRefs', get label() { return t('modalFieldVisibilityEntitiesHere'); }, get group() { return t('modalFieldVisibilityPlace'); } },
    { key: 'cultures', get label() { return t('modalFieldVisibilityCultures'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'balance', get label() { return t('modalFieldVisibilityFinancesTreasuryAndLedgerNote'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'linkedEconomies', get label() { return t('modalFieldVisibilityEconomies'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'groups', get label() { return t('modalFieldVisibilityGroups'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'customFields', get label() { return t('modalFieldVisibilityFreeFormCustomFields'); }, get group() { return t('modalFieldVisibilityAdvanced'); }, get description() { return FREE_FORM_DESCRIPTION(); } },
];

/**
 * Group modal fields that may be hidden. Group membership and the faction
 * detail sections are all optional. The faction detail sections only appear
 * for a group whose type is not "collection", so their switches only matter
 * for those groups.
 */
export const GROUP_MODAL_FIELDS: ModalFieldDef[] = [
    { key: 'profileImage', get label() { return t('modalFieldVisibilityProfileImage'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'description', get label() { return t('modalFieldVisibilityDescription'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'color', get label() { return t('modalFieldVisibilityColor'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'tags', get label() { return t('modalFieldVisibilityTags'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'memberCharacters', get label() { return t('modalFieldVisibilityCharacters'); }, get group() { return t('modalFieldVisibilityMembers'); } },
    { key: 'memberLocations', get label() { return t('modalFieldVisibilityLocations'); }, get group() { return t('modalFieldVisibilityMembers'); } },
    { key: 'memberEvents', get label() { return t('modalFieldVisibilityEvents'); }, get group() { return t('modalFieldVisibilityMembers'); } },
    { key: 'memberItems', get label() { return t('modalFieldVisibilityItems'); }, get group() { return t('modalFieldVisibilityMembers'); } },
    { key: 'history', get label() { return t('modalFieldVisibilityHistory'); }, get group() { return t('modalFieldVisibilityFactionDetails'); } },
    { key: 'structure', get label() { return t('modalFieldVisibilityStructure'); }, get group() { return t('modalFieldVisibilityFactionDetails'); } },
    { key: 'goals', get label() { return t('modalFieldVisibilityGoals'); }, get group() { return t('modalFieldVisibilityFactionDetails'); } },
    { key: 'resources', get label() { return t('modalFieldVisibilityResources'); }, get group() { return t('modalFieldVisibilityFactionDetails'); } },
    { key: 'strength', get label() { return t('modalFieldVisibilityStrength'); }, get group() { return t('modalFieldVisibilityFactionDetails'); } },
    { key: 'status', get label() { return t('modalFieldVisibilityStatus'); }, get group() { return t('modalFieldVisibilityFactionDetails'); } },
    { key: 'powerInfluence', get label() { return t('modalFieldVisibilityPowerAndInfluenceMilitaryEconomicPolitical'); }, get group() { return t('modalFieldVisibilityFactionDetails'); } },
    { key: 'identity', get label() { return t('modalFieldVisibilityIdentityColorsEmblemMottoTerritories'); }, get group() { return t('modalFieldVisibilityFactionDetails'); } },
    { key: 'groupRelationships', get label() { return t('modalFieldVisibilityInterGroupRelationships'); }, get group() { return t('modalFieldVisibilityRelationships'); } },
    { key: 'linkedCulture', get label() { return t('modalFieldVisibilityLinkedCulture'); }, get group() { return t('modalFieldVisibilityRelationships'); } },
    { key: 'parentGroup', get label() { return t('modalFieldVisibilityParentGroup'); }, get group() { return t('modalFieldVisibilityRelationships'); } },
    { key: 'subgroups', get label() { return t('modalFieldVisibilitySubgroups'); }, get group() { return t('modalFieldVisibilityRelationships'); } },
    { key: 'customFields', get label() { return t('modalFieldVisibilityFreeFormCustomFields'); }, get group() { return t('modalFieldVisibilityAdvanced'); }, get description() { return FREE_FORM_DESCRIPTION(); } },
];

/**
 * Culture modal fields that may be hidden. The long-form text sections are
 * separate switches so a vault can keep, say, religion and drop customs.
 */
export const CULTURE_MODAL_FIELDS: ModalFieldDef[] = [
    { key: 'profileImage', get label() { return t('modalFieldVisibilityProfileImage'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'techLevel', get label() { return t('modalFieldVisibilityTechnologyLevel'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'governmentType', get label() { return t('modalFieldVisibilityGovernmentType'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'status', get label() { return t('modalFieldVisibilityStatus'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'languages', get label() { return t('modalFieldVisibilityLanguages'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'population', get label() { return t('modalFieldVisibilityPopulation'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'description', get label() { return t('modalFieldVisibilityDescription'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'values', get label() { return t('modalFieldVisibilityValuesAndBeliefs'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'religion', get label() { return t('modalFieldVisibilityReligion'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'socialStructure', get label() { return t('modalFieldVisibilitySocialStructure'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'history', get label() { return t('modalFieldVisibilityHistory'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'namingConventions', get label() { return t('modalFieldVisibilityNamingConventions'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'customs', get label() { return t('modalFieldVisibilityCustomsAndTraditions'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'linkedCharacters', get label() { return t('modalFieldVisibilityCharacters'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'linkedLocations', get label() { return t('modalFieldVisibilityLocations'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'balance', get label() { return t('modalFieldVisibilityCollectiveWealth'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'linkedEconomies', get label() { return t('modalFieldVisibilityEconomies'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'customFields', get label() { return t('modalFieldVisibilityFreeFormCustomFields'); }, get group() { return t('modalFieldVisibilityAdvanced'); }, get description() { return FREE_FORM_DESCRIPTION(); } },
];

/**
 * Economy modal fields that may be hidden.
 */
export const ECONOMY_MODAL_FIELDS: ModalFieldDef[] = [
    { key: 'profileImage', get label() { return t('modalFieldVisibilityProfileImage'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'economicSystem', get label() { return t('modalFieldVisibilityEconomicSystem'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'status', get label() { return t('modalFieldVisibilityStatus'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'description', get label() { return t('modalFieldVisibilityDescription'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'industries', get label() { return t('modalFieldVisibilityIndustries'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'taxation', get label() { return t('modalFieldVisibilityTaxation'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'linkedCharacters', get label() { return t('modalFieldVisibilityCharacters'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'linkedLocations', get label() { return t('modalFieldVisibilityLocations'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'linkedCultures', get label() { return t('modalFieldVisibilityCultures'); }, get group() { return t('modalFieldVisibilityWorldBuilding'); } },
    { key: 'customFields', get label() { return t('modalFieldVisibilityFreeFormCustomFields'); }, get group() { return t('modalFieldVisibilityAdvanced'); }, get description() { return FREE_FORM_DESCRIPTION(); } },
];

/**
 * Magic system modal fields that may be hidden.
 */
export const MAGIC_SYSTEM_MODAL_FIELDS: ModalFieldDef[] = [
    { key: 'profileImage', get label() { return t('modalFieldVisibilityRepresentativeImage'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'systemType', get label() { return t('modalFieldVisibilitySystemType'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'rarity', get label() { return t('modalFieldVisibilityRarity'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'powerLevel', get label() { return t('modalFieldVisibilityPowerLevel'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'status', get label() { return t('modalFieldVisibilityStatus'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'description', get label() { return t('modalFieldVisibilityDescription'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'rules', get label() { return t('modalFieldVisibilityRulesAndMechanics'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'source', get label() { return t('modalFieldVisibilitySource'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'costs', get label() { return t('modalFieldVisibilityCostsAndConsequences'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'limitations', get label() { return t('modalFieldVisibilityLimitations'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'training', get label() { return t('modalFieldVisibilityTrainingAndLearning'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'history', get label() { return t('modalFieldVisibilityHistory'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'customFields', get label() { return t('modalFieldVisibilityFreeFormCustomFields'); }, get group() { return t('modalFieldVisibilityAdvanced'); }, get description() { return FREE_FORM_DESCRIPTION(); } },
];

/**
 * Compendium entry modal fields that may be hidden. The creature-style lore
 * areas are separate switches because most vaults use only some of them.
 */
export const COMPENDIUM_ENTRY_MODAL_FIELDS: ModalFieldDef[] = [
    { key: 'entryType', get label() { return t('modalFieldVisibilityEntryType'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'rarity', get label() { return t('modalFieldVisibilityRarity'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'dangerRating', get label() { return t('modalFieldVisibilityDangerRating'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'profileImage', get label() { return t('modalFieldVisibilityProfileImage'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'description', get label() { return t('modalFieldVisibilityDescription'); }, get group() { return t('modalFieldVisibilityLore'); } },
    { key: 'behavior', get label() { return t('modalFieldVisibilityBehaviorAndEcology'); }, get group() { return t('modalFieldVisibilityLore'); } },
    { key: 'properties', get label() { return t('modalFieldVisibilityProperties'); }, get group() { return t('modalFieldVisibilityLore'); } },
    { key: 'history', get label() { return t('modalFieldVisibilityHistoryAndLore'); }, get group() { return t('modalFieldVisibilityLore'); } },
    { key: 'dimorphism', get label() { return t('modalFieldVisibilityDimorphism'); }, get group() { return t('modalFieldVisibilityLore'); } },
    { key: 'huntingNotes', get label() { return t('modalFieldVisibilityHuntingNotes'); }, get group() { return t('modalFieldVisibilityLore'); } },
    { key: 'linkedLocations', get label() { return t('modalFieldVisibilityLocations'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'linkedCharacters', get label() { return t('modalFieldVisibilityCharacters'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'linkedItems', get label() { return t('modalFieldVisibilityItems'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'linkedMagicSystems', get label() { return t('modalFieldVisibilityMagicSystems'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'linkedCultures', get label() { return t('modalFieldVisibilityCultures'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'linkedEvents', get label() { return t('modalFieldVisibilityEvents'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'groups', get label() { return t('modalFieldVisibilityGroups'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'customFields', get label() { return t('modalFieldVisibilityFreeFormCustomFields'); }, get group() { return t('modalFieldVisibilityAdvanced'); }, get description() { return FREE_FORM_DESCRIPTION(); } },
];

/**
 * Reference modal fields that may be hidden. A reference is mostly its
 * content, so only the supporting fields can be switched off.
 */
export const REFERENCE_MODAL_FIELDS: ModalFieldDef[] = [
    { key: 'category', get label() { return t('modalFieldVisibilityCategory'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'tags', get label() { return t('modalFieldVisibilityTags'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'profileImage', get label() { return t('modalFieldVisibilityProfileImage'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'content', get label() { return t('modalFieldVisibilityContent'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'customFields', get label() { return t('modalFieldVisibilityFreeFormCustomFields'); }, get group() { return t('modalFieldVisibilityAdvanced'); }, get description() { return FREE_FORM_DESCRIPTION(); } },
];

/**
 * Scene modal fields that may be hidden. Title is required, so it is absent.
 */
export const SCENE_MODAL_FIELDS: ModalFieldDef[] = [
    { key: 'chapterId', get label() { return t('modalFieldVisibilityChapter'); }, get group() { return t('modalFieldVisibilityPlacement'); } },
    { key: 'date', get label() { return t('modalFieldVisibilityDate'); }, get group() { return t('modalFieldVisibilityPlacement'); } },
    { key: 'campaignBoardMapId', get label() { return t('modalFieldVisibilityCampaignBoardMap'); }, get group() { return t('modalFieldVisibilityPlacement'); } },
    { key: 'playDuration', get label() { return t('modalFieldVisibilitySceneLengthCampaignTime'); }, get group() { return t('modalFieldVisibilityPlacement'); } },
    { key: 'status', get label() { return t('modalFieldVisibilityStatus'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'priority', get label() { return t('modalFieldVisibilityPriorityInChapter'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'povCharacter', get label() { return t('modalFieldVisibilityPovCharacter'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'emotion', get label() { return t('modalFieldVisibilityEmotionalTone'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'intensity', get label() { return t('modalFieldVisibilityIntensity'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'synopsis', get label() { return t('modalFieldVisibilitySynopsis'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'tags', get label() { return t('modalFieldVisibilityTags'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'icon', get label() { return t('modalFieldVisibilityTimelineIcon'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'profileImage', get label() { return t('modalFieldVisibilityProfileImage'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'content', get label() { return t('modalFieldVisibilityContent'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'beats', get label() { return t('modalFieldVisibilityBeatSheet'); }, get group() { return t('modalFieldVisibilityWriting'); } },
    { key: 'linkedCharacters', get label() { return t('modalFieldVisibilityCharacters'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'linkedLocations', get label() { return t('modalFieldVisibilityLocations'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'linkedEvents', get label() { return t('modalFieldVisibilityEvents'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'linkedItems', get label() { return t('modalFieldVisibilityItems'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'linkedGroups', get label() { return t('modalFieldVisibilityGroups'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'setupScenes', get label() { return t('modalFieldVisibilitySetsUpScenes'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'payoffScenes', get label() { return t('modalFieldVisibilityPaidOffByScenes'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'branches', get label() { return t('modalFieldVisibilityBranchesExistingScenesOnly'); }, get group() { return t('modalFieldVisibilityLinks'); } },
];

/**
 * Chapter modal fields that may be hidden. Title is required, so it is absent.
 */
export const CHAPTER_MODAL_FIELDS: ModalFieldDef[] = [
    { key: 'number', get label() { return t('modalFieldVisibilityNumber'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'tags', get label() { return t('modalFieldVisibilityTags'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'profileImage', get label() { return t('modalFieldVisibilityProfileImage'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'summary', get label() { return t('modalFieldVisibilitySummary'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'bookId', get label() { return t('modalFieldVisibilityBook'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'linkedCharacters', get label() { return t('modalFieldVisibilityCharacters'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'linkedLocations', get label() { return t('modalFieldVisibilityLocations'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'linkedEvents', get label() { return t('modalFieldVisibilityEvents'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'linkedItems', get label() { return t('modalFieldVisibilityItems'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'linkedGroups', get label() { return t('modalFieldVisibilityGroups'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'customFields', get label() { return t('modalFieldVisibilityFreeFormCustomFields'); }, get group() { return t('modalFieldVisibilityAdvanced'); }, get description() { return FREE_FORM_DESCRIPTION(); } },
];

/**
 * Book modal fields that may be hidden. Title is required, so it is absent.
 */
export const BOOK_MODAL_FIELDS: ModalFieldDef[] = [
    { key: 'series', get label() { return t('modalFieldVisibilitySeries'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'bookNumber', get label() { return t('modalFieldVisibilityBookNumber'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'genre', get label() { return t('modalFieldVisibilityGenre'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'status', get label() { return t('modalFieldVisibilityStatus'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'coverImagePath', get label() { return t('modalFieldVisibilityCoverImage'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'description', get label() { return t('modalFieldVisibilityDescription'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'synopsis', get label() { return t('modalFieldVisibilitySynopsis'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'linkedChapters', get label() { return t('modalFieldVisibilityChapters'); }, get group() { return t('modalFieldVisibilityStructure'); } },
    { key: 'customFields', get label() { return t('modalFieldVisibilityFreeFormCustomFields'); }, get group() { return t('modalFieldVisibilityAdvanced'); }, get description() { return FREE_FORM_DESCRIPTION(); } },
];

/**
 * Map modal fields that may be hidden. Name is required, and the map type is
 * deliberately absent: it decides which configuration sections exist.
 */
export const MAP_MODAL_FIELDS: ModalFieldDef[] = [
    { key: 'description', get label() { return t('modalFieldVisibilityDescription'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'scale', get label() { return t('modalFieldVisibilityScale'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'profileImage', get label() { return t('modalFieldVisibilityProfileImage'); }, get group() { return t('modalFieldVisibilityBasics'); } },
    { key: 'correspondingLocationId', get label() { return t('modalFieldVisibilityCorrespondingLocation'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'imageMapSettings', get label() { return t('modalFieldVisibilityImageMapSettingsBackgroundWidthHeight'); }, get group() { return t('modalFieldVisibilityConfiguration'); } },
    { key: 'realWorldSettings', get label() { return t('modalFieldVisibilityRealWorldMapSettingsCoordinatesTilesDark'); }, get group() { return t('modalFieldVisibilityConfiguration'); } },
    { key: 'zoomLimits', get label() { return t('modalFieldVisibilityZoomLimitsMinAndMax'); }, get group() { return t('modalFieldVisibilityConfiguration'); } },
    { key: 'groups', get label() { return t('modalFieldVisibilityGroups'); }, get group() { return t('modalFieldVisibilityLinks'); } },
    { key: 'customFields', get label() { return t('modalFieldVisibilityFreeFormCustomFields'); }, get group() { return t('modalFieldVisibilityAdvanced'); }, get description() { return FREE_FORM_DESCRIPTION(); } },
];

/** Entity modals that support hiding fields. */
export const MODAL_FIELD_SETS: Record<string, ModalFieldDef[]> = {
    character: CHARACTER_MODAL_FIELDS,
    item: ITEM_MODAL_FIELDS,
    event: EVENT_MODAL_FIELDS,
    location: LOCATION_MODAL_FIELDS,
    // The group modal is keyed by 'faction', the EntityType used for groups
    // in the YAML whitelists and custom field editor.
    faction: GROUP_MODAL_FIELDS,
    culture: CULTURE_MODAL_FIELDS,
    economy: ECONOMY_MODAL_FIELDS,
    magicSystem: MAGIC_SYSTEM_MODAL_FIELDS,
    compendiumEntry: COMPENDIUM_ENTRY_MODAL_FIELDS,
    reference: REFERENCE_MODAL_FIELDS,
    scene: SCENE_MODAL_FIELDS,
    chapter: CHAPTER_MODAL_FIELDS,
    book: BOOK_MODAL_FIELDS,
    map: MAP_MODAL_FIELDS,
};

/**
 * Whether a field should render.
 *
 * Defaults to visible: an unknown entity type, a missing settings key, or a
 * malformed stored value all mean "show it". A vault that has never configured
 * this sees exactly the modal it saw before.
 *
 * A key the registry no longer knows also reads as visible. A renamed field
 * leaves a stale entry behind, and settings would no longer offer a toggle to
 * undo it, so honouring it would remove a field with no way to bring it back.
 */
export function isModalFieldVisible(
    hidden: Record<string, string[]> | undefined,
    entityType: string,
    fieldKey: string
): boolean {
    const hiddenForType = hidden?.[entityType];
    if (!Array.isArray(hiddenForType)) return true;
    const known = (MODAL_FIELD_SETS[entityType] ?? []).some(field => field.key === fieldKey);
    if (!known) return true;
    return !hiddenForType.includes(fieldKey);
}

/**
 * Turn one field on or off, returning an updated map. Does not mutate the input.
 */
export function setModalFieldHidden(
    hidden: Record<string, string[]> | undefined,
    entityType: string,
    fieldKey: string,
    isHidden: boolean
): Record<string, string[]> {
    const next: Record<string, string[]> = { ...(hidden ?? {}) };
    const current = new Set(Array.isArray(next[entityType]) ? next[entityType] : []);
    if (isHidden) current.add(fieldKey);
    else current.delete(fieldKey);
    const list = Array.from(current);
    if (list.length > 0) next[entityType] = list;
    else delete next[entityType];
    return next;
}

/**
 * Field names pre-populated on a newly created entity, so a recurring custom
 * field does not have to be typed out for every character.
 *
 * Only ever called for a new entity. Seeding one that already has values could
 * resurrect a field the user had deliberately deleted.
 */
export function seedDefaultCustomFields(
    existing: Record<string, string> | undefined,
    defaults: string[] | undefined
): Record<string, string> {
    const fields: Record<string, string> = { ...(existing ?? {}) };
    for (const rawName of defaults ?? []) {
        const name = rawName.trim();
        if (!name) continue;
        if (name in fields) continue;
        fields[name] = '';
    }
    return fields;
}
