import type { TemplateEntities, TemplateEntityType } from './TemplateTypes';
import { t } from '../i18n/strings';

export interface TemplateEntityTypeDefinition {
    type: TemplateEntityType;
    label: string;
    pluralKey: keyof TemplateEntities;
    folderName: string;
    idPrefix: string;
}

export const TEMPLATE_ENTITY_DEFINITIONS: readonly TemplateEntityTypeDefinition[] = [
    { type: 'character', get label() { return t('templateEntityRegistryCharacter'); }, pluralKey: 'characters', folderName: 'Characters', idPrefix: 'CHAR' },
    { type: 'location', get label() { return t('templateEntityRegistryLocation'); }, pluralKey: 'locations', folderName: 'Locations', idPrefix: 'LOC' },
    { type: 'event', get label() { return t('templateEntityRegistryEvent'); }, pluralKey: 'events', folderName: 'Events', idPrefix: 'EVT' },
    { type: 'item', get label() { return t('templateEntityRegistryItem'); }, pluralKey: 'items', folderName: 'Items', idPrefix: 'ITEM' },
    { type: 'group', get label() { return t('templateEntityRegistryGroup'); }, pluralKey: 'groups', folderName: 'Groups', idPrefix: 'GROUP' },
    { type: 'map', get label() { return t('templateEntityRegistryMap'); }, pluralKey: 'maps', folderName: 'Maps', idPrefix: 'MAP' },
    { type: 'culture', get label() { return t('templateEntityRegistryCulture'); }, pluralKey: 'cultures', folderName: 'Cultures', idPrefix: 'CULT' },
    { type: 'economy', get label() { return t('templateEntityRegistryEconomy'); }, pluralKey: 'economies', folderName: 'Economies', idPrefix: 'ECON' },
    { type: 'magicSystem', get label() { return t('templateEntityRegistryMagicSystem'); }, pluralKey: 'magicSystems', folderName: 'MagicSystems', idPrefix: 'MAGIC' },
    { type: 'chapter', get label() { return t('templateEntityRegistryChapter'); }, pluralKey: 'chapters', folderName: 'Chapters', idPrefix: 'CHAP' },
    { type: 'scene', get label() { return t('templateEntityRegistryScene'); }, pluralKey: 'scenes', folderName: 'Scenes', idPrefix: 'SCENE' },
    { type: 'reference', get label() { return t('templateEntityRegistryReference'); }, pluralKey: 'references', folderName: 'References', idPrefix: 'REF' },
    { type: 'compendiumEntry', get label() { return t('templateEntityRegistryCompendiumEntry'); }, pluralKey: 'compendiumEntries', folderName: 'CompendiumEntries', idPrefix: 'COMP' },
    { type: 'book', get label() { return t('templateEntityRegistryBook'); }, pluralKey: 'books', folderName: 'Books', idPrefix: 'BOOK' },
    { type: 'campaignSession', get label() { return t('templateEntityRegistryCampaignSession'); }, pluralKey: 'campaignSessions', folderName: 'CampaignSessions', idPrefix: 'SESS' }
];

export const TEMPLATE_ENTITY_TYPES: readonly TemplateEntityType[] =
    TEMPLATE_ENTITY_DEFINITIONS.map(definition => definition.type);

export function getTemplateEntityDefinition(entityType: TemplateEntityType): TemplateEntityTypeDefinition {
    const definition = TEMPLATE_ENTITY_DEFINITIONS.find(item => item.type === entityType);
    if (!definition) {
        throw new Error(t('templateEntityRegistryUnknownType', entityType));
    }
    return definition;
}

export function getTemplateEntityLabel(entityType: TemplateEntityType): string {
    return getTemplateEntityDefinition(entityType).label;
}

export function getTemplateEntityPluralKey(entityType: TemplateEntityType): keyof TemplateEntities {
    return getTemplateEntityDefinition(entityType).pluralKey;
}

export function getTemplateEntityFolder(entityType: TemplateEntityType): string {
    return getTemplateEntityDefinition(entityType).folderName;
}

export function getTemplateEntityIdPrefix(entityType: TemplateEntityType): string {
    return getTemplateEntityDefinition(entityType).idPrefix;
}

export function isTemplateEntityType(value: string): value is TemplateEntityType {
    return TEMPLATE_ENTITY_TYPES.some(type => type.toLowerCase() === value.toLowerCase());
}

export function findTemplateEntityType(value: string): TemplateEntityType | null {
    const normalized = value.trim().toLowerCase();
    return TEMPLATE_ENTITY_TYPES.find(type => type.toLowerCase() === normalized) ?? null;
}

export function getTemplateEntityCounts(entities: TemplateEntities): Record<TemplateEntityType, number> {
    const counts = {} as Record<TemplateEntityType, number>;
    TEMPLATE_ENTITY_DEFINITIONS.forEach(definition => {
        const entityList = entities[definition.pluralKey];
        counts[definition.type] = Array.isArray(entityList) ? entityList.length : 0;
    });
    return counts;
}
