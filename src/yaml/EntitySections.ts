/*
 Centralized helpers for entity YAML whitelists and markdown section parsing/serialization.
 The goal is to keep a single source of truth for:
 - which frontmatter keys are allowed per entity type
 - how sections are parsed from markdown and preserved
 - building frontmatter objects from raw entity objects safely
*/

import { parseYaml } from 'obsidian';

/**
 * Frontmatter array fields that should be stored as Obsidian wiki links ([[Name]])
 * so that saved entities appear in Graph view and the Properties panel as real links.
 * Internally the plugin always uses plain names — brackets are added on write and
 * stripped on read.
 */
export const WIKI_LINK_ARRAY_FIELDS = new Set([
    'linkedCharacters',
    'linkedLocations',
    'linkedCultures',
    'linkedEconomies',
    'linkedFactions',
    'linkedEvents',
    'linkedItems',
    'linkedGroups',
    'linkedMagicSystems',
    'linkedChapters',
    'linkedScenes',
    'branches',
    // Both sides of a claim hold entity names, so they link like every
    // other name array. 'sources' deliberately does not: it is prose about
    // where an account came from, not a pointer to a note.
    'claims',
    'disputes',
    'claimedBy',
    'disputedBy',
    'characters',
    'compendiumEntries',
    'compendiumSources',
    'setupScenes',
    'payoffScenes',
    'groups',
    // Matches pastOwners, the other character-name array on an item. ownedItems
    // and createdItems stay plain names — ownedItems always has, and wiki-linking
    // it now would rewrite every existing character note on its next save.
    'owners',
    'pastOwners',
    'dependencies',
    'territories',
    'relatedCultures',
    'triggeredAtLocations',
    'partyCharacterIds',
    'childLocationIds',
    'chapterIds',
    'inventoryItemIds',
    'revealedCompendiumEntryIds',
    'relatedMapIds',
    'childMapIds',
]);

/** Frontmatter scalar fields that should be stored as Obsidian wiki links ([[Name]]). */
export const WIKI_LINK_SCALAR_FIELDS = new Set([
    'currentLocationId',
    'parentLocationId',
    'correspondingMapId',
    'bookId',
    'chapterId',
    'currentSceneId',
    'campaignBoardMapId',
    'location',
    'currentOwner',
    'creator',
    'currentLocation',
    'povCharacter',
    'navigatesToScene',
    'useRequiresLocation',
    'linkedCulture',
    'parentGroup',
    'parentCulture',
    'activeSessionId',
    'activeMapId',
    'primaryMapId',
    'parentMapId',
    'correspondingLocationId',
    'triggeredByItem',
    'mapId',
    'parentLocation',
]);

export type EntityType =
  | 'character'
  | 'location'
  | 'event'
  | 'item'
  | 'reference'
  | 'chapter'
  | 'scene'
  | 'map'
  | 'culture'
  | 'faction'
  | 'economy'
  | 'magicSystem'
  | 'compendiumEntry'
  | 'book'
  | 'campaignSession'
  | 'timelineEra'
  | 'timelineTrack'
  | 'timelineBranch';

export function normalizeEntityType(value: unknown): EntityType | null {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!raw) return null;
  if (raw === 'character') return 'character';
  if (raw === 'location') return 'location';
  if (raw === 'event') return 'event';
  if (raw === 'item') return 'item';
  if (raw === 'reference') return 'reference';
  if (raw === 'chapter') return 'chapter';
  if (raw === 'scene') return 'scene';
  if (raw === 'map') return 'map';
  if (raw === 'culture') return 'culture';
  if (raw === 'faction') return 'faction';
  if (raw === 'economy') return 'economy';
  if (raw === 'magicsystem' || raw === 'magic-system' || raw === 'magic_system') return 'magicSystem';
  if (raw === 'compendiumentry' || raw === 'compendium-entry' || raw === 'compendium_entry') return 'compendiumEntry';
  if (raw === 'book') return 'book';
  if (raw === 'campaignsession' || raw === 'campaign-session' || raw === 'campaign_session') return 'campaignSession';
  if (raw === 'timelineera' || raw === 'timeline-era' || raw === 'timeline_era' || raw === 'era') return 'timelineEra';
  if (raw === 'timelinetrack' || raw === 'timeline-track' || raw === 'timeline_track' || raw === 'track') return 'timelineTrack';
  if (
    raw === 'timelinebranch' || raw === 'timeline-branch' || raw === 'timeline_branch' ||
    raw === 'timelinefork' || raw === 'timeline-fork' || raw === 'timeline_fork' ||
    raw === 'branch' || raw === 'fork'
  ) return 'timelineBranch';
  return null;
}

export function isStampedEntityTypeCompatible(
  stampedValue: unknown,
  expectedType: EntityType
): boolean {
  const stampedType = normalizeEntityType(stampedValue);
  return !stampedType || stampedType === expectedType;
}

/** Whitelisted frontmatter keys per entity type. */
const FRONTMATTER_WHITELISTS: Record<EntityType, Set<string>> = {
  character: new Set([
    'id', 'entityType', 'name', 'traits', 'relationships', 'locations', 'events',
    'currentLocationId', 'locationHistory', 'ownedItems', 'createdItems', 'cultures', 'magicSystems',
    'status', 'affiliation', 'gender', 'race', 'age', 'occupation', 'birthDate', 'birthday', 'height', 'quirks',
    'groups', 'profileImagePath', 'customFields', 'connections',
    'balance', 'linkedEconomies', 'linkedChapters', 'linkedScenes', 'linkedItems', 'compendiumEntries',
    'mapCoordinates', 'mapId', 'markerId', 'relatedMapIds', 'mapIcon', 'mapColor',
    'dndClass', 'dndSubclass', 'dndRace', 'dndLevel',
    'dndStr', 'dndDex', 'dndCon', 'dndInt', 'dndWis', 'dndCha',
    'dndMaxHp', 'dndCurrentHp', 'dndTempHp', 'dndAc', 'dndSpeed', 'dndProficiencyBonus',
    'dndHitDice', 'dndConditions', 'dndSkillProficiencies', 'dndSavingThrowProficiencies',
    'claims', 'disputes'
  ]),
  location: new Set([
    'id', 'entityType', 'name', 'locationType', 'type', 'region', 'status', 'parentLocation', 'parentLocationId',
    'childLocationIds', 'mapBindings', 'correspondingMapId', 'entityRefs', 'cultures',
    'groups', 'profileImagePath', 'images', 'customFields', 'connections',
    'balance', 'linkedEconomies', 'linkedChapters',
    'mapCoordinates', 'mapId', 'markerId', 'relatedMapIds', 'mapIcon', 'mapColor',
    'dndEncounterBonus', 'ambientFlags'
  ]),
  event: new Set([
    'id', 'entityType', 'name', 'dateTime', 'characters', 'location', 'items', 'cultures', 'magicSystems', 'status',
    'groups', 'profileImagePath', 'images', 'customFields', 'connections', 'color',
    'isMilestone', 'dependencies', 'progress', 'tags', 'narrativeMarkers', 'narrativeSequence',
    'linkedChapters', 'linkedScenes', 'compendiumEntries', 'branches', 'causes', 'causedBy',
    'mapCoordinates', 'mapId', 'markerId', 'relatedMapIds', 'mapIcon', 'mapColor',
    'certainty', 'sources', 'claimedBy', 'disputedBy', 'sessionId', 'sessionName', 'pathsNotTaken'
  ]),
  item: new Set([
    // currentOwner is deliberately absent — it is the legacy scalar that owners
    // replaced, hoisted on read and omitted on write.
    'id', 'entityType', 'name', 'isPlotCritical', 'owners', 'pastOwners',
    'creator', 'quantity',
    'currentLocation', 'associatedEvents', 'magicSystems', 'groups', 'profileImagePath', 'customFields', 'connections',
    'linkedCharacters', 'linkedEconomies', 'linkedCultures', 'economicValue',
    'linkedChapters', 'linkedScenes', 'compendiumSources',
    'mapCoordinates', 'mapId', 'markerId', 'relatedMapIds', 'mapIcon', 'mapColor',
    'itemType', 'itemRarity', 'consumedOnUse', 'campaignEffect',
    'grantsFlag', 'navigatesToScene', 'useRequiresLocation', 'useRequiresFlag',
    'campaignItemEffects'
  ]),
  reference: new Set([
    'id', 'entityType', 'name', 'category', 'tags', 'profileImagePath',
    'mapCoordinates', 'mapId', 'markerId', 'relatedMapIds', 'mapIcon', 'mapColor'
  ]),
  chapter: new Set([
    'id', 'entityType', 'name', 'number', 'tags', 'profileImagePath',
    'linkedCharacters', 'linkedLocations', 'linkedEvents', 'linkedItems', 'linkedGroups',
    'linkedScenes', 'bookId', 'bookName'
  ]),
  scene: new Set([
    'id', 'entityType', 'name', 'chapterId', 'chapterName', 'status', 'priority', 'tags', 'profileImagePath',
    'linkedCharacters', 'linkedLocations', 'linkedEvents', 'linkedItems', 'linkedGroups',
    'mapCoordinates', 'mapId', 'markerId', 'relatedMapIds', 'mapIcon', 'mapColor',
    'campaignBoardMapId', 'povCharacter', 'emotion', 'intensity', 'setupScenes', 'payoffScenes',
    'synopsis', 'wordCount', 'targetWordCount', 'includeInCompile', 'date', 'playDuration',
    'beats', 'content'
  ]),
  map: new Set([
    'id', 'entityType', 'name', 'description', 'scale', 'parentMapId', 'childMapIds', 'correspondingLocationId', 'backgroundImagePath', 'mapData',
    'width', 'height', 'defaultZoom', 'center', 'bounds', 'markers', 'layers',
    'removedMapEntities', 'placementGrid', 'gridEnabled', 'gridSize', 'profileImagePath', 'linkedLocations', 'linkedCharacters', 'linkedEvents',
    'linkedItems', 'linkedGroups', 'linkedCultures', 'linkedEconomies', 'linkedMagicSystems', 'linkedScenes', 'linkedReferences',
    'groups', 'customFields', 'created', 'modified',
    'type', 'image', 'lat', 'long', 'minZoom', 'maxZoom', 'tileServer', 'darkMode',
    'geojsonFiles', 'gpxFiles', 'tileSubdomains', 'tileAttribution', 'markerFiles', 'markerFolders', 'markerTags',
    'mapInk', 'maplogMarks', 'maplogLines', 'maplogAreas'
  ]),
  culture: new Set([
    'id', 'entityType', 'name', 'profileImagePath', 'languages', 'techLevel', 'governmentType', 'status',
    'population', 'linkedLocations', 'linkedCharacters', 'linkedEvents', 'relatedCultures',
    'parentCulture', 'groups', 'customFields', 'connections',
    'balance', 'linkedEconomies', 'linkedMagicSystems', 'linkedItems', 'compendiumEntries',
    'mapCoordinates', 'mapId', 'markerId', 'relatedMapIds', 'mapIcon', 'mapColor'
  ]),
  faction: new Set([
    'id', 'entityType', 'name', 'profileImagePath', 'factionType', 'strength', 'status', 'militaryPower',
    'economicPower', 'politicalInfluence', 'colors', 'emblem', 'motto', 'members',
    'territories', 'factionRelationships', 'linkedEvents', 'linkedCulture', 'parentFaction',
    'subfactions', 'groups', 'customFields', 'connections',
    'mapCoordinates', 'mapId', 'markerId', 'relatedMapIds', 'mapIcon', 'mapColor'
  ]),
  economy: new Set([
    'id', 'entityType', 'name', 'profileImagePath', 'economicSystem', 'status', 'currencies', 'resources',
    'tradeRoutes', 'linkedCharacters', 'linkedLocations', 'linkedFactions', 'linkedCultures', 'linkedEvents', 'linkedItems',
    'groups', 'customFields', 'connections',
    'mapCoordinates', 'mapId', 'markerId', 'relatedMapIds', 'mapIcon', 'mapColor'
  ]),
  magicSystem: new Set([
    'id', 'entityType', 'name', 'profileImagePath', 'systemType', 'rarity', 'powerLevel', 'status',
    'materials', 'categories', 'abilities', 'consistencyRules', 'linkedCharacters',
    'linkedLocations', 'linkedCultures', 'linkedEvents', 'linkedItems', 'groups',
    'customFields', 'connections', 'compendiumEntries',
    'mapCoordinates', 'mapId', 'markerId', 'relatedMapIds', 'mapIcon', 'mapColor'
  ]),
  compendiumEntry: new Set([
    'id', 'entityType', 'name', 'entryType', 'rarity', 'dangerRating', 'profileImagePath',
    'linkedLocations', 'linkedCharacters', 'linkedItems', 'linkedMagicSystems',
    'linkedCultures', 'linkedEvents',
    'groups', 'customFields', 'connections',
    'mapCoordinates', 'mapId', 'markerId', 'relatedMapIds', 'mapIcon', 'mapColor',
    'triggeredAtLocations', 'triggeredByFlag', 'triggeredByItem'
  ]),
  book: new Set([
    'id', 'entityType', 'name', 'series', 'bookNumber', 'genre', 'status', 'coverImagePath',
    'linkedChapters', 'groups', 'customFields', 'connections',
    'mapCoordinates', 'mapId', 'markerId', 'relatedMapIds', 'mapIcon', 'mapColor'
  ]),
  campaignSession: new Set([
    'id', 'entityType', 'name', 'storyId', 'currentSceneId', 'currentSceneName', 'activeMapId',
    'partyCharacterIds', 'partyCharacterNames', 'partyState',
    'partyItems', 'flags', 'revealedCompendiumEntryIds', 'revealedCompendiumEntryNames',
    'groupStandings', 'clocks', 'threads',
    'partyResources', 'loot', 'advancements', 'interludes',
    'sessionNumber', 'date', 'duration', 'players', 'scribe', 'absent',
    'recap', 'goals', 'mood', 'hook', 'endNotes',
    'collectedBoardItemKeys', 'revealedLocations', 'partyLocation', 'combat',
    'campaignForkId', 'campaignForkName', 'campaignTrackId', 'campaignTag', 'inWorldDate', 'timeMoves', 'sceneEventId', 'sceneEventStart',
    'status', 'created', 'modified'
  ]),
  timelineEra: new Set([
    'id', 'entityType', 'name', 'abbreviation', 'storyId', 'startDate', 'endDate', 'color', 'type',
    'parentEraId', 'tags', 'sortOrder', 'visible', 'customFields'
  ]),
  timelineTrack: new Set([
    'id', 'entityType', 'name', 'storyId', 'type', 'entityId', 'color',
    'filterCriteria', 'sortOrder', 'visible', 'customFields'
  ]),
  timelineBranch: new Set([
    'id', 'entityType', 'name', 'storyId', 'parentTimelineId', 'divergenceEvent',
    'divergenceDate', 'status', 'linkedEvents', 'alteredCharacters', 'alteredLocations',
    'color', 'created', 'customFields'
  ]),
};

export function getWhitelistKeys(entityType: EntityType): Set<string> {
  return FRONTMATTER_WHITELISTS[entityType];
}

/**
 * Build frontmatter safely by applying the entity whitelist and removing values that are unsafe for YAML scalars.
 * - filters out null/undefined (unless they existed in original frontmatter)
 * - removes multi-line strings (kept in sections instead)
 * - skips empty arrays and empty objects (unless they existed in original frontmatter)
 * - preserves all keys from originalFrontmatter, even if not in whitelist
 * - maintains field order from originalFrontmatter where possible
 * 
 * CRITICAL: This function NEVER deletes fields that existed in originalFrontmatter.
 * Empty values are preserved if they existed in the original file.
 */
/**
 * Serialize typed relationships as human-readable strings for frontmatter.
 * Obsidian's Properties panel cannot display arrays of objects (it falls back
 * to raw JSON), while a list of strings renders cleanly and the wiki link feeds
 * Graph view.
 *
 * Grammar (one entry per string):
 *   [ended ]<kind>: [[Target]] [— label]     direction inferred from the kind
 *   [ended ]<kind> -> [[Target]] [— label]   one-way, arrow from the owner
 *   [ended ]<kind> <-> [[Target]] [— label]  mutual, plain line
 *
 * Examples:
 *   mentor: [[Archivist Noe]] — trained Mira          (legacy, unchanged)
 *   loves -> [[Arwen]] — since the council
 *   sibling <-> [[Boromir]]
 *   ended rival -> [[Tollen Brask]] — the duel ended the feud
 *
 * The colon form is written when no direction is stored, so notes that never
 * touched direction keep their original text.
 */
export function serializeTypedRelationships(value: unknown[]): unknown[] {
  return value.map(entry => {
    if (typeof entry === 'string') return entry;
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const rel = entry as { type?: unknown; target?: unknown; label?: unknown; direction?: unknown; ended?: unknown };
      const target = typeof rel.target === 'string' ? rel.target.trim() : '';
      if (!target) return entry;
      const type = typeof rel.type === 'string' && rel.type.trim() ? rel.type.trim() : 'neutral';
      const label = typeof rel.label === 'string' && rel.label.trim() ? rel.label.trim() : '';
      const ended = rel.ended === true ? 'ended ' : '';
      const link = `[[${target}]]`;
      const body = rel.direction === 'to'
        ? `${type} -> ${link}`
        : rel.direction === 'mutual'
          ? `${type} <-> ${link}`
          : `${type}: ${link}`;
      return label ? `${ended}${body} — ${label}` : `${ended}${body}`;
    }
    return entry;
  });
}

/**
 * Groups: 1 = "ended" marker, 2 = kind, 3 = arrow (absent for the colon form),
 * 4 = wiki-linked target, 5 = plain target, 6 = label.
 */
const TYPED_RELATIONSHIP_PATTERN = /^\s*(?:(ended)\s+)?([^:[\]]+?)\s*(?:(<->|->)|:)\s*(?:\[\[([^\]]+)\]\]|([^—]+?))\s*(?:—\s*(.*))?$/;

/** Entity reference strings: `type: [[Target]] — relationship` (unchanged grammar). */
const ENTITY_REF_PATTERN = /^\s*([^:[\]]+?)\s*:\s*(?:\[\[([^\]]+)\]\]|([^—]+?))\s*(?:—\s*(.*))?$/;

export interface ParsedTypedRelationship {
  type: string;
  target: string;
  label?: string;
  direction?: 'to' | 'mutual';
  ended?: boolean;
}

/**
 * Parse frontmatter connection entries back into typed relationships.
 * Accepts the string form produced by serializeTypedRelationships and the
 * legacy object form; anything unparseable becomes a neutral connection to
 * the raw text so data is never dropped.
 */
export function parseTypedRelationships(value: unknown[]): ParsedTypedRelationship[] {
  const out: ParsedTypedRelationship[] = [];
  for (const entry of value) {
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const rel = entry as { type?: unknown; target?: unknown; targetId?: unknown; name?: unknown; label?: unknown; direction?: unknown; ended?: unknown };
      // Older notes stored the target as `target`, `targetId` or `name`; take the first usable one.
      const ref = [rel.target, rel.targetId, rel.name]
        .find((v): v is string => typeof v === 'string' && v.trim() !== '');
      // With no usable target the entry is kept as a neutral connection so it is not lost on save.
      out.push({
        type: typeof rel.type === 'string' && rel.type.trim() ? rel.type.trim() : 'neutral',
        target: ref ? ref.trim() : '',
        ...(typeof rel.label === 'string' && rel.label.trim() ? { label: rel.label.trim() } : {}),
        ...(rel.direction === 'to' || rel.direction === 'mutual' ? { direction: rel.direction } : {}),
        ...(rel.ended === true ? { ended: true } : {})
      });
      continue;
    }
    if (typeof entry !== 'string' || !entry.trim()) continue;
    const match = entry.match(TYPED_RELATIONSHIP_PATTERN);
    if (match) {
      // Wiki-linked targets may carry an alias ([[Name|alias]]) — keep the name.
      const rawTarget = (match[4] ?? match[5] ?? '').split('|')[0].trim();
      if (rawTarget) {
        const label = (match[6] ?? '').trim();
        const direction = match[3] === '->' ? 'to' : match[3] === '<->' ? 'mutual' : undefined;
        out.push({
          type: match[2].trim(),
          target: rawTarget,
          ...(label ? { label } : {}),
          ...(direction ? { direction } : {}),
          ...(match[1] ? { ended: true } : {})
        });
        continue;
      }
    }
    out.push({ type: 'neutral', target: entry.replace(/^\[\[|\]\]$/g, '').split('|')[0].trim() });
  }
  return out;
}

/**
 * Serialize location entityRefs as readable strings: `entityType: [[Name]] — relationship`.
 * Same grammar as connections; entityId arrives already wiki-wrapped from
 * serializeFrontmatterEntityReferences.
 */
export function serializeEntityRefs(value: unknown[]): unknown[] {
  return value.map(entry => {
    if (typeof entry === 'string') return entry;
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const ref = entry as { entityType?: unknown; entityId?: unknown; entityName?: unknown; relationship?: unknown };
      const id = typeof ref.entityId === 'string' && ref.entityId.trim()
        ? ref.entityId.trim()
        : (typeof ref.entityName === 'string' ? ref.entityName.trim() : '');
      if (!id) return entry;
      const type = typeof ref.entityType === 'string' && ref.entityType.trim() ? ref.entityType.trim() : 'custom';
      const relationship = typeof ref.relationship === 'string' && ref.relationship.trim() ? ref.relationship.trim() : '';
      const target = id.startsWith('[[') ? id : `[[${id}]]`;
      return relationship ? `${type}: ${target} — ${relationship}` : `${type}: ${target}`;
    }
    return entry;
  });
}

const ENTITY_REF_TYPES = new Set(['character', 'event', 'item', 'culture', 'economy', 'magicsystem', 'group', 'scene', 'reference']);

/** Parse entityRef strings back to objects; legacy object entries pass through. */
export function parseEntityRefs(value: unknown[]): unknown[] {
  return value.map(entry => {
    if (typeof entry !== 'string' || !entry.trim()) return entry;
    const match = entry.match(ENTITY_REF_PATTERN);
    if (!match) return entry;
    const target = (match[2] ?? match[3] ?? '').split('|')[0].trim();
    if (!target) return entry;
    const rawType = match[1].trim().toLowerCase();
    const relationship = (match[4] ?? '').trim();
    return {
      entityType: ENTITY_REF_TYPES.has(rawType) ? rawType : 'custom',
      entityId: target,
      ...(relationship ? { relationship } : {})
    };
  });
}

/**
 * Serialize character locationHistory as readable strings:
 * `relationship: [[Location]]`, optionally with `(start – end)`, `(from start)`
 * or `(until end)` when a time range is present.
 */
export function serializeLocationHistory(value: unknown[]): unknown[] {
  return value.map(entry => {
    if (typeof entry === 'string') return entry;
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const item = entry as { locationId?: unknown; relationship?: unknown; timeRange?: { start?: unknown; end?: unknown } };
      const id = typeof item.locationId === 'string' ? item.locationId.trim() : '';
      if (!id) return entry;
      const relationship = typeof item.relationship === 'string' && item.relationship.trim() ? item.relationship.trim() : 'visited';
      const target = id.startsWith('[[') ? id : `[[${id}]]`;
      const start = typeof item.timeRange?.start === 'string' ? item.timeRange.start.trim() : '';
      const end = typeof item.timeRange?.end === 'string' ? item.timeRange.end.trim() : '';
      let range = '';
      if (start && end) range = ` (${start} – ${end})`;
      else if (start) range = ` (from ${start})`;
      else if (end) range = ` (until ${end})`;
      return `${relationship}: ${target}${range}`;
    }
    return entry;
  });
}

const LOCATION_HISTORY_PATTERN = /^\s*(.+?)\s*:\s*(?:\[\[([^\]]+)\]\]|([^(]+?))\s*(?:\((.*)\))?\s*$/;

/** Parse locationHistory strings back to objects; legacy object entries pass through. */
/**
 * Splits a location-history range such as "3018-01-01 – 3018-09-22" into its ends.
 * Only a spaced dash, an unspaced en or em dash, or "to" separates the ends: the
 * hyphens inside a date never do. An older reader split at the first hyphen and
 * wrote back "3018 – 01-01 – 3018-09-22"; that form is repaired here.
 */
function splitHistoryRange(raw: string): { start: string; end: string } | undefined {
  const parts = raw.split(/\s+(?:[–—-]|to)\s+/i).map(part => part.trim()).filter(Boolean);
  if (parts.length === 3 && /^-?\d+$/.test(parts[0]) && /^\d{1,2}(?:-\d{1,2})?$/.test(parts[1])) {
    return { start: `${parts[0]}-${parts[1]}`, end: parts[2] };
  }
  if (parts.length >= 2) return { start: parts[0], end: parts.slice(1).join(' – ') };
  const tight = raw.match(/^(.+?)[–—](.+)$/);
  return tight ? { start: tight[1].trim(), end: tight[2].trim() } : undefined;
}

export function parseLocationHistory(value: unknown[]): unknown[] {
  return value.map(entry => {
    if (typeof entry !== 'string' || !entry.trim()) return entry;
    const match = entry.match(LOCATION_HISTORY_PATTERN);
    if (!match) return entry;
    const target = (match[2] ?? match[3] ?? '').split('|')[0].trim();
    if (!target) return entry;
    const out: { locationId: string; relationship: string; timeRange?: { start?: string; end?: string } } = {
      locationId: target,
      relationship: match[1].trim()
    };
    const rawRange = (match[4] ?? '').trim();
    if (rawRange) {
      const fromMatch = rawRange.match(/^from\s+(.+)$/i);
      const untilMatch = rawRange.match(/^until\s+(.+)$/i);
      const span = splitHistoryRange(rawRange);
      if (fromMatch) out.timeRange = { start: fromMatch[1].trim() };
      else if (untilMatch) out.timeRange = { end: untilMatch[1].trim() };
      else if (span) out.timeRange = span;
    }
    return out;
  });
}

export function buildFrontmatter(
  entityType: EntityType,
  source: Record<string, unknown>,
  preserveKeys?: Set<string>,
  options?: {
    customFieldsMode?: 'flatten' | 'nested';
    originalFrontmatter?: Record<string, unknown>;
    omitOriginalKeys?: Iterable<string>;
    /** Keys whose string values may hold line breaks (YAML block scalars). Others drop them. */
    multilineKeys?: Iterable<string>;
  }
): Record<string, unknown> {
  const whitelist = FRONTMATTER_WHITELISTS[entityType];
  const output: Record<string, unknown> = { entityType };
  const mode = options?.customFieldsMode ?? 'flatten';
  const srcKeys = new Set(Object.keys(source || {}));
  const originalFrontmatter = options?.originalFrontmatter;
  const omitOriginalKeys = new Set(options?.omitOriginalKeys ?? []);
  const multilineKeys = new Set(options?.multilineKeys ?? []);
  
  // Track all keys that existed in original frontmatter - these must NEVER be deleted
  const originalKeys = originalFrontmatter ? new Set(Object.keys(originalFrontmatter)) : new Set<string>();

  // Handle customFields specially
  const cfRaw = source.customFields;
  let flattenedCustomFields = false;
  if (cfRaw && typeof cfRaw === 'object' && !Array.isArray(cfRaw)) {
    const cfObj = cfRaw as Record<string, unknown>;
    if (mode === 'flatten') {
      flattenedCustomFields = true;
      const unpromoted: Record<string, unknown> = {};
      for (const [cfKey, cfVal] of Object.entries(cfObj)) {
        // Skip if top-level already has this key (avoid collisions)
        if (cfKey === 'customFields') continue;
        if (srcKeys.has(cfKey)) { unpromoted[cfKey] = cfVal; continue; }
        const existedInOriginal = originalKeys.has(cfKey);
        
        // CRITICAL: If field existed in original, always preserve it regardless of value
        if (existedInOriginal) {
          output[cfKey] = cfVal;
          continue;
        }
        
        // For new fields, apply filtering logic
        if (cfVal === null || cfVal === undefined) continue;        // Skip new empty strings (they should not be preserved unless they existed in original)
        if (typeof cfVal === 'string' && cfVal === '') continue;        if (typeof cfVal === 'string' && cfVal.includes('\n')) { unpromoted[cfKey] = cfVal; continue; }
        if (Array.isArray(cfVal) && cfVal.length === 0) continue;
        if (typeof cfVal === 'object' && Object.keys(cfVal).length === 0) continue;
        // Promote to top-level
        output[cfKey] = cfVal;
      }
      // Preserve any unpromoted entries under the container to avoid data loss
      if (Object.keys(unpromoted).length > 0) {
        output['customFields'] = unpromoted;
      }
    } else {
      // nested map (not stringified)
      if (Object.keys(cfObj).length > 0) {
        output['customFields'] = cfObj;
      }
    }
  }

  for (const [key, value] of Object.entries(source || {})) {
    // Runtime-only flags (e.g. _skipSync) must never reach the note: a
    // persisted _skipSync is read back by parseFile and permanently disables
    // bidirectional sync for that entity.
    if (key.startsWith('_')) continue;
    const allowKey = whitelist.has(key) || (preserveKeys?.has(key) ?? false);
    if (!allowKey) continue;
    // In flatten mode, avoid writing the customFields container when we promoted its entries
    if (key === 'customFields' && mode === 'flatten') continue;
    
    const existedInOriginal = originalKeys.has(key);
    
    // CRITICAL: If field existed in original, always preserve it regardless of value
    if (existedInOriginal) {
      output[key] = value;
      continue;
    }
    
    // For new fields, apply filtering logic
    // Only filter out null/undefined if it didn't exist in original
    if (value === null || value === undefined) continue;

    if (typeof value === 'string') {
      // Skip new empty strings (do not preserve unless present in original frontmatter)
      if (!existedInOriginal && value === '') continue;
      // Exclude multi-line strings from frontmatter; they belong to sections
      // unless the key was declared multiline (a defined textarea field).
      if (value.includes('\n') && !multilineKeys.has(key)) continue;
      output[key] = value;
      continue;
    }

    if (Array.isArray(value)) {
      // Skip empty arrays for new fields
      if (value.length === 0) continue;
      output[key] = value;
      continue;
    }

    if (typeof value === 'object') {
      // Skip empty objects for new fields
      if (Object.keys(value).length === 0) continue;
      output[key] = value;
      continue;
    }

    output[key] = value;
  }

  // Preserve ALL fields from originalFrontmatter that weren't already processed
  // This ensures user-added fields are NEVER deleted, even if empty
  if (originalFrontmatter) {
    for (const [key, value] of Object.entries(originalFrontmatter)) {
      // Skip Obsidian internal fields and runtime-only flags
      if (key === 'position') continue;
      if (key.startsWith('_')) continue; // e.g. _skipSync - never persist runtime flags
      if (omitOriginalKeys.has(key)) continue;
      // When customFields was flattened, its entries live at top level (or in
      // the freshly written container for unpromoted ones) — re-adding the
      // original container would duplicate every field as JSON in Properties.
      if (key === 'customFields' && flattenedCustomFields) continue;
      // If already in output, skip (new value takes precedence)
      if (key in output) continue;
      // CRITICAL: Preserve the original value, even if null/undefined/empty
      output[key] = value;
    }
  }

  // Preserve field order: rebuild with original keys first, then new keys
  // Wrap linked entity arrays in [[...]] so Obsidian recognises them as wiki links
  // (graph view, Properties panel). Plain names are restored when reading back.
  for (const field of WIKI_LINK_ARRAY_FIELDS) {
    if (Array.isArray(output[field])) {
      const linkValues = output[field] as unknown[];
      output[field] = linkValues.map(v =>
        typeof v === 'string' && v.trim() !== '' && !v.startsWith('[[')
          ? `[[${v}]]`
          : v
      );
    }
  }
  for (const field of WIKI_LINK_SCALAR_FIELDS) {
    const value = output[field];
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed !== '' && !trimmed.startsWith('[[')) {
        output[field] = `[[${trimmed}]]`;
      }
    }
  }

  // Typed relationships become readable strings — the Properties panel shows
  // arrays of objects as raw JSON, strings render as a normal list.
  if (Array.isArray(output['connections'])) {
    output['connections'] = serializeTypedRelationships(output['connections'] as unknown[]);
  }
  if (Array.isArray(output['entityRefs'])) {
    output['entityRefs'] = serializeEntityRefs(output['entityRefs'] as unknown[]);
  }
  if (Array.isArray(output['locationHistory'])) {
    output['locationHistory'] = serializeLocationHistory(output['locationHistory'] as unknown[]);
  }

  if (originalFrontmatter) {
    const orderedOutput: Record<string, unknown> = {};
    // First, add all original keys in their original order
    for (const key of Object.keys(originalFrontmatter)) {
      if (key === 'position') continue; // Skip Obsidian internal field
      if (omitOriginalKeys.has(key)) continue;
      if (key in output) {
        orderedOutput[key] = output[key];
      }
    }
    // Then add any new keys
    for (const [key, value] of Object.entries(output)) {
      if (!(key in orderedOutput)) {
        orderedOutput[key] = value;
      }
    }
    return orderedOutput;
  }

  return output;
}

/**
 * Parse all markdown sections from a file body.
 * Returns a map of sectionName -> content (trimmed, without the heading line).
 * 
 * This function works with or without YAML frontmatter - it only looks for `##` section
 * headings in the content. Callers do NOT need to inject empty frontmatter markers.
 * 
 * Robust against spacing and older formats; properly handles empty sections to prevent
 * field bleeding between sections.
 */
export function parseSectionsFromMarkdown(content: string): Record<string, string> {
  const sections: Record<string, string> = {};
  if (!content) return sections;

  // Use the fallback splitter approach as primary method for better handling of empty sections
  if (content.includes('##')) {
    const lines = content.split('\n');
    let currentSection = '';
    let buffer: string[] = [];
    
    for (const line of lines) {
      if (line.startsWith('##')) {
        // Save previous section if it exists
        if (currentSection) {
          const text = buffer.join('\n').trim();
          // Always store the section, even if empty - this prevents field bleeding
          sections[currentSection] = text;
        }
        // Start new section
        currentSection = line.replace(/^##\s*/, '').trim();
        buffer = [];
      } else if (currentSection) {
        buffer.push(line);
      }
    }
    
    // Save the last section
    if (currentSection) {
      const text = buffer.join('\n').trim();
      // Always store the section, even if empty - this prevents field bleeding
      sections[currentSection] = text;
    }
  }

  if (Object.keys(sections).length > 0) return sections;

  return sections;
}

/**
 * Convert a string to a safe filename by removing illegal characters.
 * Removes characters that are not allowed in Windows/Linux filenames.
 * 
 * @param filename The filename to sanitize
 * @returns A safe filename with illegal characters removed
 */
export function toSafeFileName(filename: string): string {
  // Remove illegal characters: < > : " / \ | ? *
  return filename.replace(/[<>:"/\\|?*]/g, '');
}

/**
 * Parse frontmatter directly from file content.
 * This is a fallback when Obsidian's metadata cache is stale or doesn't capture empty values.
 * 
 * @param content The full file content including frontmatter
 * @returns Parsed frontmatter object or undefined if no frontmatter found
 */
export function parseFrontmatterFromContent(content: string): Record<string, unknown> | undefined {
  content = content.replace(/^\uFEFF/, '');
  if (!content || !content.startsWith('---')) return undefined;

  const frontmatterEndIndex = content.indexOf('\n---', 3);
  if (frontmatterEndIndex === -1) return undefined;

  const frontmatterContent = content.substring(3, frontmatterEndIndex).trim();
  if (!frontmatterContent) return {};

  try {
    const parsed = parseYaml(frontmatterContent) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    
    return undefined;
  }
}
