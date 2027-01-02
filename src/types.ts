/**
 * TypeScript type definitions for Storyteller Suite plugin
 * These interfaces define the data structures used throughout the plugin
 */
import type { App } from 'obsidian';
import type { PlacementGrid } from './leaflet/grid/GridModel';

/**
 * Relationship kinds for the network graph (R-Map style).
 *
 * Reading rule: a relationship is stored on the note of the owner and reads
 * "<owner> <kind> <target>". `loves -> [[Arwen]]` on Aragorn's note means
 * "Aragorn loves Arwen"; `parent: [[Mira]]` on Tom's note means "Tom is Mira's
 * parent", which renders the implied `child` edge from Mira back to Tom.
 * See RelationshipKinds.ts for categories and defaults.
 *
 * Old values (ally, enemy, family, rival, romantic, mentor, acquaintance,
 * neutral, custom) remain valid and unchanged.
 */
export type RelationshipType =
    // Family
    | 'family'
    | 'parent'
    | 'child'
    | 'sibling'
    | 'spouse'
    // Feelings
    | 'romantic'
    | 'loves'
    | 'desires'
    | 'wants'
    | 'hates'
    | 'fears'
    // Obligation
    | 'ally'
    | 'mentor'
    | 'owes'
    | 'employs'
    | 'serves'
    | 'loyal-to'
    // Conflict
    | 'enemy'
    | 'rival'
    | 'betrayed'
    // Other
    | 'acquaintance'
    | 'secret'
    | 'neutral'
    | 'custom';

/**
 * How a relationship is drawn.
 * - 'to': one-way, an arrow from the owner to the target ("loves")
 * - 'mutual': a plain line, both sides hold it ("sibling", "rival")
 */
export type RelationshipDirection = 'to' | 'mutual';

/**
 * Typed relationship for network graph connections
 * Supports both simple string references and detailed typed relationships
 */
export interface TypedRelationship {
    /** Target entity name or ID */
    target: string;
    /** Kind of relationship (drives colour and grouping) */
    type: RelationshipType;
    /** Optional descriptive label */
    label?: string;
    /**
     * Arrow ('to') or plain line ('mutual'). Omitted means inferred from the
     * kind: symmetric kinds are mutual, the rest are one-way.
     */
    direction?: RelationshipDirection;
    /** True when the relationship has been severed. Kept on the map as history. */
    ended?: boolean;
}

/**
 * Filters for network graph visualization
 */
export interface GraphFilters {
    /** Filter by specific group IDs */
    groups?: string[];
    /** Filter events after this date */
    timelineStart?: string;
    /** Filter events before this date */
    timelineEnd?: string;
    /** Filter by entity types to show */
    entityTypes?: GraphEntityType[];
}

/** Entity kinds that can appear as nodes in the network graph */
export type GraphEntityType = 'character' | 'location' | 'event' | 'item' | 'culture' | 'economy' | 'magicsystem' | 'group';

/**
 * Node in the network graph
 */
export interface GraphNode {
    /** Unique identifier */
    id: string;
    /** Display label */
    label: string;
    /** Entity type for styling */
    type: GraphEntityType;
    /** Full entity data */
    data: Character | Location | Event | PlotItem | Culture | Economy | MagicSystem | Group;
    /** Optional image URL for node background */
    imageUrl?: string;
}

/**
 * Edge in the network graph
 */
export interface GraphEdge {
    /** Source node ID */
    source: string;
    /** Target node ID */
    target: string;
    /** Relationship type for color-coding */
    relationshipType: RelationshipType;
    /** Optional label */
    label?: string;
    /** Arrow or plain line. Undefined for legacy and structural edges. */
    direction?: RelationshipDirection;
    /** Severed relationship: drawn dashed, kept as history */
    ended?: boolean;
    /** Inverse edge implied by a stored relationship (e.g. child implied by parent) */
    implied?: boolean;
}

/**
 * PlotItem entity representing an important object or artifact in the story.
 * These are stored as markdown files with frontmatter in the item folder.
 */
export type CampaignItemEffectType =
    | 'setFlag'
    | 'clearFlag'
    | 'addItem'
    | 'removeItem'
    | 'navigateScene'
    | 'changeHp'
    | 'applyCondition'
    | 'revealCompendium'
    | 'changeGroupStanding';

export type CampaignEffectTarget =
    | 'activeActor'
    | 'itemOwner'
    | 'allParty'
    | 'specificCharacter';

export interface CampaignItemEffect {
    id?: string;
    type: CampaignItemEffectType;
    flag?: string;
    itemId?: string;
    itemName?: string;
    sceneId?: string;
    sceneName?: string;
    target?: CampaignEffectTarget;
    characterId?: string;
    characterName?: string;
    amount?: number;
    hpMode?: 'heal' | 'damage' | 'set';
    condition?: string;
    conditionMode?: 'add' | 'remove';
    compendiumEntryId?: string;
    compendiumEntryName?: string;
    groupId?: string;
    groupName?: string;
    standingMode?: 'adjust' | 'set';
    standingAmount?: number;
}

export interface PlotItem {
    /** Optional unique identifier for the item */
    id?: string;
    
    /** File system path to the item's markdown file */
    filePath?: string;

    /** Display name of the item (e.g., "The Dragon's Tooth Dagger") */
    name: string;

    /** Path to a representative image of the item within the vault */
    profileImagePath?: string;

    /** A simple boolean to flag this as plot-critical. This is the "bookmark" */
    isPlotCritical: boolean;

    /** Visual description of the item (stored in markdown body) */
    description?: string;

    /** The origin, past events, and lore associated with the item (stored in markdown body) */
    history?: string;

    /**
     * Links to the Characters who currently possess the item. An item that
     * exists in more than one copy can be held by several owners at once.
     */
    owners?: string[];

    /**
     * Legacy single owner. Superseded by `owners`, which a note's `currentOwner`
     * is hoisted into on read. Still declared so old notes type-check while they
     * wait to be rewritten; nothing should write it.
     * @deprecated use `owners`
     */
    currentOwner?: string;

    /** Links to Characters who previously owned the item */
    pastOwners?: string[];

    /** Link to the Character who made the item */
    creator?: string;

    /** How many of this item exist. Left unset for one-of-a-kind items. */
    quantity?: number;

    /** Where copies of the item can be found or obtained (stored in markdown body) */
    whereToFind?: string;

    /** Link to the Location where the item currently is */
    currentLocation?: string;

    /** Links to Events where this item played a significant role */
    associatedEvents?: string[];

    /** User-defined custom fields for additional item data */
    customFields?: Record<string, string>;
    
    /** Array of group ids this item belongs to */
    groups?: string[];
    
    /** Links to Magic Systems associated with this item */
    magicSystems?: string[];

    /** Characters jointly associated with this item (co-owners, guardians, wielders) */
    linkedCharacters?: string[];

    /** Names of economies where this item is traded or significant */
    linkedEconomies?: string[];

    /** Names of cultures for whom this item holds special significance */
    linkedCultures?: string[];

    /** Monetary or trade value (e.g. "500gp", "priceless") */
    economicValue?: string;

    /** Cultural significance and meaning (stored in markdown body) */
    culturalSignificance?: string;

    /** Magical properties and effects (stored in markdown body) */
    magicProperties?: string;

    /** Chapter names this item appears in (reverse link from Chapter.linkedItems) */
    linkedChapters?: string[];

    /** Scene names this item appears in (reverse link from Scene.linkedItems) */
    linkedScenes?: string[];

    /** Compendium entries that are materials/sources for this item (reverse link from CompendiumEntry.linkedItems) */
    compendiumSources?: string[];

    /** Typed connections to other entities for network graph */
    connections?: TypedRelationship[];

    // ── Campaign use ───────────────────────────────────────────────────────────
    /** D&D item category used during campaign play */
    itemType?: 'weapon' | 'armor' | 'consumable' | 'tool' | 'key' | 'treasure' | 'other';
    /** D&D rarity tier */
    itemRarity?: 'common' | 'uncommon' | 'rare' | 'very rare' | 'legendary' | 'artifact';
    /** If true, the item is removed from party inventory when used */
    consumedOnUse?: boolean;
    /** DM description of what happens when this item is used during a session */
    campaignEffect?: string;
    /** Session flag set when this item is used */
    grantsFlag?: string;
    /** Scene name to navigate to when this item is used (e.g. a key that opens a door) */
    navigatesToScene?: string;
    /** Location name where this item can be used; empty = usable anywhere */
    useRequiresLocation?: string;
    /** Session flag that must be active for this item to be usable */
    useRequiresFlag?: string;
    /** Advanced campaign effects applied after the legacy one-shot fields above */
    campaignItemEffects?: CampaignItemEffect[];
}

/**
 * Reference entity representing miscellaneous references for a story
 * Examples: language notes, prophecy lists, random inspiration, etc.
 * Stored as markdown files with frontmatter in the reference folder
 */
export interface Reference {
    /** Optional unique identifier for the reference */
    id?: string;

    /** File system path to the reference markdown file */
    filePath?: string;

    /** Display name of the reference (required) */
    name: string;

    /** Category of the reference (e.g., Language, Prophecy, Inspiration, Misc) */
    category?: string;

    /** Optional tags for filtering/search */
    tags?: string[];

    /** Optional representative image path within the vault */
    profileImagePath?: string;

    /** Main free-form content (stored in markdown body under `## Content`) */
    content?: string;
}

/**
 * Chapter entity representing an ordered unit in a story
 * Stores links to existing entities (characters/locations/events/items/groups)
 */
export interface Chapter {
    /** Optional unique identifier */
    id?: string;

    /** File system path to the chapter markdown file */
    filePath?: string;

    /** Optional imported draft/version label for custom metadata strategies */
    draftVersion?: string;

    /** Display title of the chapter (required) */
    name: string;

    /** Chapter number for ordering */
    number?: number;

    /** Optional tags for filtering/search */
    tags?: string[];

    /** Optional representative image path within the vault */
    profileImagePath?: string;

    /** Short synopsis (stored under `## Summary`) */
    summary?: string;

    /** Linked entities by name (or id for groups) */
    linkedCharacters?: string[];
    linkedLocations?: string[];
    linkedEvents?: string[];
    linkedItems?: string[];
    /** Groups are internal to settings, we link by id for stability */
    linkedGroups?: string[];
    /** Scene names contained in this chapter — auto-maintained by saveScene/deleteScene */
    linkedScenes?: string[];
    /** Parent book ID (undefined when not assigned to a book) */
    bookId?: string;
    /** Display mirror of parent book name */
    bookName?: string;
}

/**
 * Book entity representing a full novel/volume in a series.
 * Acts as a container for chapters, which in turn contain scenes.
 */
export interface Book {
    id?: string;
    filePath?: string;
    name: string;
    /** Series this book belongs to */
    series?: string;
    /** Position in the series */
    bookNumber?: number;
    genre?: string;
    status?: 'Planning' | 'Writing' | 'Revising' | 'Complete';
    coverImagePath?: string;
    /** Overview (stored under ## Description) */
    description?: string;
    /** Short synopsis (stored under ## Synopsis) */
    synopsis?: string;
    /** Chapter names — auto-maintained by saveChapter/deleteChapter */
    linkedChapters?: string[];
    groups?: string[];
    customFields?: Record<string, string>;
    connections?: TypedRelationship[];
}

/**
 * Scene entity representing a granular narrative unit.
 * Can be standalone or attached to a Chapter.
 */
export interface Scene {
    id?: string;
    filePath?: string;
    /** Optional imported draft/version label for custom metadata strategies */
    draftVersion?: string;
    name: string;
    /** Optional link to a Chapter by id (undefined when unassigned) */
    chapterId?: string;
    /** Optional mirror for display/update convenience */
    chapterName?: string;
    /** Workflow status */
    status?: string; // Draft | Outline | WIP | Revised | Final | ...
    /** Ordering within a chapter */
    priority?: number;
    tags?: string[];
    profileImagePath?: string;
    /** Icon value for timelines: a Lucide name, ink:/pack/emoji/vault/URL/data value. Stored in the frontmatter key set by Settings > Timeline icons (default `icon`). */
    icon?: string;
    /** Optional tint for the icon, as a hex or rgb()/hsl() colour. Stored in the colour key (default `iconColor`). */
    iconColor?: string;
    /** Main prose */
    content?: string;
    /** Optional beat list */
    beats?: string[];
    /** Linked entities by name (groups by id) */
    linkedCharacters?: string[];
    linkedLocations?: string[];
    linkedEvents?: string[];
    linkedItems?: string[];
    linkedGroups?: string[];
    
    /** Optional date to show this scene on the timeline (same format as events) */
    date?: string;

    /** Optional campaign board map override for this scene. */
    campaignBoardMapId?: string;
    /** In-world time a campaign spends here before moving on, unless the choice says otherwise. */
    playDuration?: string;

    // Manuscript/Compile fields (Longform-inspired)
    /** Cached word count of scene content */
    wordCount?: number;
    /** Target word count for this scene */
    targetWordCount?: number;
    /** Whether to include in manuscript compilation */
    includeInCompile?: boolean;
    /** Scene synopsis for outline view */
    synopsis?: string;
    /** Point of view character for this scene */
    povCharacter?: string;
    /** Emotional tone of the scene */
    emotion?: 'tense' | 'joyful' | 'sorrowful' | 'mysterious' | 'hopeful' | 'fearful' | 'angry' | 'romantic' | 'melancholic' | 'neutral';
    /** Narrative intensity from -10 (calm) to +10 (climactic) */
    intensity?: number;
    /** Scene names this scene sets up (foreshadowing) */
    setupScenes?: string[];
    /** Scene names that pay off this scene */
    payoffScenes?: string[];
}


/**
 * Character entity representing a person, creature, or significant figure in the story
 * Characters are stored as markdown files with frontmatter in the character folder
 */
export interface Character {
    /** Optional unique identifier for the character */
    id?: string;
    
    /** File system path to the character's markdown file */
    filePath?: string;
    
    /** Display name of the character (required) */
    name: string;
    
    /** Path to the character's profile image within the vault */
    profileImagePath?: string;
    
    /** Main description of the character (stored in markdown body) */
    description?: string;
    
    /** Array of character traits, personality attributes, or abilities */
    traits?: string[];
    
    /** Character's background story (stored in markdown body) */
    backstory?: string;
    
    /** Names/links of related characters (relationships, family, etc.) - supports both string[] and TypedRelationship[] for backward compatibility */
    relationships?: (string | TypedRelationship)[];
    
    /** Names/links of locations associated with this character */
    locations?: string[];
    
    /** ID of the character's current location */
    currentLocationId?: string;
    
    /** History of locations the character has been to, with relationships and time ranges */
    locationHistory?: Array<{
        locationId: string;
        relationship: string;
        timeRange?: {
            start?: string;
            end?: string;
        };
    }>;
    
    /** Names/links of events this character was involved in */
    events?: string[];

    /**
     * Events this character says happened, mirrored by Event.claimedBy.
     *
     * Distinct from `events`, which is who was there. A character can claim an
     * event they were nowhere near, and that gap is the whole point: it is what
     * lets a timeline hold a lie.
     */
    claims?: string[];

    /** Events this character says did not happen, mirrored by Event.disputedBy */
    disputes?: string[];
    
    /** User-defined custom fields for additional character data */
    customFields?: Record<string, string>;
    
    /** Current status of the character (e.g., "Alive", "Deceased", "Missing") */
    status?: string;
    
    /** Character's allegiance, group, or faction (e.g., "Guild Name", "Kingdom") */
    affiliation?: string;
    
    /** Array of group ids this character belongs to */
    groups?: string[];

    /** Names of items currently owned by this character */
    ownedItems?: string[];

    /** Names of items this character made (reverse link from PlotItem.creator) */
    createdItems?: string[];

    /** IDs of cultures this character belongs to */
    cultures?: string[];

    /** IDs of magic systems this character uses or is associated with */
    magicSystems?: string[];

    /** Names of economies this character participates in */
    linkedEconomies?: string[];

    /** Chapter names this character appears in (reverse link from Chapter.linkedCharacters) */
    linkedChapters?: string[];

    /** Scene names this character appears in (reverse link from Scene.linkedCharacters) */
    linkedScenes?: string[];

    /** Items linked to this character beyond primary ownership (co-owned, guarded, sought) */
    linkedItems?: string[];

    /** Compendium entries this character knows, studies, hunts, or uses */
    compendiumEntries?: string[];

    /** Character's gender identity */
    gender?: string;

    /** Character's species, race, or ancestry */
    race?: string;

    /** Character's age (string to support values like "ancient" or "unknown") */
    age?: string;

    /** Character's occupation or role */
    occupation?: string;

    /** Character's birth date */
    birthDate?: string;

    /** Legacy alias for birthDate */
    birthday?: string;

    /** Character's height or build */
    height?: string;

    /** Character's notable quirks, habits, or mannerisms */
    quirks?: string;

    /** Current wealth/balance as a formatted string (e.g. "50gp 25sp") */
    balance?: string;

    /** Runtime only: true when `balance` was derived from ledger blocks and not typed by the user (see isLedgerDerivedBalance) */
    balanceAuto?: boolean;

    /** Ledger entries parsed from ```ledger fenced blocks in the markdown body (not stored in frontmatter) */
    ledger?: import('./utils/LedgerParser').LedgerEntry[];

    /** Typed connections to other entities for network graph */
    connections?: TypedRelationship[];

    // ── D&D / RPG stats ────────────────────────────────────────────────
    dndClass?: string;
    dndSubclass?: string;
    dndRace?: string;
    dndLevel?: number;
    dndStr?: number; dndDex?: number; dndCon?: number;
    dndInt?: number; dndWis?: number; dndCha?: number;
    dndMaxHp?: number; dndCurrentHp?: number; dndTempHp?: number;
    dndAc?: number; dndSpeed?: number; dndProficiencyBonus?: number;
    dndHitDice?: string;
    dndConditions?: string[];
    dndSkillProficiencies?: string[];
    dndSavingThrowProficiencies?: string[];
}

/**
 * Effects shared by scene choices and encounter table rows, applied when the
 * choice is taken or the row is rolled.
 */
export interface SceneOutcomeFields {
    grantsItem?: string;           // item name added to party inventory
    removesItem?: string;          // item name removed from party inventory (consumed)
    grantsCharacter?: string;      // character name added to party
    removesCharacter?: string;     // character name removed from party
    setsFlag?: string;             // session flag to set
    changesGroupStanding?: string;     // group/faction name to modify
    changesGroupStandingId?: string;   // stable group id
    groupStandingDelta?: number;       // amount to add/subtract from standing
    revealsCompendiumEntry?: string;   // compendium entry to reveal
    revealsCompendiumEntryId?: string; // stable compendium id
    triggersEvent?: string;        // story Event entity name to link in the session log
    triggersEventId?: string;      // stable Event id
    clearsFlag?: string;           // session flag to remove
    /** In-world time this takes when the campaign's time moves, e.g. "2 hours", "3 days". */
    advances?: string;
    /** Partylog tags applied to the session, e.g. "[Clock:Alarm +1] [PC:Boromir|HP-5]" */
    tags?: string;
}

/**
 * A single branch/choice in a scene's interactive flowchart.
 * Stored in the ## Choices section as a ```branch code block — NOT in frontmatter.
 */
export interface SceneBranch extends SceneOutcomeFields {
    id: string;
    label: string;
    target?: string;               // target scene name
    targetSceneId?: string;        // stable scene id (preferred over target when available)
    fail?: string;                 // fail-target scene name (when dice check fails)
    failSceneId?: string;          // stable fail scene id
    failMode?: 'loop' | 'scene' | 'continue';

    // ── Dice check ────────────────────────────────────────────────────────────
    dice?: 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20' | 'd100';
    stat?: 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
    threshold?: number;

    // ── Conditions (gates) ────────────────────────────────────────────────────
    requiresItem?: string;         // party must carry this item name
    requiresCharacter?: string;    // named character must be in the party
    requiresCharacterId?: string;  // stable character id
    requiresFlag?: string;         // session flag must be set
    requiresNoFlag?: string;       // session flag must NOT be set
    requiresStatMin?: number;      // passive stat threshold (no dice roll) — use with stat
    requiresGroupStanding?: string;    // named group/faction whose standing is checked
    requiresGroupStandingId?: string;  // stable group id
    requiresGroupStandingMin?: number; // minimum standing required
    requiresCompendiumEntry?: string;  // revealed compendium entry name required
    requiresCompendiumEntryId?: string;// stable compendium entry id

    // ── Encounters ────────────────────────────────────────────────────────────
    rollsEncounter?: boolean;      // roll this scene's encounter table when taken; a row with a target scene overrides `target`
    hidden?: boolean;              // DM-hidden branch; not shown to players until revealed
}

/** A single row in an encounter table. */
export interface EncounterTableRow extends SceneOutcomeFields {
    /** Short key for the row's `encounter:<id>` flag. Defaults to a slug of the label. */
    id?: string;
    min: number;
    max: number;
    label: string;
    target: string;            // target scene name or 'continue'
}

/**
 * Random encounter table stored in a scene's ## Encounter Table section
 * as an ```encounter code block — NOT in frontmatter.
 */
export interface EncounterTable {
    dice: 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20' | 'd100';
    trigger: 'on-enter' | 'manual';
    rows: EncounterTableRow[];
}

/** HP/condition state for one party member, stored in session frontmatter. */
export interface PartyMemberState {
    characterId: string;
    characterName: string;
    currentHp: number;
    maxHp: number;
    tempHp?: number;
    conditions?: string[];
}

export type CampaignGroupRelationshipType = 'allied' | 'friendly' | 'neutral' | 'rival' | 'hostile' | 'at-war';

export interface CampaignGroupStanding {
    groupId?: string;
    groupName?: string;
    value: number;
    /** Relative power of the faction in the fiction (Partylog `tier:`). */
    tier?: number;
    /** Free-text standing with the party (Partylog `standing:`), e.g. "neutral", "suspicious". */
    standing?: string;
    /** Free-text status notes (Partylog `+owes us a debt`). */
    statusNotes?: string[];
    /**
     * Legacy/structured relationship from the group editor. Kept so existing data keeps
     * working; `standing` is the free-text form. See `standingForRelationshipType` in
     * src/utils/CampaignModel.ts for the mapping between the two.
     */
    relationshipType?: CampaignGroupRelationshipType;
}

/** Progress tracker kinds: clocks and tracks fill up, timers count down to zero. */
export type CampaignTrackerKind = 'clock' | 'track' | 'timer';

/**
 * A segmented progress tracker inside one campaign session.
 * - clock / track: `current` fills from 0 up to `segments`.
 * - timer: `current` is the remaining count; `segments` is the start value.
 * `kind` is optional so notes written before trackers had kinds keep loading as clocks.
 */
export interface CampaignClock {
    id: string;
    name: string;
    current: number;
    segments: number;
    kind?: CampaignTrackerKind;
    /** Shown on the player screen. Clocks start DM only. */
    shown?: boolean;
}

/** Thread-like records: plot threads, party goals and quests. */
export type CampaignThreadKind = 'thread' | 'goal' | 'quest';

/** Legacy thread status, still written so older plugin builds read the same notes. */
export type CampaignThreadStatus = 'active' | 'resolved' | 'abandoned';

/** A campaign objective, mystery, quest, or other thread tracked during play. */
export interface CampaignThread {
    id: string;
    name: string;
    /** Legacy status. Read on load and migrated to `state` when `state` is missing. */
    status?: CampaignThreadStatus;
    /** Record kind (Partylog `[Thread:]`, `[Goal:]`, `[Quest:]`). Defaults to 'thread'. */
    kind?: CampaignThreadKind;
    /** Free-text state, e.g. "Open", "Active", "Main". Takes precedence over `status`. */
    state?: string;
}

/** One line of the shared party stash (Partylog `[Loot:]`). */
export interface CampaignLootItem {
    name: string;
    /** Quantity; absent means 1. */
    qty?: number;
    /** Character name the item was assigned to; absent means unassigned in the stash. */
    assignedTo?: string;
}

/** A character advancement recorded for the session (Partylog `[Advance:]`). */
export interface CampaignAdvancement {
    character: string;
    summary: string;
    sessionNumber?: number;
    at?: string;
}

/** Off-camera time between sessions (Partylog §5.5 Interlude). */
export interface CampaignInterlude {
    title: string;
    summary?: string;
    changes?: string[];
}

/**
 * A campaign session — stored as a markdown file in the Sessions/ folder.
 * Frontmatter holds all structured data; ## Session Log section holds the narrative log.
 */
export interface CampaignSession {
    id?: string;
    filePath?: string;
    name: string;
    storyId: string;
    currentSceneId?: string;
    currentSceneName?: string;
    activeMapId?: string;
    partyCharacterIds?: string[];
    partyCharacterNames?: string[];
    partyState?: PartyMemberState[];
    /**
     * Named items currently in the party's shared inventory. This is the flat list used by
     * item requirements and effects. `loot` is the Partylog stash with quantities and
     * assignments; the two are not synchronised automatically.
     */
    partyItems?: string[];
    /** Boolean flags set during play (e.g. "bribed-barkeep", "found-the-sword"). */
    flags?: string[];
    /** Compendium entries explicitly revealed during play, even if their passive triggers are inactive. */
    revealedCompendiumEntryIds?: string[];
    revealedCompendiumEntryNames?: string[];
    /** Session-local record of board pickups so map items do not respawn after being taken. */
    collectedBoardItemKeys?: string[];
    /** Board places the players have seen (location pin keys). The rest of the player board is fog. */
    revealedLocations?: string[];
    /** Where the DM moved the party token without changing scene (a location pin key). Cleared on entering a scene. */
    partyLocation?: string;
    /** The fight in progress, if any (see campaign/Combat.ts). */
    combat?: import('./campaign/Combat').CombatState;
    /** Session-local faction standing changes. */
    groupStandings?: CampaignGroupStanding[];
    /** Segmented countdowns and progress trackers used during play. */
    clocks?: CampaignClock[];
    /** Open and completed narrative or campaign objectives, goals and quests. */
    threads?: CampaignThread[];
    /** Group-level resources and states, e.g. { Gold: 150, Rations: 10, Wagon: 'intact' }. */
    partyResources?: Record<string, number | string>;
    /** Unclaimed or assigned loot in the party stash. */
    loot?: CampaignLootItem[];
    /** Characters who advanced during this session. */
    advancements?: CampaignAdvancement[];
    /**
     * Timeline fork this campaign records into. Unset means play is not
     * recorded on the timeline. Sessions of one campaign share the fork.
     */
    campaignForkId?: string;
    campaignForkName?: string;
    /**
     * Or the track on the main timeline it records into, and the tag that puts
     * an event on that track. Set instead of the fork, never with it.
     */
    campaignTrackId?: string;
    campaignTag?: string;
    /** The party's current in-world date, written in the story's calendar. */
    inWorldDate?: string;
    /** When true, choices, encounters and scenes move the in-world date forward. */
    timeMoves?: boolean;
    /** The timeline event recording the scene the party is in, and when they entered it. */
    sceneEventId?: string;
    sceneEventStart?: string;
    /** Session header metadata (Partylog §5.2). */
    sessionNumber?: number;
    date?: string;
    duration?: string;
    /** "Player (PC)" pairs or player names. */
    players?: string[];
    scribe?: string;
    absent?: string[];
    recap?: string;
    goals?: string;
    mood?: string;
    /** Hook for the next session (Partylog §5.4 `(hook: ...)`). */
    hook?: string;
    /** Debrief notes (Partylog §5.4 `(note: ...)`). */
    endNotes?: string;
    /** Off-camera interludes recorded since the previous session (Partylog §5.5). */
    interludes?: CampaignInterlude[];
    status?: 'active' | 'paused' | 'completed';
    created?: string;
    modified?: string;
}

/**
 * Map binding representing a location's appearance on a specific map
 * Allows locations to appear on multiple maps with different coordinates and zoom ranges
 */
export interface MapBinding {
    /** ID of the map this location appears on */
    mapId: string;
    
    /** Human-readable name of the map (for display in Properties) */
    mapName?: string;
    
    /** Coordinates stored in Leaflet order: [lat, lng] for real maps and effectively [y, x] for image maps. */
    coordinates: [number, number];
    
    /** Optional marker type identifier */
    markerType?: string;
    
    /** Optional custom marker icon */
    markerIcon?: string;
    
    /** Optional zoom range [minZoom, maxZoom] - marker only visible between these zoom levels */
    zoomRange?: [number, number];
}

/**
 * Entity reference representing an entity (character, event, item, etc.) at a location
 */
export interface EntityRef {
    /** ID of the entity */
    entityId: string;

    /** Human-readable name of the entity (for display in Properties) */
    entityName?: string;

    /** Type of entity */
    entityType: 'character' | 'event' | 'item' | 'culture' | 'economy' | 'magicsystem' | 'group' | 'scene' | 'reference' | 'custom';

    /** Relationship description (e.g., "lives here", "works here", "visited") */
    relationship?: string;

    /** Optional time range when entity was/is at this location */
    timeRange?: {
        start?: string;
        end?: string;
    };
}

/**
 * Location entity representing a place, area, or geographical feature in the story
 * Locations are stored as markdown files with frontmatter in the location folder
 */
export interface Location {
    /** Optional unique identifier for the location */
    id?: string;
    
    /** Display name of the location (required) */
    name: string;
    
    /** Main description of the location (stored in markdown body) */
    description?: string;
    
    /** Historical information about the location (stored in markdown body) */
    history?: string;
    
    /** User-defined custom fields for additional location data */
    customFields?: Record<string, string>;
    
    /** File system path to the location's markdown file */
    filePath?: string;
    
    /** Type or category of location (e.g., "City", "Forest", "Tavern") */
    locationType?: string;
    
    /** Hierarchical location type for multi-level organization */
    type?: 'world' | 'continent' | 'region' | 'city' | 'district' | 'building' | 'room' | 'custom';
    
    /** Parent region, area, or broader geographical context */
    region?: string;
    
    /** Current state of the location (e.g., "Populated", "Abandoned", "Under Siege") */
    status?: string;
    
    /** Path to a representative image of the location within the vault */
    profileImagePath?: string;

    /** Paths/links to images associated with this location */
    images?: string[];

    /** Name or identifier of the parent location that contains this location */
    parentLocation?: string;
    
    /** ID of the parent location in the hierarchy (ID-based reference) */
    parentLocationId?: string;
    
    /** Array of child location IDs (locations contained within this location) */
    childLocationIds?: string[];
    
    /** Map bindings - locations can appear on multiple maps with different coordinates */
    mapBindings?: MapBinding[];

    /** ID of the map that represents this location (bidirectional link with StoryMap.correspondingLocationId) */
    correspondingMapId?: string;

    /** Entities currently at this location (characters, events, items, etc.) */
    entityRefs?: EntityRef[];
    
    /** Array of group ids this location belongs to */
    groups?: string[];
    
    /** Cultures present or predominant in this location */
    cultures?: string[];

    /** Names of economies active in this location */
    linkedEconomies?: string[];

    /** Chapter names this location appears in (reverse link from Chapter.linkedLocations) */
    linkedChapters?: string[];

    /** Economic wealth/treasury of this location (e.g. "5000gp") */
    balance?: string;
    /** Runtime only: balance derived from ledger blocks, not typed by the user (see isLedgerDerivedBalance) */
    balanceAuto?: boolean;

    /** Ledger entries parsed from ```ledger fenced blocks in the markdown body (not stored in frontmatter) */
    ledger?: import('./utils/LedgerParser').LedgerEntry[];

    /** Typed connections to other entities for network graph */
    connections?: TypedRelationship[];

    /** Primary map ID where this location is featured */
    mapId?: string;
    
    /** Additional maps where this location appears */
    relatedMapIds?: string[];
    
    /** Marker IDs representing this location on various maps */
    markerIds?: string[];

    // ── Campaign fields ────────────────────────────────────────────────────────
    /** Bonus or penalty added to d20 rolls while in a scene at this location (e.g. +2, -3) */
    dndEncounterBonus?: number;
    /** Session flags automatically set when the party enters a scene linked to this location */
    ambientFlags?: string[];
}

/**
 * Event entity representing a significant occurrence, plot point, or happening in the story
 * Events are stored as markdown files with frontmatter in the event folder
 */
export interface Event {
    /** Optional unique identifier for the event */
    id?: string;
    
    /** Display name of the event (required) */
    name: string;
    
    /** Date and/or time when the event occurred (string format for flexibility) */
    dateTime?: string;

    /** Main description of what happened (stored in markdown body) */
    description?: string;
    
    /** Names/links of characters who were involved in or affected by this event */
    characters?: string[];
    
    /** Name/link of the primary location where this event took place */
    location?: string;
    
    /** Results, consequences, or resolution of the event (stored in markdown body) */
    outcome?: string;
    
    /** Paths/links to images associated with this event */
    images?: string[];
    
    /** User-defined custom fields for additional event data */
    customFields?: Record<string, string>;
    
    /** File system path to the event's markdown file */
    filePath?: string;
    
    /** Current status of the event (e.g., "Upcoming", "Completed", "Ongoing") */
    status?: string;

    /**
     * Custom colour for this event on the timeline, as a hex string.
     * Overrides the lane colour, and the milestone gold, when set.
     */
    color?: string;

    /** Path to a representative image of the event within the vault */
    profileImagePath?: string;
    /** Icon value for timelines: a Lucide name, ink:/pack/emoji/vault/URL/data value. Stored in the frontmatter key set by Settings > Timeline icons (default `icon`). */
    icon?: string;
    /** Optional tint for the icon, as a hex or rgb()/hsl() colour. Stored in the colour key (default `iconColor`). */
    iconColor?: string;
    
    /** Array of group ids this event belongs to */
    groups?: string[];

    /** IDs of items involved in this event */
    items?: string[];

    /** IDs of cultures involved in this event */
    cultures?: string[];

    /** IDs of magic systems involved in this event */
    magicSystems?: string[];

    /** Chapter names this event appears in (reverse link from Chapter.linkedEvents) */
    linkedChapters?: string[];

    /** Scene names this event appears in (reverse link from Scene.linkedEvents) */
    linkedScenes?: string[];

    /** Compendium entries involved in this event */
    compendiumEntries?: string[];

    /** Typed connections to other entities for network graph */
    connections?: TypedRelationship[];

    /** Flag to mark this event as a milestone (key story moment) */
    isMilestone?: boolean;
    
    /** Stable event IDs this event depends on; legacy name-based values are migrated on load when possible */
    dependencies?: string[];

    /** Resolved dependency display names for UI/runtime use; not persisted as a canonical field */
    dependencyNames?: string[];

    /** Completion progress (0-100) for tracking event status */
    progress?: number;

    /** Tags for categorization and filtering */
    tags?: string[];

    /** Narrative markers for non-linear storytelling */
    narrativeMarkers?: {
        /** Flag indicating this event is a flashback */
        isFlashback?: boolean;
        /** Flag indicating this event is a flash-forward */
        isFlashforward?: boolean;
        /** Date/time when this event is narrated in the story (vs when it chronologically occurred) */
        narrativeDate?: string;
        /** Event ID that this flashback/flash-forward is told from */
        targetEvent?: string;
        /** Description of the narrative framing or context */
        narrativeContext?: string;
    };

    /** Narrative sequence number for non-chronological ordering (0-based index) */
    narrativeSequence?: number;

    /**
     * How solid this event is.
     *
     * Not every event on a timeline is a fact. A rumour the party heard, a
     * legend a culture tells about itself, and a death three people watched are
     * all events, and drawing them identically claims a certainty the story
     * does not have.
     */
    certainty?: 'established' | 'reported' | 'disputed' | 'legendary';

    /** Where the account of this event comes from, in the writer's own words */
    sources?: string[];

    /** Characters who assert this happened, mirrored by Character.claims */
    claimedBy?: string[];

    /** Characters who deny this happened, mirrored by Character.disputes */
    disputedBy?: string[];

    /**
     * Campaign session that produced this event, when it came out of play
     * rather than out of planning.
     */
    sessionId?: string;

    /** Readable name of the session, kept alongside the id the way chapters do */
    sessionName?: string;

    /** Choices offered in a played scene that the party did not take. Shown on the timeline only on request. */
    pathsNotTaken?: string[];

    /** ID of the map where this event is primarily displayed */
    mapId?: string;

    /** IDs of markers representing this event on various maps */
    markerIds?: string[];

    /**
     * Timeline branches this event belongs to, mirrored by Branch.linkedEvents.
     *
     * Branch membership used to be an array inside the branch claiming events
     * from outside, which meant it could not travel with the note. Stated here,
     * an event carries its own branch wherever it goes.
     */
    branches?: string[];

    /**
     * Events this one caused, and events that caused it. Stored as readable
     * links ("direct/strong: [[Event]] - why") and mirrored on the other event,
     * so cause and effect are visible from both notes instead of from a third
     * list that named them both.
     */
    causes?: string[];
    causedBy?: string[];
}

/**
 * Group entity representing a user-defined collection of characters, events, and locations
 * Groups are specific to a story and can contain any mix of members from that story
 */
/**
 * Enhanced member interface for faction-type groups
 */
export interface GroupMemberDetails {
    /** Entity type and ID */
    type: 'character' | 'event' | 'location' | 'item' | 'compendiumEntry';
    id: string;

    /** Character name (for display) */
    name?: string;

    /** Member's rank or position (faction-type groups) */
    rank?: string;

    /** Join date (faction-type groups) */
    joinDate?: string;

    /** Loyalty level (faction-type groups) */
    loyalty?: 'devoted' | 'loyal' | 'neutral' | 'wavering' | 'traitor';
}

/**
 * Group relationship for faction-type groups
 */
export interface GroupRelationship {
    /** Target group name or ID */
    groupName: string;

    /** Nature of the relationship */
    relationshipType: 'allied' | 'friendly' | 'neutral' | 'rival' | 'hostile' | 'at-war';

    /** Additional context */
    notes?: string;
}

export interface Group {
    /** Unique identifier for the group */
    id: string;
    /** ID of the story this group belongs to */
    storyId: string;
    /** Display name of the group (required) */
    name: string;
    /** Optional description of the group */
    description?: string;
    /** Optional color for the group (for UI) */
    color?: string;
    /** Optional tags for filtering/search */
    tags?: string[];
    /** Optional representative image path within the vault */
    profileImagePath?: string;

    /** Type of group: simple collection or faction-like organization */
    groupType?: 'collection' | 'faction' | 'organization' | 'guild' | 'political' | 'military' | 'religious' | 'custom';

    /** Array of group members with optional detailed information */
    members: GroupMemberDetails[];

    // Faction-enhanced fields (optional, used when groupType is faction-like)

    /** Faction's origin and history */
    history?: string;

    /** Organizational structure */
    structure?: string;

    /** Faction's objectives and motivations */
    goals?: string;

    /** Available resources */
    resources?: string;

    /** Overall strength/influence level */
    strength?: string;

    /** Current status */
    status?: string;

    /** Military power rating (0-100) */
    militaryPower?: number;

    /** Economic power rating (0-100) */
    economicPower?: number;

    /** Political influence rating (0-100) */
    politicalInfluence?: number;

    /** Group/faction colors */
    colors?: string[];

    /** Emblem or symbol description */
    emblem?: string;

    /** Motto or slogan */
    motto?: string;

    /** Territories controlled */
    territories?: string[];

    /** Relationships with other groups/factions */
    groupRelationships?: GroupRelationship[];

    /** Links to significant events */
    linkedEvents?: string[];

    /** Link to associated culture */
    linkedCulture?: string;

    /** Parent group (if sub-group) */
    parentGroup?: string;

    /** Sub-groups under this group */
    subgroups?: string[];

    /** User-defined custom fields */
    customFields?: Record<string, string>;

    /** Typed connections to other entities */
    connections?: TypedRelationship[];
}

/**
 * Gallery image metadata stored in plugin settings
 * Represents an image file in the vault with associated storytelling metadata
 * The actual image files remain in their original vault locations
 */
export interface GalleryImage {
    /** Unique identifier for this gallery entry (generated automatically) */
    id: string;
    
    /** File system path to the actual image file within the vault */
    filePath: string;
    
    /** Display title for the image */
    title?: string;
    
    /** Short caption or subtitle for the image */
    caption?: string;
    
    /** Detailed description of the image content */
    description?: string;
    
    /** Names/links of characters depicted or associated with this image */
    linkedCharacters?: string[];
    
    /** Names/links of locations depicted or associated with this image */
    linkedLocations?: string[];
    
    /** Names/links of events depicted or associated with this image */
    linkedEvents?: string[];
    
    /** User-defined tags for categorizing and searching images */
    tags?: string[];

    /** Story ids this image is available to when scoped gallery mode is enabled */
    storyIds?: string[];

    /** Book ids this image is associated with when scoped gallery mode is enabled */
    bookIds?: string[];
}

/**
 * Gallery data structure stored in plugin settings
 * Contains all gallery image metadata - not the actual image files
 */
export interface GalleryData {
    /** Array of all gallery image metadata entries */
    images: GalleryImage[];
}

/**
 * Story entity representing a collection of characters, locations, and events
 * Each story is isolated and has its own folders for entities
 */
export interface Story {
    /** Unique identifier for the story (generated automatically) */
    id: string;
    /** Display name of the story (required) */
    name: string;
    /** ISO string of creation date */
    created: string;
    /** Optional description of the story */
    description?: string;
    /** Calendar used to parse and display this story's dates. */
    activeCalendarId?: string;
    /** Portable appearance theme used by this story's timeline. */
    activeTimelineThemeId?: string;
    /**
     * This story's "today", as typed: an ISO date, a BCE year, or a date in the
     * story's own calendar. Blank inherits the plugin-wide custom today, then
     * the system clock.
     */
    customToday?: string;
    /**
     * Per-story folder layout. Any key left blank or absent inherits the
     * plugin-wide folder setting, so a story that has never been customized
     * keeps resolving exactly where its notes already are.
     */
    folderOverrides?: import('./folders/FolderResolver').StoryFolderOverrides;
}

/**
 * Map marker representing a location or point of interest on a map
 * Used for pinning locations, events, or custom points on interactive maps
 */
export interface MapMarker {
    /** Unique identifier for this marker */
    id: string;

    /** Type of entity this marker represents */
    markerType?: 'location' | 'event' | 'childMap';

    /** Name or identifier of linked location entity */
    locationName?: string;

    /** ID of linked location entity (ID-based reference) */
    linkedLocationId?: string;

    /** Direct entity references pinned to this marker (for entities without location) */
    linkedEntityRefs?: EntityRef[];

    /** Name or identifier of linked event entity */
    eventName?: string;

    /** ID of child map this marker links to (for map portals) */
    childMapId?: string;

    /** Latitude coordinate (or Y for image-based maps) */
    lat: number;

    /** Longitude coordinate (or X for image-based maps) */
    lng: number;

    /** Icon identifier or path to custom icon image */
    icon?: string;

    /** Marker color for visual distinction */
    color?: string;

    /** Display label for the marker */
    label?: string;

    /** Marker description or notes */
    description?: string;

    /** Scale/size multiplier for the marker icon */
    scale?: number;

    /** Whether marker is currently visible */
    visible?: boolean;

    /** Minimum zoom level at which marker appears */
    minZoom?: number;

    /** Maximum zoom level at which marker appears */
    maxZoom?: number;
}

/**
 * Map layer containing a collection of related map objects
 * Enables organization and selective visibility of map elements
 */
export interface MapLayer {
    /** Unique identifier for this layer */
    id: string;
    
    /** Display name of the layer */
    name: string;
    
    /** Whether layer is currently visible */
    visible: boolean;
    
    /** Whether layer is locked from editing */
    locked?: boolean;
    
    /** Layer opacity (0-1) */
    opacity?: number;
    
    /** GeoJSON or Leaflet objects in this layer */
    objects?: unknown[];
    
    /** Z-index for layer ordering */
    zIndex?: number;
}

/**
 * Map entity representing an interactive geographical or spatial map
 * Maps can display locations, support custom drawings, and organize hierarchically
 * Stored as markdown files with frontmatter and JSON data
 */
export interface StoryMap {
    /** Unique identifier for the map */
    id?: string;
    
    /** Display name of the map (required) */
    name: string;
    
    /** Detailed description of the map */
    description?: string;
    
    /** Map scale/hierarchy level */
    scale: 'world' | 'region' | 'city' | 'building' | 'custom';
    
    /** ID of parent map in hierarchy */
    parentMapId?: string;
    
    /** IDs of child maps at smaller scales */
    childMapIds?: string[];
    
    /** ID of the corresponding location for this map (maps always have a location) */
    correspondingLocationId?: string;
    
    /** Path to background image file for the map */
    backgroundImagePath?: string;
    
    /** Serialized Leaflet map state (layers, drawings, etc.) */
    mapData?: string;
    
    /** Map dimensions in pixels (for image-based maps) */
    width?: number;
    height?: number;
    
    /** Default zoom level for the map */
    defaultZoom?: number;
    
    /** Center coordinates [lat, lng] for the map */
    center?: [number, number];
    
    /** Bounds for image overlay [[south, west], [north, east]] */
    bounds?: [[number, number], [number, number]];
    
    /** Array of markers placed on this map */
    markers: MapMarker[];
    
    /** Layer organization for map objects */
    layers?: MapLayer[];
    
    /** Whether grid overlay is enabled */
    gridEnabled?: boolean;
    
    /** Grid cell size in pixels or map units */
    gridSize?: number;
    
    /** GeoJSON file paths to load as layers */
    geojsonFiles?: string[];
    
    /** GPX file paths to load as tracks/waypoints */
    gpxFiles?: string[];

    /** Map Ink drawing: layers and items, in the frontmatter shape from ink/model.ts inkFrontmatter. */
    mapInk?: unknown;

    /** Old Maplog keys, read only so the drawing migrates to mapInk. Never written. */
    maplogMarks?: unknown;
    maplogLines?: unknown;
    maplogAreas?: unknown;
    
    /** Custom tile server URL template (e.g., https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png) */
    tileServer?: string;
    
    /** Enable OpenStreetMap tile layer for real-world maps */
    osmLayer?: boolean;
    
    /** Tile server subdomains (comma-separated, e.g., "a,b,c") */
    tileSubdomains?: string;
    
    /** Attribution text for the tile server (supports HTML) */
    tileAttribution?: string;
    
    /** File paths to scan for frontmatter markers */
    markerFiles?: string[];
    
    /** Folder paths to scan for frontmatter markers */
    markerFolders?: string[];
    
    /** Tags to filter markers by (requires DataView) */
    markerTags?: string[];
    
    /** File system path to the map's markdown file */
    filePath?: string;
    
    /** Path to thumbnail image for map browser */
    profileImagePath?: string;
    
    /** Names/IDs of locations featured on this map */
    linkedLocations?: string[];
    
    /** Names/IDs of characters featured on this map */
    linkedCharacters?: string[];
    
    /** Names/IDs of events featured on this map */
    linkedEvents?: string[];
    
    /** Names/IDs of plot items featured on this map */
    linkedItems?: string[];
    
    /** Names/IDs of groups featured on this map */
    linkedGroups?: string[];
    
    /** Names/IDs of cultures featured on this map */
    linkedCultures?: string[];
    
    /** Names/IDs of economies featured on this map */
    linkedEconomies?: string[];
    
    /** Names/IDs of magic systems featured on this map */
    linkedMagicSystems?: string[];
    
    /** Names/IDs of scenes featured on this map */
    linkedScenes?: string[];
    
    /** Names/IDs of references featured on this map */
    linkedReferences?: string[];
    
    /** Map type: 'image' for image-based maps, 'real' for real-world maps */
    type?: 'image' | 'real';
    
    /** Image path for image-based maps (alternative to backgroundImagePath) */
    image?: string;
    
    /** Initial latitude for real-world maps */
    lat?: number;
    
    /** Initial longitude for real-world maps */
    long?: number;
    
    /** Minimum zoom level */
    minZoom?: number;
    
    /** Maximum zoom level */
    maxZoom?: number;
    
    /** Whether dark mode tiles are enabled */
    darkMode?: boolean;
    
    /** Array of group ids this map belongs to */
    groups?: string[];
    
    /** User-defined custom fields */
    customFields?: Record<string, string>;
    
    /** ISO string of creation date */
    created?: string;

    /** ISO string of last modification date */
    modified?: string;

    /** Image tiling configuration for performance with large images */
    tiling?: {
        enabled: boolean;
        imageHash?: string;
        tilePath?: string;
        maxZoom?: number;
        minZoom?: number;
        generatedAt?: number;
        generationMethod?: 'gdal2tiles' | 'canvas' | 'none';
        originalDimensions?: { width: number; height: number };
    };

    /** Entity keys (`type:id`) the user removed from this map; discovery skips them. */
    removedMapEntities?: string[];

    /** Placement grid whose painted areas give locations territory on this map. */
    placementGrid?: PlacementGrid;
}

/**
 * Map Template - Pre-configured map layouts and styles
 * Templates provide starting points for creating new maps with common configurations
 */
export interface MapTemplate {
    /** Unique identifier for the template */
    id: string;

    /** Display name of the template */
    name: string;

    /** Description of what this template is for */
    description: string;

    /** Category for organizing templates */
    category: 'world' | 'region' | 'city' | 'building' | 'dungeon' | 'battle' | 'custom';

    /** Tags for searching/filtering templates */
    tags?: string[];

    /** Path to preview/thumbnail image */
    thumbnailPath?: string;

    /** Base64 encoded preview image (for embedded templates) */
    thumbnailData?: string;

    /** Map scale this template is designed for */
    scale: 'world' | 'region' | 'city' | 'building' | 'custom';

    /** Default map dimensions */
    width?: number;
    height?: number;

    /** Default zoom level */
    defaultZoom?: number;

    /** Default center coordinates */
    center?: [number, number];

    /** Pre-configured markers */
    markers?: Partial<MapMarker>[];

    /** Grid configuration */
    gridEnabled?: boolean;
    gridSize?: number;

    /** Background image (optional - can be placeholder or actual asset) */
    backgroundImagePath?: string;
    backgroundImageData?: string; // Base64 for embedded templates

    /** Template metadata */
    author?: string;
    version?: string;
    createdDate?: string;

    /** Whether this is a built-in or user-created template */
    isBuiltIn?: boolean;

    /** Custom instructions or tips for using this template */
    usageNotes?: string;
}

/**
 * Culture entity representing a society, civilization, or cultural group in the story world
 * Cultures define languages, values, social structures, and traditions
 */
export interface Culture {
    /** Optional unique identifier */
    id?: string;

    /** File system path to the culture's markdown file */
    filePath?: string;

    /** Display name of the culture (required) */
    name: string;

    /** Path to a representative image within the vault */
    profileImagePath?: string;

    /** Overview of the culture (stored in markdown body) */
    description?: string;

    /** Core cultural values and worldview (stored in markdown body) */
    values?: string;

    /** Religious beliefs and practices (stored in markdown body) */
    religion?: string;

    /** Class hierarchy and social organization (stored in markdown body) */
    socialStructure?: string;

    /** Origins and cultural evolution (stored in markdown body) */
    history?: string;

    /** Naming patterns and traditions (stored in markdown body) */
    namingConventions?: string;

    /** Cultural customs and practices (stored in markdown body) */
    customs?: string;

    /** Languages spoken by this culture */
    languages?: string[];

    /** Technology level of the culture */
    techLevel?: string;

    /** Type of government system */
    governmentType?: string;

    /** Current status of the culture */
    status?: string;

    /** Estimated population size */
    population?: string;

    /** Links to locations where this culture is prevalent */
    linkedLocations?: string[];

    /** Links to characters of this culture */
    linkedCharacters?: string[];

    /** Links to events significant to this culture */
    linkedEvents?: string[];

    /** Related or neighboring cultures */
    relatedCultures?: string[];

    /** Parent culture (if derived from another) */
    parentCulture?: string;

    /** Names of economies this culture participates in */
    linkedEconomies?: string[];

    /** Names of magic systems practiced by this culture (reverse link from MagicSystem.linkedCultures) */
    linkedMagicSystems?: string[];

    /** Names of items that hold special cultural significance (reverse link from PlotItem.linkedCultures) */
    linkedItems?: string[];

    /** User-defined custom fields */
    customFields?: Record<string, string>;

    /** Array of group ids this culture belongs to */
    groups?: string[];

    /** Collective economic wealth/treasury (e.g. "2000gp") */
    balance?: string;
    /** Runtime only: balance derived from ledger blocks, not typed by the user (see isLedgerDerivedBalance) */
    balanceAuto?: boolean;

    /** Ledger entries parsed from ```ledger fenced blocks in the markdown body (not stored in frontmatter) */
    ledger?: import('./utils/LedgerParser').LedgerEntry[];

    /** Compendium entries this culture hunts, reveres, harvests, or uses */
    compendiumEntries?: string[];

    /** Typed connections to other entities */
    connections?: TypedRelationship[];
}

/**
 * Currency sub-interface for Economy
 */
export interface Currency {
    /** Name of the currency */
    name: string;

    /** Exchange rate relative to a base currency */
    exchangeRate?: number;

    /** Visual description of the currency */
    description?: string;
}

/**
 * Resource sub-interface for Economy
 */
export interface Resource {
    /** Name of the resource */
    name: string;

    /** How common or rare the resource is */
    availability: 'abundant' | 'common' | 'uncommon' | 'rare' | 'legendary';

    /** Average market value */
    value?: string;

    /** Description of the resource */
    description?: string;
}

/**
 * Trade route sub-interface for Economy
 */
export interface TradeRoute {
    /** Name or identifier of the trade route */
    name: string;

    /** Origin location */
    origin: string;

    /** Destination location */
    destination: string;

    /** Primary goods traded */
    goods?: string[];

    /** Status of the route */
    status?: string;
}

/**
 * Economy entity representing an economic system in the story world
 * Defines currencies, resources, trade routes, and economic relationships
 */
export interface Economy {
    /** Optional unique identifier */
    id?: string;

    /** File system path to the economy's markdown file */
    filePath?: string;

    /** Display name of the economy (required) */
    name: string;

    /** Path to a representative image within the vault */
    profileImagePath?: string;

    /** Overview of the economic system (stored in markdown body) */
    description?: string;

    /** Industries and production information (stored in markdown body) */
    industries?: string;

    /** Tax systems and policies (stored in markdown body) */
    taxation?: string;

    /** Type of economic system */
    economicSystem?: string;

    /** Current economic status */
    status?: string;

    /** Currencies used in this economy */
    currencies?: Currency[];

    /** Available resources */
    resources?: Resource[];

    /** Active trade routes */
    tradeRoutes?: TradeRoute[];

    /** Links to characters participating in this economy */
    linkedCharacters?: string[];

    /** Links to locations using this economy */
    linkedLocations?: string[];

    /** Links to factions controlling this economy */
    linkedFactions?: string[];

    /** Links to cultures participating in this economy */
    linkedCultures?: string[];

    /** Links to economic events */
    linkedEvents?: string[];

    /** Names of items traded or significant within this economy */
    linkedItems?: string[];

    /** User-defined custom fields */
    customFields?: Record<string, string>;

    /** Array of group ids this economy belongs to */
    groups?: string[];

    /** Typed connections to other entities */
    connections?: TypedRelationship[];
}

/**
 * Faction member sub-interface
 */
// Faction entity has been merged into Group entity
// Use Group with groupType='faction' for faction-like organizations

/**
 * Magic category sub-interface
 */
export interface MagicCategory {
    /** Name of the category */
    name: string;

    /** Description of this type of magic */
    description?: string;

    /** Difficulty level */
    difficulty?: 'trivial' | 'easy' | 'moderate' | 'hard' | 'master' | 'forbidden';
}

/**
 * Magic ability sub-interface
 */
export interface MagicAbility {
    /** Name of the ability or spell */
    name: string;

    /** Category this ability belongs to */
    category?: string;

    /** Power level */
    powerLevel?: number;

    /** Cost or resource requirement */
    cost?: string;

    /** Description of what the ability does */
    description?: string;
}

/**
 * Consistency rule sub-interface for magic systems
 */
export interface ConsistencyRule {
    /** Rule name or title */
    name: string;

    /** Detailed explanation of the rule */
    description: string;

    /** Importance level */
    priority?: 'critical' | 'important' | 'optional';
}

/**
 * MagicSystem entity representing a system of magic or supernatural powers
 * Defines rules, costs, limitations, and abilities available in the world
 */
export interface MagicSystem {
    /** Optional unique identifier */
    id?: string;

    /** File system path to the magic system's markdown file */
    filePath?: string;

    /** Display name of the magic system (required) */
    name: string;

    /** Path to a representative image within the vault */
    profileImagePath?: string;

    /** Overview of the magic system (stored in markdown body) */
    description?: string;

    /** Core rules and mechanics (stored in markdown body) */
    rules?: string;

    /** Source of magical power (stored in markdown body) */
    source?: string;

    /** Costs and consequences of using magic (stored in markdown body) */
    costs?: string;

    /** Limitations and restrictions (stored in markdown body) */
    limitations?: string;

    /** How practitioners learn magic (stored in markdown body) */
    training?: string;

    /** History and origins of the magic system (stored in markdown body) */
    history?: string;

    /** Type of magic system */
    systemType?: string;

    /** How common magic users are */
    rarity?: string;

    /** Overall power level */
    powerLevel?: string;

    /** Current status */
    status?: string;

    /** Required materials or components */
    materials?: string[];

    /** Categories of magic */
    categories?: MagicCategory[];

    /** Specific abilities or spells */
    abilities?: MagicAbility[];

    /** Internal consistency rules */
    consistencyRules?: ConsistencyRule[];

    /** Links to characters who use this magic */
    linkedCharacters?: string[];

    /** Links to locations where this magic is practiced */
    linkedLocations?: string[];

    /** Links to cultures that use this magic */
    linkedCultures?: string[];

    /** Links to events involving this magic */
    linkedEvents?: string[];

    /** Links to magical items */
    linkedItems?: string[];

    /** User-defined custom fields */
    customFields?: Record<string, string>;

    /** Array of group ids this magic system belongs to */
    groups?: string[];

    /** Compendium entries (creatures/materials/plants) related to this magic system */
    compendiumEntries?: string[];

    /** Typed connections to other entities */
    connections?: TypedRelationship[];
}


/**
 * Altered entity in a timeline fork
 */
export interface AlteredEntity {
    /** Entity ID or name */
    entityId: string;

    /** Type of entity */
    entityType: 'character' | 'location' | 'event' | 'item';

    /** What changed about this entity */
    changes: string;
}

/**
 * TimelineFork entity representing an alternate timeline or "what-if" scenario
 * Allows tracking divergent story paths from a key decision point
 */
export interface TimelineFork {
    /** Unique identifier */
    id: string;

    /** Story this fork belongs to. Absent on entries written before scoping. */
    storyId?: string;

    /** Display name of the fork */
    name: string;

    /** Parent timeline ID (undefined for main timeline) */
    parentTimelineId?: string;

    /** Event where timeline diverged */
    divergenceEvent: string;

    /** Date of divergence */
    divergenceDate: string;

    /** Description of what changed */
    description?: string;

    /** Current status */
    status: 'exploring' | 'canon' | 'abandoned' | 'merged';

    /** Events unique to this branch, mirrored by Event.branches */
    linkedEvents?: string[];

    /** Characters altered in this fork */
    alteredCharacters?: AlteredEntity[];

    /** Locations altered in this fork */
    alteredLocations?: AlteredEntity[];

    /** Color for visualization */
    color?: string;

    /** Creation timestamp */
    created: string;

    /** Additional notes */
    notes?: string;

    /** Vault note backing this branch, once migrated out of settings */
    filePath?: string;
}

/**
 * CausalityLink representing cause-and-effect relationships between events
 */
export interface CausalityLink {
    /** Unique identifier */
    id: string;

    /** Story this link belongs to. Absent on entries written before scoping. */
    storyId?: string;

    /** ID or name of the cause event */
    causeEvent: string;

    /** ID or name of the effect event */
    effectEvent: string;

    /** Type of causal relationship */
    linkType: string;

    /** Strength of the causal connection */
    strength?: 'weak' | 'moderate' | 'strong' | 'absolute';

    /** Description of how the cause led to the effect */
    description?: string;
}

/**
 * Conflict entity in timeline conflict detection
 */
export interface ConflictEntity {
    /** Entity ID or name */
    entityId: string;

    /** Type of entity */
    entityType: 'character' | 'location' | 'event' | 'item';

    /** Display name */
    entityName: string;

    /** Which field has the conflict */
    conflictField?: string;

    /** Conflicting value */
    conflictValue?: string;
}

/**
 * TimelineConflict representing detected inconsistencies in the timeline
 */
export interface TimelineConflict {
    /** Unique identifier */
    id: string;

    /** Story this conflict belongs to. Absent on entries written before scoping. */
    storyId?: string;

    /** Type of conflict */
    type: 'location' | 'death' | 'age' | 'causality' | 'custom';

    /** Severity level */
    severity: 'minor' | 'moderate' | 'critical';

    /** Entities involved in the conflict */
    entities: ConflictEntity[];

    /** Events involved in the conflict */
    events: string[];

    /** Description of the conflict, in English so saved data does not follow the interface language */
    description: string;

    /** The description as a catalogue key and values, translated when shown. Absent on older entries. */
    descriptionText?: { key: string; args: (string | number)[] };

    /** Suggested resolution */
    suggestion?: string;

    /** Whether user has dismissed this conflict */
    dismissed: boolean;

    /** When the conflict was detected */
    detected: string;
}

/**
 * TimelineEra representing a period, arc, or act in the story timeline
 * Used to organize events into meaningful narrative or chronological periods
 */
export interface TimelineEra {
    /** Unique identifier */
    id: string;

    /** Story this era belongs to. Absent on entries written before scoping. */
    storyId?: string;

    /** Display name of the era (e.g., "Act I: The Beginning", "Medieval Period") */
    name: string;

    /** Optional compact label used when the full era name will not fit on the timeline. */
    abbreviation?: string;

    /** Description of what defines this era */
    description?: string;

    /** Start date of the era (flexible format like events) */
    startDate: string;

    /** End date of the era (flexible format like events) */
    endDate: string;

    /** Background color for timeline visualization (hex or CSS color) */
    color?: string;

    /** Type of era for categorization */
    type?: 'act' | 'arc' | 'period' | 'season' | 'chapter' | 'custom';

    /** Parent era ID for nested hierarchies (e.g., Arc within Act) */
    parentEraId?: string;

    /**
     * Legacy cached membership. Runtime membership is derived from startDate
     * and endDate so events do not need repetitive era frontmatter.
     */
    events?: string[];

    /** Tags for filtering and organization */
    tags?: string[];

    /** Sort order for display */
    sortOrder?: number;

    /** Whether this era is visible on the timeline */
    visible?: boolean;

    /** Vault note backing this era, once migrated out of settings */
    filePath?: string;
}

/**
 * TimelineTrack representing a filtered view of the timeline
 * Allows users to focus on specific characters, locations, or custom criteria
 */
export interface TimelineTrack {
    /** Unique identifier */
    id: string;

    /** Story this track belongs to. Absent on entries written before scoping. */
    storyId?: string;

    /** Display name of the track */
    name: string;

    /** Type of track */
    type: 'global' | 'character' | 'location' | 'group' | 'custom';

    /** Entity ID/name for character or location tracks */
    entityId?: string;

    /** Description of what this track shows */
    description?: string;

    /** Color for track visualization */
    color?: string;

    /** Filter criteria for custom tracks */
    filterCriteria?: {
        /** Filter by character names */
        characters?: string[];
        /** Filter by location names */
        locations?: string[];
        /** Filter by tags */
        tags?: string[];
        /** Filter by groups */
        groups?: string[];
        /** Filter by status values */
        status?: string[];
        /** Filter by milestone flag */
        milestonesOnly?: boolean;
    };

    /** Sort order for display in track selector */
    sortOrder?: number;

    /** Whether this track is currently visible */
    visible?: boolean;

    /** Vault note backing this track, once migrated out of settings */
    filePath?: string;
}

/**
 * Chapter pacing information
 */
export interface ChapterPacing {
    /** Chapter name or number */
    chapterName: string;

    /** Word count */
    wordCount: number;

    /** Event count in chapter */
    eventCount: number;

    /** Estimated reading time in minutes */
    readingTime?: number;

    /** Pacing rating */
    pacing?: 'slow' | 'moderate' | 'fast' | 'intense';
}

/**
 * Event density analysis
 */
export interface EventDensity {
    /** Time period */
    period: string;

    /** Number of events in period */
    eventCount: number;

    /** Density rating */
    density?: 'sparse' | 'balanced' | 'crowded';
}

/**
 * Tension point in the story
 */
export interface TensionPoint {
    /** Location in story */
    location: string;

    /** Tension level */
    tensionLevel: number;

    /** Type of tension */
    tensionType?: string;
}

/**
 * Pacing recommendation
 */
export interface PacingRecommendation {
    /** Area of concern */
    area: string;

    /** Type of recommendation */
    type: 'warning' | 'suggestion' | 'success';

    /** Recommendation message */
    message: string;
}

/**
 * PacingAnalysis entity for analyzing story pacing and structure
 */
export interface PacingAnalysis {
    /** Unique identifier */
    id?: string;

    /** When analysis was performed */
    analyzedDate: string;

    /** Chapter-by-chapter pacing */
    chapterPacing?: ChapterPacing[];

    /** Event density over time */
    eventDensity?: EventDensity[];

    /** Tension points */
    tensionPoints?: TensionPoint[];

    /** Recommendations for improvement */
    recommendations?: PacingRecommendation[];

    /** Overall pacing score */
    overallScore?: number;
}

/**
 * WritingSession tracking individual writing sessions
 */
export interface WritingSession {
    /** Unique identifier */
    id: string;

    /** Session start time */
    startTime: string;

    /** Session end time */
    endTime?: string;

    /** Words written in session */
    wordsWritten: number;

    /** Files edited */
    filesEdited?: string[];

    /** Session notes */
    notes?: string;
}

/**
 * Character screen time analysis
 */
export interface CharacterScreenTime {
    /** Character name */
    characterName: string;

    /** Number of scenes/events */
    appearances: number;

    /** Estimated word count featuring character */
    wordCount?: number;

    /** Percentage of total story */
    percentage?: number;
}

/**
 * Event distribution analysis
 */
export interface EventDistribution {
    /** Time period or category */
    category: string;

    /** Event count */
    count: number;

    /** Percentage of total */
    percentage?: number;
}

/**
 * Dialogue analysis
 */
export interface DialogueAnalysis {
    /** Total dialogue count */
    totalLines?: number;

    /** Dialogue per character */
    byCharacter?: Record<string, number>;

    /** Dialogue density */
    density?: number;
}

/**
 * Point of view statistics
 */
export interface POVStats {
    /** POV character name */
    character: string;

    /** Scene/chapter count from this POV */
    sceneCount: number;

    /** Percentage of story */
    percentage?: number;
}

/**
 * Writing velocity data
 */
export interface VelocityData {
    /** Date */
    date: string;

    /** Words written */
    wordsWritten: number;

    /** Time spent writing */
    timeSpent?: number;
}

/**
 * Foreshadowing pair tracking setup and payoff
 */
export interface ForeshadowingPair {
    /** Setup event or hint */
    setup: string;

    /** Payoff event or resolution */
    payoff?: string;

    /** Status */
    status: 'planted' | 'resolved' | 'abandoned';

    /** Distance between setup and payoff */
    distance?: string;
}

/**
 * StoryAnalytics entity for comprehensive story analysis
 */
export interface StoryAnalytics {
    /** Last update timestamp */
    lastUpdated: string;

    /** Total word count */
    totalWords?: number;

    /** Character screen time breakdown */
    characterScreenTime?: CharacterScreenTime[];

    /** Event distribution */
    eventDistribution?: EventDistribution[];

    /** Total event count (independent of dateTime presence) */
    totalEvents?: number;

    /** Dialogue analysis */
    dialogueAnalysis?: DialogueAnalysis;

    /** POV statistics */
    povStats?: POVStats[];

    /** Writing velocity over time */
    velocity?: VelocityData[];

    /** Foreshadowing tracking */
    foreshadowing?: ForeshadowingPair[];
}

/**
 * Atmosphere profile for sensory details
 */
export interface AtmosphereProfile {
    /** Overall mood */
    mood: string;

    /** Dominant emotion */
    emotion?: string;

    /** Intensity level */
    intensity?: number;
}

/**
 * Sensory details breakdown
 */
export interface SensoryDetails {
    /** Visual details */
    sight?: string;

    /** Auditory details */
    sound?: string;

    /** Olfactory details */
    smell?: string;

    /** Tactile details */
    touch?: string;

    /** Taste details */
    taste?: string;
}

/**
 * Mood profile
 */
export interface MoodProfile {
    /** Primary mood */
    primary: string;

    /** Secondary mood */
    secondary?: string;

    /** Mood intensity */
    intensity?: number;
}

/**
 * Color palette
 */
export interface ColorPalette {
    /** Dominant colors */
    dominant?: string[];

    /** Accent colors */
    accent?: string[];

    /** Color temperature */
    temperature?: 'warm' | 'cool' | 'neutral';
}

/**
 * Ambient sound
 */
export interface AmbientSound {
    /** Sound name or description */
    name: string;

    /** Sound volume/prominence */
    volume?: 'quiet' | 'moderate' | 'loud';

    /** Sound frequency */
    frequency?: 'constant' | 'intermittent' | 'rare';
}

/**
 * Sound profile
 */
export interface SoundProfile {
    /** Background/ambient sounds */
    ambient?: AmbientSound[];

    /** Overall sound level */
    soundLevel?: 'silent' | 'quiet' | 'moderate' | 'noisy' | 'deafening';
}

/**
 * Time-based variations
 */
export interface TimeVariation {
    /** Time of day */
    timeOfDay: 'dawn' | 'morning' | 'noon' | 'afternoon' | 'evening' | 'dusk' | 'night' | 'midnight';

    /** Sensory changes at this time */
    changes?: SensoryDetails;

    /** Mood changes */
    mood?: string;
}

/**
 * Seasonal variations
 */
export interface SeasonalVariation {
    /** Season name */
    season: string;

    /** Sensory changes in this season */
    changes?: SensoryDetails;

    /** Mood changes */
    mood?: string;
}

/**
 * LocationSensoryProfile entity for rich sensory descriptions of locations
 */
export interface LocationSensoryProfile {
    /** Location ID or name this profile is for */
    locationId: string;

    /** Location name for reference */
    locationName?: string;

    /** Atmosphere profile */
    atmosphere?: AtmosphereProfile;

    /** Base sensory details */
    sensoryDetails?: SensoryDetails;

    /** Mood profile */
    mood?: MoodProfile;

    /** Color palette */
    colors?: ColorPalette;

    /** Sound profile */
    sounds?: SoundProfile;

    /** Time-of-day variations */
    timeVariations?: TimeVariation[];

    /** Seasonal variations */
    seasonalVariations?: SeasonalVariation[];

    /** Additional notes */
    notes?: string;
}

/**
 * Which entity the timeline builds its lanes from.
 *
 * Every value here is something events already link to. That is the whole
 * point: one dropdown re-forms the same events into a different story, which
 * is the timeline honouring the circular linking the rest of the plugin does.
 */
export type TimelineGroupMode =
    | 'none'
    | 'location'
    | 'group'
    | 'character'
    | 'track'
    | 'item'
    | 'culture'
    | 'magicSystem';

/**
 * Shared UI state for timeline components (View and Modal)
 * This interface unifies state management across different timeline implementations
 */
export interface TimelineUIState {
    /** Whether Gantt chart view is enabled */
    ganttMode: boolean;
    /** Month grid view. Off for older saved states, which load as before. */
    calendarMode?: boolean;
    /** Chronology keeps the original lane view; Timeline owns both orientations. */
    timelineLayout: 'chronology' | 'timeline';
    /** Orientation inside the Timeline view; Chronology and Gantt are horizontal. */
    timelineOrientation: 'horizontal' | 'vertical';
    /** Grouping mode for events */
    groupMode: TimelineGroupMode;
    /** Active filters */
    filters: TimelineUIFilters;
    /** Whether event stacking is enabled */
    stackEnabled: boolean;
    /** Density setting (0-100) */
    density: number;
    /** Whether edit mode (drag to reschedule) is enabled */
    editMode: boolean;
    /** Whether era backgrounds are shown */
    showEras: boolean;
    /** Whether character presence bands are drawn behind character lanes */
    showPresence?: boolean;
    /** Current track ID being viewed */
    currentTrackId?: string;
    /** Current fork ID being viewed */
    currentForkId?: string;
    /** Whether narrative order is enabled */
    narrativeOrder: boolean;
    /** Icons on markers, bars and cards: off, icons, or icons with cover image strips. Unset means the plugin default. */
    icons?: 'off' | 'icons' | 'images';
    /** Timeline view only: each event is just its icon or image, details on hover. */
    minimal?: boolean;
}

/**
 * Filter state for timeline UI components
 */
export interface TimelineUIFilters {
    /** Filter by characters */
    characters?: Set<string>;
    /** Filter by locations */
    locations?: Set<string>;
    /** Filter by groups */
    groups?: Set<string>;
    /** Show only milestones */
    milestonesOnly?: boolean;
    /** Filter by tags */
    tags?: Set<string>;
    /** Filter by eras */
    eras?: Set<string>;
    /** Filter by fork ID */
    forkId?: string;
}

// ============================================================
// Manuscript & Compile System Types (Longform-inspired)
// ============================================================

/**
 * Story Draft - supports multiple versions/drafts of a manuscript
 * Each draft maintains its own scene ordering and compile workflow
 */
export interface StoryDraft {
    /** Unique identifier */
    id: string;
    
    /** ID of the story this draft belongs to */
    storyId: string;
    
    /** Display name of the draft (e.g., "First Draft", "Revision 2") */
    name: string;
    
    /** Draft number for ordering (1, 2, 3...) */
    draftNumber: number;

    /** When set, this draft mirrors a Book — its scene order is built from the
     * book's chapters and scene sync stays scoped to those chapters. */
    bookId?: string;

    /** Ordered list of scenes with nesting information */
    sceneOrder: IndentedSceneRef[];
    
    /** Active compile workflow name */
    workflow?: string;
    
    /** Draft-level word count target */
    wordCountGoal?: number;
    
    /** ISO string of creation date */
    created: string;
    
    /** ISO string of last modification date */
    modified: string;
}

/**
 * Reference to a scene within a draft's ordered list
 * Supports nesting/indentation for hierarchical organization
 */
export interface IndentedSceneRef {
    /** Reference to Scene entity by ID or name */
    sceneId: string;
    
    /** Indentation level (0 = top-level, 1+ = nested under previous) */
    indent: number;
    
    /** Whether to include this scene in compilation */
    includeInCompile: boolean;
}

/**
 * Compile workflow defining a series of processing steps
 */
export interface CompileWorkflow {
    /** Unique identifier */
    id: string;
    
    /** Display name of the workflow */
    name: string;
    
    /** Description of what this workflow produces */
    description?: string;
    
    /** Ordered list of compile steps */
    steps: CompileStepConfig[];
}

/**
 * Configuration for a single compile step
 */
export interface CompileStepConfig {
    /** Unique identifier for this step instance */
    id: string;
    
    /** Type of compile step */
    stepType: CompileStepId;
    
    /** Whether this step is enabled */
    enabled: boolean;
    
    /** Step-specific options */
    options: Record<string, string | boolean | number>;
}

/**
 * Available compile step types
 */
export type CompileStepType = 
    | 'strip-frontmatter'
    | 'prepend-scene-title'
    | 'prepend-chapter-title'
    | 'remove-wikilinks'
    | 'remove-comments'
    | 'remove-strikethroughs'
    | 'insert-separator'
    | 'concatenate'
    | 'concatenate-by-chapter'
    | 'add-title-page'
    | 'strip-scene-titles'
    | 'extract-content-section'
    | 'extract-beat-sheet'
    | 'clean-content'
    | 'apply-template'
    | 'convert-to-plain-text'
    | 'normalize-scene-separators'
    | 'strip-framework-headers'
    | 'export-markdown'
    | 'export-html'
    | 'custom-regex'
    | 'user-script';

/**
 * Runtime step ID used in workflow configs.
 * Supports built-ins plus persisted custom step IDs like `custom:step-123`.
 */
export type CompileStepId = CompileStepType | `custom:${string}`;

/**
 * Step kind determines when in the pipeline a step runs
 */
export type CompileStepKind = 'scene' | 'join' | 'manuscript';

/**
 * A user-defined JavaScript compile step stored in plugin settings
 */
export interface CustomCompileStepDef {
    /** Stable unique ID (uuid-like string) */
    id: string;
    /** Display name shown in the compile workflow builder */
    name: string;
    /** Short description shown in step picker */
    description: string;
    /** Which pipeline stage this step runs in */
    context: CompileStepKind;
    /**
     * JavaScript function body. Receives `input` and `context` as arguments.
     * For scene steps: input is SceneCompileInput[], must return SceneCompileInput[].
     * For manuscript steps: input is ManuscriptCompileInput, must return ManuscriptCompileInput.
     * May be async. Example:
     *   for (const scene of input) { scene.contents = scene.contents.toUpperCase(); }
     *   return input;
     */
    code: string;
}

/**
 * Input for scene-level compile steps
 */
export interface SceneCompileInput {
    /** Path to the scene file */
    path: string;
    
    /** Scene file name */
    name: string;
    
    /** Text contents of the scene */
    contents: string;
    
    /** Scene's indentation level in the draft */
    indentLevel: number;
    
    /** Scene's position in the ordered list (0-based) */
    index: number;
    
    /** Chapter name if scene is assigned to a chapter */
    chapterName?: string;
    
    /** Scene number (e.g., "1", "1.1", "2.3.1") */
    sceneNumber?: string;
}

/**
 * Input for manuscript-level compile steps
 */
export interface ManuscriptCompileInput {
    /** Combined text contents */
    contents: string;
}

/**
 * Context passed to compile steps
 */
export interface CompileContext {
    /** Current step kind */
    kind: CompileStepKind;
    
    /** Step option values */
    optionValues: Record<string, string | boolean | number>;
    
    /** Path to the project/story folder */
    projectPath: string;
    
    /** The draft being compiled */
    draft: StoryDraft;
    
    /** Story metadata */
    story: Story;
    
    /** Obsidian App instance */
    app: App;
}

/**
 * Result of a compile operation
 */
export interface CompileResult {
    /** Whether compilation succeeded */
    success: boolean;
    
    /** Final manuscript content (if successful) */
    manuscript?: string;
    
    /** Output file path (if exported) */
    outputPath?: string;
    
    /** Error message (if failed) */
    error?: string;
    
    /** Statistics about the compilation */
    stats?: {
        sceneCount: number;
        wordCount: number;
        characterCount: number;
        compileDuration: number;
    };
}

/**
 * Definition of a compile step (for built-in and user steps)
 */
export interface CompileStepDefinition {
    /** Unique step type identifier */
    id: string;
    
    /** Display name */
    name: string;
    
    /** Description of what the step does */
    description: string;
    
    /** Which kinds this step supports */
    availableKinds: CompileStepKind[];
    
    /** Configurable options for the step */
    options: CompileStepOption[];
    
    /** The compile function */
    compile: (
        input: SceneCompileInput[] | ManuscriptCompileInput,
        context: CompileContext
    ) => Promise<SceneCompileInput[] | ManuscriptCompileInput>;
}

/**
 * Option definition for compile steps
 */
export interface CompileStepOption {
    /** Unique option identifier */
    id: string;
    
    /** Display name */
    name: string;
    
    /** Description of the option */
    description: string;
    
    /** Option type */
    type: 'text' | 'boolean' | 'number' | 'select';
    
    /** Default value */
    default: string | boolean | number;
    
    /** For select type: available choices */
    choices?: { value: string; label: string }[];
}

/**
 * Word count goal configuration
 */
export interface WordCountGoal {
    /** Target word count */
    target: number;
    
    /** Goal type */
    type: 'daily' | 'session' | 'draft' | 'scene';
    
    /** Whether to count deletions toward goal */
    countDeletions: boolean;
    
    /** Whether to show notification when goal is reached */
    notifyOnComplete: boolean;
}

/**
 * Daily writing statistics
 */
export interface DailyWritingStats {
    /** Date in ISO format (YYYY-MM-DD) */
    date: string;
    
    /** Words written */
    wordsWritten: number;
    
    /** Words deleted */
    wordsDeleted: number;
    
    /** Net word change */
    netWords: number;
    
    /** Time spent writing (minutes) */
    timeSpent: number;
    
    /** Scenes edited */
    scenesEdited: string[];
    
    /** Whether daily goal was met */
    goalMet: boolean;
}

/** A world-knowledge entry for creatures, plants, materials, potions, phenomena, etc.
 * Use this for generic world-knowledge (Catoblepas, Star Silver, Weeping Trees)
 * rather than specific unique items or characters. */
export interface CompendiumEntry {
    id?: string;
    filePath?: string;
    name: string;
    entryType?: 'creature' | 'plant' | 'material' | 'potion' | 'phenomenon' | 'other';
    rarity?: 'common' | 'uncommon' | 'rare' | 'legendary' | 'mythical';
    dangerRating?: 'none' | 'low' | 'medium' | 'high' | 'deadly';
    profileImagePath?: string;
    /** Physical appearance and overview (stored in markdown body) */
    description?: string;
    /** Habitat, behavior, growth conditions, hunting patterns (stored in markdown body) */
    behavior?: string;
    /** Physical, magical, and alchemical properties (stored in markdown body) */
    properties?: string;
    /** World history, mythology, and lore (stored in markdown body) */
    history?: string;
    /** Male/female or other morphological differences (stored in markdown body) */
    dimorphism?: string;
    /** Tactics, vulnerabilities, and harvest method (stored in markdown body) */
    huntingNotes?: string;
    /** Locations where this can be found (one-way → Location.entityRefs) */
    linkedLocations?: string[];
    /** Characters who study, hunt, or use this (circular ↔ Character.compendiumEntries) */
    linkedCharacters?: string[];
    /** Items crafted from or related to this entry (circular ↔ PlotItem.compendiumSources) */
    linkedItems?: string[];
    /** Magic systems involving this entry (circular ↔ MagicSystem.compendiumEntries) */
    linkedMagicSystems?: string[];
    /** Cultures that hunt, revere, or use this entry (circular ↔ Culture.compendiumEntries) */
    linkedCultures?: string[];
    /** Events involving this entry (circular ↔ Event.compendiumEntries) */
    linkedEvents?: string[];
    groups?: string[];
    customFields?: Record<string, string>;
    connections?: TypedRelationship[];

    // ── Campaign triggers ──────────────────────────────────────────────────────
    /** Location names where this entry surfaces in the CampaignView lore panel */
    triggeredAtLocations?: string[];
    /** This entry appears in the lore panel when this session flag is active */
    triggeredByFlag?: string;
    /** This entry appears in the lore panel when this item is in the party's inventory */
    triggeredByItem?: string;
}
