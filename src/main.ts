import { scalarText } from './utils/ScalarText';
import { detachFromMaps } from './services/MapMembershipService';
import { initializeTimelineAfterLayout } from './utils/TimelineStartup';
 
 

// Leaflet base styles are maintained in styles.css so Obsidian can lint authored CSS.
import * as L from 'leaflet';

// Note: Global Leaflet exposure is now conditional and happens in onload() after settings are loaded
// This prevents conflicts with the standalone Obsidian Leaflet plugin when disableLeafletGlobalExposure is enabled

// Leaflet plugins disabled - causing marker initialization errors
// import 'leaflet-draw/dist/leaflet.draw.css';
// import 'leaflet-draw/dist/leaflet.draw';
// import 'leaflet.markercluster/dist/MarkerCluster.css';
// import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
// import 'leaflet.markercluster/dist/leaflet.markercluster';

import { Notice, Plugin, TFile, TFolder, normalizePath, stringifyYaml, WorkspaceLeaf, debounce } from 'obsidian';
import { frontmatterDateText, parseEventDate, toMillis } from './utils/DateParsing';
import { ConflictNoticeBatcher } from './utils/ConflictNoticeBatcher';
import { CalendarRegistry } from './calendar/CalendarRegistry';
import { resolveReferenceToday } from './calendar/ReferenceToday';
import {
    EntityType,
    buildFrontmatter,
    isStampedEntityTypeCompatible,
    normalizeEntityType,
    parseSectionsFromMarkdown,
    parseFrontmatterFromContent,
    parseTypedRelationships,
    parseEntityRefs,
    parseLocationHistory,
    WIKI_LINK_ARRAY_FIELDS,
    WIKI_LINK_SCALAR_FIELDS,
} from './yaml/EntitySections';
import { stringifyYamlWithLogging, validateFrontmatterPreservation } from './utils/YamlSerializer';
import {
    CustomFieldDefinition,
    checkDefaultCustomFieldNames,
    definedFieldSaveOptions,
    removedFreeFormKeys,
    sanitizeCustomFieldDefinitions,
    sweepCustomFieldsOnRead,
} from './modals/entity/CustomFieldDefinitions';
import { stripWikiLink } from './utils/WikiLinks';
import {
    GROUP_OWNED_FRONTMATTER_KEYS,
    composeNote,
    mergeOwnedFrontmatter,
    replaceOwnedSections,
    splitNoteContent,
} from './utils/GroupNoteFile';
import { findSessionLogSection, readSessionLogBody } from './campaign/SessionLogSection';
import { StoryScoped, scopeToStory, stampStory, mergeStoryScoped, backfillStoryIds } from './utils/StoryScope';
import { TimelineEntityStore } from './services/TimelineEntityStore';
import { serializeCausalityRef, parseCausalityRefs, causalityRefTarget } from './utils/CausalityRefs';
import { canMigrateWithoutAsking } from './utils/TimelineMigrationPlan';
import { setLocale, t } from './i18n/strings';
import { FolderResolver, FolderResolverOptions, EntityFolderType, StoryFolderOverrides } from './folders/FolderResolver';
import { PromptModal } from './modals/ui/PromptModal';
import { ConfirmModal, confirmWithModal } from './modals/ui/ConfirmModal';
import { CharacterModal } from './modals/CharacterModal';
import {
    Character, Location, Event, GalleryImage, GalleryData, Story, Group, GroupMemberDetails, GroupRelationship, PlotItem, Reference, Chapter, Scene,
    Culture, Economy, MagicSystem, CompendiumEntry, Book, EntityRef,
    TimelineFork, TimelineGroupMode, CausalityLink, TimelineConflict, TimelineEra, TimelineTrack,
    PacingAnalysis, WritingSession, StoryAnalytics, LocationSensoryProfile,
    StoryMap
} from './types';
import { CharacterListModal } from './modals/CharacterListModal';
import { LocationModal } from './modals/LocationModal';
import { LocationListModal } from './modals/LocationListModal';
import { EventModal } from './modals/EventModal';
import { TimelineModal } from './modals/TimelineModal';
import { GalleryModal } from './modals/GalleryModal';
import { DashboardView, VIEW_TYPE_DASHBOARD } from './views/DashboardView';
import { NetworkGraphView, VIEW_TYPE_NETWORK_GRAPH } from './views/NetworkGraphView';
import { TimelineView, VIEW_TYPE_TIMELINE } from './views/TimelineView';
import { AnalyticsDashboardView, VIEW_TYPE_ANALYTICS } from './views/AnalyticsDashboardView';
import { MapView, VIEW_TYPE_MAP } from './views/MapView';
import { WritingPanelView, VIEW_TYPE_WRITING_PANEL } from './views/WritingPanelView';
import { CampaignView, VIEW_TYPE_CAMPAIGN } from './views/CampaignView';
import { LoreDashboardView, VIEW_TYPE_LORE_DASHBOARD } from './views/LoreDashboardView';
import { PlayerScreenView, VIEW_TYPE_PLAYER_SCREEN } from './views/PlayerScreenView';
import { SceneGraphView, VIEW_TYPE_SCENE_GRAPH } from './views/SceneGraphView';
import { StorytellerGuideModal } from './modals/StorytellerGuideModal';
// DEPRECATED: Map functionality has been deprecated
// import { MapEditorView, VIEW_TYPE_MAP_EDITOR } from './views/MapEditorView';
import { GroupSuggestModal } from './modals/GroupSuggestModal';
import { StorytellerSuiteSettingTab } from './StorytellerSuiteSettingTab';
import { NewStoryModal } from './modals/NewStoryModal';
import { PlotItemModal } from './modals/PlotItemModal';
import { PlotItemListModal } from './modals/PlotItemListModal';
import { CultureModal } from './modals/CultureModal';
import { CultureListModal } from './modals/CultureListModal';
import { EconomyModal } from './modals/EconomyModal';
import { EconomyListModal } from './modals/EconomyListModal';
import { MagicSystemModal } from './modals/MagicSystemModal';
import { MagicSystemListModal } from './modals/MagicSystemListModal';
import { CompendiumEntryModal } from './modals/CompendiumEntryModal';
import { CompendiumListModal } from './modals/CompendiumListModal';
import { PlatformUtils } from './utils/PlatformUtils';
import { getTemplateSections } from './utils/EntityTemplates';
import {
    applySectionFieldPlanToFrontmatter,
    applySectionFieldPlanToSections,
    fillFieldsFromBodySections,
    getFrontmatterSectionFields,
    planSectionFieldPlacement,
} from './utils/SectionFieldPlacement';
import { getSvgSourceInfoFromArrayBuffer, isSvgArrayBuffer } from './utils/SvgImageUtils';
import type { CanvasData as StoryBoardCanvasData } from './utils/StoryBoardGenerator';
import { TemplateStorageManager } from './templates/TemplateStorageManager';
import { TemplateNoteManager } from './templates/TemplateNoteManager';
import { SaveNoteAsTemplateCommand } from './commands/SaveNoteAsTemplateCommand';
import { ExistingEntityLinkSelections, Template, TemplateApplicationOptions, TemplateApplicationResult } from './templates/TemplateTypes';
import type { EntityFileName, TemplateVariableValues } from './modals/TemplateApplicationModal';
import { StoryTemplateGalleryModal } from './templates/modals/StoryTemplateGalleryModal';
import { upgradeLegacyModalLayout } from './modals/utils/LegacyModalLayout';
import { TrackManagerModal } from './modals/TrackManagerModal';
import { ImportExistingNotesModal } from './modals/ImportExistingNotesModal';
import { TagTimelineModal } from './modals/TagTimelineModal';
import { ConflictDetector } from './utils/ConflictDetector';
import { TimelineTrackManager } from './utils/TimelineTrackManager';
import { EraManager } from './utils/EraManager';
import { LocationMigration } from './utils/LocationMigration';
import { WordCountTracker } from './compile';
import type { SessionStats } from './compile';
import { createLedgerViewExtension, registerLedgerBlockProcessor } from './extensions/LedgerEditorExtension';
import { isLedgerDerivedBalance } from './utils/LedgerParser';
import { createBranchViewExtension, registerBranchBlockProcessors } from './extensions/BranchBlockExtension';
import { registerTimelineBlockProcessor } from './extensions/TimelineBlockExtension';
import { CampaignSession } from './types';
import { LONELOG_NAME } from './campaign/PartylogImport';
import { PARTYLOG_NAME } from './campaign/PartylogExport';
import { PlayerScreenBus } from './campaign/PlayerPush';
import { LORELOG_NAME } from './lore/WorldLog';
import { buildCampaignSessionFrontmatter, normalizeCampaignSessionData } from './utils/CampaignModel';
import { appendLogLines } from './campaign/PartylogSessionBridge';
import { isSafeFrontmatterKey, readIconFromFrontmatter, resolveIconPropertyKeys, writeIconToFrontmatter } from './utils/EntityIcon';
import type { IconPropertyKeys } from './utils/EntityIcon';
import type { GraphDisplayOptions } from './utils/GraphAppearance';

/** Runtime-only flags added to entity objects during save/sync to prevent recursion. Not persisted. */
type WithSyncFlags<T> = T & {
    _skipSync?: boolean;
    _skipDependencySync?: boolean;
    _skipConflictDetection?: boolean;
    _templateSections?: Record<string, string>;
};

type FrontmatterReferenceFieldConfig = {
    field: string;
    kind: 'scalar' | 'array';
    entityType: EntityFolderType;
    mirrorField?: string;
};

type FrontmatterObjectReferenceFieldConfig = {
    field: string;
    idKey: string;
    entityType: EntityFolderType | ((entry: Record<string, unknown>) => EntityFolderType | null);
    nameKey?: string;
};

type FrontmatterReferenceIndex = {
    idToName: Map<string, string>;
    nameToId: Map<string, string>;
    lowerNameToId: Map<string, string>;
};

const FRONTMATTER_REFERENCE_FIELDS: FrontmatterReferenceFieldConfig[] = [
    { field: 'groups', kind: 'array', entityType: 'group' },
    { field: 'linkedGroups', kind: 'array', entityType: 'group' },
    { field: 'dependencies', kind: 'array', entityType: 'event', mirrorField: 'dependencyNames' },
    { field: 'currentLocationId', kind: 'scalar', entityType: 'location' },
    { field: 'parentLocationId', kind: 'scalar', entityType: 'location' },
    { field: 'correspondingMapId', kind: 'scalar', entityType: 'map' },
    { field: 'childLocationIds', kind: 'array', entityType: 'location' },
    { field: 'bookId', kind: 'scalar', entityType: 'book', mirrorField: 'bookName' },
    { field: 'chapterId', kind: 'scalar', entityType: 'chapter', mirrorField: 'chapterName' },
    { field: 'currentSceneId', kind: 'scalar', entityType: 'scene', mirrorField: 'currentSceneName' },
    { field: 'campaignBoardMapId', kind: 'scalar', entityType: 'map' },
    { field: 'partyCharacterIds', kind: 'array', entityType: 'character', mirrorField: 'partyCharacterNames' },
    { field: 'inventoryItemIds', kind: 'array', entityType: 'item' },
    { field: 'revealedCompendiumEntryIds', kind: 'array', entityType: 'compendiumEntry', mirrorField: 'revealedCompendiumEntryNames' },
    { field: 'chapterIds', kind: 'array', entityType: 'chapter' },
    { field: 'activeSessionId', kind: 'scalar', entityType: 'campaignSession' },
    { field: 'activeMapId', kind: 'scalar', entityType: 'map' },
    { field: 'primaryMapId', kind: 'scalar', entityType: 'map' },
    { field: 'mapId', kind: 'scalar', entityType: 'map' },
    { field: 'parentMapId', kind: 'scalar', entityType: 'map' },
    { field: 'childMapIds', kind: 'array', entityType: 'map' },
    { field: 'correspondingLocationId', kind: 'scalar', entityType: 'location' },
    { field: 'relatedMapIds', kind: 'array', entityType: 'map' },
];

const FRONTMATTER_OBJECT_REFERENCE_FIELDS: FrontmatterObjectReferenceFieldConfig[] = [
    { field: 'locationHistory', idKey: 'locationId', entityType: 'location' },
    { field: 'partyState', idKey: 'characterId', entityType: 'character', nameKey: 'characterName' },
    { field: 'groupStandings', idKey: 'groupId', entityType: 'group', nameKey: 'groupName' },
    { field: 'campaignItemEffects', idKey: 'itemId', entityType: 'item', nameKey: 'itemName' },
    { field: 'campaignItemEffects', idKey: 'sceneId', entityType: 'scene', nameKey: 'sceneName' },
    { field: 'campaignItemEffects', idKey: 'characterId', entityType: 'character', nameKey: 'characterName' },
    { field: 'campaignItemEffects', idKey: 'compendiumEntryId', entityType: 'compendiumEntry', nameKey: 'compendiumEntryName' },
    { field: 'campaignItemEffects', idKey: 'groupId', entityType: 'group', nameKey: 'groupName' },
    {
        field: 'entityRefs',
        idKey: 'entityId',
        nameKey: 'entityName',
        entityType: (entry) => {
            const rawType = (typeof entry?.entityType === 'string' ? entry.entityType : '').trim().toLowerCase();
            if (rawType === 'character') return 'character';
            if (rawType === 'location') return 'location';
            if (rawType === 'event') return 'event';
            if (rawType === 'item') return 'item';
            if (rawType === 'scene') return 'scene';
            if (rawType === 'culture') return 'culture';
            if (rawType === 'economy') return 'economy';
            if (rawType === 'group') return 'group';
            if (rawType === 'reference') return 'reference';
            if (rawType === 'magicsystem') return 'magicSystem';
            if (rawType === 'compendiumentry') return 'compendiumEntry';
            return null;
        }
    },
    { field: 'mapBindings', idKey: 'mapId', entityType: 'map', nameKey: 'mapName' },
];

const FRONTMATTER_LINK_ONLY_SCALAR_FIELDS = new Set([
    'location',
    // currentOwner stays listed so a legacy note's scalar is unwrapped before
    // parseFile hoists it into owners.
    'currentOwner',
    'creator',
    'currentLocation',
    'povCharacter',
    'navigatesToScene',
    'useRequiresLocation',
    'linkedCulture',
    'parentGroup',
    'parentCulture',
    'triggeredByItem',
    'parentLocation',
]);

/**
 * Plugin settings interface defining all configurable options
 * These settings are persisted in Obsidian's data.json file
 */
 interface StorytellerSuiteSettings {
    stories: Story[]; // List of all stories
    activeStoryId: string; // Currently selected story
    /** User-installed portable calendar systems. */
    calendarSystems?: import('./calendar/types').CalendarSystem[];
    /** User-installed portable timeline appearance themes. */
    timelineThemes?: import('./calendar/TimelineDocuments').TimelineTheme[];
    /** Map Ink presets the user saved from the drawing inspector. Only the Map Ink host adds or replaces entries. */
    inkPresets: import('./leaflet/ink/styles').InkPreset[];
    /** Map Ink: new items scale with the map (on) or keep their size on screen (off). */
    inkScaleWithMap: boolean;
    /** Map Ink: the font for new text. */
    inkTextFont: 'serif' | 'sans' | 'hand' | 'mono';
    galleryUploadFolder: string; // New setting for uploads
    galleryData: GalleryData; // Store gallery metadata here
    galleryWatchFolder?: string; // Folder to auto-scan for images
    /** Gallery visibility mode. Defaults to vault for backward compatibility. */
    galleryScopeMode?: 'vault' | 'book';
    /** In scoped mode, include images from these stories alongside the active story. */
    gallerySharedStoryIds?: string[];
    /** Cache of groups backed by notes in the configured story folders. */
    groups: Group[];
    /** Unmatched settings records kept for manual recovery, never written to notes automatically. */
    groupRecovery?: Group[];
    /** Whether to show the tutorial section in settings */
    showTutorial: boolean;
    /** Whether the first-run onboarding guide has already been shown */
    hasCompletedOnboarding?: boolean;
    /** Last plugin version whose update notes were shown to the user */
    lastSeenReleaseNotesVersion?: string;
    /** UI language setting */
    language: string;
    /** When true, use user-provided folders instead of generated story folders */
    enableCustomEntityFolders?: boolean;
    /** Optional per-entity custom folders (used when enableCustomEntityFolders is true) */
    /** Optional story root folder template. Supports {storyName}, {storySlug}, {storyId} */
    storyRootFolderTemplate?: string;
    characterFolderPath?: string;
    locationFolderPath?: string;
    eventFolderPath?: string;
    itemFolderPath?: string;
    referenceFolderPath?: string;
    chapterFolderPath?: string;
    sceneFolderPath?: string;
    mapFolderPath?: string;
    /** When true, avoid nested Stories/StoryName structure and use a single base */
    enableOneStoryMode?: boolean;
    /** Base folder used when one-story mode is enabled (defaults to 'StorytellerSuite') */
    oneStoryBaseFolder?: string;
     /** Optional override for "today" used in timeline and relative parsing (ISO string yyyy-MM-dd or full ISO) */
     customTodayISO?: string;
     /** Timeline defaults */
     defaultTimelineGroupMode?: TimelineGroupMode;
     defaultTimelineZoomPreset?: 'none' | 'decade' | 'century' | 'fit';
     defaultTimelineStack?: boolean;
     defaultTimelineDensity?: number; // 0..100
     showTimelineLegend?: boolean;
     /** Gantt mode specific settings */
     ganttShowProgressBars?: boolean; // Show progress bar overlays in Gantt view
     ganttDefaultDuration?: number; // Default duration in days for events without end date in Gantt
     ganttArrowStyle?: 'solid' | 'dashed' | 'dotted'; // Arrow style for dependencies
     /** When false (default), block external http/https images. */
     allowRemoteImages?: boolean;
    /** Internal: set after first-run sanitization to avoid repeating it */
    sanitizedSeedData?: boolean;
    /** How to serialize customFields into frontmatter */
    customFieldsMode?: 'flatten' | 'nested';
    /** Internal: set after relationships migration to avoid repeating it */
    relationshipsMigrated?: boolean;
    /** Internal: set after backfilling bidirectional links (v2.0). Legacy boolean — superseded by bidirectionalLinksBackfilledVersion */
    bidirectionalLinksBackfilled?: boolean;
    /** Internal: last plugin version that ran the bidirectional link backfill */
    bidirectionalLinksBackfilledVersion?: string;
    /** Internal: last plugin version that repaired stale location entityRefs */
    staleEntityRefsPrunedVersion?: string;
    /** Internal: last plugin version that backfilled top-level entityType frontmatter */
    entityTypeBackfilledVersion?: string;
    /** Network graph view zoom level (saved per session) */
    networkGraphZoom?: number;
    /** Network graph view pan position (saved per session) */
    networkGraphPan?: { x: number; y: number };
    /** Network graph colour mode, layers, layout and legend; see GraphAppearance. */
    networkGraphDisplay?: Partial<GraphDisplayOptions>;
    /** Keys of implied-link suggestions the user dismissed in the graph view (see RelationshipSuggestions.ts) */
    dismissedLinkSuggestions?: string[];

    /** Story board settings */
    storyBoardLayout?: 'chapters' | 'timeline' | 'status';
    storyBoardCardWidth?: number;
    storyBoardCardHeight?: number;
    storyBoardColorBy?: 'status' | 'chapter' | 'none';
    storyBoardShowEdges?: boolean;

    /** Map settings */
    enableFrontmatterMarkers?: boolean;
    /** When enabled, location pins open their corresponding map instead of the location note */
    locationPinsOpenMap?: boolean;
    /** Persisted map view states (zoom/center) per map ID */
    mapViewStates?: Record<string, { zoom: number; center: { lat: number; lng: number } }>;
    /** When true, disables global Leaflet exposure to prevent conflicts with standalone Obsidian Leaflet plugin */
    disableLeafletGlobalExposure?: boolean;

    /** Timeline watch settings for vault note inclusion */
    timelineWatchProperty?: string;
    timelineWatchTag?: string;

    /** Timeline icons: frontmatter key read and written for an event or scene icon (default `icon`) */
    timelineIconProperty?: string;
    /** Frontmatter key for the icon colour. Empty means derived from the icon key (`icon` gives `iconColor`) */
    timelineIconColorProperty?: string;
    /** Draw icons on timeline markers, cards and tooltips */
    timelineShowIcons?: boolean;
    /** Show the cover image as a round thumbnail when an entity has no icon */
    timelineUseCoverImage?: boolean;
    /** Recently picked icon values, newest first (used by the icon picker) */
    iconPickerRecent?: string[];

    /** Timeline & Causality */
    timelineForks?: TimelineFork[];
    causalityLinks?: CausalityLink[];
    timelineConflicts?: TimelineConflict[];
    timelineEras?: TimelineEra[];
    timelineTracks?: TimelineTrack[];
    /**
     * Whether eras, tracks and branches have been moved out of the arrays above
     * and into vault notes. Set once by the migration; nothing reads both
     * sources at the same time.
     */
    timelineEntitiesInNotes?: boolean;
    /** The settings arrays as they stood before the migration, kept as the undo. */
    timelineEntityBackup?: {
        migratedAt: string;
        eras: TimelineEra[];
        tracks: TimelineTrack[];
        forks: TimelineFork[];
    };
    /** The user closed the migration prompt without answering, so stop opening it. */
    timelineMigrationDeferred?: boolean;
    enableAdvancedTimeline?: boolean;
    autoDetectConflicts?: boolean;

    /** Analytics */
    analyticsEnabled?: boolean;
    analyticsData?: StoryAnalytics;
    writingSessions?: WritingSession[];
    pacingAnalysis?: PacingAnalysis;
    trackWritingSessions?: boolean;

    /**
     * Entity modal fields the user has turned off, keyed by entity type.
     * Presentation only: a hidden field keeps whatever value it already holds.
     */
    hiddenModalFields?: Record<string, string[]>;

    /**
     * Entity type -> body-section fields (e.g. "description") stored as a
     * frontmatter property instead of a `## Heading` section. Empty means every
     * field stays a section, as before. See utils/SectionFieldPlacement.ts.
     */
    sectionFieldsInFrontmatter?: Record<string, string[]>;
    /** Entity type -> section fields switched back from properties to sections (see SectionFieldPlacement.ts) */
    sectionFieldsReleasedToBody?: Record<string, string[]>;

    /** World-Building */
    enableWorldBuilding?: boolean;
    cultureFolderPath?: string;
    economyFolderPath?: string;
    factionFolderPath?: string;
    magicSystemFolderPath?: string;
    groupFolderPath?: string;
    compendiumFolderPath?: string;
    bookFolderPath?: string;
    sessionsFolderPath?: string;
    eraFolderPath?: string;
    trackFolderPath?: string;
    branchFolderPath?: string;

    /** Sensory Profiles */
    enableSensoryProfiles?: boolean;
    sensoryProfiles?: LocationSensoryProfile[];

    /** Dashboard tab visibility - array of tab IDs to hide */
    hiddenDashboardTabs?: string[];
    /** Entity type → custom field names pre-added to every newly created entity */
    defaultCustomFields?: Record<string, string[]>;
    /** Entity type → typed fields the entity modal asks for (see CustomFieldDefinitions.ts) */
    customFieldDefinitions?: Record<string, CustomFieldDefinition[]>;

    /** Dashboard tab order - persisted array of tab IDs in user-defined order */
    dashboardTabOrder?: string[];

    /** Show accent borders and color strips in the dashboard UI */
    dashboardAccentBorders?: boolean;

    /** Template system settings */
    templateStorageFolder?: string;
    showBuiltInTemplates?: boolean;
    showCommunityTemplates?: boolean;

    /** Disable automatic folder creation on startup */
    disableAutoFolderCreation?: boolean;
    
    /** Default templates per entity type - template ID keyed by entity type */
    defaultTemplates?: Record<string, string>;

    /** Image tiling settings */
    tiling?: {
        autoGenerateThreshold: number;      // Default: 2000px
        tileSize: number;                   // Default: 256px
        showProgressNotifications: boolean; // Default: true
    };

    // ============================================================
    // Manuscript & Compile System Settings (Longform-inspired)
    // ============================================================
    
    /** Story drafts for manuscript management */
    storyDrafts?: import('./types').StoryDraft[];
    
    /** Currently active draft ID */
    activeDraftId?: string;
    
    /** Compile workflows */
    compileWorkflows?: import('./types').CompileWorkflow[];
    
    /** Default compile workflow name */
    defaultCompileWorkflow?: string;
    
    /** Daily word count goal */
    dailyWordCountGoal?: number;

    /** Folder paths that count toward the daily writing goal. Empty means all markdown files. */
    dailyWordCountGoalFolders?: string[];
    
    /** Whether to show word count in status bar */
    showWordCountInStatusBar?: boolean;
    
    /** Whether to notify when word count goal is reached */
    notifyOnGoalReached?: boolean;
    
    /** Whether to count word deletions toward goal */
    countDeletionsForGoal?: boolean;
    
    /** Daily writing statistics */
    dailyWritingStats?: import('./types').DailyWritingStats[];
    
    /** User compile scripts folder path */
    compileScriptsFolder?: string;
    
    /** Default manuscript output folder */
    manuscriptOutputFolder?: string;

    /** User-defined custom compile steps (JavaScript) */
    customCompileSteps?: import('./types').CustomCompileStepDef[];

    /**
     * Allow custom compile steps to execute their JavaScript.
     * Off by default: step code lives in synced settings, so enabling it runs
     * arbitrary JS from data that can travel between devices/imports.
     */
    enableCustomCompileJs?: boolean;

    /**
     * Interface layout override. 'auto' detects from the platform; the rest
     * force a layout for convertibles (Surface etc.) where detection flips.
     */
    interfaceMode?: import('./utils/PlatformUtils').InterfaceLayoutOverride;

    /** Whether to prompt when a new .md file appears in the scene folder */
    promptNewSceneFiles?: boolean;

    /** User-defined custom character sheet HTML templates */
    characterSheetTemplates?: import('./utils/CharacterSheetTemplates').CustomSheetTemplate[];
    /** ID of the default character sheet template ('classic' if unset) */
    defaultCharacterSheetTemplateId?: string;
}

/**
 * Default plugin settings - used on first install or when settings are missing
 */
 const DEFAULT_SETTINGS: StorytellerSuiteSettings = {
    stories: [],
    inkPresets: [],
    inkScaleWithMap: true,
    inkTextFont: 'serif',
    activeStoryId: '',
    galleryUploadFolder: 'StorytellerSuite/GalleryUploads',
    galleryData: { images: [] },
    galleryWatchFolder: '',
    galleryScopeMode: 'vault',
    gallerySharedStoryIds: [],
    groups: [],
    showTutorial: true,
    hasCompletedOnboarding: false,
    lastSeenReleaseNotesVersion: '',
    language: 'en',
    enableCustomEntityFolders: false,
    storyRootFolderTemplate: '',
    characterFolderPath: '',
    locationFolderPath: '',
    eventFolderPath: '',
    itemFolderPath: '',
    referenceFolderPath: '',
    chapterFolderPath: '',
    sceneFolderPath: '',
    mapFolderPath: '',
    hiddenModalFields: {},
    sectionFieldsInFrontmatter: {},
    sectionFieldsReleasedToBody: {},
    groupFolderPath: '',
    compendiumFolderPath: '',
    bookFolderPath: '',
    sessionsFolderPath: '',
    eraFolderPath: '',
    trackFolderPath: '',
    branchFolderPath: '',
    enableOneStoryMode: false,
    oneStoryBaseFolder: 'StorytellerSuite',
    customTodayISO: undefined,
    defaultTimelineGroupMode: 'location',
    defaultTimelineZoomPreset: 'none',
    defaultTimelineStack: true,
    defaultTimelineDensity: 50,
    showTimelineLegend: true,
    ganttShowProgressBars: true,
    ganttDefaultDuration: 1,
    ganttArrowStyle: 'solid',
    allowRemoteImages: true,
    sanitizedSeedData: false,
    enableFrontmatterMarkers: false,
    locationPinsOpenMap: false,
    mapViewStates: {},
    customFieldsMode: 'flatten',
    relationshipsMigrated: false,
    bidirectionalLinksBackfilled: false,
    bidirectionalLinksBackfilledVersion: '',
    staleEntityRefsPrunedVersion: '',
    entityTypeBackfilledVersion: '',
    timelineWatchProperty: 'timeline-date',
    timelineWatchTag: 'timeline',
    timelineIconProperty: 'icon',
    timelineIconColorProperty: '',
    timelineShowIcons: true,
    timelineUseCoverImage: true,
    iconPickerRecent: [],
    timelineForks: [],
    causalityLinks: [],
    timelineConflicts: [],
    timelineEras: [],
    timelineTracks: [],
    timelineEntitiesInNotes: false,
    timelineMigrationDeferred: false,
    enableAdvancedTimeline: false,
    autoDetectConflicts: true,
    analyticsEnabled: false,
    writingSessions: [],
    trackWritingSessions: false,
    enableWorldBuilding: true,
    cultureFolderPath: '',
    economyFolderPath: '',
    factionFolderPath: '',
    magicSystemFolderPath: '',
    enableSensoryProfiles: true,
    hiddenDashboardTabs: [],
    defaultCustomFields: {},
    customFieldDefinitions: {},
    templateStorageFolder: 'StorytellerSuite/Templates',
    showBuiltInTemplates: true,
    showCommunityTemplates: false,
    disableAutoFolderCreation: false,
    defaultTemplates: {},
    tiling: {
        autoGenerateThreshold: 2000,  // Generate tiles for images > 2000x2000px
        tileSize: 256,                 // Standard tile size
        showProgressNotifications: true // Show progress during generation
    },
    // Manuscript & Compile defaults
    storyDrafts: [],
    activeDraftId: undefined,
    compileWorkflows: [],
    defaultCompileWorkflow: 'reader-draft-workflow',
    dailyWordCountGoal: 1000,
    dailyWordCountGoalFolders: [],
    showWordCountInStatusBar: true,
    notifyOnGoalReached: true,
    countDeletionsForGoal: false,
    dailyWritingStats: [],
    dashboardAccentBorders: false,
    compileScriptsFolder: 'StorytellerSuite/CompileScripts',
    manuscriptOutputFolder: 'StorytellerSuite/Manuscripts',
    disableLeafletGlobalExposure: false,
    characterSheetTemplates: [],
    defaultCharacterSheetTemplateId: 'classic',
    customCompileSteps: [],
    enableCustomCompileJs: false,
    interfaceMode: 'auto',
    promptNewSceneFiles: true,
}

/**
 * Main plugin class for Storyteller suite
 * Manages storytelling entities (characters, locations, events) and provides
 * a unified dashboard interface for story management
 */
export default class StorytellerSuitePlugin extends Plugin {
	/** Shows "event saved with conflicts" once per burst of saves (see ConflictNoticeBatcher). */
	private readonly conflictNotices = new ConflictNoticeBatcher(
		(message, duration) => { new Notice(message, duration); },
		{ set: (fn, ms) => window.setTimeout(fn, ms), clear: handle => window.clearTimeout(handle) },
	);
    /** What the DM has pushed to the player screen this run. */
    playerScreen = new PlayerScreenBus();
    /** Quick guard to ensure an active story exists before creation actions. */
    private ensureActiveStoryOrGuide(): boolean {
        if (!this.getActiveStory()) {
            new Notice(t('selectOrCreateStoryFirst'));
            return false;
        }
        return true;
    }
    /** Build a resolver using current settings */
    /**
     * A resolver bound to one specific story rather than the active one.
     *
     * The migration files a settings row into the story that owns it, which is
     * not necessarily the story that happens to be open.
     */
    public getFolderResolverForStory(storyId: string | undefined): FolderResolver {
        return this.buildFolderResolver(() =>
            storyId ? this.settings.stories.find(story => story.id === storyId) : this.getActiveStory()
        );
    }

    public getFolderResolver(): FolderResolver {
        return this.buildFolderResolver(() => this.getActiveStory());
    }

    private buildFolderResolver(getStory: () => Story | undefined): FolderResolver {
        const options: FolderResolverOptions = {
            enableCustomEntityFolders: this.settings.enableCustomEntityFolders,
            storyRootFolderTemplate: this.settings.storyRootFolderTemplate,
            characterFolderPath: this.settings.characterFolderPath,
            locationFolderPath: this.settings.locationFolderPath,
            eventFolderPath: this.settings.eventFolderPath,
            itemFolderPath: this.settings.itemFolderPath,
            referenceFolderPath: this.settings.referenceFolderPath,
            chapterFolderPath: this.settings.chapterFolderPath,
            sceneFolderPath: this.settings.sceneFolderPath,
            mapFolderPath: this.settings.mapFolderPath,
            cultureFolderPath: this.settings.cultureFolderPath,
            economyFolderPath: this.settings.economyFolderPath,
            factionFolderPath: this.settings.factionFolderPath,
            magicSystemFolderPath: this.settings.magicSystemFolderPath,
            groupFolderPath: this.settings.groupFolderPath,
            compendiumFolderPath: this.settings.compendiumFolderPath,
            bookFolderPath: this.settings.bookFolderPath,
            sessionsFolderPath: this.settings.sessionsFolderPath,
            eraFolderPath: this.settings.eraFolderPath,
            trackFolderPath: this.settings.trackFolderPath,
            branchFolderPath: this.settings.branchFolderPath,
            enableOneStoryMode: this.settings.enableOneStoryMode,
            oneStoryBaseFolder: this.settings.oneStoryBaseFolder,
        };
        return new FolderResolver(options, getStory);
    }

    /**
     * Normalize custom fields for a loaded entity so UI works from a single source of truth.
     * - Moves non-whitelisted, scalar string keys into `customFields`
     * - Deduplicates keys in a case-insensitive way
     * - Preserves values without overriding existing `customFields` entries
     */
    private normalizeEntityCustomFields<T extends { customFields?: Record<string, string> }>(
        entityType: 'character' | 'location' | 'event' | 'item' | 'map' | 'culture' | 'economy' | 'magicSystem',
        entity: T
    ): T {
        if (!entity) return entity;
        // Sweep logic lives in CustomFieldDefinitions.ts so it can be tested
        // directly. Defined fields are excluded so they stay top-level.
        sweepCustomFieldsOnRead(
            entityType,
            entity,
            this.getCustomFieldDefinitions(entityType),
            getFrontmatterSectionFields(this.settings.sectionFieldsInFrontmatter, entityType)
        );
        return entity;
    }

    /** Sanitised typed-field definitions for an entity type (invalid entries dropped). */
    getCustomFieldDefinitions(entityType: EntityType): CustomFieldDefinition[] {
        return sanitizeCustomFieldDefinitions(entityType, this.settings.customFieldDefinitions?.[entityType]);
    }

    /** Body-section fields this vault stores as frontmatter for an entity type. */
    getSectionFrontmatterFields(entityType: EntityType): string[] {
        return getFrontmatterSectionFields(this.settings.sectionFieldsInFrontmatter, entityType);
    }

    /** Default custom field names that are safe to seed into a new entity of this type. */
    getSeedableDefaultCustomFields(entityType: EntityType): string[] {
        return checkDefaultCustomFieldNames(
            entityType,
            this.settings.defaultCustomFields?.[entityType] ?? [],
            this.getCustomFieldDefinitions(entityType),
            this.getSectionFrontmatterFields(entityType)
        ).accepted;
    }

    /**
     * Names of the entities a link or links field can point at, for the active
     * story. Each list method already resolves the story folder.
     */
    async listCustomFieldTargetNames(target: string): Promise<string[]> {
        const load = async (): Promise<Array<{ name?: string }>> => {
            switch (target) {
                case 'character': return this.listCharacters();
                case 'location': return this.listLocations();
                case 'event': return this.listEvents();
                case 'item': return this.listPlotItems();
                case 'culture': return this.listCultures();
                case 'economy': return this.listEconomies();
                case 'magicSystem': return this.listMagicSystems();
                case 'compendiumEntry': return this.listCompendiumEntries();
                case 'book': return this.listBooks();
                case 'chapter': return this.listChapters();
                case 'scene': return this.listScenes();
                case 'map': return this.listMaps();
                case 'reference': return this.listReferences();
                default: return [];
            }
        };
        try {
            const names = (await load())
                .map(entity => (typeof entity.name === 'string' ? entity.name.trim() : ''))
                .filter(name => name.length > 0);
            return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
        } catch {
            return [];
        }
    }

    /** Resolve all folders; if any error, return a summary message for the user. */
    private resolveAllEntityFoldersOrExplain(): { ok: boolean; results: ReturnType<FolderResolver['resolveAll']>; message?: string } {
        const resolver = this.getFolderResolver();
        const results = resolver.resolveAll();
        const errors: string[] = [];
        for (const [k, v] of Object.entries(results)) {
            if (v.error) errors.push(`${k}: ${v.error}`);
        }
        if (errors.length > 0) {
            const message = errors.some(e => e.includes('No active story'))
                ? 'Custom folders reference {story*}, but no active story is selected. Select or create an active story, then rescan.'
                : `Could not resolve some folders:\n${errors.join('\n')}`;
            return { ok: false, results, message };
        }
        return { ok: true, results };
    }
	settings: StorytellerSuiteSettings;
    private folderResolver: FolderResolver | null = null;
    templateManager: TemplateStorageManager;
    templateNoteManager: TemplateNoteManager;
    trackManager: TimelineTrackManager;
    /** Eras, tracks and branches as vault notes, with a synchronous read cache. */
    timelineEntities: TimelineEntityStore = new TimelineEntityStore(this);
    eraManager: EraManager;
    private warnedMissingNameFiles: Set<string> = new Set();
    private warnedMalformedFiles: Set<string> = new Set();
    private groupVaultSyncTimer: number | null = null;
    private groupNotePaths = new Map<string, string>();
    private groupNotesRevision = 0;
    private deferredStartupMaintenanceTimer: number | null = null;
    private frontmatterReferenceIndexCache: Map<string, Promise<FrontmatterReferenceIndex>> = new Map();
    private legacyModalLayoutObserver: MutationObserver | null = null;

    /** Word count tracker — Longform-compatible goal tracking */
    wordTracker: WordCountTracker;

    /** Status bar element showing live word count + daily goal */
    private statusBarWordCountEl: HTMLElement | null = null;
    private activeWritingSessionFilePath: string | null = null;
    private writingSessionTransition: Promise<void> = Promise.resolve();

    // Mobile/tablet orientation and resize handlers
    private orientationChangeHandler: (() => void) | null = null;
    private resizeHandler: (() => void) | null = null;

    private getGroupFolders(): Map<string, string> {
        const folders = new Map<string, string>();
        for (const story of this.settings.stories) {
            const { path } = this.getFolderResolverForStory(story.id).tryGetEntityFolder('group');
            if (path) folders.set(story.id, normalizePath(path));
        }
        return folders;
    }

    private isLikelyGroupMarkdownPath(path?: string): boolean {
        if (!path || !path.toLowerCase().endsWith('.md')) return false;
        const normalizedPath = normalizePath(path);
        return Array.from(this.getGroupFolders().values()).some(folder => normalizedPath.startsWith(`${folder}/`));
    }

    private scheduleGroupVaultSync(delayMs = 450): void {
        this.groupNotesRevision++;
        if (this.groupVaultSyncTimer !== null) {
            window.clearTimeout(this.groupVaultSyncTimer);
        }
        this.groupVaultSyncTimer = window.setTimeout(() => {
            this.groupVaultSyncTimer = null;
            void this.syncGroupsFromVault();
        }, delayMs);
    }

    /** Sanitize the one-story base folder so it is vault-relative and never a leading slash. */
    private sanitizeBaseFolderPath(input?: string): string {
        if (!input) return '';
        const raw = input.trim();
        if (raw === '/' || raw === '\\') return '';
        const stripped = raw.replace(/^[\\/]+/, '').replace(/[\\/]+$/, '');
        if (!stripped) return '';
        return normalizePath(stripped);
    }

    /**
     * The plugin's notion of "today": `override` (an embedded timeline's
     * `today:`), else the active story's own today, else the plugin-wide custom
     * today, else the system clock. Each is read the way the timeline reads an
     * event date in the active story, so a date in its own calendar works.
     * Unreadable text falls through to the next level; the places that take it
     * say so when it is entered.
     */
    getReferenceTodayDate(override?: string): Date {
        const story = this.settings.stories?.find(s => s.id === this.settings.activeStoryId);
        const calendar = new CalendarRegistry(this).calendarFor(story);
        return resolveReferenceToday([override, story?.customToday, this.settings.customTodayISO], calendar);
    }

    /** Set a story's own today, or clear it with blank text, and redraw every timeline. */
    async setStoryToday(storyId: string, text: string | undefined): Promise<void> {
        const story = this.settings.stories.find(s => s.id === storyId);
        if (!story) throw new Error('Story not found');
        story.customToday = text?.trim() || undefined;
        await this.saveSettings();
        this.refreshTimelineViews();
    }

	/**
	 * Helper: Get the currently active story object
	 */
	getActiveStory(): Story | undefined {
		return this.settings.stories.find(s => s.id === this.settings.activeStoryId);
	}

	/**
	 * Helper: Get the folder path for a given entity type in the active story
	 */
    getEntityFolder(type: EntityFolderType, context?: { bookName?: string }): string {
        const resolver = this.getFolderResolver();
        return resolver.getEntityFolder(type, context);
    }

    /** Non-throwing folder resolution, for readers that must survive having no active story. */
    tryGetEntityFolder(type: EntityFolderType, context?: { bookName?: string }): { path?: string; error?: string } {
        return this.getFolderResolver().tryGetEntityFolder(type, context);
    }

    /**
     * Helper: Get the active story's root folder for story-relative exports and compile steps.
     */
    getStoryRootFolder(): string {
        const resolver = this.getFolderResolver();
        return resolver.getStoryRootFolder();
    }

    private invalidateFrontmatterReferenceIndexes(): void {
        this.frontmatterReferenceIndexCache.clear();
    }

    /** After a bulk change to entity notes (e.g. importing existing notes): drop cached indexes and tell views. */
    refreshEntitiesAfterBulkChange(): void {
        this.invalidateFrontmatterReferenceIndexes();
        this.app.workspace.trigger('storyteller:entities-changed');
    }

    private stripWikiLinkValue(value: unknown): string | undefined {
        return stripWikiLink(value);
    }

    /**
     * Canonicalize wiki-link fields in a frontmatter object: strip any
     * existing brackets/aliases/anchors, then re-wrap in `[[Name]]` for
     * WIKI_LINK_ARRAY_FIELDS / WIKI_LINK_SCALAR_FIELDS. Matches the shape
     * `buildFrontmatter` produces during normal saves so backfill writes
     * stay consistent with the rest of the plugin.
     */
    private canonicalizeWikiLinkFields(data: Record<string, unknown>): void {
        for (const field of WIKI_LINK_ARRAY_FIELDS) {
            const value = data[field];
            if (!Array.isArray(value)) continue;
            data[field] = value
                .map(v => stripWikiLink(v))
                .filter((v): v is string => Boolean(v))
                .map(v => `[[${v}]]`);
        }
        for (const field of WIKI_LINK_SCALAR_FIELDS) {
            const stripped = stripWikiLink(data[field]);
            if (stripped) data[field] = `[[${stripped}]]`;
        }
    }

    private async getRawFrontmatterForFile(file: TFile): Promise<Record<string, unknown> | undefined> {
        const cache = this.app.metadataCache.getFileCache(file);
        const cachedFrontmatter = cache?.frontmatter;
        if (cachedFrontmatter && Object.keys(cachedFrontmatter).length > 0) {
            return cachedFrontmatter;
        }
        try {
            const content = await this.app.vault.cachedRead(file);
            return parseFrontmatterFromContent(content);
        } catch {
            return cachedFrontmatter;
        }
    }

    private async getReferenceScanPaths(entityType: EntityFolderType, storyId?: string): Promise<string[]> {
        const resolver = this.getFolderResolverForStory(storyId);
        const paths = new Set<string>();
        const addPath = (path?: string) => {
            if (!path) return;
            paths.add(normalizePath(path).replace(/\/+$/, ''));
        };

        if (entityType === 'chapter' && resolver.usesBookName('chapter')) {
            addPath(resolver.getEntityFolder('chapter', { bookName: '' }));
            const books = await this.listBooks().catch(() => [] as Book[]);
            books.forEach(book => addPath(resolver.getEntityFolder('chapter', { bookName: book.name })));
            return Array.from(paths);
        }

        if (entityType === 'scene' && resolver.usesBookName('scene')) {
            addPath(resolver.getEntityFolder('scene', { bookName: '' }));
            const books = await this.listBooks().catch(() => [] as Book[]);
            books.forEach(book => addPath(resolver.getEntityFolder('scene', { bookName: book.name })));
            return Array.from(paths);
        }

        addPath(resolver.getEntityFolder(entityType));
        return Array.from(paths);
    }

    private upgradeLegacyModalLayouts(root: ParentNode = activeDocument.body): void {
        const containers = root.instanceOf(HTMLElement) && root.matches('.modal-content')
            ? [root]
            : Array.from(root.querySelectorAll?.('.modal-content') ?? []);

        for (const contentEl of containers) {
            if (!contentEl.instanceOf(HTMLElement)) continue;
            const modalEl = contentEl.closest('.modal');
            if (!modalEl?.instanceOf(HTMLElement)) continue;
            upgradeLegacyModalLayout(contentEl, modalEl);
        }
    }

    private startLegacyModalLayoutObserver(): void {
        this.legacyModalLayoutObserver?.disconnect();
        this.legacyModalLayoutObserver = new MutationObserver((mutations) => {
            for (const mutation of mutations) {
                for (const node of Array.from(mutation.addedNodes)) {
                    if (!node.instanceOf(HTMLElement)) continue;
                    if (node.matches('.modal-content')) {
                        this.upgradeLegacyModalLayouts(node);
                        continue;
                    }
                    this.upgradeLegacyModalLayouts(node);
                }
            }
        });
        this.legacyModalLayoutObserver.observe(activeDocument.body, { childList: true, subtree: true });
        this.upgradeLegacyModalLayouts(activeDocument.body);
    }

    private async getFrontmatterReferenceIndex(entityType: EntityFolderType, storyId?: string): Promise<FrontmatterReferenceIndex> {
        const owner = storyId ?? this.getActiveStory()?.id;
        const cacheKey = `${owner ?? 'no-story'}:${entityType}`;
        const cached = this.frontmatterReferenceIndexCache.get(cacheKey);
        if (cached) return cached;

        const promise = (async (): Promise<FrontmatterReferenceIndex> => {
            const idToName = new Map<string, string>();
            const nameToId = new Map<string, string>();
            const lowerNameToId = new Map<string, string>();

            const addEntry = (nameValue: unknown, idValue?: unknown) => {
                const name = this.stripWikiLinkValue(nameValue);
                if (!name) return;
                const id = this.stripWikiLinkValue(idValue) ?? name;
                if (!idToName.has(id)) idToName.set(id, name);
                if (!nameToId.has(name)) nameToId.set(name, id);
                const lower = name.toLowerCase();
                if (!lowerNameToId.has(lower)) lowerNameToId.set(lower, id);
            };

            if (entityType === 'group') {
                this.settings.groups.filter(group => group.storyId === owner).forEach(group => addEntry(group.name, group.id));
                return { idToName, nameToId, lowerNameToId };
            }

            const scanPaths = await this.getReferenceScanPaths(entityType, owner);
            if (scanPaths.length === 0) return { idToName, nameToId, lowerNameToId };

            const files = this.app.vault.getMarkdownFiles().filter(file => {
                const path = normalizePath(file.path);
                return scanPaths.some(folder => path.startsWith(`${folder}/`));
            });

            for (const file of files) {
                const frontmatter = await this.getRawFrontmatterForFile(file);
                const name = frontmatter?.['name'] ?? file.basename;
                const id = frontmatter?.['id'];
                addEntry(name, id);
            }

            return { idToName, nameToId, lowerNameToId };
        })();

        this.frontmatterReferenceIndexCache.set(cacheKey, promise);
        return promise;
    }

    private async resolveFrontmatterReferenceName(
        entityType: EntityFolderType,
        rawValue: unknown,
        fallbackName?: unknown,
        storyId?: string
    ): Promise<string | undefined> {
        const value = this.stripWikiLinkValue(rawValue);
        const fallback = this.stripWikiLinkValue(fallbackName);
        const index = await this.getFrontmatterReferenceIndex(entityType, storyId);

        const fromName = (candidate: string): string | undefined => {
            const resolvedId =
                index.nameToId.get(candidate) ??
                index.lowerNameToId.get(candidate.toLowerCase());
            if (!resolvedId) return undefined;
            return index.idToName.get(resolvedId) ?? candidate;
        };

        if (value) {
            if (index.idToName.has(value)) return index.idToName.get(value);
            const named = fromName(value);
            if (named) return named;
        }
        if (fallback) {
            if (index.idToName.has(fallback)) return index.idToName.get(fallback);
            const named = fromName(fallback);
            if (named) return named;
        }
        return value ?? fallback ?? undefined;
    }

    private async resolveFrontmatterReferenceId(
        entityType: EntityFolderType,
        rawValue: unknown,
        fallbackName?: unknown,
        storyId?: string
    ): Promise<string | undefined> {
        const value = this.stripWikiLinkValue(rawValue);
        const fallback = this.stripWikiLinkValue(fallbackName);
        const index = await this.getFrontmatterReferenceIndex(entityType, storyId);

        const fromName = (candidate: string): string | undefined =>
            index.nameToId.get(candidate) ??
            index.lowerNameToId.get(candidate.toLowerCase());

        if (value) {
            if (index.idToName.has(value)) return value;
            const resolved = fromName(value);
            if (resolved) return resolved;
        }
        if (fallback) {
            if (index.idToName.has(fallback)) return fallback;
            const resolved = fromName(fallback);
            if (resolved) return resolved;
        }
        return value ?? fallback ?? undefined;
    }

    private async serializeFrontmatterEntityReferences(
        source: Record<string, unknown>
    ): Promise<{ source: Record<string, unknown>; omitOriginalKeys: Set<string> }> {
        this.invalidateFrontmatterReferenceIndexes();
        const serialized: Record<string, unknown> = { ...source };
        const omitOriginalKeys = new Set<string>();

        for (const config of FRONTMATTER_REFERENCE_FIELDS) {
            if (config.kind === 'scalar') {
                const currentValue = serialized[config.field];
                const mirrorValue = config.mirrorField ? serialized[config.mirrorField] : undefined;
                if (currentValue === undefined && mirrorValue === undefined) continue;
                const resolvedName = await this.resolveFrontmatterReferenceName(
                    config.entityType,
                    currentValue,
                    mirrorValue
                );
                if (resolvedName) {
                    serialized[config.field] = resolvedName;
                    if (config.mirrorField) {
                        delete serialized[config.mirrorField];
                        omitOriginalKeys.add(config.mirrorField);
                    }
                }
                continue;
            }

            const rawArray = Array.isArray(serialized[config.field]) ? serialized[config.field] as unknown[] : [];
            const mirrorArray = config.mirrorField && Array.isArray(serialized[config.mirrorField])
                ? serialized[config.mirrorField] as unknown[]
                : [];
            if (rawArray.length === 0 && mirrorArray.length === 0) continue;

            const resolvedValues: string[] = [];
            const maxLength = Math.max(rawArray.length, mirrorArray.length);
            for (let index = 0; index < maxLength; index++) {
                const resolvedName = await this.resolveFrontmatterReferenceName(
                    config.entityType,
                    rawArray[index],
                    mirrorArray[index]
                );
                if (resolvedName) {
                    resolvedValues.push(resolvedName);
                }
            }

            // An array holding both an id and the name of the same entity
            // resolves to the same display name twice — dedupe so notes don't
            // accumulate double links ([[id]] + [[Name]]) on every save.
            serialized[config.field] = Array.from(new Set(resolvedValues));
            if (config.mirrorField) {
                delete serialized[config.mirrorField];
                omitOriginalKeys.add(config.mirrorField);
            }
        }

        for (const field of FRONTMATTER_LINK_ONLY_SCALAR_FIELDS) {
            const stripped = this.stripWikiLinkValue(serialized[field]);
            if (stripped) serialized[field] = stripped;
        }

        for (const config of FRONTMATTER_OBJECT_REFERENCE_FIELDS) {
            if (!Array.isArray(serialized[config.field])) continue;
            const entries = serialized[config.field] as unknown[];
            serialized[config.field] = await Promise.all(entries.map(async (entry) => {
                if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry;
                const clone: Record<string, unknown> = { ...entry };
                const lookupType =
                    typeof config.entityType === 'function'
                        ? config.entityType(clone)
                        : config.entityType;
                const currentValue = clone[config.idKey];
                const mirrorValue = config.nameKey ? clone[config.nameKey] : undefined;
                if (!lookupType) {
                    const stripped = this.stripWikiLinkValue(currentValue);
                    if (stripped) clone[config.idKey] = stripped;
                    return clone;
                }

                const resolvedName = await this.resolveFrontmatterReferenceName(
                    lookupType,
                    currentValue,
                    mirrorValue
                );
                if (resolvedName) {
                    clone[config.idKey] = `[[${resolvedName}]]`;
                    if (config.nameKey) delete clone[config.nameKey];
                } else {
                    const stripped = this.stripWikiLinkValue(currentValue);
                    if (stripped) clone[config.idKey] = stripped;
                }
                return clone;
            }));
        }

        return { source: serialized, omitOriginalKeys };
    }

    private async normalizeFrontmatterEntityReferences(data: Record<string, unknown>): Promise<void> {
        for (const field of WIKI_LINK_ARRAY_FIELDS) {
            if (Array.isArray(data[field])) {
                data[field] = (data[field] as unknown[])
                    .map(value => this.stripWikiLinkValue(value))
                    .filter((value): value is string => Boolean(value));
            }
        }

        for (const field of WIKI_LINK_SCALAR_FIELDS) {
            const stripped = this.stripWikiLinkValue(data[field]);
            if (stripped) data[field] = stripped;
        }

        for (const field of FRONTMATTER_LINK_ONLY_SCALAR_FIELDS) {
            const stripped = this.stripWikiLinkValue(data[field]);
            if (stripped) data[field] = stripped;
        }

        for (const config of FRONTMATTER_REFERENCE_FIELDS) {
            if (config.kind === 'scalar') {
                const currentValue = data[config.field];
                const mirrorValue = config.mirrorField ? data[config.mirrorField] : undefined;
                if (currentValue === undefined && mirrorValue === undefined) continue;
                const resolvedId = await this.resolveFrontmatterReferenceId(
                    config.entityType,
                    currentValue,
                    mirrorValue
                );
                const resolvedName = await this.resolveFrontmatterReferenceName(
                    config.entityType,
                    currentValue,
                    mirrorValue
                );
                if (resolvedId) data[config.field] = resolvedId;
                if (config.mirrorField && resolvedName) data[config.mirrorField] = resolvedName;
                continue;
            }

            const rawArray = Array.isArray(data[config.field]) ? data[config.field] as unknown[] : [];
            const mirrorArray = config.mirrorField && Array.isArray(data[config.mirrorField])
                ? data[config.mirrorField] as unknown[]
                : [];
            if (rawArray.length === 0 && mirrorArray.length === 0) continue;

            const resolvedIds: string[] = [];
            const resolvedNames: string[] = [];
            const maxLength = Math.max(rawArray.length, mirrorArray.length);
            for (let index = 0; index < maxLength; index++) {
                const resolvedId = await this.resolveFrontmatterReferenceId(
                    config.entityType,
                    rawArray[index],
                    mirrorArray[index]
                );
                const resolvedName = await this.resolveFrontmatterReferenceName(
                    config.entityType,
                    rawArray[index],
                    mirrorArray[index]
                );
                if (resolvedId) resolvedIds.push(resolvedId);
                if (resolvedName) resolvedNames.push(resolvedName);
            }

            // Same-entity duplicates (id form + name form in the source note)
            // collapse to identical resolved values — dedupe on read as well.
            data[config.field] = Array.from(new Set(resolvedIds));
            if (config.mirrorField) data[config.mirrorField] = Array.from(new Set(resolvedNames));
        }

        for (const config of FRONTMATTER_OBJECT_REFERENCE_FIELDS) {
            if (!Array.isArray(data[config.field])) continue;
            const entries = data[config.field] as unknown[];
            data[config.field] = await Promise.all(entries.map(async (entry) => {
                if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry;
                const clone: Record<string, unknown> = { ...entry };
                const lookupType =
                    typeof config.entityType === 'function'
                        ? config.entityType(clone)
                        : config.entityType;
                const currentValue = clone[config.idKey];
                const mirrorValue = config.nameKey ? clone[config.nameKey] : undefined;
                const strippedValue = this.stripWikiLinkValue(currentValue);
                if (strippedValue) clone[config.idKey] = strippedValue;
                if (config.nameKey) {
                    const strippedMirror = this.stripWikiLinkValue(mirrorValue);
                    if (strippedMirror) clone[config.nameKey] = strippedMirror;
                }
                if (!lookupType) return clone;

                const resolvedId = await this.resolveFrontmatterReferenceId(
                    lookupType,
                    clone[config.idKey],
                    config.nameKey ? clone[config.nameKey] : undefined
                );
                const resolvedName = await this.resolveFrontmatterReferenceName(
                    lookupType,
                    clone[config.idKey],
                    config.nameKey ? clone[config.nameKey] : undefined
                );
                if (resolvedId) clone[config.idKey] = resolvedId;
                if (config.nameKey && resolvedName) clone[config.nameKey] = resolvedName;
                return clone;
            }));
        }
    }

    /**
     * Ensure One Story Mode has a seeded story and folders immediately when enabled or base folder changes.
     */
    async initializeOneStoryModeIfNeeded(): Promise<void> {
        if (!this.settings.enableOneStoryMode) return;
        // Seed a default story if none exist
        if ((this.settings.stories?.length ?? 0) === 0) {
            const story = await this.createStory('Single Story', 'Auto-created for One Story Mode');
            this.settings.activeStoryId = story.id;
            await this.saveSettings();
        } else if (!this.getActiveStory()) {
            // If stories exist but none active, pick the first
            const first = this.settings.stories[0];
            if (first) {
                await this.setActiveStory(first.id);
            }
        }

        // Ensure entity folders exist under the current base (unless disabled)
        if (!this.settings.disableAutoFolderCreation) {
            try {
                await this.ensureFolder(this.getEntityFolder('character'));
                await this.ensureFolder(this.getEntityFolder('location'));
                await this.ensureFolder(this.getEntityFolder('event'));
                await this.ensureFolder(this.getEntityFolder('item'));
                await this.ensureFolder(this.getEntityFolder('reference'));
                await this.ensureFolder(this.getEntityFolder('chapter'));
                await this.ensureFolder(this.getEntityFolder('scene'));
                await this.ensureFolder(this.getEntityFolder('group'));
            } catch {
                // Best-effort; errors will surface via Notice in ensureFolder
            }
        }

        // Refresh dashboard if open
        this.refreshDashboardActiveTab();
    }

    /**
     * Produce a filesystem-safe folder name for a story
     */
    private slugifyFolderName(name: string): string {
        if (!name) return '';
        return name
            .replace(/[\\/:"*?<>|#^[\]{}]+/g, '') // remove invalid path chars
            .trim()
            .replace(/\s+/g, ' ')
            .replace(/\s/g, '_');
    }

	/**
	 * Create a new story, add it to settings, and set as active
	 */
    async createStory(name: string, description?: string): Promise<Story> {
		// Generate unique id
		const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
		const created = new Date().toISOString();
		const story: Story = { id, name, created, description };
		this.settings.stories.push(story);
		this.settings.activeStoryId = id;
		await this.saveSettings();
        // Ensure folders using resolver so all modes are respected (custom, one-story, default)
        // Skip if auto folder creation is disabled
        if (!this.settings.disableAutoFolderCreation) {
            await this.ensureFolder(this.getEntityFolder('character'));
            await this.ensureFolder(this.getEntityFolder('location'));
            await this.ensureFolder(this.getEntityFolder('event'));
            await this.ensureFolder(this.getEntityFolder('item'));
            await this.ensureFolder(this.getEntityFolder('reference'));
            await this.ensureFolder(this.getEntityFolder('chapter'));
            await this.ensureFolder(this.getEntityFolder('scene'));
        }
		return story;
	}

	/**
	 * Switch the active story by id
	 */
	async setActiveStory(storyId: string): Promise<void> {
		if (this.settings.stories.find(s => s.id === storyId)) {
			this.settings.activeStoryId = storyId;
			await this.saveSettings();
			// Eras, tracks and branches live in the story's folders, so the
			// cache belongs to the story that was active when it was filled.
			this.timelineEntities.invalidate();
			await this.timelineEntities.refresh();
			// An open timeline is still showing the story that was active a
			// moment ago, and nothing on screen says so. Closing and reopening
			// the view was the only way to catch up.
			this.app.workspace.getLeavesOfType(VIEW_TYPE_TIMELINE).forEach(leaf => {
				if (leaf.view instanceof TimelineView) void leaf.view.reloadForStory();
			});
		} else {
			throw new Error('Story not found');
		}
	}

	/**
	 * Update an existing story's name and description
	 */
	async updateStory(storyId: string, name: string, description?: string, folderOverrides?: StoryFolderOverrides): Promise<void> {
		const story = this.settings.stories.find(s => s.id === storyId);
		if (!story) {
			throw new Error('Story not found');
		}

		const oldName = story.name;

		// If the name changed, we need to rename the story folders
		if (oldName !== name) {
			const oldStoryPath = `StorytellerSuite/Stories/${oldName}`;
			const newStoryPath = `StorytellerSuite/Stories/${name}`;

			// Check if the old story folder exists
			const oldFolder = this.app.vault.getAbstractFileByPath(oldStoryPath);
			if (oldFolder && oldFolder instanceof TFolder) {
				try {
					// Rename the story folder
					await this.app.fileManager.renameFile(oldFolder, newStoryPath);
				} catch (error) {
					
					throw new Error(`Failed to rename story folder: ${error}`);
				}
			}
		}

		// Update the story name and description in memory
		story.name = name;
		story.description = description;
		if (folderOverrides !== undefined) {
			// An empty object is stored as absent so the story cleanly inherits
			// every plugin-wide folder setting rather than carrying blank keys.
			const populated = Object.entries(folderOverrides)
				.filter(([, value]) => typeof value === 'string' && value.trim() !== '');
			const next = populated.length ? Object.fromEntries(populated) : undefined;
			if (JSON.stringify(next) !== JSON.stringify(story.folderOverrides)) {
				story.folderOverrides = next;
				// The story's entities now resolve somewhere else, so the cached
				// name/id index built from the old folders is stale.
				this.invalidateFrontmatterReferenceIndexes();
			}
		}
		await this.saveSettings();
	}

	/**
	 * Migrate legacy string relationships to typed TypedRelationship format
	 * This runs once per vault on plugin upgrade
	 */
	async migrateRelationshipsToTyped(): Promise<void> {
		
		
		try {
			const characters = await this.listCharacters();
			let migratedCount = 0;

			for (const char of characters) {
				let needsSave = false;

				// Migrate relationships field
				if (char.relationships && Array.isArray(char.relationships) && char.relationships.length > 0) {
					// Check if any relationships are plain strings
					const hasStringRelationships = char.relationships.some(rel => typeof rel === 'string');
					
					if (hasStringRelationships) {
						// Initialize connections if not present
						if (!char.connections) {
							char.connections = [];
						}

						// Convert string relationships to typed connections
						char.relationships.forEach(rel => {
							if (typeof rel === 'string') {
								// Add as neutral connection if not already in connections
								const alreadyExists = char.connections?.some(c => c.target === rel);
								if (!alreadyExists) {
									char.connections?.push({
										target: rel,
										type: 'neutral',
										label: undefined
									});
								}
							} else {
								// Already typed, add to connections if not there
								const alreadyExists = char.connections?.some(c => c.target === rel.target);
								if (!alreadyExists) {
									char.connections?.push(rel);
								}
							}
						});

						needsSave = true;
					}
				}

				if (needsSave) {
					await this.saveCharacter(char);
					migratedCount++;
				}
			}

			if (migratedCount > 0) {
				// intentional
				
			} else {
				// intentional
				
			}
		} catch {
			// intentional
			
		}
	}

	/**
	 * Backfill bidirectional relationships for all entities
	 * Ensures consistency of links (e.g. Item owner ↔ Character ownedItems)
	 * Runs once on update to v2.0
	 */
	async backfillBidirectionalRelationships(): Promise<void> {
		
		
		const { EntitySyncService } = await import('./services/EntitySyncService');
		const syncService = new EntitySyncService(this);
		let updatedCount = 0;

		try {
			// Sync Characters
			const characters = await this.listCharacters();
			for (const entity of characters) {
				await syncService.syncEntity('character', entity);
				updatedCount++;
			}

			// Sync Locations
			const locations = await this.listLocations();
			for (const entity of locations) {
				await syncService.syncEntity('location', entity);
				updatedCount++;
			}

			// Sync Events
			const events = await this.listEvents();
			for (const entity of events) {
				await syncService.syncEntity('event', entity);
				updatedCount++;
			}

			// Sync Items
			const items = await this.listPlotItems();
			for (const entity of items) {
				await syncService.syncEntity('item', entity);
				updatedCount++;
			}

			// Sync Scenes
			const scenes = await this.listScenes();
			for (const entity of scenes) {
				await syncService.syncEntity('scene', entity);
				updatedCount++;
			}

            // Sync Cultures
            const cultures = await this.listCultures();
            for (const entity of cultures) {
                await syncService.syncEntity('culture', entity);
                updatedCount++;
            }

            // Sync Economies
            const economies = await this.listEconomies();
            for (const entity of economies) {
                await syncService.syncEntity('economy', entity);
                updatedCount++;
            }

            // Sync Magic Systems
            const magicSystems = await this.listMagicSystems();
            for (const entity of magicSystems) {
                await syncService.syncEntity('magicsystem', entity);
                updatedCount++;
            }

			
            new Notice(`Storyteller: Updated links for ${updatedCount} entities.`);
		} catch {
			// intentional
			
		}
	}

	/**
	 * Plugin initialization - called when the plugin is loaded
	 * Registers views, commands, UI elements, and mobile adaptations
	 */
	async onload() {
		await this.loadSettings();

		// Register the settings tab before any other startup work, so a failure
		// later in onload (e.g. first-run setup on a fresh mobile vault) can't
		// leave the options page blank (issue #146).
		this.addSettingTab(new StorytellerSuiteSettingTab(this.app, this));

		PlatformUtils.setLayoutOverride(this.settings.interfaceMode);

		// Initialize word count tracker
        this.wordTracker = new WordCountTracker(this);
        this.startLegacyModalLayoutObserver();
        this.initWritingTracking();

		// Status bar word count (Longform-compatible)
		if (this.settings.showWordCountInStatusBar !== false) {
			this.initStatusBar();
		}

		// Conditionally expose Leaflet to global scope to prevent conflicts with standalone Obsidian Leaflet plugin
		// Only expose if not explicitly disabled in settings (defaults to false for backward compatibility)
		if (!this.settings.disableLeafletGlobalExposure) {
			(window as Window & { L: typeof L }).L = L;
		}

		// Initialize locale from settings
		setLocale(this.settings.language);

		// Initialize template manager
		this.templateManager = new TemplateStorageManager(
			this.app,
			this.settings.templateStorageFolder || 'StorytellerSuite/Templates',
			this.settings.disableAutoFolderCreation || false
		);
		await this.templateManager.initialize();

		// Initialize template note manager
		this.templateNoteManager = new TemplateNoteManager(
			this.app,
			this.templateManager,
			`${this.settings.templateStorageFolder || 'StorytellerSuite/Templates'}/Notes`,
			this.settings.disableAutoFolderCreation || false
		);

		// Connect note manager to storage manager
		this.templateManager.setTemplateNoteManager(this.templateNoteManager);

		// Register file watcher to sync note changes to JSON
		this.registerEvent(
			this.app.vault.on('modify', async (file) => {
				if (file instanceof TFile && file.extension === 'md') {
					// Check if this is a template note
					const notesFolder = `${this.settings.templateStorageFolder || 'StorytellerSuite/Templates'}/Notes`;
					if (file.path.startsWith(notesFolder)) {
						// Sync note changes to JSON
						try {
							await this.templateNoteManager.handleNoteChange(file);
						} catch {
							// intentional
							
						}
					}
				}
			})
		);

		// Initialize timeline managers
		this.trackManager = new TimelineTrackManager(this);
		this.eraManager = new EraManager(this);

		// Era, track and branch notes can be edited like any other note. The
		// cache re-reads the one file that changed; it holds no unsaved state
		// of its own, so a re-read can never clobber anything.
		this.registerEvent(this.app.metadataCache.on('changed', (file) => { void (async () => {
			if (this.isEventNotePath(file.path)) this.refreshEventTimelines();
			if (await this.timelineEntities.syncFile(file)) this.refreshTimelineViews();
		})(); }));
		this.registerEvent(this.app.vault.on('create', (file) => {
			if (file instanceof TFile && this.isEventNotePath(file.path)) this.refreshEventTimelines();
		}));
		this.registerEvent(this.app.vault.on('delete', (file) => {
			if (this.isEventNotePath(file.path)) this.refreshEventTimelines();
			if (this.timelineEntities.forgetPath(file.path)) this.refreshTimelineViews();
		}));
		this.registerEvent(this.app.vault.on('rename', (file, oldPath) => { void (async () => {
			if (this.isEventNotePath(file.path) || this.isEventNotePath(oldPath)) this.refreshEventTimelines();
			this.timelineEntities.forgetPath(oldPath);
			if (file instanceof TFile && await this.timelineEntities.syncFile(file)) this.refreshTimelineViews();
		})(); }));

		// Vault-dependent timeline work runs after layout readiness below.

		// Apply mobile CSS classes to the activeDocument body
		this.applyMobilePlatformClasses();

		// Register the main dashboard view with Obsidian's workspace
		this.registerView(
			VIEW_TYPE_DASHBOARD,
			(leaf) => new DashboardView(leaf, this)
		);

		// Register the network graph view for expanded visualization
		this.registerView(
			VIEW_TYPE_NETWORK_GRAPH,
			(leaf) => new NetworkGraphView(leaf, this)
		);

		// Register the timeline panel view for persistent timeline access
		this.registerView(
			VIEW_TYPE_TIMELINE,
			(leaf) => new TimelineView(leaf, this)
		);

		// Register the analytics dashboard view for writing insights
		this.registerView(
			VIEW_TYPE_ANALYTICS,
			(leaf) => new AnalyticsDashboardView(leaf, this)
		);

		// Register the map view for interactive map visualization
		this.registerView(
			VIEW_TYPE_MAP,
			(leaf) => new MapView(leaf, this)
		);

		// Register the writing panel view (Board / Arc / Heatmap / Holes)
		this.registerView(
			VIEW_TYPE_WRITING_PANEL,
			(leaf) => new WritingPanelView(leaf, this)
		);

		// Register campaign play view and scene graph view
		this.registerView(VIEW_TYPE_CAMPAIGN, (leaf) => new CampaignView(leaf, this));
		this.registerView(VIEW_TYPE_SCENE_GRAPH, (leaf) => new SceneGraphView(leaf, this));
		this.registerView(VIEW_TYPE_LORE_DASHBOARD, (leaf) => new LoreDashboardView(leaf, this));
		this.registerView(VIEW_TYPE_PLAYER_SCREEN, (leaf) => new PlayerScreenView(leaf, this));

		// DEPRECATED: Map functionality has been deprecated
		// Register the map editor view for full-screen map editing
		// this.registerView(
		// 	VIEW_TYPE_MAP_EDITOR,
		// 	(leaf) => new MapEditorView(leaf, this)
		// );

		// Add ribbon icon for quick access to dashboard
		this.addRibbonIcon('book-open', 'Open Storyteller dashboard', () => {
			void this.activateView();
		}).addClass('storyteller-suite-ribbon-class');

		// Add ribbon icon for campaign view
		this.addRibbonIcon('swords', 'Open campaign view', () => {
			void this.activateCampaignView();
		});

		// Add ribbon icon for template library
		this.addRibbonIcon('layers', 'Apply template to story', async () => {
			const { TemplateLibraryModal } = await import('./modals/TemplateLibraryModal');
			new TemplateLibraryModal(this.app, this).open();
		}).addClass('storyteller-suite-template-ribbon');

		// Register command palette commands
		this.registerCommands();


		// Register interactive widget for ```ledger fenced blocks
		this.registerEditorExtension(createLedgerViewExtension(this.app));
		registerLedgerBlockProcessor(this.app, this);

		// Register display widgets for ```branch and ```encounter fenced blocks
		this.registerEditorExtension(createBranchViewExtension());
		registerBranchBlockProcessors(this.app, this);

		// Register the ```timeline fenced block, which puts a live timeline in
		// any note the vault can render.
		registerTimelineBlockProcessor(this);

		this.registerMarkdownPostProcessor((el) => {
			const headings = el.querySelectorAll('h2');
			headings.forEach((h) => {
				const sibling = h.nextElementSibling;
				if (!sibling || sibling.tagName !== 'P') return;
				const embeds = sibling.querySelectorAll(':scope > .internal-embed.image-embed');
				if (embeds.length === 0) return;
				h.classList.add('storyteller-gallery-heading');
				sibling.classList.add('storyteller-gallery-row');
			});
		});

		// Track vault renames to keep gallery filePath references and entity-file
		// image references (profileImagePath, coverImagePath, backgroundImagePath,
		// image, images[]) in sync. Handles both individual image renames and
		// folder renames that move many images at once.
		this.registerEvent(
			this.app.vault.on('rename', async (file, oldPath) => {
				const isFolder = file instanceof TFolder;
				const isImage = file instanceof TFile && this.isGalleryImageExtension(file.extension);
				if (!isFolder && !isImage) return;
				await this.remapImagePathReferences(oldPath, file.path, isFolder);
			})
		);

		// A session note renamed or moved in Obsidian: the open campaign view keeps pointing at the old
		// path otherwise, and its next save would split the log into a new note.
		this.registerEvent(
			this.app.vault.on('rename', (file, oldPath) => {
				if (!(file instanceof TFile) || file.extension !== 'md') return;
				for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_CAMPAIGN)) {
					if (!(leaf.view instanceof CampaignView)) continue;
					const session = leaf.view.getLoadedSession();
					if (session?.filePath === oldPath) session.filePath = file.path;
				}
			})
		);

		// Auto-add new images dropped into the watch folder
		this.registerEvent(
			this.app.vault.on('create', async (file) => {
				if (!(file instanceof TFile)) return;
				if (!this.isGalleryManagedImageFile(file)) return;
				await this.syncGalleryImageRecord(file);
			})
		);
		this.registerEvent(
			this.app.vault.on('delete', async (file) => {
				if (!(file instanceof TFile)) return;
				if (!this.isGalleryManagedPath(file.path)) return;
				const before = this.settings.galleryData?.images?.length ?? 0;
				if (!this.settings.galleryData?.images?.length) return;
				this.settings.galleryData.images = this.settings.galleryData.images.filter(img => img.filePath !== file.path);
				if ((this.settings.galleryData.images.length ?? 0) !== before) {
					await this.saveSettings();
				}
			})
		);
		this.registerEvent(
			this.app.vault.on('rename', async (file, oldPath) => {
				if (!(file instanceof TFile)) return;
				if (!this.isGalleryImageExtension(file.extension)) return;
				if (this.isGalleryManagedPath(oldPath) || this.isGalleryManagedPath(file.path)) {
					await this.syncGalleryImageRecord(file);
				}
			})
		);

		// Detect new .md files in the scene folder and offer to add as a scene
		this.registerEvent(
			this.app.vault.on('create', async (file) => {
				if (!(file instanceof TFile) || file.extension !== 'md') return;
				if (!this.settings.promptNewSceneFiles) return;
				if (!this.getActiveStory()) return;

				const sceneFolder = this.getEntityFolder('scene');
				if (!file.path.startsWith(sceneFolder + '/')) return;

				// Small delay for metadata cache to settle
				await new Promise<void>(resolve => window.setTimeout(resolve, 600));

				const sceneRefs = (this.settings.storyDrafts ?? []).flatMap(d => d.sceneOrder ?? []);
				const trackedIds = new Set(
					sceneRefs
						.map(ref => String(ref.sceneId ?? '').trim())
						.filter(Boolean)
				);

				const cache = this.app.metadataCache.getFileCache(file);
				const frontmatter = cache?.frontmatter ?? {};
				const sceneId = typeof frontmatter.id === 'string' ? frontmatter.id.trim() : '';
				const sceneName = typeof frontmatter.name === 'string' ? frontmatter.name.trim() : file.basename;
				const normalizedPath = normalizePath(file.path);

				// Skip if already tracked in any draft by id, name, or exact file path.
				const tracked = trackedIds.has(sceneId)
					|| trackedIds.has(sceneName)
					|| trackedIds.has(file.basename)
					|| trackedIds.has(normalizedPath);
				if (tracked) return;

				await this.promptAddAsScene(file);
			})
		);

		// Keep settings.groups in sync when group markdown notes are created/edited outside the plugin UI.
		this.registerEvent(
			this.app.vault.on('create', (file) => {
				if (!(file instanceof TFile) || file.extension !== 'md') return;
				if (this.isLikelyGroupMarkdownPath(file.path)) this.scheduleGroupVaultSync();
			})
		);
		this.registerEvent(
			this.app.vault.on('modify', (file) => {
				if (!(file instanceof TFile) || file.extension !== 'md') return;
				if (this.isLikelyGroupMarkdownPath(file.path)) this.scheduleGroupVaultSync();
			})
		);
		this.registerEvent(
			this.app.vault.on('delete', (file) => {
				if (file instanceof TFolder || this.isLikelyGroupMarkdownPath(file.path)) this.scheduleGroupVaultSync();
			})
		);
		this.registerEvent(
			this.app.vault.on('rename', (file, oldPath) => {
				const newPath = file instanceof TFile ? file.path : '';
				if (file instanceof TFolder || this.isLikelyGroupMarkdownPath(oldPath) || this.isLikelyGroupMarkdownPath(newPath)) {
					this.scheduleGroupVaultSync();
				}
			})
		);

		// Perform story discovery and ensure one-story seeding after workspace is ready
		this.app.workspace.onLayoutReady(async () => {
            try {
                await this.discoverExistingStories();
                await this.initializeOneStoryModeIfNeeded();
                await this.syncGroupsFromVault();
                await initializeTimelineAfterLayout({
                    hasStory: () => Boolean(this.getActiveStory()),
                    migrate: () => this.migrateTimelineEntitiesIfUnambiguous(),
                    refresh: () => this.timelineEntities.refresh(),
                    createDefaults: () => this.trackManager.initializeDefaultTracks(),
                    refreshViews: () => this.refreshTimelineViews(),
                    reportError: (error) => {
                        console.error('Storyteller Suite: timeline startup failed', error);
                        new Notice('Storyteller Suite loaded, but timeline initialization failed. See the developer console for details.', 10000);
                    },
                });
            } catch (error) {
                console.error('Storyteller Suite: story startup failed', error);
                new Notice('Storyteller Suite loaded, but story discovery failed. See the developer console for details.', 10000);
            }

			// Set up mobile/tablet orientation and resize handlers
			this.setupMobileOrientationHandlers();

            await this.maybeShowStartupGuides();
            this.scheduleDeferredStartupMaintenance();
		});
	}

	/**
	 * Private helper method that contains the core story discovery logic
	 * Scans for story folders, filters new ones, and updates settings
	 * @param options Configuration options for discovery behavior
	 * @returns Object containing discovered stories and operation results
	 */
	private async performStoryDiscovery(options: {
		isInitialDiscovery?: boolean;
		logPrefix?: string;
		showDetailedLogs?: boolean;
	} = {}): Promise<{ newStories: Story[]; totalStories: number; error?: string }> {
        const { isInitialDiscovery = false } = options;
		
		// In one-story mode users may not have a Stories/ folder at all.
		// Keep discovery logic as-is so it remains a no-op in that case.
		const baseStoriesPath = 'StorytellerSuite/Stories';
		const storiesFolder = this.app.vault.getAbstractFileByPath(normalizePath(baseStoriesPath));

		if (storiesFolder instanceof TFolder) {
			const newStories: Story[] = [];
			const subFolders = storiesFolder.children.filter(child => child instanceof TFolder);

			for (const storyFolder of subFolders) {
				const storyName = storyFolder.name;
				// Only add stories that don't already exist
				if (!this.settings.stories.some(s => s.name === storyName)) {
					const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
					const created = new Date().toISOString();
					const story: Story = { id, name: storyName, created, description: 'Discovered from filesystem' };
					newStories.push(story);
				}
			}

			if (newStories.length > 0) {
				this.settings.stories.push(...newStories);
				
				// Set the first discovered story as active if no active story is set (initial discovery only)
				if (isInitialDiscovery && !this.settings.activeStoryId && this.settings.stories.length > 0) {
					this.settings.activeStoryId = this.settings.stories[0].id;
				}
				
				await this.saveSettings();
			}
			
			return { newStories, totalStories: this.settings.stories.length };
		} else if (storiesFolder === null) {
			// Continue to alternate discovery paths below instead of returning immediately
			// return { newStories: [], totalStories: this.settings.stories.length, error: message };
		} else {
			const message = `Path exists but is not a folder: ${baseStoriesPath}`;
			return { newStories: [], totalStories: this.settings.stories.length, error: message };
		}

		// --- Alternate discovery: Custom folder mode with story templates ---
		try {
			if (this.settings.enableCustomEntityFolders && this.settings.storyRootFolderTemplate) {
				const tpl = this.settings.storyRootFolderTemplate;
				const hasPlaceholder = tpl.includes('{storyName}') || tpl.includes('{storySlug}') || tpl.includes('{storyId}');
				if (hasPlaceholder) {
					// Determine parent folder path before the first placeholder
					const idx = Math.min(
						...['{storyName}','{storySlug}','{storyId}']
							.map(tok => {
								const i = tpl.indexOf(tok);
								return i === -1 ? Number.POSITIVE_INFINITY : i;
							})
					);
					const before = idx === Number.POSITIVE_INFINITY ? tpl : tpl.slice(0, idx);
					const parent = before.endsWith('/') ? before.slice(0, -1) : before;
					const parentPath = parent.includes('/') ? parent : parent; // already normalized-ish
					const parentFolder = this.app.vault.getAbstractFileByPath(normalizePath(parentPath));
					if (parentFolder instanceof TFolder) {
						const subFolders = parentFolder.children.filter(c => c instanceof TFolder);
						const newlyAdded: Story[] = [];
						for (const f of subFolders) {
							// Use folder name as story name; ensure uniqueness by id
							if (!this.settings.stories.some(s => s.name === f.name)) {
								const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
								const story: Story = { id, name: f.name, created: new Date().toISOString() };
								this.settings.stories.push(story);
								newlyAdded.push(story);
							}
						}
						if (newlyAdded.length > 0) {
							// Set first discovered as active if none
							if (isInitialDiscovery && !this.settings.activeStoryId) {
								this.settings.activeStoryId = this.settings.stories[0].id;
							}
							await this.saveSettings();
							return { newStories: newlyAdded, totalStories: this.settings.stories.length };
						}
					}
				}
			}
		} catch {
			// intentional
			
		}

		// --- Alternate discovery: One-story mode with existing content ---
        try {
            if (this.settings.enableOneStoryMode) {
                // If no stories exist, create the default one regardless of existing files
                if ((this.settings.stories?.length ?? 0) === 0) {
                    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
                    const story: Story = { id, name: 'Single Story', created: new Date().toISOString() };
                    this.settings.stories.push(story);
                    this.settings.activeStoryId = id;
                    await this.saveSettings();
                    // Ensure folders even if base doesn't exist yet (unless disabled)
                    if (!this.settings.disableAutoFolderCreation) {
                        try {
                            await this.ensureFolder(this.getEntityFolder('character'));
                            await this.ensureFolder(this.getEntityFolder('location'));
                            await this.ensureFolder(this.getEntityFolder('event'));
                            await this.ensureFolder(this.getEntityFolder('item'));
                            await this.ensureFolder(this.getEntityFolder('reference'));
                            await this.ensureFolder(this.getEntityFolder('chapter'));
                            await this.ensureFolder(this.getEntityFolder('scene'));
                        } catch { /* Ignore best-effort refresh errors. */ }
                    }
                    return { newStories: [story], totalStories: this.settings.stories.length };
                }
            }
        } catch {
        	// intentional
			
		}

		return { newStories: [], totalStories: this.settings.stories.length };
	}

	/**
	 * Discover and import existing story folders from the vault
	 * Called after workspace is ready to ensure file system is available
	 */
	async discoverExistingStories(): Promise<void> {
		try {
			const result = await this.performStoryDiscovery({
				isInitialDiscovery: true,
				logPrefix: 'Storyteller suite'
			});
			
			if (result.newStories.length > 0) {
				new Notice(`Storyteller: Auto-detected and imported ${result.newStories.length} new story folder(s).`);
			}
		} catch (error) {

			new Notice(`Storyteller suite: Error discovering stories: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	/**
	 * Manually refresh story discovery - can be called by user
	 * This will scan for new story folders and add them to the configuration
	 */
	async refreshStoryDiscovery(): Promise<void> {
		try {
			const result = await this.performStoryDiscovery({
				isInitialDiscovery: false,
				logPrefix: 'Storyteller suite'
			});
			
			if (result.error) {
				new Notice(`Storyteller: ${result.error}`);
			} else if (result.newStories.length > 0) {
				new Notice(`Storyteller: Found and imported ${result.newStories.length} new story folder(s).`);
			} else {
				new Notice('Storyteller: No new story folders found.');
			}
		} catch (error) {

			new Notice(`Storyteller suite: Error refreshing stories: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	/**
	 * Ensure custom entity folders exist and trigger a rescan of entities
	 * Useful after toggling custom-folder mode or changing folder paths
	 */
	async refreshCustomFolderDiscovery(): Promise<void> {
		if (!this.settings.enableCustomEntityFolders) {
			return;
		}
    try {
            // Resolve all entity folders first; abort with guidance if unresolved
            const resolved = this.resolveAllEntityFoldersOrExplain();
            if (!resolved.ok) {
                new Notice(resolved.message || 'Unable to resolve custom folders. Select or create an active story and try again.');
                return;
            }
            for (const v of Object.values(resolved.results)) {
                if (v.path) await this.ensureFolder(v.path);
            }

			// Count markdown files in each folder to provide feedback
            const countMdResolved = (base?: string): number => {
                if (!base) return 0;
                const files = this.app.vault.getMarkdownFiles();
                const prefix = normalizePath(base) + '/';
                return files.filter(f => f.path.startsWith(prefix)).length;
            };
            const r = resolved.results;
            const counts = {
                characters: countMdResolved(r.character.path),
                locations: countMdResolved(r.location.path),
                events: countMdResolved(r.event.path),
                items: countMdResolved(r.item.path),
                references: countMdResolved(r.reference.path),
                chapters: countMdResolved(r.chapter.path),
                scenes: countMdResolved(r.scene.path),
            };

			// Nudge Dataview and our dashboard to update
			this.app.metadataCache.trigger('dataview:refresh-views');
			this.refreshDashboardActiveTab();

			new Notice(
				`Storyteller: Custom folders scanned. ` +
				`Chars ${counts.characters}, Locs ${counts.locations}, Events ${counts.events}, Items ${counts.items}, ` +
				`Refs ${counts.references}, Chaps ${counts.chapters}, Scenes ${counts.scenes}.`
			);
		} catch (error) {

			new Notice(`Storyteller suite: Error scanning custom folders: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	/**
	 * Heuristically detect an existing folder structure in the vault and
	 * populate custom entity folder settings accordingly.
	 * Looks for a parent folder that contains typical subfolders like
	 * Characters, Locations, Events, Items, References, Chapters, Scenes.
	 */
	async autoDetectCustomEntityFolders(): Promise<void> {
		// Build a map of folder -> immediate child folder names
		const all = this.app.vault.getAllLoadedFiles();
		const folderChildren: Map<string, Set<string>> = new Map();
		for (const af of all) {
			if (af instanceof TFolder) {
				const parent = af.parent;
				if (parent) {
					const set = folderChildren.get(parent.path) ?? new Set<string>();
					set.add(af.name);
					folderChildren.set(parent.path, set);
				}
			}
		}

		// Candidate names we care about
		const targetNames = ['Characters','Locations','Events','Items','References','Chapters','Scenes'];
		let bestParent: string | null = null;
		let bestScore = 0;
		for (const [parentPath, children] of folderChildren.entries()) {
			let score = 0;
			for (const name of targetNames) {
				if (children.has(name)) score++;
			}
			if (score > bestScore) {
				bestScore = score;
				bestParent = parentPath;
			}
		}

		if (!bestParent || bestScore === 0) {
			new Notice('Storyteller: Could not auto-detect a story root. Please set folders manually.');
			return;
		}

		// The detected root belongs to whichever story is active right now, but the
		// folder settings it feeds are global. Writing the literal path would point
		// every future story at this story's folders. When the root's last segment
		// is the active story's name (or slug), swap it for the matching placeholder
		// so the resolver re-derives the path per story instead.
		const activeStory = this.getActiveStory();
		const parentSegments = bestParent.split('/');
		const leafSegment = parentSegments[parentSegments.length - 1];
		let parentTemplate = bestParent;
		if (activeStory && leafSegment) {
			if (leafSegment === activeStory.name) {
				parentSegments[parentSegments.length - 1] = '{storyName}';
				parentTemplate = parentSegments.join('/');
			} else if (leafSegment === this.slugifyFolderName(activeStory.name)) {
				parentSegments[parentSegments.length - 1] = '{storySlug}';
				parentTemplate = parentSegments.join('/');
			}
		}

		const maybe = (sub: string): string | undefined => {
			const child = this.app.vault.getFolderByPath(`${bestParent}/${sub}`);
			return child ? `${parentTemplate}/${sub}` : undefined;
		};

		// Populate settings if folders exist
		const updates: Partial<StorytellerSuiteSettings> = {};
		updates.characterFolderPath = maybe('Characters') ?? this.settings.characterFolderPath;
		updates.locationFolderPath = maybe('Locations') ?? this.settings.locationFolderPath;
		updates.eventFolderPath = maybe('Events') ?? this.settings.eventFolderPath;
		updates.itemFolderPath = maybe('Items') ?? this.settings.itemFolderPath;
		updates.referenceFolderPath = maybe('References') ?? this.settings.referenceFolderPath;
		updates.chapterFolderPath = maybe('Chapters') ?? this.settings.chapterFolderPath;
		updates.sceneFolderPath = maybe('Scenes') ?? this.settings.sceneFolderPath;

		this.settings = { ...this.settings, ...updates };
		await this.saveSettings();

		// Provide feedback
		new Notice(`Storyteller: Auto-detected custom folders under "${parentTemplate}" (matches: ${bestScore}).`);
	}

	/** Refresh the dashboard view's active tab, if open */
	refreshDashboardActiveTab(): void {
		try {
			const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_DASHBOARD);
			const view = leaves[0]?.view instanceof DashboardView ? leaves[0]?.view : null;
			if (view) {
				view.requestActiveTabRefresh('plugin-refresh');
			}
		} catch {
			// no-op
		}
	}

	/** Navigate the dashboard to a specific tab by clicking its header element. */
	private navigateDashboardToTab(tabId: string): void {
		try {
			const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_DASHBOARD);
			const view = leaves[0]?.view instanceof DashboardView ? leaves[0].view : null;
			if (!view) return;
			(view.tabHeaderContainer?.querySelector(`[data-tab-id="${tabId}"]`) as HTMLElement)?.click();
		} catch {
			// no-op
		}
	}

	/**
	 * Plugin cleanup - called when the plugin is unloaded
	 * Obsidian automatically handles view cleanup
	 * Each cleanup operation is wrapped in try-catch to ensure all cleanups run
	 */
	// ─── Status Bar ─────────────────────────────────────────────────────────────

	private initStatusBar(): void {
		this.statusBarWordCountEl = this.addStatusBarItem();
		this.statusBarWordCountEl.addClass('storyteller-wordcount-bar');
		this.statusBarWordCountEl.title = 'Storyteller Suite: click to open writing analytics';
		this.statusBarWordCountEl.setCssStyles({ cursor: 'pointer' });
		this.statusBarWordCountEl.addEventListener('click', () => { void this.activateAnalyticsView(); });

		const debouncedUpdate = debounce(() => this.updateStatusBar(), 800, false);

		this.registerEvent(
			this.app.workspace.on('active-leaf-change', () => debouncedUpdate())
		);

		this.registerEvent(
			this.app.vault.on('modify', (file) => {
				if (this.app.workspace.getActiveFile()?.path === file.path) debouncedUpdate();
			})
		);

		this.app.workspace.onLayoutReady(() => this.updateStatusBar());
	}

    private initWritingTracking(): void {
        const syncActiveFile = (file: TFile | null): void => {
            this.writingSessionTransition = this.writingSessionTransition
                .then(() => this.syncWritingSessionForFile(file))
                .catch(error => { new Notice("Session sync failed: " + (error instanceof Error ? error.message : String(error))); });
        };

        this.registerEvent(
            this.app.workspace.on('file-open', (file) => {
                syncActiveFile(file instanceof TFile ? file : null);
            })
        );

        this.registerEvent(
            this.app.workspace.on('active-leaf-change', () => {
                const activeFile = this.app.workspace.getActiveFile();
                syncActiveFile(activeFile instanceof TFile ? activeFile : null);
            })
        );

        this.registerEvent(
            this.app.vault.on('modify', (file) => {
                if (!(file instanceof TFile) || this.activeWritingSessionFilePath !== file.path) {
                    return;
                }

                void this.wordTracker.onDocumentChange(file);
                void this.updateStatusBar();
            })
        );

        this.app.workspace.onLayoutReady(() => {
            const activeFile = this.app.workspace.getActiveFile();
            syncActiveFile(activeFile instanceof TFile ? activeFile : null);
        });
    }

    private async syncWritingSessionForFile(file: TFile | null): Promise<void> {
        const nextPath = file && file.extension === 'md' ? file.path : null;
        if (this.activeWritingSessionFilePath === nextPath) {
            return;
        }

        await this.finishActiveWritingSession();

        if (file && file.extension === 'md' && this.wordTracker.shouldCountFileForDailyGoal(file)) {
            this.wordTracker.startSession(file);
            this.activeWritingSessionFilePath = file.path;
        }

        await this.updateStatusBar();
    }

    private async finishActiveWritingSession(): Promise<void> {
        if (!this.activeWritingSessionFilePath) {
            return;
        }

        const file = this.app.vault.getAbstractFileByPath(this.activeWritingSessionFilePath);
        const sessionFile = file instanceof TFile ? file : null;
        const completedSession = await this.wordTracker.endSession(sessionFile);

        this.activeWritingSessionFilePath = null;
        await this.persistWritingSession(completedSession, sessionFile);
        this.refreshDashboardActiveTab();
        await this.updateStatusBar();
    }

    private async persistWritingSession(stats: SessionStats, file: TFile | null): Promise<void> {
        const hasMeaningfulChange = stats.wordsWritten > 0 || stats.netWords !== 0 || stats.wordsDeleted > 0;
        if (!hasMeaningfulChange || stats.startTime <= 0) {
            return;
        }

        const session: WritingSession = {
            id: `writing-${stats.startTime}-${Math.random().toString(36).slice(2, 8)}`,
            startTime: new Date(stats.startTime).toISOString(),
            endTime: new Date(stats.startTime + stats.duration).toISOString(),
            wordsWritten: stats.wordsWritten,
            filesEdited: file ? [file.path] : undefined
        };

        this.settings.writingSessions = this.settings.writingSessions || [];
        this.settings.writingSessions.push(session);
        if (this.settings.writingSessions.length > 500) {
            this.settings.writingSessions = this.settings.writingSessions.slice(-500);
        }

        await this.saveSettings();
    }

	private async updateStatusBar(): Promise<void> {
		if (!this.statusBarWordCountEl) return;

		const activeFile = this.app.workspace.getActiveFile();
		if (!activeFile || activeFile.extension !== 'md') {
			this.statusBarWordCountEl.empty();
			return;
		}

		try {
			const content = await this.app.vault.cachedRead(activeFile);
			const wordCount = this.wordTracker.countWords(content);
			const goal = this.settings.dailyWordCountGoal ?? 0;
			const todayWords = this.wordTracker.getTodayStats()?.wordsWritten ?? 0;
			const countsForGoal = this.wordTracker.shouldCountFileForDailyGoal(activeFile);

			this.statusBarWordCountEl.empty();

			const docSpan = this.statusBarWordCountEl.createSpan({ cls: 'storyteller-bar-doc' });
			docSpan.setText(`${wordCount.toLocaleString()} words`);

			if (goal > 0) {
				this.statusBarWordCountEl.createSpan({ cls: 'storyteller-bar-sep', text: ' · ' });
				const goalSpan = this.statusBarWordCountEl.createSpan({ cls: 'storyteller-bar-goal' });
				const pct = Math.min(100, Math.round((todayWords / goal) * 100));
				const scopeSuffix = countsForGoal ? '' : ' (not counted)';
				goalSpan.setText(`${todayWords.toLocaleString()} / ${goal.toLocaleString()} today (${pct}%)${scopeSuffix}`);
				if (todayWords >= goal) goalSpan.addClass('storyteller-bar-goal--met');
			}
		} catch {
			this.statusBarWordCountEl.empty();
		}
	}

	// ─── New-File Scene Prompt ────────────────────────────────────────────────

	private async promptAddAsScene(file: TFile): Promise<void> {
		const activeDraftId = this.settings.activeDraftId;
		const activeDraft = this.settings.storyDrafts?.find(d => d.id === activeDraftId);
		if (!activeDraft) return;

		new ConfirmModal(this.app, {
			title: `Add "${file.basename}" to draft?`,
			body: `"${file.basename}" was created in your scene folder. Add it to "${activeDraft.name}"?`,
			confirmText: 'Add as scene',
			onConfirm: () => { void (async () => {
				const { SceneOrderManager } = await import('./compile');
				const manager = new SceneOrderManager(this);
				await manager.addSceneToDraft(activeDraft, file.basename);
				new Notice(`Added "${file.basename}" to ${activeDraft.name}`);
				const leaves = this.app.workspace.getLeavesOfType('storyteller-dashboard-view');
				const dashView = leaves[0]?.view instanceof DashboardView ? leaves[0].view : null;
					if (dashView) dashView.requestActiveTabRefresh('scene-added');
			})(); }
		}).open();
	}

	onunload() {
        if (this.groupVaultSyncTimer !== null) window.clearTimeout(this.groupVaultSyncTimer);
        this.groupNotesRevision++;
        this.legacyModalLayoutObserver?.disconnect();
        this.legacyModalLayoutObserver = null;
		void this.finishActiveWritingSession();
		// Manual cleanup not needed - Obsidian handles view management
		// Clean up mobile platform classes to prevent class leakage
		try {
			this.removeMobilePlatformClasses();
		} catch {
			// intentional
			
		}

		// Cleanup orientation and resize handlers
		try {
			this.cleanupMobileOrientationHandlers();
		} catch {
			// intentional
			
		}

	}

	/**
	 * Register all command palette commands for the plugin
	 * These provide keyboard shortcut access to plugin functionality
	 */
	private registerCommands() {
		// Dashboard command
		this.addCommand({
			id: 'open-dashboard-view',
			name: 'Open dashboard',
			callback: () => {
				void this.activateView();
			}
		});

        this.addCommand({
            id: 'insert-timeline-block',
            name: 'Insert timeline block',
            // Editor command rather than a palette action on the view: the
            // block is a thing you put in a note, and nobody would guess the
            // fence's name and its settings from the timeline view.
            editorCallback: (editor) => {
                editor.replaceSelection([
                    '```timeline',
                    'group: character',
                    'height: 380',
                    'eras: true',
                    '```',
                    ''
                ].join('\n'));
            }
        });

        this.addCommand({
            id: 'open-getting-started-guide',
            name: 'Open getting started guide',
            callback: () => {
                this.openGettingStartedGuide();
            }
        });

        this.addCommand({
            id: 'import-existing-notes',
            name: 'Import existing notes as entities',
            callback: () => {
                new ImportExistingNotesModal(this.app, this).open();
            }
        });

        this.addCommand({
            id: 'show-update-highlights',
            name: 'Show update highlights',
            callback: () => {
                this.openWhatsNewGuide();
            }
        });

		// Campaign commands
		this.addCommand({
			id: 'open-campaign-view',
			name: 'Open campaign view',
			callback: async () => {
				await this.activateCampaignView();
			}
		});

		this.addCommand({
			id: 'open-campaign-session-manager',
			name: 'Open campaign session manager',
			callback: async () => {
				await this.openCampaignSessionManager();
			}
		});

		this.addCommand({
			id: 'open-player-screen',
			name: 'Open player screen',
			callback: () => {
				void this.openPlayerScreen();
			}
		});

		this.addCommand({
			id: 'clear-player-screen',
			name: 'Clear player screen',
			callback: () => {
				this.playerScreen.clear();
			}
		});

		this.addCommand({
			id: 'resume-latest-campaign-session',
			name: 'Resume latest campaign session',
			callback: async () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				const latestSession = await this.getLatestCampaignSession();
				if (!latestSession) {
					new Notice('No campaign sessions found in the active story.');
					return;
				}
				await this.activateCampaignView(latestSession);
			}
		});

		this.addCommand({
			id: 'open-active-campaign-session-note',
			name: 'Open active campaign session note',
			callback: async () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				await this.openCampaignSessionNote();
			}
		});

		this.addCommand({
			id: 'run-campaign-from-current-scene',
			name: 'Run campaign from current scene',
			callback: async () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				const scene = await this.getActiveSceneForCampaignCommand();
				if (!scene) {
					new Notice('The active note is not a scene.');
					return;
				}

				const loadedSession = this.getLoadedCampaignSession();
				if (loadedSession) {
					await this.activateCampaignView(loadedSession, scene);
					return;
				}

				await this.openCampaignSessionManager(scene);
			}
		});

		this.addCommand({
			id: 'add-campaign-log-entry',
			name: 'Add campaign log entry',
			callback: async () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				const targetSession = this.getLoadedCampaignSession() ?? await this.getLatestCampaignSession();
				if (!targetSession?.filePath) {
					new Notice('No campaign session available for logging.');
					return;
				}

				new PromptModal(this.app, {
					title: 'Campaign Log Entry',
					label: 'Log entry',
					defaultValue: '',
					validator: (value: string) => value.trim() ? null : 'Enter a log entry.',
					onSubmit: (value: string) => {
						void (async () => {
							try {
								targetSession.modified = new Date().toISOString();
								await this.saveSession(targetSession);
								await this.appendToSessionLog(targetSession.filePath!, value.trim());
								new Notice(`Added log entry to "${targetSession.name}".`);
							} catch {
								
								new Notice('Failed to add campaign log entry.');
							}
						})();
					}
				}).open();
			}
		});

		this.addCommand({
			id: 'export-campaign-partylog',
			name: `Export campaign as ${PARTYLOG_NAME}`,
			callback: async () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				const { ExportPartylogModal } = await import('./modals/ExportPartylogModal');
				new ExportPartylogModal(this.app, this).open();
			}
		});

		this.addCommand({
			id: 'import-partylog-log',
			name: `Import ${PARTYLOG_NAME} or ${LONELOG_NAME} log`,
			callback: async () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				const { ImportPartylogModal } = await import('./modals/ImportPartylogModal');
				new ImportPartylogModal(this.app, this).open();
			}
		});

		// --- Lorelog (worldbuilding decision log) ---
		this.addCommand({
			id: 'lorelog-new-world-log',
			name: 'New world log',
			callback: async () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				const { createWorldLog, findWorldLogFile, openWorldLogAtLine } = await import('./lore/WorldLog');
				const existed = findWorldLogFile(this) !== undefined;
				const file = await createWorldLog(this);
				if (existed) new Notice('This story already has a world log.');
				await openWorldLogAtLine(this, file, 1);
			}
		});

		this.addCommand({
			id: 'lorelog-add-build-session',
			name: 'Add build session',
			callback: async () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				const { addBuildSession } = await import('./lore/WorldLog');
				try {
					const number = await addBuildSession(this);
					new Notice(`Added build ${number} to the world log.`);
				} catch {
					new Notice('Could not add a build session to the world log.');
				}
			}
		});

		this.addCommand({
			id: 'lorelog-add-cycle',
			name: `${LORELOG_NAME}: add cycle`,
			callback: async () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				const { LorelogCycleModal } = await import('./modals/LorelogCycleModal');
				new LorelogCycleModal(this).open();
			}
		});

		this.addCommand({
			id: 'lorelog-open-dashboard',
			name: `Open ${LORELOG_NAME} dashboard`,
			callback: () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				void this.activateLoreDashboard();
			}
		});

		// --- Create New Story Command ---
		this.addCommand({
			id: 'create-new-story',
			name: 'Create new story',
			callback: () => {
				new NewStoryModal(
					this.app,
					this,
					this.settings.stories.map(s => s.name),
					async (name, description) => {
						const story = await this.createStory(name, description);
						await this.setActiveStory(story.id);
                        new Notice(`Story "${name}" created and activated.`);
						// Optionally, open dashboard
						void this.activateView();
					}
				).open();
			}
		});

		// --- Story Discovery Command ---
		this.addCommand({
			id: 'refresh-story-discovery',
			name: 'Refresh story discovery',
			callback: async () => {
				await this.refreshStoryDiscovery();
			}
		});

		// --- Template Gallery Command ---
		this.addCommand({
			id: 'open-template-gallery',
			name: 'Browse story templates',
			callback: () => {
				new StoryTemplateGalleryModal(this.app, this, this.templateManager).open();
			}
		});

		// --- Template Library Command ---
		this.addCommand({
			id: 'open-template-library',
			name: 'Apply template to story',
			callback: async () => {
				const { TemplateLibraryModal } = await import('./modals/TemplateLibraryModal');
				new TemplateLibraryModal(this.app, this).open();
			}
		});

		// --- Reload Custom Templates Command ---
		this.addCommand({
			id: 'reload-custom-templates',
			name: 'Reload custom templates',
			callback: async () => {
				try {
					if (!this.templateManager || !this.templateNoteManager) {
						new Notice('Template system not initialized');
						return;
					}

					const beforeCount = this.templateManager.getAllTemplates().filter(t => !t.isBuiltIn).length;
					await this.templateManager.loadUserTemplates();
					await this.templateNoteManager.loadNoteTemplates();
					const afterCount = this.templateManager.getAllTemplates().filter(t => !t.isBuiltIn).length;
					this.refreshDashboardActiveTab();
					new Notice('Loaded ' + afterCount + ' custom template' + (afterCount !== 1 ? 's' : ''));

					if (afterCount > beforeCount) {
						// intentional
						
					}
				} catch (error) {
					const message = error instanceof Error ? error.message : String(error);
					new Notice('Failed to reload templates: ' + message);
				}
			}
		});

		// Character management commands
		this.addCommand({
			id: 'create-new-character',
			name: 'Create new character',
			callback: () => {
                if (!this.ensureActiveStoryOrGuide()) return;
				new CharacterModal(this.app, this, null, async (characterData: Character) => {
					await this.saveCharacter(characterData);
					new Notice(`Character "${characterData.name}" created.`);
				}).open();
			}
		});

		this.addCommand({
			id: 'view-characters',
			name: 'View characters',
			callback: async () => {
				const characters = await this.listCharacters();
				new CharacterListModal(this.app, this, characters).open();
			}
		});

		this.addCommand({
			id: 'generate-character-sheet',
			name: 'Generate character sheet',
			callback: async () => {
				const characters = await this.listCharacters();
				if (characters.length === 0) {
					new Notice('No characters found in the active story.');
					return;
				}
				const { CharacterSuggestModal } = await import('./modals/CharacterSuggestModal');
				const { CharacterSheetPreviewModal } = await import('./modals/CharacterSheetPreviewModal');
				new CharacterSuggestModal(this.app, this, (character) => {
					new CharacterSheetPreviewModal(this.app, this, character).open();
				}).open();
			}
		});

		// Location management commands
		this.addCommand({
			id: 'create-new-location',
			name: 'Create new location',
			callback: () => {
                if (!this.ensureActiveStoryOrGuide()) return;
				new LocationModal(this.app, this, null, async (locationData: Location) => {
					await this.saveLocation(locationData);
					new Notice(`Location "${locationData.name}" created.`);
				}).open();
			}
		});

		this.addCommand({
			id: 'view-locations',
			name: 'View locations',
			callback: async () => {
				const locations = await this.listLocations();
				new LocationListModal(this.app, this, locations).open();
			}
		});

		// Event management commands
		this.addCommand({
			id: 'create-new-event',
			name: 'Create new event',
			callback: () => {
                if (!this.ensureActiveStoryOrGuide()) return;
				new EventModal(this.app, this, null, async (eventData: Event) => {
					await this.saveEvent(eventData);
					new Notice(`Event "${eventData.name}" created.`);
				}).open();
			}
		});

		this.addCommand({
			id: 'view-timeline',
			name: t('viewTimeline'),
			callback: async () => {
				const events = await this.listEvents();
				new TimelineModal(this.app, this, events).open();
			}
		});

		// Timeline panel view command
		this.addCommand({
			id: 'open-timeline-panel',
			name: t('openTimelinePanel'),
			callback: async () => {
				await this.activateTimelineView();
			}
		});

		// Timeline era management
		this.addCommand({
			id: 'manage-timeline-eras',
			name: 'Manage timeline eras & periods',
			callback: async () => {
				const { EraListModal } = await import('./modals/EraListModal');
				new EraListModal(this.app, this).open();
			}
		});

		this.addCommand({
			id: 'manage-timeline-themes',
			name: 'Manage timeline themes',
			callback: async () => {
				const { TimelineThemeManagerModal } = await import('./modals/TimelineThemeModal');
				new TimelineThemeManagerModal(this.app, this).open();
			}
		});

		this.addCommand({
			id: 'edit-timeline-theme',
			name: 'Edit timeline theme',
			callback: async () => {
				const { openActiveTimelineThemeEditor } = await import('./modals/TimelineThemeModal');
				openActiveTimelineThemeEditor(this.app, this);
			}
		});

		this.addCommand({
			id: 'manage-custom-calendars',
			name: 'Manage custom calendars',
			callback: async () => {
				const { CalendarManagerModal } = await import('./modals/CalendarManagerModal');
				new CalendarManagerModal(this.app, this, () => this.refreshTimelineViews()).open();
			}
		});

		// Timeline track management
		this.addCommand({
			id: 'manage-timeline-tracks',
			name: 'Manage timeline tracks',
			callback: () => {
				const tracks = this.getTimelineTracks();
				new TrackManagerModal(
					this.app,
					this,
					tracks,
					(updatedTracks) => { void (async () => {
						await this.setTimelineTracks(updatedTracks);
					})(); }
				).open();
			}
		});

		// Generate events from tags
		this.addCommand({
			id: 'generate-events-from-tags',
			name: 'Generate timeline from tags',
			callback: () => {
				new TagTimelineModal(this.app, this).open();
			}
		});

		// Auto-generate timeline tracks
		this.addCommand({
			id: 'auto-generate-tracks',
			name: 'Auto-generate timeline tracks',
			callback: async () => {
				const count = await this.trackManager.generateEntityTracks({
					characters: true,
					locations: true,
					groups: true,
					hideByDefault: false
				});
				new Notice(`Generated ${count} timeline track(s)`);
			}
		});

		this.addCommand({
			id: 'open-analytics-dashboard',
			name: 'Open writing analytics',
			callback: async () => {
				await this.activateAnalyticsView();
			}
		});

		this.addCommand({
			id: 'open-writing-board',
			name: 'Open writing board panel',
			callback: async () => { await this.activateWritingPanelView('board'); }
		});
		this.addCommand({
			id: 'open-writing-arc',
			name: 'Open writing arc chart panel',
			callback: async () => { await this.activateWritingPanelView('arc'); }
		});
		this.addCommand({
			id: 'open-writing-heatmap',
			name: 'Open character heatmap panel',
			callback: async () => { await this.activateWritingPanelView('heatmap'); }
		});
		this.addCommand({
			id: 'open-writing-holes',
			name: 'Open plot hole detector panel',
			callback: async () => { await this.activateWritingPanelView('holes'); }
		});

		// Plot Item management commands
		this.addCommand({
			id: 'create-new-plot-item',
			name: 'Create new plot item',
			callback: () => {
                if (!this.ensureActiveStoryOrGuide()) return;
				new PlotItemModal(this.app, this, null, async (itemData: PlotItem) => {
					await this.savePlotItem(itemData);
					new Notice(`Item "${itemData.name}" created.`);
				}).open();
			}
		});

		this.addCommand({
			id: 'view-plot-items',
			name: 'View plot items',
			callback: async () => {
				const items = await this.listPlotItems();
				new PlotItemListModal(this.app, this, items).open();
			}
		});

		// Culture management commands
		this.addCommand({
			id: 'create-new-culture',
			name: 'Create new culture',
			callback: () => {
                if (!this.ensureActiveStoryOrGuide()) return;
				new CultureModal(this.app, this, null, async (cultureData: Culture) => {
					await this.saveCulture(cultureData);
					new Notice(`Culture "${cultureData.name}" created.`);
				}).open();
			}
		});

		this.addCommand({
			id: 'view-cultures',
			name: 'View cultures',
			callback: async () => {
				const cultures = await this.listCultures();
				new CultureListModal(this.app, this, cultures).open();
			}
		});

		// Economy management commands
		this.addCommand({
			id: 'create-new-economy',
			name: 'Create new economy',
			callback: () => {
                if (!this.ensureActiveStoryOrGuide()) return;
				new EconomyModal(this.app, this, null, async (economyData: Economy) => {
					await this.saveEconomy(economyData);
					new Notice(`Economy "${economyData.name}" created.`);
				}).open();
			}
		});

		this.addCommand({
			id: 'view-economies',
			name: 'View economies',
			callback: async () => {
				const economies = await this.listEconomies();
				new EconomyListModal(this.app, this, economies).open();
			}
		});

		// Magic System management commands
		this.addCommand({
			id: 'create-new-magic-system',
			name: 'Create new magic system',
			callback: () => {
                if (!this.ensureActiveStoryOrGuide()) return;
				new MagicSystemModal(this.app, this, null, async (magicSystemData: MagicSystem) => {
					await this.saveMagicSystem(magicSystemData);
					new Notice(`Magic System "${magicSystemData.name}" created.`);
				}).open();
			}
		});

		this.addCommand({
			id: 'view-magic-systems',
			name: 'View magic systems',
			callback: async () => {
				const magicSystems = await this.listMagicSystems();
				new MagicSystemListModal(this.app, this, magicSystems).open();
			}
		});

		// Compendium management commands
		this.addCommand({
			id: 'create-new-compendium-entry',
			name: 'Create new compendium entry',
			callback: async () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				new CompendiumEntryModal(this.app, this, null, async (entry: CompendiumEntry) => {
					await this.saveCompendiumEntry(entry);
					new Notice(t('compendiumEntryCreated', entry.name));
				}).open();
			}
		});

		this.addCommand({
			id: 'view-compendium',
			name: 'View compendium',
			callback: async () => {
				const entries = await this.listCompendiumEntries();
				new CompendiumListModal(this.app, this, entries).open();
			}
		});

		// Map view command
		this.addCommand({
			id: 'open-map-view',
			name: 'Open map view',
			callback: async () => {
				await this.activateMapView();
			}
		});

		// DEPRECATED: Map functionality has been deprecated
		// Map management commands
		// this.addCommand({
		// 	id: 'create-new-map',
		// 	name: 'Create new map',
		// 	callback: async () => {
		// 		if (!this.ensureActiveStoryOrGuide()) return;
		// 		// Open map editor view for new map
		// 		await this.openMapEditor();
		// 	}
		// });

		// this.addCommand({
		// 	id: 'open-map-editor',
		// 	name: 'Open map editor panel',
		// 	callback: async () => {
		// 		if (!this.ensureActiveStoryOrGuide()) return;
		// 		// Open map editor panel (will create new map if none loaded)
		// 		await this.openMapEditor();
		// 	}
		// });

		// this.addCommand({
		// 	id: 'view-maps',
		// 	name: 'View maps',
		// 	callback: async () => {
		// 		const maps = await this.listMaps();
		// 		import('./modals/MapListModal').then(({ MapListModal }) => {
		// 			new MapListModal(this.app, this, maps).open();
		// 		});
		// 	}
		// });

		// Gallery management command
		this.addCommand({
			id: 'open-gallery',
			name: 'Open gallery',
			callback: () => {
				new GalleryModal(this.app, this).open();
			}
		});

		// Reference management commands
		this.addCommand({
			id: 'create-new-reference',
			name: 'Create new reference',
			callback: () => {
                if (!this.ensureActiveStoryOrGuide()) return;
                void import('./modals/ReferenceModal').then(({ ReferenceModal }) => {
					new ReferenceModal(this.app, this, null, async (ref: Reference) => {
						await this.saveReference(ref);
						new Notice(`Reference "${ref.name}" created.`);
					}).open();
				});
			}
		});
		this.addCommand({
			id: 'view-references',
			name: 'View references',
			callback: async () => {
				await this.activateView();
				window.setTimeout(() => { this.navigateDashboardToTab('references'); }, 50);
			}
		});

		// Chapter management commands
		this.addCommand({
			id: 'create-new-chapter',
			name: 'Create new chapter',
			callback: () => {
                if (!this.ensureActiveStoryOrGuide()) return;
                void import('./modals/ChapterModal').then(({ ChapterModal }) => {
					new ChapterModal(this.app, this, null, async (ch: Chapter) => {
						await this.saveChapter(ch);
						new Notice(`Chapter "${ch.name}" created.`);
					}).open();
				});
			}
		});
		this.addCommand({
			id: 'view-chapters',
			name: 'View chapters',
			callback: async () => {
				await this.activateView();
				window.setTimeout(() => { this.navigateDashboardToTab('chapters'); }, 50);
			}
		});

		// Import command
		this.addCommand({
			id: 'import-story',
			name: 'Import story/chapters',
			callback: () => {
				void import('./modals/ImportConfigModal').then(({ ImportConfigModal }) => {
					new ImportConfigModal(this.app, this).open();
				});
			}
		});

		// Scene management commands
		this.addCommand({
			id: 'create-new-scene',
			name: 'Create new scene',
			callback: () => {
                if (!this.ensureActiveStoryOrGuide()) return;
                void import('./modals/SceneModal').then(({ SceneModal }) => {
					new SceneModal(this.app, this, null, async (sc: Scene) => {
						await this.saveScene(sc);
						new Notice(`Scene "${sc.name}" created.`);
					}).open();
				});
			}
		});
		this.addCommand({
			id: 'view-scenes',
			name: 'View scenes',
			callback: async () => {
				await this.activateView();
				window.setTimeout(() => { this.navigateDashboardToTab('scenes'); }, 50);
			}
		});

		// --- Group management commands ---
		this.addCommand({
			id: 'create-group',
			name: 'Create group',
			callback: async () => {
                if (!this.ensureActiveStoryOrGuide()) return;
				new PromptModal(this.app, {
                    title: 'Create group',
                    label: 'Group name',
                    validator: (value) => !value.trim() ? 'Required' : null,
                    onSubmit: (name) => { void (async () => {
                        const trimmed = name.trim();
                        await this.createGroup(trimmed);
                        new Notice(`Group "${trimmed}" created.`);
                    })(); }
                }).open();
			}
		});
    this.addCommand({
      id: 'view-groups',
      name: 'View groups',
      callback: async () => {
        await this.activateView();
        window.setTimeout(() => { this.navigateDashboardToTab('groups'); }, 50);
      }
    });
		this.addCommand({
			id: 'rename-group',
			name: 'Rename group',
            callback: async () => {
                const groups = this.getGroups();
                if (groups.length === 0) {
                    new Notice('No groups to rename.');
                    return;
                }
                // Use GroupSuggestModal for better reliability
                new GroupSuggestModal(this.app, this, (group) => {
                    if (!group) return;
                    new PromptModal(this.app, {
                        title: 'New name',
                        label: 'Enter new group name',
                        defaultValue: group.name,
                        validator: (v) => !v.trim() ? 'Required' : null,
                        onSubmit: (newName) => { void (async () => {
                            await this.updateGroup(group.id, { name: newName.trim() });
                            new Notice(`Group renamed to "${newName.trim()}".`);
                        })(); }
                    }).open();
                }).open();
            }
		});
		this.addCommand({
			id: 'delete-group',
			name: 'Delete group',
            callback: async () => {
                const groups = this.getGroups();
                if (groups.length === 0) {
                    new Notice('No groups to delete.');
                    return;
                }
                // Use GroupSuggestModal for better reliability
                new GroupSuggestModal(this.app, this, (group) => {
                    if (!group) return;
                    new ConfirmModal(this.app, {
                        title: 'Confirm delete',
                        body: `Are you sure you want to delete group "${group.name}"?`,
                        onConfirm: () => { void (async () => {
                            await this.deleteGroup(group.id);
                            new Notice(`Group "${group.name}" deleted.`);
                        })(); }
                    }).open();
                }).open();
            }
		});

		// Story Board command - Create visual canvas of scenes
		this.addCommand({
			id: 'create-story-board',
			name: 'Create story board',
			callback: async () => {
				await this.createStoryBoard();
			}
		});

		// Update Story Board command - Update existing story board with changes
		this.addCommand({
			id: 'update-story-board',
			name: 'Update story board',
			callback: async () => {
				await this.updateStoryBoard();
			}
		});

		// Open Story Board command - Open the existing story board canvas
		this.addCommand({
			id: 'open-story-board',
			name: 'Open story board',
			callback: async () => {
				await this.openStoryBoard();
			}
		});

		// ============================================================
		// World-Building Entity Commands
		// ============================================================

		// Create Culture
		this.addCommand({
			id: 'create-new-culture',
			name: 'Create new culture',
			callback: () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				void import('./modals/CultureModal').then(({ CultureModal }) => {
					new CultureModal(this.app, this, null, async (culture) => {
						await this.saveCulture(culture);
						new Notice(`Culture "${culture.name}" created.`);
					}).open();
				});
			}
		});

		// Create Economy
		this.addCommand({
			id: 'create-new-economy',
			name: 'Create new economy',
			callback: () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				void import('./modals/EconomyModal').then(({ EconomyModal }) => {
					new EconomyModal(this.app, this, null, async (economy) => {
						await this.saveEconomy(economy);
						new Notice(`Economy "${economy.name}" created.`);
					}).open();
				});
			}
		});

		// Create Magic System
		this.addCommand({
			id: 'create-new-magic-system',
			name: 'Create new magic system',
			callback: () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				void import('./modals/MagicSystemModal').then(({ MagicSystemModal }) => {
					new MagicSystemModal(this.app, this, null, async (magicSystem) => {
						await this.saveMagicSystem(magicSystem);
						new Notice(`Magic System "${magicSystem.name}" created.`);
					}).open();
				});
			}
		});

		// ============================================================
		// Timeline Fork Commands
		// ============================================================

		// Create timeline fork
		this.addCommand({
			id: 'create-timeline-fork',
			name: 'Create timeline fork',
			callback: () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				void import('./modals/TimelineForkModal').then(({ TimelineForkModal }) => {
					new TimelineForkModal(
						this.app,
						this,
						null,
						async (fork) => {
							await this.createTimelineFork(
								fork.name,
								fork.divergenceEvent,
								fork.divergenceDate,
								fork.description || ''
							);
						}
					).open();
				});
			}
		});

		// View timeline forks
		this.addCommand({
			id: 'view-timeline-forks',
			name: 'View timeline forks',
			callback: () => {
				if (!this.ensureActiveStoryOrGuide()) return;
				void import('./modals/TimelineForkListModal').then(({ TimelineForkListModal }) => {
					new TimelineForkListModal(this.app, this).open();
				});
			}
		});

		// Move eras, tracks and branches into notes
		this.addCommand({
			id: 'migrate-timeline-entities-to-notes',
			name: 'Move timeline eras, tracks and branches into notes',
			callback: () => this.openTimelineEntityMigration()
		});

		// Undo the notes migration
		this.addCommand({
			id: 'rollback-timeline-entities-migration',
			name: 'Undo timeline notes migration',
			callback: () => { void this.rollbackTimelineEntityMigration(); }
		});

		// ============================================================
		// Conflict Detection Commands
		// ============================================================

		// Detect timeline conflicts
		this.addCommand({
			id: 'detect-timeline-conflicts',
			name: 'Detect timeline conflicts',
			callback: async () => {
				new Notice('Scanning timeline for conflicts...');

				const [events, characters, locations] = await Promise.all([
					this.listEvents(), this.listCharacters(), this.listLocations(),
				]);
				const detectedConflicts = ConflictDetector.detectAllConflicts(events, characters, locations, this.getReferenceTodayDate());
				const conflicts = ConflictDetector.toStorageFormat(detectedConflicts);

				await this.setTimelineConflicts(conflicts);

				new Notice(`Found ${conflicts.length} timeline conflict(s)`);

				// Open conflicts modal
				const { ConflictListModal } = await import('./modals/ConflictListModal');
				new ConflictListModal(
					this.app,
					this,
					conflicts,
					async () => {
						// Re-scan callback - re-run conflict detection
						new Notice('Re-scanning timeline for conflicts...');
						const [events, characters, locations] = await Promise.all([
							this.listEvents(), this.listCharacters(), this.listLocations(),
						]);
						const detectedConflicts = ConflictDetector.detectAllConflicts(events, characters, locations, this.getReferenceTodayDate());
						const newConflicts = ConflictDetector.toStorageFormat(detectedConflicts);

						await this.setTimelineConflicts(newConflicts);
						new Notice(`Found ${newConflicts.length} timeline conflict(s)`);
					}
				).open();
			}
		});

		// View existing conflicts
		this.addCommand({
			id: 'view-timeline-conflicts',
			name: 'View timeline conflicts',
			callback: async () => {
				const conflicts = this.getTimelineConflicts();

				if (conflicts.length === 0) {
					new Notice('No conflicts detected. Run "detect timeline conflicts" to scan.');
					return;
				}

				const { ConflictListModal } = await import('./modals/ConflictListModal');
				new ConflictListModal(
					this.app,
					this,
					conflicts,
					async () => {
						// Re-scan callback - re-run conflict detection
						new Notice('Re-scanning timeline for conflicts...');
						const [events, characters, locations] = await Promise.all([
							this.listEvents(), this.listCharacters(), this.listLocations(),
						]);
						const detectedConflicts = ConflictDetector.detectAllConflicts(events, characters, locations, this.getReferenceTodayDate());
						const newConflicts = ConflictDetector.toStorageFormat(detectedConflicts);

						await this.setTimelineConflicts(newConflicts);
						new Notice(`Found ${newConflicts.length} timeline conflict(s)`);
					}
				).open();
			}
		});

		// --- Entity Template Commands ---
		this.addCommand({
			id: 'open-entity-template-library',
			name: 'Open entity template library',
			callback: async () => {
				const { TemplateLibraryModal } = await import('./modals/TemplateLibraryModal');
				new TemplateLibraryModal(this.app, this).open();
			}
		});

		// Save current note as template
		this.addCommand({
			id: 'save-note-as-template',
			name: 'Save current note as template',
			callback: () => {
				void SaveNoteAsTemplateCommand.execute(this);
			}
		});

		// ============================================================
		// Manuscript & Compile Commands (Longform-inspired)
		// ============================================================

		// Navigate to next scene
		this.addCommand({
			id: 'next-scene',
			name: 'Go to next scene in manuscript',
			callback: async () => {
				const { SceneOrderManager } = await import('./compile');
				const manager = new SceneOrderManager(this);
				const success = await manager.navigateToNextScene();
				if (!success) {
					new Notice('No next scene available');
				}
			}
		});

		// Navigate to previous scene
		this.addCommand({
			id: 'previous-scene',
			name: 'Go to previous scene in manuscript',
			callback: async () => {
				const { SceneOrderManager } = await import('./compile');
				const manager = new SceneOrderManager(this);
				const success = await manager.navigateToPreviousScene();
				if (!success) {
					new Notice('No previous scene available');
				}
			}
		});

		// Compile manuscript
		this.addCommand({
			id: 'compile-manuscript',
			name: 'Compile manuscript',
			callback: async () => {
				const activeStory = this.settings.stories.find(s => s.id === this.settings.activeStoryId);
				if (!activeStory) {
					new Notice('No active story selected');
					return;
				}

				const { CompileEngine, SceneOrderManager } = await import('./compile');
				const sceneManager = new SceneOrderManager(this);
				const draft = sceneManager.getActiveDraft(activeStory);
				
				if (!draft) {
					new Notice('No draft available. Create a draft first.');
					return;
				}

				const engine = new CompileEngine(this.app, this);
				new Notice('Compiling manuscript...');
				
				const workflow = engine.resolveWorkflowForDraft(draft);
				
				try {
					const result = await engine.compile(draft, workflow);
					if (result.success) {
						const wordCount = result.stats?.wordCount ?? 0;
						new Notice(`Manuscript compiled! ${wordCount} words`);
					} else {
						new Notice(`Compile failed: ${result.error || 'Unknown error'}`);
					}
				} catch (error) {
					
					new Notice(`Compile failed: ${error}`);
				}
			}
		});

		// Create new draft
		this.addCommand({
			id: 'create-draft',
			name: 'Create new manuscript draft',
			callback: async () => {
				const activeStory = this.settings.stories.find(s => s.id === this.settings.activeStoryId);
				if (!activeStory) {
					new Notice('No active story selected');
					return;
				}

				const { SceneOrderManager } = await import('./compile');
				const manager = new SceneOrderManager(this);
				const existingDrafts = manager.getDraftsForStory(activeStory.id);
				const draftNumber = existingDrafts.length + 1;
				const draftName = `Draft ${draftNumber}`;
				
				await manager.createDraft(activeStory, draftName);
				new Notice(`Created "${draftName}"`);
			}
		});

		// Indent current scene
		this.addCommand({
			id: 'indent-scene',
			name: 'Indent current scene in draft',
			callback: async () => {
				const { SceneOrderManager } = await import('./compile');
				const manager = new SceneOrderManager(this);
				const currentScene = await manager.getCurrentScene();
				
				if (!currentScene || !currentScene.id) {
					new Notice('No scene file active');
					return;
				}

				const story = manager.getStoryForScene(currentScene);
				if (!story) {
					new Notice('Could not determine story for scene');
					return;
				}

				const draft = manager.getActiveDraft(story);
				if (!draft) {
					new Notice('No draft available');
					return;
				}

				const success = await manager.indentScene(draft, currentScene.id);
				if (success) {
					new Notice('Scene indented');
				} else {
					new Notice('Cannot indent scene further');
				}
			}
		});

		// Unindent current scene
		this.addCommand({
			id: 'unindent-scene',
			name: 'Unindent current scene in draft',
			callback: async () => {
				const { SceneOrderManager } = await import('./compile');
				const manager = new SceneOrderManager(this);
				const currentScene = await manager.getCurrentScene();
				
				if (!currentScene || !currentScene.id) {
					new Notice('No scene file active');
					return;
				}

				const story = manager.getStoryForScene(currentScene);
				if (!story) {
					new Notice('Could not determine story for scene');
					return;
				}

				const draft = manager.getActiveDraft(story);
				if (!draft) {
					new Notice('No draft available');
					return;
				}

				const success = await manager.unindentScene(draft, currentScene.id);
				if (success) {
					new Notice('Scene unindented');
				} else {
					new Notice('Cannot unindent scene further');
				}
			}
		});

		// Toggle scene in compile
		this.addCommand({
			id: 'toggle-scene-compile',
			name: 'Toggle scene include in compile',
			callback: async () => {
				const { SceneOrderManager } = await import('./compile');
				const manager = new SceneOrderManager(this);
				const currentScene = await manager.getCurrentScene();
				
				if (!currentScene || !currentScene.id) {
					new Notice('No scene file active');
					return;
				}

				const story = manager.getStoryForScene(currentScene);
				if (!story) {
					new Notice('Could not determine story for scene');
					return;
				}

				const draft = manager.getActiveDraft(story);
				if (!draft) {
					new Notice('No draft available');
					return;
				}

				await manager.toggleSceneInCompile(draft, currentScene.id);
				const ref = draft.sceneOrder.find(s => s.sceneId === currentScene.id);
				const status = ref?.includeInCompile ? 'included' : 'excluded';
				new Notice(`Scene ${status} from compile`);
			}
		});

		// Show word count
		this.addCommand({
			id: 'show-word-count',
			name: 'Show manuscript word count',
			callback: async () => {
				const activeStory = this.settings.stories.find(s => s.id === this.settings.activeStoryId);
				if (!activeStory) {
					new Notice('No active story selected');
					return;
				}

				const { WordCountTracker, SceneOrderManager } = await import('./compile');
				const sceneManager = new SceneOrderManager(this);
				const wordTracker = new WordCountTracker(this);
				
				const draft = sceneManager.getActiveDraft(activeStory);
				if (draft) {
					const wordCount = await sceneManager.calculateDraftWordCount(draft);
					new Notice(`📖 ${activeStory.name} - ${draft.name}\n${wordTracker.formatWordCount(wordCount)} words`);
				} else {
					const wordCount = await wordTracker.getStoryWordCount(activeStory);
					new Notice(`📖 ${activeStory.name}\n${wordTracker.formatWordCount(wordCount)} words`);
				}
			}
		});

		// Data Migration Command
		this.addCommand({
			id: 'migrate-location-data',
			name: 'Migrate location data (fix map bindings & entity refs)',
			callback: async () => {
				new Notice('Starting location data migration...');
				try {
					const migration = new LocationMigration(this);
					const result = await migration.migrateAllLocations();
					if (result.errors.length > 0) {
						new Notice(`Migration completed with ${result.errors.length} errors. Check console for details.`);
						
					} else {
						new Notice(`Migration complete! Updated ${result.migrated} location(s).`);
					}
				} catch (error) {
					
					new Notice(`Migration failed: ${error}`);
				}
			}
		});
	}

	/**
	 * Activate or focus the dashboard view
	 * Creates a new view if none exists, otherwise focuses existing view
	 */
	async activateView() {
		const { workspace } = this.app;

		let leaf: WorkspaceLeaf | null = null;
		const leaves = workspace.getLeavesOfType(VIEW_TYPE_DASHBOARD);

		if (leaves.length > 0) {
			// Reuse existing dashboard view
			leaf = leaves[0];
		} else {
			// Create new dashboard view in right sidebar
			leaf = workspace.getRightLeaf(false);
			if (leaf) {
				await leaf.setViewState({ type: VIEW_TYPE_DASHBOARD, active: true });
			} else {
				
				new Notice("Error opening dashboard: Could not create workspace leaf.");
				return;
			}
		}

		// Ensure leaf is valid before revealing
		if (!leaf) {
			
			new Notice("Error revealing dashboard: Workspace leaf not found.");
			return;
		}

		// Show the view (expand sidebar if collapsed)
		void workspace.revealLeaf(leaf);
	}

    /** Opens (or reveals) the Lorelog dashboard in a tab. */
    async activateLoreDashboard(): Promise<void> {
        const { workspace } = this.app;
        let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(VIEW_TYPE_LORE_DASHBOARD)[0] ?? null;
        if (!leaf) {
            leaf = workspace.getLeaf('tab');
            if (leaf) await leaf.setViewState({ type: VIEW_TYPE_LORE_DASHBOARD, active: true });
        }
        if (!leaf) return;
        void workspace.revealLeaf(leaf);
    }

    /** Opens the player screen in a pop-out window, or reveals the one already open. */
    async openPlayerScreen(): Promise<void> {
        const { workspace } = this.app;
        const existing = workspace.getLeavesOfType(VIEW_TYPE_PLAYER_SCREEN)[0];
        if (existing) {
            void workspace.revealLeaf(existing);
            return;
        }
        const leaf = workspace.getLeaf('window');
        await leaf.setViewState({ type: VIEW_TYPE_PLAYER_SCREEN, active: true });
        void workspace.revealLeaf(leaf);
    }

    /** A session handed to a Campaign tab that is still opening; it loads it before its first draw. */
    private pendingCampaignOpen: { session: CampaignSession; startingScene?: Scene; isNew?: boolean } | null = null;

    /** Called by a Campaign view as it opens. */
    takePendingCampaignOpen(): { session: CampaignSession; startingScene?: Scene; isNew?: boolean } | null {
        const pending = this.pendingCampaignOpen;
        this.pendingCampaignOpen = null;
        return pending;
    }

    /**
     * Activate or focus the Campaign view, optionally loading a session. `isNew` marks a session
     * just created, which enters its starting scene; any other session resumes where it was left.
     */
    async activateCampaignView(session?: CampaignSession, startingScene?: Scene, options: { isNew?: boolean } = {}): Promise<void> {
        const { workspace } = this.app;
        const existing = workspace.getLeavesOfType(VIEW_TYPE_CAMPAIGN)[0];
        if (existing) {
            // A tab restored at startup is a placeholder until shown; load the real view first.
            await existing.loadIfDeferred();
            void workspace.revealLeaf(existing);
            if (session && existing.view instanceof CampaignView) {
                await existing.view.loadSession(session, startingScene, options);
                await existing.view.render();
            }
            return;
        }

        const leaf = workspace.getLeaf('tab');
        // The new view loads the session as it opens, so the session list is never drawn first.
        this.pendingCampaignOpen = session ? { session, startingScene, isNew: options.isNew } : null;
        let unclaimed: { session: CampaignSession; startingScene?: Scene; isNew?: boolean } | null = null;
        try {
            await leaf.setViewState({ type: VIEW_TYPE_CAMPAIGN, active: true });
        } finally {
            unclaimed = this.pendingCampaignOpen;
            this.pendingCampaignOpen = null;
        }
        void workspace.revealLeaf(leaf);
        // Not opened yet (Obsidian deferred it): load the session the usual way once it is.
        if (unclaimed) {
            await leaf.loadIfDeferred();
            if (leaf.view instanceof CampaignView) {
                await leaf.view.loadSession(unclaimed.session, unclaimed.startingScene, { isNew: unclaimed.isNew });
                await leaf.view.render();
            }
        }
    }

    private getCampaignViewInstance(): CampaignView | null {
        const leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_CAMPAIGN)[0];
        if (!leaf) return null;
        return leaf.view as CampaignView;
    }

    private getLoadedCampaignSession(): CampaignSession | null {
        const view = this.getCampaignViewInstance();
        const session = view?.getLoadedSession();
        return session ? { ...session } : null;
    }

    private async getLatestCampaignSession(): Promise<CampaignSession | null> {
        const sessions = await this.listSessions().catch(() => [] as CampaignSession[]);
        return sessions[0] ?? null;
    }

    private async getActiveSceneForCampaignCommand(): Promise<Scene | null> {
        const activeFile = this.app.workspace.getActiveFile();
        if (!activeFile) return null;
        const activePath = normalizePath(activeFile.path);
        const scenes = await this.listScenes().catch(() => [] as Scene[]);
        return scenes.find(scene => normalizePath(scene.filePath || '') === activePath) ?? null;
    }

    private async openCampaignSessionManager(preferredStartingScene?: Scene): Promise<void> {
        if (!this.ensureActiveStoryOrGuide()) return;
        const { CampaignSessionModal } = await import('./modals/CampaignSessionModal');
        new CampaignSessionModal(
            this.app,
            this,
            (session, isNew) => { void (async () => {
                await this.activateCampaignView(session, preferredStartingScene, { isNew });
            })(); },
            preferredStartingScene
        ).open();
    }

    private async openCampaignSessionNote(session?: CampaignSession | null): Promise<void> {
        const targetSession = session ?? this.getLoadedCampaignSession() ?? await this.getLatestCampaignSession();
        if (!targetSession?.filePath) {
            new Notice('No campaign session note available.');
            return;
        }
        await this.app.workspace.openLinkText(targetSession.filePath, '', 'tab');
    }

    /** Activate or focus the Scene Graph view. */
    async activateSceneGraphView(): Promise<void> {
        const { workspace } = this.app;
        let leaf: WorkspaceLeaf | null = null;
        const leaves = workspace.getLeavesOfType(VIEW_TYPE_SCENE_GRAPH);
        if (leaves.length > 0) {
            leaf = leaves[0];
        } else {
            leaf = workspace.getLeaf('tab');
            if (leaf) await leaf.setViewState({ type: VIEW_TYPE_SCENE_GRAPH, active: true });
        }
        if (!leaf) return;
        void workspace.revealLeaf(leaf);
    }

	/**
	 * Activate or focus the timeline panel view in the main editor area
	 * Creates a new view as a tab if none exists, otherwise focuses existing view
	 */
	async activateTimelineView() {
		const { workspace } = this.app;

		// Check if a timeline view already exists
		const existingLeaves = workspace.getLeavesOfType(VIEW_TYPE_TIMELINE);

		if (existingLeaves.length > 0) {
			// Reveal existing timeline view
			void workspace.revealLeaf(existingLeaves[0]);
			return;
		}

		// Create new leaf for timeline view in main editor area (as a tab)
		const leaf = workspace.getLeaf('tab');
		if (leaf) {
			await leaf.setViewState({
				type: VIEW_TYPE_TIMELINE,
				active: true
			});
			void workspace.revealLeaf(leaf);
		} else {
			
			new Notice("Error opening timeline panel: Could not create workspace leaf.");
		}
	}

	async activateAnalyticsView() {
		const { workspace } = this.app;

		// Check if analytics view already exists
		const existingLeaves = workspace.getLeavesOfType(VIEW_TYPE_ANALYTICS);

		if (existingLeaves.length > 0) {
			// Reveal existing analytics view
			void workspace.revealLeaf(existingLeaves[0]);
			return;
		}

		// Create new leaf for analytics view in main editor area (as a tab)
		const leaf = workspace.getLeaf('tab');
		if (leaf) {
			await leaf.setViewState({
				type: VIEW_TYPE_ANALYTICS,
				active: true
			});
			void workspace.revealLeaf(leaf);
		} else {
			
			new Notice("Error opening analytics dashboard: Could not create workspace leaf.");
		}
	}

	/**
	 * Open (or focus) the writing panel view at a specific mode.
	 * If a panel already exists it is focused and its mode is updated.
	 */
	async activateWritingPanelView(mode: import('./views/WritingViewRenderers').WritingPanelMode = 'board'): Promise<void> {
		const { workspace } = this.app;
		const existing = workspace.getLeavesOfType(VIEW_TYPE_WRITING_PANEL);
		if (existing.length > 0) {
			void workspace.revealLeaf(existing[0]);
			const view = existing[0].view as unknown as WritingPanelView;
			if (typeof view.setMode === 'function') await view.setMode(mode);
			return;
		}
		const leaf = workspace.getLeaf('tab');
		if (leaf) {
			await leaf.setViewState({ type: VIEW_TYPE_WRITING_PANEL, active: true, state: { mode } });
			void workspace.revealLeaf(leaf);
		}
	}

	/**
	 * Open the map editor view
	 * @param mapId Optional map ID to load in the editor
	 */
	async openMapEditor(mapId?: string): Promise<void> {
		// Redirect to the new MapView
		await this.activateMapView(mapId);
	}

	/**
	 * Utility Methods - Generic functionality used across the plugin
	 */

	/**
	 * Ensure a folder exists in the vault, creating it if necessary
	 * @param folderPath The path of the folder to ensure exists
	 * @throws Error if the path exists but is not a folder
	 */
    async ensureFolder(folderPath: string): Promise<void> {
        const normalizedPath = normalizePath(folderPath);
        // Create missing parent segments one by one (mkdir -p behavior)
        const segments = normalizedPath.split('/').filter(Boolean);
        let current = '';
        for (const seg of segments) {
            current = current ? `${current}/${seg}` : seg;
            const af = this.app.vault.getAbstractFileByPath(current);
            if (!af) {
                // Older Obsidian builds can lag updating the metadata tree even when the folder
                // already exists on disk. Check the adapter before attempting to create again.
                if (await this.app.vault.adapter.exists(current)) {
                    continue;
                }
                try {
                    await this.app.vault.createFolder(current);
                } catch (error) {
                    const message = error instanceof Error ? error.message : String(error ?? '');

                    // Handle race condition / stale folder index on older Obsidian versions:
                    // the folder may already exist on disk even if getAbstractFileByPath has not
                    // caught up yet.
                    const existingFolder = this.app.vault.getAbstractFileByPath(current);
                    if (
                        existingFolder instanceof TFolder ||
                        message.toLowerCase().includes('folder already exists') ||
                        await this.app.vault.adapter.exists(current)
                    ) {
                        // Folder was created by another call, continue
                        continue;
                    }
                    // Re-throw if it's a different error
                    throw error;
                }
            } else if (!(af instanceof TFolder)) {
                const errorMsg = `Error: Path ${current} exists but is not a folder. Check Storyteller suite settings.`;
                new Notice(errorMsg);
                
                throw new Error(errorMsg);
            }
        }
    }

    /**
     * Check if image needs tiles and trigger generation if needed
     * Called automatically after image upload
     *
     * @param imagePath - Vault path to uploaded image
     * @param imageData - Image ArrayBuffer for dimension checking
     * @param force - If true, generate tiles regardless of threshold (for map images)
     */
    async maybeTriggerTileGeneration(
        imagePath: string,
        imageData: ArrayBuffer,
        force = false
    ): Promise<void> {
        try {
            // Check if tiling is enabled (unless forcing)
            const threshold = this.settings.tiling?.autoGenerateThreshold || -1;
            
            
            
            if (!force && threshold < 0) {
                // Tiling disabled (unless forcing)
                
                new Notice('Tile generation is disabled. Enable it in plugin settings to auto-generate tiles.');
                return;
            }

            // Get image dimensions
            
            const dimensions = await this.getImageDimensions(imageData);
            

            // Check if image exceeds threshold (unless forcing)
            if (!force && dimensions.width < threshold && dimensions.height < threshold) {
                
                new Notice(`Image (${dimensions.width}x${dimensions.height}px) is below tiling threshold (${threshold}px). Tiles will not be generated.`);
                return;
            }

            // Show notification
            const forceMsg = force ? ' (forced for map)' : '';
            new Notice(`Generating map tiles for ${dimensions.width}x${dimensions.height}px image${forceMsg}...`);

            // Import and create tile generator
            const { TileGenerator } = await import('./leaflet/TileGenerator');
            const tileGenerator = new TileGenerator(this.app, this);

            // Generate tiles (run in background, don't await)
            tileGenerator.generateTiles(imagePath, {
                onProgress: (progress) => {
                    if (this.settings.tiling?.showProgressNotifications) {
                        this.updateTileProgressNotice(progress);
                    }
                }
            }).then(() => {
                new Notice('Map tiles generated successfully!');
            }).catch((error: unknown) => {

                new Notice('Failed to generate map tiles: ' + (error instanceof Error ? error.message : String(error)));
            });

        } catch (error) {
            
            const errorMessage = error instanceof Error ? error.message : String(error);
            new Notice(`Tile generation error: ${errorMessage}. Check console for details.`);
            throw error; // Re-throw so caller can handle it
        }
    }

    /**
     * Force tile generation for a map image and wait for completion
     * Used when initializing a map that requires tiles
     *
     * @param imagePath - Vault path to image
     * @returns Promise that resolves when tiles are generated
     */
    async forceGenerateTilesForMap(imagePath: string): Promise<string> {
        try {
            
            
            // Read image data once
            const imageData = await this.app.vault.adapter.readBinary(imagePath);
            
            // Check if tiles already exist by calculating hash
            const hashBuffer = await crypto.subtle.digest('SHA-256', imageData);
            const hash = Array.from(new Uint8Array(hashBuffer))
                .map(b => b.toString(16).padStart(2, '0'))
                .join('')
                .substring(0, 16);
            
            const metadataPath = `StorytellerSuite/MapTiles/${hash}/metadata.json`;
            const existingMetadata = this.app.vault.getAbstractFileByPath(metadataPath);
            
            if (existingMetadata instanceof TFile) {
                
                return hash;
            }

            // Get image dimensions for notification
            const dimensions = await this.getImageDimensions(imageData);
            new Notice(`Generating map tiles for ${dimensions.width}x${dimensions.height}px image...`);

            // Import and create tile generator
            const { TileGenerator } = await import('./leaflet/TileGenerator');
            const tileGenerator = new TileGenerator(this.app, this);

            // Generate tiles and wait for completion
            const tileHash = await tileGenerator.generateTiles(imagePath, {
                onProgress: (progress) => {
                    if (this.settings.tiling?.showProgressNotifications) {
                        this.updateTileProgressNotice(progress);
                    }
                }
            });

            new Notice('Map tiles generated successfully!');
            return tileHash;

        } catch (error) {
            
            const errorMessage = error instanceof Error ? error.message : String(error);
            new Notice(`Failed to generate map tiles: ${errorMessage}`);
            throw error;
        }
    }

    /**
     * Generate image grid markdown from array of image paths
     * Creates a responsive grid layout with Obsidian image embeds
     * Uses a div-based CSS grid approach to avoid markdown table pipe conflicts
     *
     * @param images - Array of image file paths
     * @param imageSize - Size of each image in pixels (default: 200)
     * @returns Markdown string with image grid
     */
    private generateImageGridMarkdown(
        images: string[] | undefined,
        imageSize: number = 200
    ): string {
        if (!images || images.length === 0) {
            return '';
        }

        // Use simple image embeds - one per line
        // Obsidian renders these inline, and our CSS will handle grid layout
        // This avoids the markdown table pipe character conflict entirely
        const imageEmbeds = images.map(img => `![[${img}|${imageSize}]]`).join('\n');

        return imageEmbeds;
    }

    /**
     * Get dimensions of image from ArrayBuffer
     * Loads image in memory to read native dimensions
     *
     * @param imageData - Image file data
     * @returns Image width and height
     */
    private async getImageDimensions(
        imageData: ArrayBuffer
    ): Promise<{ width: number; height: number }> {
        if (isSvgArrayBuffer(imageData)) {
            const info = getSvgSourceInfoFromArrayBuffer(imageData);
            return {
                width: info.width,
                height: info.height
            };
        }

        return new Promise((resolve, reject) => {
            const blob = new Blob([imageData]);
            const url = URL.createObjectURL(blob);
            const img = new Image();

            img.onload = () => {
                URL.revokeObjectURL(url);
                resolve({
                    width: img.naturalWidth || img.width,
                    height: img.naturalHeight || img.height
                });
            };

            img.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error('Failed to load image for dimension check'));
            };

            img.src = url;
        });
    }

    /**
     * Update progress notice during tile generation
     * Reuses same notice to avoid spam
     */
    private tileProgressNotice?: Notice;
    private updateTileProgressNotice(progress: {
        percentComplete: number;
        tilesGenerated: number;
        totalTiles: number;
    }): void {
        const message = `Generating tiles: ${progress.percentComplete}% (${progress.tilesGenerated}/${progress.totalTiles})`;

        if (!this.tileProgressNotice) {
            this.tileProgressNotice = new Notice(message, 0); // 0 = don't auto-dismiss
        } else {
            this.tileProgressNotice.setMessage(message);
        }

        // Hide notice when complete
        if (progress.percentComplete >= 100) {
            window.setTimeout(() => {
                this.tileProgressNotice?.hide();
                this.tileProgressNotice = undefined;
            }, 2000);
        }
    }

	/**
	 * Generic file parser for storytelling entity files
	 * Extracts frontmatter and ALL markdown content sections dynamically
	 * @param file The file to parse
	 * @param typeDefaults Default values for the entity type
	 * @returns Parsed entity data or null if parsing fails
	 */
    async parseFile<T>(
        file: TFile,
        typeDefaults: Partial<T>,
        entityType: EntityType
	): Promise<T | null> {
		try {
			// External file moves/deletes can leave stale TFile handles briefly; skip safely.
			// The vault's own index is checked rather than the disk: a disk check per note made
			// every list (and every dashboard redraw) wait on one file-system call per entity.
			if (!(this.app.vault.getAbstractFileByPath(normalizePath(file.path)) instanceof TFile)) {
				return null;
			}

			// Read file content for markdown sections
			const content = await this.app.vault.cachedRead(file);
            const allSections = parseSectionsFromMarkdown(content);

			// Get cached frontmatter from Obsidian's metadata cache
			const fileCache = this.app.metadataCache.getFileCache(file);
			const cachedFrontmatter = fileCache?.frontmatter;

			// Also parse frontmatter directly from file content to capture empty values
			// This ensures manually-added empty fields are not lost
			const directFrontmatter = parseFrontmatterFromContent(content);

			// Merge both sources, preferring direct parsing for better empty value handling
			// Direct parsing captures empty values that the cache might miss
			const frontmatter = { ...(cachedFrontmatter || {}), ...(directFrontmatter || {}) };

			// Strip runtime-only flags that older builds leaked into notes —
			// a persisted _skipSync loaded onto the entity would silently
			// disable bidirectional sync for it on every future save.
			for (const key of Object.keys(frontmatter)) {
				if (key.startsWith('_')) delete frontmatter[key];
			}

			// A file with a frontmatter block that neither the cache nor the direct
			// parser could read (duplicate keys, bad indentation…) would otherwise
			// vanish from every list with no trace — tell the user once per file.
			const frontmatterUnparsable = content.startsWith('---') && !cachedFrontmatter && directFrontmatter === undefined;
			if (frontmatterUnparsable) {
				if (!this.warnedMalformedFiles.has(file.path)) {
					this.warnedMalformedFiles.add(file.path);
					new Notice(`Storyteller Suite: "${file.name}" has malformed frontmatter (check for duplicate keys or bad indentation). The note is hidden from lists until it's fixed.`, 10000);
				}
			} else if (this.warnedMalformedFiles.has(file.path)) {
				this.warnedMalformedFiles.delete(file.path);
			}

            if (!isStampedEntityTypeCompatible(frontmatter['entityType'], entityType)) {
                return null;
            }

			// Combine frontmatter and defaults with file path
			// IMPORTANT: Do NOT spread allSections into top-level props to avoid leaking into YAML later.
			const data: Record<string, unknown> = {
				...(typeDefaults as Record<string, unknown>),
				...frontmatter,
				filePath: file.path
			};

            // Map well-known body sections to entity fields per type.
            // Earlier entries in the map are canonical; later ones act as legacy fallbacks.
            // A field stored as a property keeps its property value, even when empty;
            // the body section only fills fields that are missing (see SectionFieldPlacement.ts).
            fillFieldsFromBodySections(entityType, this.settings.sectionFieldsInFrontmatter, data, frontmatter, allSections);

            // An item written before owners existed carries a single currentOwner.
            // Hoist it so the rest of the plugin only ever sees the plural form.
            // The legacy key is left on the note until the next save rewrites it,
            // so a read alone never mutates anything.
            if (entityType === 'item' && data['owners'] === undefined) {
                const legacyOwner = this.stripWikiLinkValue(data['currentOwner']);
                if (legacyOwner) data['owners'] = [legacyOwner];
            }

            // Connections are stored as readable strings ("type: [[Target]] — label")
            // so the Properties panel renders them; convert back to typed objects.
            // Legacy object-form entries pass through unchanged.
            if (Array.isArray(data['connections'])) {
                data['connections'] = parseTypedRelationships(data['connections'] as unknown[]);
            }

            // entityRefs and locationHistory use the same readable-string form;
            // parsed objects keep plain names here — normalizeFrontmatterEntityReferences
            // below resolves them to canonical ids exactly as before.
            if (Array.isArray(data['entityRefs'])) {
                data['entityRefs'] = parseEntityRefs(data['entityRefs'] as unknown[]);
            }
            if (Array.isArray(data['locationHistory'])) {
                data['locationHistory'] = parseLocationHistory(data['locationHistory'] as unknown[]);
            }

            // Timeline icon: read only the configured keys. The spread above copied every
            // frontmatter key onto the entity, so drop the raw copies first. Otherwise a
            // custom key would leak into the entity and be written back after a clear.
            if (entityType === 'event' || entityType === 'scene') {
                const iconKeys = this.timelineIconKeys();
                delete data['icon'];
                delete data['iconColor'];
                delete data[iconKeys.icon];
                delete data[iconKeys.color];
                Object.assign(data, readIconFromFrontmatter(frontmatter, iconKeys));
            }

            // Scene: beats is an array on the entity; convert the raw section text now.
            if (entityType === 'scene' && typeof data['beats'] === 'string') {
                const beats = (data['beats'])
                    .split('\n')
                    .map(line => line.replace(/^-\s*/, '').trim())
                    .filter(Boolean);
                if (beats.length > 0) data['beats'] = beats;
                else delete data['beats'];
            }

            // Event: optional list-style "Characters Involved" section
            if (entityType === 'event' && allSections['Characters Involved']) {
                const charactersText = allSections['Characters Involved'];
                const characters = charactersText
                    .split('\n')
                    .map(line => line.trim())
                    .filter(line => line.startsWith('- [[') && line.endsWith(']]'))
                    .map(line => line.replace(/^- \[\[(.*?)\]\]$/, '$1'));
                if (characters.length > 0) data['characters'] = characters;
            }

			// Parse relationship-style lists from sections (kept as data fields, not YAML additions)
			if (allSections['Relationships']) {
				const relationshipsText = allSections['Relationships'];
				const relationships = relationshipsText
					.split('\n')
					.map(line => line.trim())
					.filter(line => line.startsWith('- [[') && line.endsWith(']]'))
					.map(line => line.replace(/^- \[\[(.*?)\]\]$/, '$1'));
				data['relationships'] = relationships;
			}

			if (allSections['Locations']) {
				const locationsText = allSections['Locations'];
				const locations = locationsText
					.split('\n')
					.map(line => line.trim())
					.filter(line => line.startsWith('- [[') && line.endsWith(']]'))
					.map(line => line.replace(/^- \[\[(.*?)\]\]$/, '$1'));
				data['locations'] = locations;
			}

			if (allSections['Events']) {
				const eventsText = allSections['Events'];
				const events = eventsText
					.split('\n')
					.map(line => line.trim())
					.filter(line => line.startsWith('- [[') && line.endsWith(']]'))
					.map(line => line.replace(/^- \[\[(.*?)\]\]$/, '$1'));
				data['events'] = events;
			}

            // Parse ```ledger blocks for entities that support balance tracking
            if (entityType === 'character' || entityType === 'location' || entityType === 'culture') {
                const { extractLedgerEntries, computeBalance, formatBalance } = await import('./utils/LedgerParser');
                const entries = extractLedgerEntries(content);
                if (entries.length > 0) {
                    data['ledger'] = entries;
                    // Derive the balance from the ledger unless the note holds a different
                    // balance, which is a manual value. Derived balances are flagged so saving
                    // does not freeze them into frontmatter (see isLedgerDerivedBalance).
                    const derived = formatBalance(computeBalance(entries));
                    if (!data['balance'] || data['balance'] === derived) {
                        data['balance'] = derived;
                        data['balanceAuto'] = true;
                    }
                }
            }

            // Do not carry forward a raw sections map on the entity; only mapped fields are kept
            if (data.sections) delete data.sections;

            // Strip [[...]] wikilink brackets from linked entity arrays — stored with brackets
            // in YAML for Obsidian Graph/Properties support, but used internally as plain names
            await this.normalizeFrontmatterEntityReferences(data);

			// Validate required name field
			if (!data['name']) {
				// Only warn once per file to avoid console spam
				if (!this.warnedMissingNameFiles.has(file.path)) {
					this.warnedMissingNameFiles.add(file.path);
					// Only surface notes that are clearly meant to be entities
					// (stamped with entityType or id) — not sheets or plain notes.
					const looksLikeEntity = frontmatter['entityType'] !== undefined || frontmatter['id'] !== undefined;
					if (!frontmatterUnparsable && looksLikeEntity) {
						new Notice(`Storyteller Suite: "${file.name}" has no name in its frontmatter and is hidden from lists.`, 10000);
					}
				}
				return null;
			}

			// Clear warning state if file now has a name
			if (this.warnedMissingNameFiles.has(file.path)) {
				this.warnedMissingNameFiles.delete(file.path);
			}

			return data as T;
		} catch (e) {
			const maybeError = e as { code?: string; message?: string };
			if (maybeError?.code === 'ENOENT' || String(maybeError?.message ?? '').includes('ENOENT')) {
				return null;
			}
			
			new Notice(`Error parsing file: ${file.name}`);
			return null;
		}
	}

    async captureCurrentWritingProgress(): Promise<void> {
        if (!this.activeWritingSessionFilePath) {
            return;
        }

        const currentFile = this.app.vault.getAbstractFileByPath(this.activeWritingSessionFilePath);
        const trackableFile = currentFile instanceof TFile && currentFile.extension === 'md'
            ? currentFile
            : null;

        await this.finishActiveWritingSession();

        if (trackableFile && this.app.workspace.getActiveFile()?.path === trackableFile.path) {
            this.wordTracker.startSession(trackableFile);
            this.activeWritingSessionFilePath = trackableFile.path;
        }
    }

	/**
	 * Character Data Management
	 * Methods for creating, reading, updating, and deleting character entities
	 */

	/**
	 * Ensure the character folder exists for the active story
	 */
	async ensureCharacterFolder(): Promise<void> {
    await this.ensureFolder(this.getEntityFolder('character'));
	}

	/**
	 * Build sanitized YAML frontmatter for each entity type.
	 * Only whitelisted keys are allowed and multi-line strings are excluded.
	 */
    private async buildLinkedFrontmatter(
        entityType: 'character' | 'location' | 'event' | 'item' | 'culture' | 'economy' | 'magicSystem' | 'compendiumEntry' | 'book' | 'map',
        src: Record<string, unknown>,
        originalFrontmatter?: Record<string, unknown>,
        extraOmitKeys?: readonly string[]
    ): Promise<Record<string, unknown>> {
        const preserve = new Set<string>(Object.keys(src || {}));
        const mode = this.settings.customFieldsMode ?? 'flatten';
        const prepared = await this.serializeFrontmatterEntityReferences(src);
        const defined = definedFieldSaveOptions(this.getCustomFieldDefinitions(entityType), prepared.source);
        const freeFormRemoved = this.removedFreeFormKeysFor(entityType, originalFrontmatter, src.customFields);
        const omitOriginalKeys = [...prepared.omitOriginalKeys, ...(extraOmitKeys ?? []), ...defined.omitKeys, ...freeFormRemoved];
        return buildFrontmatter(entityType, defined.source, preserve, {
            customFieldsMode: mode,
            originalFrontmatter,
            omitOriginalKeys,
            multilineKeys: defined.multilineKeys,
        });
    }

    /** Free-form keys the user deleted or renamed in the editor (see removedFreeFormKeys). */
    private removedFreeFormKeysFor(
        entityType: EntityType,
        originalFrontmatter: Record<string, unknown> | undefined,
        customFields: unknown
    ): string[] {
        return removedFreeFormKeys(
            entityType,
            originalFrontmatter,
            customFields,
            this.getCustomFieldDefinitions(entityType),
            getFrontmatterSectionFields(this.settings.sectionFieldsInFrontmatter, entityType)
        );
    }

    private buildFrontmatterForCharacter(src: Record<string, unknown>, originalFrontmatter?: Record<string, unknown>, extraOmitKeys?: readonly string[]): Promise<Record<string, unknown>> {
        return this.buildLinkedFrontmatter('character', src, originalFrontmatter, extraOmitKeys);
    }

    private buildFrontmatterForLocation(src: Record<string, unknown>, originalFrontmatter?: Record<string, unknown>, extraOmitKeys?: readonly string[]): Promise<Record<string, unknown>> {
        return this.buildLinkedFrontmatter('location', src, originalFrontmatter, extraOmitKeys);
    }

    /** Frontmatter keys for the timeline icon and colour, from settings (utils/EntityIcon.ts). */
    timelineIconKeys(): IconPropertyKeys {
        return resolveIconPropertyKeys(this.settings.timelineIconProperty, this.settings.timelineIconColorProperty);
    }

    /**
     * Move an entity's icon and colour onto the configured frontmatter keys, in place.
     * Returns the configured keys to remove from the note because they are now empty.
     */
    private applyTimelineIconWrite(rest: Record<string, unknown>): { omit: string[] } {
        const keys = this.timelineIconKeys();
        const writes = writeIconToFrontmatter(rest, keys);
        delete rest.icon;
        delete rest.iconColor;
        delete rest[keys.icon];
        delete rest[keys.color];
        Object.assign(rest, writes.set);
        return { omit: writes.omit };
    }

    private buildFrontmatterForEvent(src: Record<string, unknown>, originalFrontmatter?: Record<string, unknown>, extraOmitKeys?: readonly string[]): Promise<Record<string, unknown>> {
        return this.buildLinkedFrontmatter('event', src, originalFrontmatter, extraOmitKeys);
    }

    private buildFrontmatterForItem(src: Record<string, unknown>, originalFrontmatter?: Record<string, unknown>): Promise<Record<string, unknown>> {
        // parseFile has already hoisted any legacy currentOwner into owners, so
        // dropping it here completes the migration. Without the omit, the
        // original-frontmatter preservation pass would put the stale scalar back
        // on every save and the note would carry two competing owner fields.
        return this.buildLinkedFrontmatter('item', src, originalFrontmatter, ['currentOwner']);
    }

    private buildFrontmatterForCulture(src: Record<string, unknown>, originalFrontmatter?: Record<string, unknown>, extraOmitKeys?: readonly string[]): Promise<Record<string, unknown>> {
        return this.buildLinkedFrontmatter('culture', src, originalFrontmatter, extraOmitKeys);
    }


    private buildFrontmatterForEconomy(src: Record<string, unknown>, originalFrontmatter?: Record<string, unknown>): Promise<Record<string, unknown>> {
        return this.buildLinkedFrontmatter('economy', src, originalFrontmatter);
    }

    private buildFrontmatterForMagicSystem(src: Record<string, unknown>, originalFrontmatter?: Record<string, unknown>): Promise<Record<string, unknown>> {
        return this.buildLinkedFrontmatter('magicSystem', src, originalFrontmatter);
    }

    private buildFrontmatterForCompendiumEntry(src: Record<string, unknown>, originalFrontmatter?: Record<string, unknown>): Promise<Record<string, unknown>> {
        return this.buildLinkedFrontmatter('compendiumEntry', src, originalFrontmatter);
    }


	/**
	 * Save a character to the vault as a markdown file (in the active story)
	 * Creates frontmatter from character properties and adds markdown sections
	 * @param character The character data to save
	 */
	async saveCharacter(character: Character): Promise<void> {
		await this.ensureCharacterFolder();
		const folderPath = this.getEntityFolder('character');
		
		// Ensure character has a stable id for linking
		if (!character.id) {
			character.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
		}
		
		// Create safe filename from character name
		const fileName = `${character.name.replace(/[\\/:"*?<>|]+/g, '')}.md`;
		const filePath = normalizePath(`${folderPath}/${fileName}`);

		// Separate content fields from frontmatter fields (do not let sections leak)
        const charRecord = character as unknown as Record<string, unknown>;
        const currentFilePath = charRecord.filePath as string | undefined;
        const backstory = charRecord.backstory as string | undefined;
        const description = charRecord.description as string | undefined;
        const rest: Record<string, unknown> = { ...charRecord };
        delete rest.filePath;
        delete rest.backstory;
        delete rest.description;
        delete rest.ledger;
        const derivedBalance = isLedgerDerivedBalance(character);
        if (derivedBalance) delete rest.balance;
        // Runtime-only flag (see isLedgerDerivedBalance); never written to the note.
        delete rest.balanceAuto;
        if (rest.sections) delete rest.sections;

		// Handle renaming if filePath is present and name changed
		let finalFilePath = filePath;
		if (currentFilePath && currentFilePath !== filePath) {
			finalFilePath = await this.safeRenameFile(currentFilePath, filePath, 'Location');
		}

		// Check if file exists and read existing frontmatter and sections for preservation
		const existingFile = this.app.vault.getAbstractFileByPath(finalFilePath);
		let existingSections: Record<string, string> = {};
		let originalFrontmatter: Record<string, unknown> | undefined;
		let oldCharacter: Character | undefined;
		if (existingFile && existingFile instanceof TFile) {
			try {
				const existingContent = await this.app.vault.cachedRead(existingFile);
				existingSections = parseSectionsFromMarkdown(existingContent);
				
				// Parse frontmatter directly from file content to ensure empty values are captured
				const { parseFrontmatterFromContent } = await import('./yaml/EntitySections');
				const directFrontmatter = parseFrontmatterFromContent(existingContent);
				
				// Also get frontmatter from metadata cache
				const fileCache = this.app.metadataCache.getFileCache(existingFile);
				const cachedFrontmatter = fileCache?.frontmatter;
				
				// Merge both sources, preferring direct parsing for better empty value handling
				// Direct parsing captures empty values that the cache might miss
				if (directFrontmatter || cachedFrontmatter) {
					originalFrontmatter = { ...(cachedFrontmatter || {}), ...(directFrontmatter || {}) };
				}

				// Load old character for sync comparison (only if not skipping sync)
				if (!(character as WithSyncFlags<Character>)._skipSync) {
					const parsed = await this.parseFile<Character>(existingFile, { name: '' }, 'character');
					if (parsed) {
						oldCharacter = this.normalizeEntityCustomFields('character', parsed);
					}
				}
			} catch {
				// intentional
				
			}
		}

		// Build frontmatter strictly from whitelist, preserving original frontmatter
		const finalFrontmatter = await this.buildFrontmatterForCharacter(rest, originalFrontmatter, derivedBalance ? ['balance'] : undefined);

		// Validate that we're not losing any fields before serialization
		if (originalFrontmatter) {
			const validation = validateFrontmatterPreservation(finalFrontmatter, originalFrontmatter);
			if (validation.lostFields.length > 0) {
				// intentional
				
			}
		}

		// Body sections that move to or from frontmatter (see utils/SectionFieldPlacement.ts)
		const sectionPlan = planSectionFieldPlacement({
			entityType: 'character',
			settings: this.settings.sectionFieldsInFrontmatter,
			released: this.settings.sectionFieldsReleasedToBody,
			entity: charRecord,
			originalFrontmatter,
			existingSections,
		});
		applySectionFieldPlanToFrontmatter(sectionPlan, finalFrontmatter);
		// Use custom serializer that preserves empty string values
		const frontmatterString = Object.keys(finalFrontmatter).length > 0
			? stringifyYamlWithLogging(finalFrontmatter, originalFrontmatter, `Character: ${character.name}`)
			: '';

		// Build sections from templates + provided data + TEMPLATE sections
		const providedSections = {
			Description: description !== undefined ? description : '',
			Backstory: backstory !== undefined ? backstory : ''
		};

		// Check for template-provided sections (from TemplateApplicator)
		const templateOnlySections = (character as WithSyncFlags<Character>)._templateSections || {};

		const defaultSections = getTemplateSections('character', providedSections);

		// When updating existing files, preserve existing sections but allow overriding with provided data
		// This ensures empty fields can be saved and don't get overwritten by existing content
		// Merge priority: default < template < existing < provided
		let allSections: Record<string, string>;
		if (existingFile && existingFile instanceof TFile) {
			// Start with default sections, apply template sections, then existing, then provided
			allSections = {
				...defaultSections,
				...templateOnlySections,  // Template-provided sections
				...existingSections
			};
			// Explicitly override with provided sections (including empty ones)
			Object.entries(providedSections).forEach(([key, value]) => {
				allSections[key] = value;
			});
		} else {
			// New file: default < template < provided
			allSections = {
				...defaultSections,
				...templateOnlySections,  // Template-provided sections
				...providedSections
			};
		}

		applySectionFieldPlanToSections(sectionPlan, allSections);
		// Generate Markdown
		let mdContent = `---\n${frontmatterString}---\n\n`;
		mdContent += Object.entries(allSections)
			.map(([key, content]) => `## ${key}\n${content || ''}`)
			.join('\n\n');
		if (!mdContent.endsWith('\n')) mdContent += '\n';

		// Save: modify existing or create new
		if (existingFile && existingFile instanceof TFile) {
			await this.app.vault.modify(existingFile, mdContent);
		} else {
			await this.app.vault.create(finalFilePath, mdContent);
			new Notice('Note created with standard sections for easy editing.');
		}

		// Update path and refresh
		character.filePath = finalFilePath;
		
		// Sync bidirectional relationships (skip if _skipSync flag is set to prevent recursion)
		if (!(character as WithSyncFlags<Character>)._skipSync) {
			try {
				const { EntitySyncService } = await import('./services/EntitySyncService');
				const syncService = new EntitySyncService(this);
				await syncService.syncEntity('character', character, oldCharacter);
			} catch {
				
				// Don't throw - sync failures shouldn't prevent saves
			}
		}
		
		this.app.metadataCache.trigger("dataview:refresh-views");
	}

	/**
	 * Load all characters from the character folder
	 * @returns Array of character objects sorted by name
	 */
	async listCharacters(): Promise<Character[]> {
    await this.ensureCharacterFolder();
    const folderPath = this.getEntityFolder('character');
        
        // Use vault.getMarkdownFiles() instead of folder.children for immediate file detection
        const allFiles = this.app.vault.getMarkdownFiles();
        const prefix = normalizePath(folderPath) + '/';
        const files = allFiles.filter(file =>
            file.path.startsWith(prefix) &&
            file.extension === 'md' &&
            !file.path.slice(prefix.length).includes('/')
        );

		// Parse each character file
		const characters: Character[] = [];
        for (const file of files) {
            let charData = await this.parseFile<Character>(file, { name: '' }, 'character');
            if (charData) charData = this.normalizeEntityCustomFields('character', charData);
            const charResult = charData;
            if (charResult) {
                characters.push(charResult);
			}
		}
		
		// Return sorted by name
		return characters.sort((a, b) => a.name.localeCompare(b.name));
	}

	/**
	 * Delete a character file by moving it to trash
	 * @param filePath Path to the character file to delete
	 */
    private async cleanupEntityMapMembership(file: TFile, type: string): Promise<void> {
        const { parseFrontmatterFromContent } = await import('./yaml/EntitySections');
        const fm = parseFrontmatterFromContent(await this.app.vault.read(file));
        const id = scalarText(fm?.id) || scalarText(fm?.['storyteller-id']) || file.basename;
        await detachFromMaps(this, type, id, scalarText(fm?.name) || file.basename);
    }

	async deleteCharacter(filePath: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
		if (file instanceof TFile) {
			// Get entity ID before deletion for cleanup
			let characterId: string | undefined;
			let characterName: string | undefined;
			try {
				const character = await this.parseFile<Character>(file, { name: '' }, 'character');
				if (character) {
					characterId = character.id || character.name;
					characterName = character.name;
				}
			} catch {
				// intentional
				
			}
			
			// Clean up references via EntitySyncService
			if (characterId) {
				try {
					const { EntitySyncService } = await import('./services/EntitySyncService');
					const syncService = new EntitySyncService(this);
					await syncService.handleEntityDeletion('character', characterId, characterName);
				} catch {
					// intentional
					
				}
			}

			await this.cleanupEntityMapMembership(file, 'character');
            await this.app.fileManager.trashFile(file);
			
			new Notice(`Character file "${file.basename}" moved to trash.`);
			this.app.metadataCache.trigger("dataview:refresh-views");
		} else {
			new Notice(`Error: Could not find character file to delete at ${filePath}`);
		}
	}

	/**
	 * Location Data Management
	 * Methods for creating, reading, updating, and deleting location entities
	 */

	/**
	 * Ensure the location folder exists for the active story
	 */
	async ensureLocationFolder(): Promise<void> {
    await this.ensureFolder(this.getEntityFolder('location'));
	}

	/**
	 * Save a location to the vault as a markdown file (in the active story)
	 * @param location The location data to save
	 */
	async saveLocation(location: Location): Promise<void> {
		await this.ensureLocationFolder();
		const folderPath = this.getEntityFolder('location');
		
		// Ensure location has a stable id for linking
		if (!location.id) {
			location.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
		}
		
		// Create safe filename from location name
		const fileName = `${location.name.replace(/[\\/:"*?<>|]+/g, '')}.md`;
		const filePath = normalizePath(`${folderPath}/${fileName}`);

		// Separate content fields from frontmatter fields (do not let sections leak)
        const locRecord = location as unknown as Record<string, unknown>;
        const currentFilePath = locRecord.filePath as string | undefined;
        const history = locRecord.history as string | undefined;
        const description = locRecord.description as string | undefined;
        const rest: Record<string, unknown> = { ...locRecord };
        delete rest.filePath;
        delete rest.history;
        delete rest.description;
        delete rest.ledger;
        const derivedBalance = isLedgerDerivedBalance(location);
        if (derivedBalance) delete rest.balance;
        // Runtime-only flag (see isLedgerDerivedBalance); never written to the note.
        delete rest.balanceAuto;
        if (rest.sections) delete rest.sections;

		// Handle renaming if filePath is present and name changed
		let finalFilePath = filePath;
		if (currentFilePath && currentFilePath !== filePath) {
			finalFilePath = await this.safeRenameFile(currentFilePath, filePath, 'Location');
		}

		// Check if file exists and read existing frontmatter and sections for preservation
		const existingFile = this.app.vault.getAbstractFileByPath(finalFilePath);
		let existingSections: Record<string, string> = {};
		let originalFrontmatter: Record<string, unknown> | undefined;
		let oldLocation: Location | undefined;
		if (existingFile && existingFile instanceof TFile) {
			try {
				const existingContent = await this.app.vault.cachedRead(existingFile);
				existingSections = parseSectionsFromMarkdown(existingContent);
				
				// Parse frontmatter directly from file content to ensure empty values are captured
				const { parseFrontmatterFromContent } = await import('./yaml/EntitySections');
				const directFrontmatter = parseFrontmatterFromContent(existingContent);
				
				// Also get frontmatter from metadata cache
				const fileCache = this.app.metadataCache.getFileCache(existingFile);
				const cachedFrontmatter = fileCache?.frontmatter;
				
				// Merge both sources, preferring direct parsing for better empty value handling
				if (directFrontmatter || cachedFrontmatter) {
					originalFrontmatter = { ...(cachedFrontmatter || {}), ...(directFrontmatter || {}) };
				}

				// Load old location for sync comparison (only if not skipping sync)
				if (!(location as WithSyncFlags<Location>)._skipSync) {
					const parsed = await this.parseFile<Location>(existingFile, { name: '' }, 'location');
					if (parsed) {
						oldLocation = this.normalizeEntityCustomFields('location', parsed);
					}
				}
			} catch {
				// intentional
				
			}
		}

		// Build frontmatter strictly from whitelist, preserving original frontmatter
		const finalFrontmatter = await this.buildFrontmatterForLocation(rest, originalFrontmatter, derivedBalance ? ['balance'] : undefined);

		// Validate that we're not losing any fields before serialization
		if (originalFrontmatter) {
			const validation = validateFrontmatterPreservation(finalFrontmatter, originalFrontmatter);
			if (validation.lostFields.length > 0) {
				// intentional
				
			}
		}

		// Body sections that move to or from frontmatter (see utils/SectionFieldPlacement.ts)
		const sectionPlan = planSectionFieldPlacement({
			entityType: 'location',
			settings: this.settings.sectionFieldsInFrontmatter,
			released: this.settings.sectionFieldsReleasedToBody,
			entity: location as unknown as Record<string, unknown>,
			originalFrontmatter,
			existingSections,
		});
		applySectionFieldPlanToFrontmatter(sectionPlan, finalFrontmatter);
		// Use custom serializer that preserves empty string values
		const frontmatterString = Object.keys(finalFrontmatter).length > 0
			? stringifyYamlWithLogging(finalFrontmatter, originalFrontmatter, `Location: ${location.name}`)
			: '';

		// Build sections from templates + provided data + TEMPLATE sections
		const providedSections: Record<string, string> = {
			Description: description || '',
			History: history || ''
		};

		// Check for template-provided sections (from TemplateApplicator)
		const templateOnlySections = (location as WithSyncFlags<Location>)._templateSections || {};

		const defaultSections = getTemplateSections('location', providedSections);

		// Merge priority: default < template < existing < provided
		let allSections: Record<string, string> = (existingFile && existingFile instanceof TFile)
			? { ...defaultSections, ...templateOnlySections, ...existingSections, ...providedSections }
			: { ...defaultSections, ...templateOnlySections, ...providedSections };

		// Handle Gallery section: auto-generate from images array
		if (location.images && location.images.length > 0) {
			allSections.Gallery = this.generateImageGridMarkdown(location.images);
		} else {
			// Remove Gallery section if no images exist
			delete allSections.Gallery;
		}

		applySectionFieldPlanToSections(sectionPlan, allSections);
		// Generate Markdown
		let mdContent = `---\n${frontmatterString}---\n\n`;
		mdContent += Object.entries(allSections)
			.map(([key, content]) => `## ${key}\n${content || ''}`)
			.join('\n\n');
		if (!mdContent.endsWith('\n')) mdContent += '\n';

		// Save or update the file
		if (existingFile && existingFile instanceof TFile) {
			await this.app.vault.modify(existingFile, mdContent);
		} else {
			await this.app.vault.create(finalFilePath, mdContent);
			new Notice('Note created with standard sections for easy editing.');
		}
		
		// Update the filePath in the location object
		location.filePath = finalFilePath;
		
		// Sync bidirectional relationships (skip if _skipSync flag is set to prevent recursion)
		if (!(location as WithSyncFlags<Location>)._skipSync) {
			try {
				const { EntitySyncService } = await import('./services/EntitySyncService');
				const syncService = new EntitySyncService(this);
				await syncService.syncEntity('location', location, oldLocation);
			} catch {
				
				// Don't throw - sync failures shouldn't prevent saves
			}
		}
		
		this.app.metadataCache.trigger("dataview:refresh-views");
	}

	/**
	 * Load all locations from the location folder
	 * @returns Array of location objects sorted by name
	 */
	async listLocations(): Promise<Location[]> {
    await this.ensureLocationFolder();
    const folderPath = this.getEntityFolder('location');
        
        // Use vault.getMarkdownFiles() instead of folder.children for immediate file detection
        const allFiles = this.app.vault.getMarkdownFiles();
        const prefix = normalizePath(folderPath) + '/';
        const files = allFiles.filter(file =>
            file.path.startsWith(prefix) &&
            file.extension === 'md' &&
            !file.path.slice(prefix.length).includes('/')
        );

		// Parse each location file
		const locations: Location[] = [];
        for (const file of files) {
            let locData = await this.parseFile<Location>(file, { name: '' }, 'location');
            if (locData) locData = this.normalizeEntityCustomFields('location', locData);
            if (locData) {
                locations.push(locData);
			}
		}
		
		// Return sorted by name
		return locations.sort((a, b) => a.name.localeCompare(b.name));
	}

	/**
	 * Delete a location file by moving it to trash
	 * @param filePath Path to the location file to delete
	 */
	async deleteLocation(filePath: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
		if (file instanceof TFile) {
			// Get entity ID before deletion for cleanup
			let locationId: string | undefined;
			let locationName: string | undefined;
			try {
				const location = await this.parseFile<Location>(file, { name: '' }, 'location');
				if (location) {
					locationId = location.id || location.name;
					locationName = location.name;
				}
			} catch {
				// intentional
				
			}
			
			// Clean up references via EntitySyncService
			if (locationId) {
				try {
					const { EntitySyncService } = await import('./services/EntitySyncService');
					const syncService = new EntitySyncService(this);
					await syncService.handleEntityDeletion('location', locationId, locationName);
				} catch {
					// intentional
					
				}
			}

			await this.cleanupEntityMapMembership(file, 'location');
            await this.app.fileManager.trashFile(file);
			
			new Notice(`Location file "${file.basename}" moved to trash.`);
			this.app.metadataCache.trigger("dataview:refresh-views");
		} else {
			new Notice(`Error: Could not find location file to delete at ${filePath}`);
		}
	}

	// Sensory Profile Methods

	async saveSensoryProfile(profile: LocationSensoryProfile): Promise<void> {
		if (!this.settings.sensoryProfiles) {
			this.settings.sensoryProfiles = [];
		}

		const existingIndex = this.settings.sensoryProfiles.findIndex(
			p => p.locationId === profile.locationId
		);

		if (existingIndex >= 0) {
			this.settings.sensoryProfiles[existingIndex] = profile;
		} else {
			this.settings.sensoryProfiles.push(profile);
		}

		await this.saveSettings();
		new Notice(`Sensory profile for ${profile.locationName} saved.`);
	}

	getSensoryProfile(locationId: string): LocationSensoryProfile | null {
		if (!this.settings.sensoryProfiles) return null;
		return this.settings.sensoryProfiles.find(p => p.locationId === locationId) || null;
	}

	async deleteSensoryProfile(locationId: string): Promise<void> {
		if (!this.settings.sensoryProfiles) return;

		this.settings.sensoryProfiles = this.settings.sensoryProfiles.filter(
			p => p.locationId !== locationId
		);

		await this.saveSettings();
		new Notice('Sensory profile deleted.');
	}

	// DEPRECATED: Map functionality has been deprecated
	/**
	 * Map Data Management
	 * Methods for creating, reading, updating, and deleting map entities
	 */

	/**
	 * Ensure the map folder exists for the active story
	 */
	async ensureMapFolder(): Promise<void> {
		await this.ensureFolder(this.getEntityFolder('map'));
	}

	/**
	 * Build frontmatter for map entity
	 */
	private buildFrontmatterForMap(map: Partial<StoryMap>, originalFrontmatter?: Record<string, unknown>): Promise<Record<string, unknown>> {
		return this.buildLinkedFrontmatter('map', map, originalFrontmatter);
	}
	/**
	 * Safely rename a file, deleting the destination if it already exists
	 * Prevents "Destination file already exists!" errors during file operations
	 * @param currentFilePath The current path of the file
	 * @param newFilePath The new path for the file
	 * @param entityType The type of entity being renamed (for logging)
	 * @returns The final file path after renaming
	 */
	private async safeRenameFile(currentFilePath: string, newFilePath: string, entityType: string): Promise<string> {
		const existingFile = this.app.vault.getAbstractFileByPath(currentFilePath);
		if (!existingFile || !(existingFile instanceof TFile)) {
			return newFilePath;
		}

		// Check if destination already exists
		const destinationFile = this.app.vault.getAbstractFileByPath(newFilePath);
		if (destinationFile && destinationFile instanceof TFile) {
			// Destination exists, delete it before renaming (name collision)
			
			await this.app.fileManager.trashFile(destinationFile);
		}

		// Rename the file
		await this.app.fileManager.renameFile(existingFile, newFilePath);
		return newFilePath;
	}

	/**
	 * Save a map to the vault as a markdown file (in the active story)
	 * @param map The map data to save
	 */
	async saveMap(map: StoryMap): Promise<void> {
		await this.ensureMapFolder();
		const folderPath = this.getEntityFolder('map');

		// Ensure map has a stable id for linking
		if (!map.id) {
			map.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
		}

		// Create safe filename from map name
		const fileName = `${map.name.replace(/[\\:"*?<>|]+/g, '')}.md`;
		const filePath = normalizePath(`${folderPath}/${fileName}`);

		// Separate content fields from frontmatter fields
		const mapRecord = map as unknown as Record<string, unknown>;
		const currentFilePath = mapRecord.filePath as string | undefined;
		const description = mapRecord.description as string | undefined;
		const rest: Record<string, unknown> = { ...mapRecord };
		delete rest.filePath;
		delete rest.description;
		if (rest.sections) delete rest.sections;

		// Handle renaming if filePath is present and name changed
		let finalFilePath = filePath;
		if (currentFilePath && currentFilePath !== filePath) {
			finalFilePath = await this.safeRenameFile(currentFilePath, filePath, 'Map');
		}

		// Check if file exists and read existing frontmatter and sections
		const existingFile = this.app.vault.getAbstractFileByPath(finalFilePath);
		let existingSections: Record<string, string> = {};
		let originalFrontmatter: Record<string, unknown> | undefined;
		if (existingFile && existingFile instanceof TFile) {
			try {
				const existingContent = await this.app.vault.cachedRead(existingFile);
				existingSections = parseSectionsFromMarkdown(existingContent);

				const { parseFrontmatterFromContent } = await import('./yaml/EntitySections');
				const directFrontmatter = parseFrontmatterFromContent(existingContent);
				const fileCache = this.app.metadataCache.getFileCache(existingFile);
				const cachedFrontmatter = fileCache?.frontmatter;

				if (directFrontmatter || cachedFrontmatter) {
					originalFrontmatter = { ...(cachedFrontmatter || {}), ...(directFrontmatter || {}) };
				}
			} catch {
				// intentional
				
			}
		}

		// Build frontmatter
		const finalFrontmatter = await this.buildFrontmatterForMap(rest, originalFrontmatter);

		// Body sections that move to or from frontmatter (see utils/SectionFieldPlacement.ts)
		const sectionPlan = planSectionFieldPlacement({
			entityType: 'map',
			settings: this.settings.sectionFieldsInFrontmatter,
			released: this.settings.sectionFieldsReleasedToBody,
			entity: map as unknown as Record<string, unknown>,
			originalFrontmatter,
			existingSections,
		});
		applySectionFieldPlanToFrontmatter(sectionPlan, finalFrontmatter);
		// Use custom serializer
		const frontmatterString = Object.keys(finalFrontmatter).length > 0
			? stringifyYamlWithLogging(finalFrontmatter, originalFrontmatter, `Map: ${map.name}`)
			: '';

		// Build sections
		const providedSections = {
			Description: description || ''
		};

		const templateOnlySections = (map as WithSyncFlags<StoryMap>)._templateSections || {};
		const defaultSections = getTemplateSections('map', providedSections);

		const allSections: Record<string, string> = (existingFile && existingFile instanceof TFile)
			? { ...defaultSections, ...templateOnlySections, ...existingSections, ...providedSections }
			: { ...defaultSections, ...templateOnlySections, ...providedSections };

		applySectionFieldPlanToSections(sectionPlan, allSections);
		// Assemble final markdown
		let content = '';
		if (frontmatterString) {
			content += `---\n${frontmatterString}---\n\n`;
		}

		for (const [sectionName, sectionContent] of Object.entries(allSections)) {
			if (sectionContent && sectionContent.trim()) {
				content += `## ${sectionName}\n${sectionContent}\n\n`;
			}
		}

		// Write to vault
		if (existingFile && existingFile instanceof TFile) {
			await this.app.vault.modify(existingFile, content);
		} else {
			await this.app.vault.create(finalFilePath, content);
		}

		// Update filePath on the map object
		(map as unknown as Record<string, unknown>).filePath = finalFilePath;
	}

	/**
	 * Load all maps from the map folder
	 * @returns Array of map objects sorted by name
	 */
	async listMaps(): Promise<StoryMap[]> {
		await this.ensureMapFolder();
		const folderPath = this.getEntityFolder('map');
		
		// Scan recursively so maps stored in live subfolders are discoverable everywhere.
		const allFiles = this.app.vault.getMarkdownFiles();
		const prefix = normalizePath(folderPath) + '/';
		const files = allFiles.filter(file =>
			file.path.startsWith(prefix) &&
			file.extension === 'md'
		);

		// Parse each map file
		const maps: StoryMap[] = [];
		for (const file of files) {
			let mapData = await this.parseFile<StoryMap>(file, { name: '', markers: [], scale: 'custom' }, 'map');
			if (mapData) {
				mapData = this.normalizeEntityCustomFields('map', mapData);
				if (mapData) {
					maps.push(mapData);
				}
			}
		}
		
		// Return sorted by name
		return maps.sort((a, b) => a.name.localeCompare(b.name));
	}

	/**
	 * Get a single map by ID
	 * @param mapId The ID of the map to retrieve
	 * @returns The map object or null if not found
	 */
	async getMap(mapId: string): Promise<StoryMap | null> {
		const maps = await this.listMaps();
		return maps.find(m => m.id === mapId || m.name === mapId) || null;
	}

	/**
	 * Get a map by name
	 */
	async getMapByName(name: string): Promise<StoryMap | null> {
		const maps = await this.listMaps();
		return maps.find(m => m.name === name) || null;
	}

	/**
	 * Get a map by ID
	 */
	async getMapById(id: string): Promise<StoryMap | null> {
		const maps = await this.listMaps();
		return maps.find(m => m.id === id) || null;
	}

	/**
	 * Get saved map view state (zoom and center position) for a specific map
	 * Used to restore the user's last position when reopening a map
	 * @param mapId The map ID or name
	 * @returns The saved view state or null if none exists
	 */
	getMapViewState(mapId: string): { zoom: number; center: { lat: number; lng: number } } | null {
		if (!mapId || !this.settings.mapViewStates) return null;
		return this.settings.mapViewStates[mapId] || null;
	}

	/**
	 * Save map view state (zoom and center position) for a specific map
	 * Called when user pans or zooms the map to remember their position
	 * Uses debouncing to avoid excessive writes
	 * @param mapId The map ID or name
	 * @param zoom The current zoom level
	 * @param center The current center coordinates
	 */
	async saveMapViewState(mapId: string, zoom: number, center: { lat: number; lng: number }): Promise<void> {
		if (!mapId) return;

		// Validate zoom: must be a finite number
		// Note: For custom CRS (image maps), zoom can be negative or fractional
		// We allow a wide range but cap at reasonable limits
		const MIN_ZOOM = -10;  // Allow negative zoom for custom CRS
		const MAX_ZOOM = 30;
		if (typeof zoom !== 'number' || !Number.isFinite(zoom)) {
			
			return;
		}
		if (zoom < MIN_ZOOM || zoom > MAX_ZOOM) {
			// Clamp to valid range instead of rejecting
			const clampedZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
			
			zoom = clampedZoom;
		}

		// Validate center coordinates
		if (!center || typeof center !== 'object') {
			
			return;
		}

		const { lat, lng } = center;

		// Validate coordinates: must be finite numbers
		// Note: For image maps with custom CRS, coordinates can be in pixel space (thousands),
		// not geographic lat/lng (-90 to 90). So we only check for finite numbers.
		if (typeof lat !== 'number' || !Number.isFinite(lat)) {
			
			return;
		}
		if (typeof lng !== 'number' || !Number.isFinite(lng)) {
			
			return;
		}

		// Initialize mapViewStates if not present
		if (!this.settings.mapViewStates) {
			this.settings.mapViewStates = {};
		}

		// Only save if values have actually changed to reduce writes
		const existing = this.settings.mapViewStates[mapId];
		if (existing &&
			Math.abs(existing.zoom - zoom) < 0.01 &&
			Math.abs(existing.center.lat - lat) < 0.0001 &&
			Math.abs(existing.center.lng - lng) < 0.0001) {
			return; // No significant change
		}

		this.settings.mapViewStates[mapId] = { zoom, center: { lat, lng } };
		await this.saveSettings();
	}

	/**
	 * Activate map view (stub for compatibility)
	 */
	async activateMapView(mapId?: string): Promise<void> {
		const { workspace } = this.app;

		// Check if a map view already exists
		const existingLeaves = workspace.getLeavesOfType(VIEW_TYPE_MAP);

		if (existingLeaves.length > 0) {
			// Reveal existing map view
			const leaf = existingLeaves[0];
			void workspace.revealLeaf(leaf);
			
			// If a specific map ID is provided, load it
			if (mapId && leaf.view instanceof MapView) {
				await leaf.view.loadMap(mapId);
			}
			return;
		}

		// Create new leaf for map view in main editor area (as a tab)
		const leaf = workspace.getLeaf('tab');
		if (leaf) {
			await leaf.setViewState({
				type: VIEW_TYPE_MAP,
				active: true,
				state: mapId ? { mapId } : undefined
			});
			void workspace.revealLeaf(leaf);
		} else {
			
			new Notice("Error opening map view: Could not create workspace leaf.");
		}
	}

	/**
	 * Delete a map file by moving it to trash
	 * @param filePath Path to the map file to delete
	 */
	async deleteMap(filePath: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
		if (file instanceof TFile) {
			// First, get the map data to find its ID
			const mapData = await this.parseFile<StoryMap>(file, { name: '', markers: [], scale: 'custom' }, 'map');
			const mapId = mapData?.id || mapData?.name;

			// Clean up all references to this map if we have an ID
			if (mapId) {
				// Remove map bindings from all locations that reference this map
				const locations = await this.listLocations();
				for (const location of locations) {
					let needsSave = false;

					// Remove from mapBindings
					if (location.mapBindings && location.mapBindings.length > 0) {
						const originalLength = location.mapBindings.length;
						location.mapBindings = location.mapBindings.filter(b => b.mapId !== mapId);
						if (location.mapBindings.length !== originalLength) {
							needsSave = true;
						}
					}

					// Clear correspondingMapId if it points to this map
					if (location.correspondingMapId === mapId) {
						location.correspondingMapId = undefined;
						needsSave = true;
					}

					if (needsSave) {
						await this.saveLocation(location);
					}
				}

				// Update parent/child map references in other maps
				const maps = await this.listMaps();
				for (const otherMap of maps) {
					if (otherMap.filePath === filePath) continue; // Skip the map being deleted
					
					let needsSave = false;

					// Remove from parent reference
					if (otherMap.parentMapId === mapId) {
						otherMap.parentMapId = undefined;
						needsSave = true;
					}

					// Remove from child references
					if (otherMap.childMapIds && otherMap.childMapIds.includes(mapId)) {
						otherMap.childMapIds = otherMap.childMapIds.filter(id => id !== mapId);
						needsSave = true;
					}

					if (needsSave) {
						await this.saveMap(otherMap);
					}
				}

				// Clean up map view state
				if (this.settings.mapViewStates && this.settings.mapViewStates[mapId]) {
					delete this.settings.mapViewStates[mapId];
					await this.saveSettings();
				}

				// Clean up map references from all entity files (characters, events, items, references, scenes, etc.)
				await this.cleanupMapReferencesFromEntities(mapId);
			}

			// Now delete the file
			await this.app.fileManager.trashFile(file);
			new Notice(`Map "${file.basename}" deleted and references cleaned up.`);
			this.app.metadataCache.trigger("dataview:refresh-views");
		} else {
			new Notice(`Error: Could not find map file to delete at ${filePath}`);
		}
	}

	/**
	 * Link a location to a map
	 * @param locationName Name of the location to link
	 * @param mapId ID of the map to link to
	 */
	async linkLocationToMap(locationName: string, mapId: string): Promise<void> {
		
	}

	/**
	 * Unlink a location from a map
	 * @param locationName Name of the location to unlink
	 * @param mapId ID of the map to unlink from
	 */
	async unlinkLocationFromMap(locationName: string, mapId: string): Promise<void> {
		
	}

	/**
	 * Remove an entity from a map (and update both the location and entity data)
	 * This comprehensive removal:
	 * 1. Removes the entity from the location's entityRefs array
	 * 2. Clears the entity's location reference (currentLocationId, location, currentLocation)
	 * @param entityId ID of the entity to remove
	 * @param entityType Type of entity (character, event, item)
	 * @param locationId ID of the location to remove the entity from
	 * @returns Promise that resolves when removal is complete
	 */
	async removeEntityFromMap(
		entityId: string,
		entityType: 'character' | 'event' | 'item',
		locationId: string
	): Promise<void> {
		try {
			// Step 1: Remove from location's entityRefs
			const locations = await this.listLocations();
			const location = locations.find(l => (l.id || l.name) === locationId);
			
			if (location && location.entityRefs) {
				const originalLength = location.entityRefs.length;
				location.entityRefs = location.entityRefs.filter(
					ref => !(ref.entityId === entityId && ref.entityType === entityType)
				);
				
				if (location.entityRefs.length !== originalLength) {
					await this.saveLocation(location);
				}
			}

			// Step 2: Clear the entity's location reference
			switch (entityType) {
				case 'character': {
					const characters = await this.listCharacters();
					const character = characters.find(c => (c.id || c.name) === entityId);
					if (character && character.currentLocationId === locationId) {
						character.currentLocationId = undefined;
						await this.saveCharacter(character);
					}
					break;
				}
				case 'event': {
					const events = await this.listEvents();
					const event = events.find(e => (e.id || e.name) === entityId);
					if (event) {
						// Events store location as string (name/link), so we need to check if it matches
						const locationName = location?.name;
						if (event.location === locationId || event.location === locationName) {
							event.location = undefined;
							await this.saveEvent(event);
						}
					}
					break;
				}
				case 'item': {
					const items = await this.listPlotItems();
					const item = items.find(i => (i.id || i.name) === entityId);
					if (item) {
						// Items store currentLocation as string (name/link)
						const locationName = location?.name;
						if (item.currentLocation === locationId || item.currentLocation === locationName) {
							item.currentLocation = undefined;
							await this.savePlotItem(item);
						}
					}
					break;
				}
			}

			// Get entity name for notice
			let entityName = entityId;
			switch (entityType) {
				case 'character': {
					const chars = await this.listCharacters();
					const char = chars.find(c => (c.id || c.name) === entityId);
					entityName = char?.name || entityId;
					break;
				}
				case 'event': {
					const events = await this.listEvents();
					const event = events.find(e => (e.id || e.name) === entityId);
					entityName = event?.name || entityId;
					break;
				}
				case 'item': {
					const items = await this.listPlotItems();
					const item = items.find(i => (i.id || i.name) === entityId);
					entityName = item?.name || entityId;
					break;
				}
			}

            // Removal from a location must also remove its direct map representations.
            for (const map of await this.listMaps()) {
                const mapId = map.id || map.name;
                if (location?.mapBindings?.some(b => b.mapId === mapId) || map.placementGrid?.areas.some(a => a.locationId === locationId)) {
                    await detachFromMaps(this, entityType, entityId, entityName, mapId);
                }
            }
			new Notice(`Removed ${entityName} from ${location?.name || locationId}`);
			this.app.metadataCache.trigger("dataview:refresh-views");
			
		} catch (error) {
			
			new Notice(`Error removing entity: ${error}`);
			throw error;
		}
	}

	/**
	 * Clean up map references (mapId, relatedMapIds, mapCoordinates, markerId) from all entity files
	 * This is called when a map is deleted to remove orphaned references
	 * @param mapId The ID of the map being deleted
	 */
	private async cleanupMapReferencesFromEntities(mapId: string): Promise<void> {
		// Entity types that can have map references in their frontmatter
		// Build list safely, skipping any entity types that can't resolve folders
		const entityTypes: Array<{ type: string; folder: string }> = [];
		const typesToCheck: Array<EntityFolderType> = [
			'character', 'event', 'item', 'reference', 'scene',
			'culture', 'economy', 'magicSystem'
		];

		for (const type of typesToCheck) {
			try {
				const folder = this.getEntityFolder(type);
				entityTypes.push({ type, folder });
			} catch {
				// Skip entity types that can't resolve (e.g., no active story and no custom path)
				
			}
		}

		let cleanedCount = 0;

		for (const { folder } of entityTypes) {
			try {
				const folderPath = normalizePath(folder);
				const allFiles = this.app.vault.getMarkdownFiles();
				const entityFiles = allFiles.filter(file => 
					file.path.startsWith(folderPath + '/') && file.extension === 'md'
				);

				for (const file of entityFiles) {
					let needsUpdate = false;

					await this.app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
						// Check if mapId matches the deleted map
						if (frontmatter.mapId === mapId) {
							delete frontmatter.mapId;
							// Also remove markerId and mapCoordinates if they're for this map
							delete frontmatter.markerId;
							delete frontmatter.mapCoordinates;
							needsUpdate = true;
						}

						// Remove from relatedMapIds array
						if (Array.isArray(frontmatter.relatedMapIds)) {
							const originalLength = (frontmatter.relatedMapIds as unknown[]).length;
							frontmatter.relatedMapIds = (frontmatter.relatedMapIds as string[]).filter(id => id !== mapId);
							if ((frontmatter.relatedMapIds as unknown[]).length !== originalLength) {
								// Remove the array if it's now empty
								if ((frontmatter.relatedMapIds as unknown[]).length === 0) {
									delete frontmatter.relatedMapIds;
								}
								needsUpdate = true;
							}
						}
					});

					if (needsUpdate) {
						cleanedCount++;
					}
				}
			} catch {
				// intentional
				
			}
		}

		if (cleanedCount > 0) {
			// intentional
			
		}
	}

	/**
	 * Event Data Management
	 * Methods for creating, reading, updating, and deleting event entities
	 */

	/**
	 * Ensure the event folder exists for the active story
	 */
	async ensureEventFolder(): Promise<void> {
    await this.ensureFolder(this.getEntityFolder('event'));
	}

	/**
	 * Save an event to the vault as a markdown file (in the active story)
	 * @param event The event data to save
	 */
	async saveEvent(event: Event): Promise<void> {
		// Scenes and watched notes reach the timeline as event-shaped objects that carry their
		// own file path. Writing one here would move that note into the Events folder.
		if (event.tags?.includes('scene') || event.tags?.includes('watched-note') || event.tags?.includes('path-not-taken')) {
			new Notice('Scenes and watched notes cannot be saved as events. Edit them in their own note.');
			return;
		}
		await this.ensureEventFolder();
		const folderPath = this.getEntityFolder('event');

		// Ensure events have stable IDs so dependency tracking can survive sorting and grouping changes
		if (!event.id) {
			event.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
		}
		
		// Create safe filename from event name
		const safeName = event.name?.replace(/[\\/:"*?<>|#^[\]]+/g, '') || 'Unnamed Event';
		const fileName = `${safeName}.md`;
		const filePath = normalizePath(`${folderPath}/${fileName}`);

		// Separate content fields from frontmatter fields (do not let sections leak)
        const eventRecord = event as unknown as Record<string, unknown>;
        const currentFilePath = eventRecord.filePath as string | undefined;
        const description = eventRecord.description as string | undefined;
        const outcome = eventRecord.outcome as string | undefined;
        const rest: Record<string, unknown> = { ...eventRecord };
        delete rest.filePath;
        delete rest.description;
        delete rest.outcome;
        if (rest.sections) delete rest.sections;
        const eventIcon = this.applyTimelineIconWrite(rest);

		let finalFilePath = filePath;
		if (currentFilePath && currentFilePath !== filePath) {
			finalFilePath = await this.safeRenameFile(currentFilePath, filePath, 'Location');
		}

		// Check if file exists and read existing frontmatter and sections for preservation
		const existingFile = this.app.vault.getAbstractFileByPath(finalFilePath);
		let existingSections: Record<string, string> = {};
		let originalFrontmatter: Record<string, unknown> | undefined;
		let oldEvent: Event | undefined;
		if (existingFile && existingFile instanceof TFile) {
			try {
				const existingContent = await this.app.vault.cachedRead(existingFile);
				existingSections = parseSectionsFromMarkdown(existingContent);
				
				// Parse frontmatter directly from file content to ensure empty values are captured
				const { parseFrontmatterFromContent } = await import('./yaml/EntitySections');
				const directFrontmatter = parseFrontmatterFromContent(existingContent);
				
				// Also get frontmatter from metadata cache
				const fileCache = this.app.metadataCache.getFileCache(existingFile);
				const cachedFrontmatter = fileCache?.frontmatter;
				
				// Merge both sources, preferring direct parsing for better empty value handling
				if (directFrontmatter || cachedFrontmatter) {
					originalFrontmatter = { ...(cachedFrontmatter || {}), ...(directFrontmatter || {}) };
				}

				// Load old event for sync comparison (only if not skipping sync)
				if (!(event as WithSyncFlags<Event>)._skipSync) {
					const parsed = await this.parseFile<Event>(existingFile, { name: '' }, 'event');
					if (parsed) {
						oldEvent = this.normalizeEntityCustomFields('event', parsed);
					}
				}
			} catch {
				// intentional
				
			}
		}

		// Build frontmatter strictly from whitelist, preserving original frontmatter
		const finalFrontmatter = await this.buildFrontmatterForEvent(rest, originalFrontmatter, eventIcon.omit);

		// Validate that we're not losing any fields before serialization
		if (originalFrontmatter) {
			const validation = validateFrontmatterPreservation(finalFrontmatter, originalFrontmatter);
			if (validation.lostFields.length > 0) {
				// intentional
				
			}
		}

		// Body sections that move to or from frontmatter (see utils/SectionFieldPlacement.ts)
		const sectionPlan = planSectionFieldPlacement({
			entityType: 'event',
			settings: this.settings.sectionFieldsInFrontmatter,
			released: this.settings.sectionFieldsReleasedToBody,
			entity: event as unknown as Record<string, unknown>,
			originalFrontmatter,
			existingSections,
		});
		applySectionFieldPlanToFrontmatter(sectionPlan, finalFrontmatter);
		// Use custom serializer that preserves empty string values
		const frontmatterString = Object.keys(finalFrontmatter).length > 0
			? stringifyYamlWithLogging(finalFrontmatter, originalFrontmatter, `Event: ${event.name}`)
			: '';

		// Build sections from templates + provided data
		const providedSections: Record<string, string> = {
			Description: description || '',
			Outcome: outcome || ''
		};

		// Check for template-provided sections (from TemplateApplicator)
		const templateOnlySections = (event as WithSyncFlags<Event>)._templateSections || {};

		const defaultSections = getTemplateSections('event', providedSections);

		// Merge priority: default < template < existing < provided
		let allSections: Record<string, string> = (existingFile && existingFile instanceof TFile)
			? { ...defaultSections, ...templateOnlySections, ...existingSections, ...providedSections }
			: { ...defaultSections, ...templateOnlySections, ...providedSections };

		// Handle Gallery section: auto-generate from images array
		if (event.images && event.images.length > 0) {
			allSections.Gallery = this.generateImageGridMarkdown(event.images);
		} else {
			// Remove Gallery section if no images exist
			delete allSections.Gallery;
		}

		applySectionFieldPlanToSections(sectionPlan, allSections);
		// Generate Markdown
		let mdContent = `---\n${frontmatterString}---\n\n`;
		mdContent += Object.entries(allSections)
			.map(([key, content]) => `## ${key}\n${content || ''}`)
			.join('\n\n');
		if (!mdContent.endsWith('\n')) mdContent += '\n';

		if (existingFile && existingFile instanceof TFile) {
			await this.app.vault.modify(existingFile, mdContent);
		} else {
			await this.app.vault.create(finalFilePath, mdContent);
			new Notice('Note created with standard sections for easy editing.');
		}

		// Set filePath for reference before any follow-up sync work.
		event.filePath = finalFilePath;

		if (!(event as WithSyncFlags<Event>)._skipDependencySync) {
			try {
				await this.syncEventDependencyReferences(event, oldEvent);
			} catch {
				// intentional
				
			}
		}

		// Auto-detect conflicts if enabled
		if (!(event as WithSyncFlags<Event>)._skipConflictDetection && this.settings.autoDetectConflicts !== false) {  // Default to true
			try {
				const allEvents = await this.listEvents();
				const conflicts = ConflictDetector.detectAllConflicts(allEvents);
				const eventConflicts = ConflictDetector.getConflictsForEvent(
					event.name,
					conflicts
				);

				if (eventConflicts.length > 0) {
					// Batched: a burst of saves shows one summary, not one notice per event.
					this.conflictNotices.report({
						errors: eventConflicts.filter(c => c.severity === 'error').length,
						warnings: eventConflicts.filter(c => c.severity === 'warning').length,
					});
				}
			} catch {
				// Don't fail save if conflict detection fails
				
			}
		}

		// Sync bidirectional relationships (skip if _skipSync flag is set to prevent recursion)
		if (!(event as WithSyncFlags<Event>)._skipSync) {
			try {
				const { EntitySyncService } = await import('./services/EntitySyncService');
				const syncService = new EntitySyncService(this);
				await syncService.syncEntity('event', event, oldEvent);
			} catch {
				
				// Don't throw - sync failures shouldn't prevent saves
			}
		}

		this.app.metadataCache.trigger("dataview:refresh-views");
	}

	private async syncEventDependencyReferences(event: Event, oldEvent?: Event): Promise<void> {
		const previousId = typeof oldEvent?.id === 'string' ? oldEvent.id.trim() : '';
		const previousName = typeof oldEvent?.name === 'string' ? oldEvent.name.trim() : '';
		const nextId = typeof event.id === 'string' ? event.id.trim() : '';
		const nextName = typeof event.name === 'string' ? event.name.trim() : '';

		if (!nextName) return;
		if (previousId === nextId && previousName === nextName) return;

		const matchers = new Set(
			[previousId, previousName]
				.map(value => value.trim())
				.filter(value => value.length > 0)
		);
		if (matchers.size === 0) return;

		const events = await this.listEvents();
		const updates = events
			.filter(candidate => candidate.filePath && candidate.filePath !== event.filePath)
			.filter(candidate => Array.isArray(candidate.dependencies) && candidate.dependencies.length > 0);

		for (const candidate of updates) {
			const dependencyIds = Array.isArray(candidate.dependencies) ? [...candidate.dependencies] : [];
			const dependencyNames = Array.isArray(candidate.dependencyNames)
				? [...candidate.dependencyNames]
				: [...dependencyIds];
			let changed = false;

			for (let index = 0; index < dependencyIds.length; index++) {
				const depId = String(dependencyIds[index] ?? '').trim();
				const depName = String(dependencyNames[index] ?? depId).trim();
				if (!matchers.has(depId) && !matchers.has(depName)) continue;
				dependencyIds[index] = nextId || nextName;
				dependencyNames[index] = nextName;
				changed = true;
			}

			if (!changed) continue;

			candidate.dependencies = dependencyIds;
			candidate.dependencyNames = dependencyNames;
			const syncFlaggedEvent: WithSyncFlags<Event> = { ...candidate, _skipSync: true, _skipDependencySync: true, _skipConflictDetection: true };
			await this.saveEvent(syncFlaggedEvent);
		}
	}

	/**
	 * Load all events from the event folder
	 * @returns Array of event objects sorted by date/time, then by name
	 */
    async listEvents(): Promise<Event[]> {
    await this.ensureEventFolder();
    const folderPath = this.getEntityFolder('event');
        
        const allFiles = this.app.vault.getMarkdownFiles();
        const prefix = normalizePath(folderPath) + '/';
        const files = allFiles.filter(file =>
            file.path.startsWith(prefix) &&
            file.extension === 'md' &&
            !file.path.slice(prefix.length).includes('/')
        );

		const events: Event[] = [];
        for (const file of files) {
            let eventData = await this.parseFile<Event>(file, { name: '' }, 'event');
            if (eventData) eventData = this.normalizeEntityCustomFields('event', eventData);
            if (eventData) {
                eventData.dateTime = frontmatterDateText(eventData.dateTime as unknown) as string | undefined;
                events.push(eventData);
			}
		}
		
        // Robust chronological sort using parsed times; unresolved go last
        const referenceDate = this.getReferenceTodayDate();
        return events.sort((a, b) => {
            const pa = a.dateTime ? parseEventDate(a.dateTime, { referenceDate }) : { start: undefined, error: 'empty' as const };
            const pb = b.dateTime ? parseEventDate(b.dateTime, { referenceDate }) : { start: undefined, error: 'empty' as const };
            const ma = toMillis(pa.start);
            const mb = toMillis(pb.start);
            if (ma != null && mb != null) return ma - mb;
            if (ma != null) return -1;
            if (mb != null) return 1;
            const nameA = typeof a.name === 'string' ? a.name : String(a.name ?? '');
            const nameB = typeof b.name === 'string' ? b.name : String(b.name ?? '');
            return nameA.localeCompare(nameB);
        });
	}

	/**
	 * Delete an event file by moving it to trash
	 * @param filePath Path to the event file to delete
	 */
	async deleteEvent(filePath: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
		if (file instanceof TFile) {
			// Get entity ID before deletion for cleanup
			let eventId: string | undefined;
			let eventName: string | undefined;
			try {
				const event = await this.parseFile<Event>(file, { name: '' }, 'event');
				if (event) {
					eventId = event.id || event.name;
					eventName = event.name;
				}
			} catch {
				// intentional
				
			}
			
			// Clean up references via EntitySyncService
			if (eventId) {
				try {
					const { EntitySyncService } = await import('./services/EntitySyncService');
					const syncService = new EntitySyncService(this);
					await syncService.handleEntityDeletion('event', eventId, eventName);
				} catch {
					// intentional
					
				}
			}

			await this.cleanupEntityMapMembership(file, 'event');
            await this.app.fileManager.trashFile(file);
			
			new Notice(`Event file "${file.basename}" moved to trash.`);
			this.app.metadataCache.trigger("dataview:refresh-views");
		} else {
			new Notice(`Error: Could not find event file to delete at ${filePath}`);
		}
	}

	/**
	 * Plot Item Data Management
	 * Methods for creating, reading, updating, and deleting plot item entities
	 */

	/**
	 * Ensure the item folder exists for the active story
	 */
	async ensureItemFolder(): Promise<void> {
    await this.ensureFolder(this.getEntityFolder('item'));
	}

	/** Ensure the reference folder exists for the active story */
	async ensureReferenceFolder(): Promise<void> {
    await this.ensureFolder(this.getEntityFolder('reference'));
	}

	/**
	 * Save a plot item to the vault as a markdown file
	 * @param item The plot item data to save
	 */
	async savePlotItem(item: PlotItem): Promise<void> {
		await this.ensureItemFolder();
		const folderPath = this.getEntityFolder('item');
		
		const fileName = `${item.name.replace(/[\\/:"*?<>|]+/g, '')}.md`;
		const filePath = normalizePath(`${folderPath}/${fileName}`);

        const itemRecord = item as unknown as Record<string, unknown>;
        const currentFilePath = itemRecord.filePath as string | undefined;
        const description = itemRecord.description as string | undefined;
        const history = itemRecord.history as string | undefined;
        const culturalSignificance = itemRecord.culturalSignificance as string | undefined;
        const magicProperties = itemRecord.magicProperties as string | undefined;
        const whereToFind = itemRecord.whereToFind as string | undefined;
        const rest: Record<string, unknown> = { ...itemRecord };
        delete rest.filePath;
        delete rest.description;
        delete rest.history;
        delete rest.culturalSignificance;
        delete rest.magicProperties;
        delete rest.whereToFind;
        // owners supersedes it; carrying both would let the stale scalar win the
        // next time an older build read the note.
        delete rest.currentOwner;
        if (rest.sections) delete rest.sections;

		let finalFilePath = filePath;
		if (currentFilePath && currentFilePath !== filePath) {
			finalFilePath = await this.safeRenameFile(currentFilePath, filePath, 'Location');
		}

		// Check if file exists and read existing frontmatter and sections for preservation
		const existingFile = this.app.vault.getAbstractFileByPath(finalFilePath);
		let existingSections: Record<string, string> = {};
		let originalFrontmatter: Record<string, unknown> | undefined;
		let oldItem: PlotItem | undefined;
		if (existingFile && existingFile instanceof TFile) {
			try {
				const existingContent = await this.app.vault.cachedRead(existingFile);
				existingSections = parseSectionsFromMarkdown(existingContent);
				
				// Parse frontmatter directly from file content to ensure empty values are captured
				const { parseFrontmatterFromContent } = await import('./yaml/EntitySections');
				const directFrontmatter = parseFrontmatterFromContent(existingContent);
				
				// Also get frontmatter from metadata cache
				const fileCache = this.app.metadataCache.getFileCache(existingFile);
				const cachedFrontmatter = fileCache?.frontmatter;
				
				// Merge both sources, preferring direct parsing for better empty value handling
				if (directFrontmatter || cachedFrontmatter) {
					originalFrontmatter = { ...(cachedFrontmatter || {}), ...(directFrontmatter || {}) };
				}

				// Load old item for sync comparison (only if not skipping sync)
				if (!(item as WithSyncFlags<PlotItem>)._skipSync) {
					const parsed = await this.parseFile<PlotItem>(existingFile, { name: '' }, 'item');
					if (parsed) {
						oldItem = this.normalizeEntityCustomFields('item', parsed);
					}
				}
			} catch {
				// intentional
				
			}
		}

		// Build frontmatter strictly from whitelist, preserving original frontmatter
		const finalFrontmatter = await this.buildFrontmatterForItem(rest, originalFrontmatter);

		// Validate that we're not losing any fields before serialization
		if (originalFrontmatter) {
			const validation = validateFrontmatterPreservation(finalFrontmatter, originalFrontmatter);
			if (validation.lostFields.length > 0) {
				// intentional
				
			}
		}

		// Body sections that move to or from frontmatter (see utils/SectionFieldPlacement.ts)
		const sectionPlan = planSectionFieldPlacement({
			entityType: 'item',
			settings: this.settings.sectionFieldsInFrontmatter,
			released: this.settings.sectionFieldsReleasedToBody,
			entity: item as unknown as Record<string, unknown>,
			originalFrontmatter,
			existingSections,
		});
		applySectionFieldPlanToFrontmatter(sectionPlan, finalFrontmatter);
		// Use custom serializer that preserves empty string values
		const frontmatterString = Object.keys(finalFrontmatter).length > 0
			? stringifyYamlWithLogging(finalFrontmatter, originalFrontmatter, `PlotItem: ${item.name}`)
			: '';

		// Build sections from templates + provided data
		const providedSections = {
			Description: description || '',
			History: history || '',
			'Cultural Significance': culturalSignificance || '',
			'Magic Properties': magicProperties || '',
			'Where to Find': whereToFind || '',
		};
		const templateSections = getTemplateSections('item', providedSections);
		const allSections: Record<string, string> = (existingFile && existingFile instanceof TFile)
			? { ...templateSections, ...existingSections }
			: templateSections;

		applySectionFieldPlanToSections(sectionPlan, allSections);
		// Generate Markdown
		let mdContent = `---\n${frontmatterString}---\n\n`;
		mdContent += Object.entries(allSections)
			.map(([key, content]) => `## ${key}\n${content || ''}`)
			.join('\n\n');
		if (!mdContent.endsWith('\n')) mdContent += '\n';

		// Save or update the file
		if (existingFile && existingFile instanceof TFile) {
			await this.app.vault.modify(existingFile, mdContent);
		} else {
			await this.app.vault.create(finalFilePath, mdContent);
			new Notice('Note created with standard sections for easy editing.');
		}
		
		item.filePath = finalFilePath;
		
		// Sync bidirectional relationships (skip if _skipSync flag is set to prevent recursion)
		if (!(item as WithSyncFlags<PlotItem>)._skipSync) {
			try {
				const { EntitySyncService } = await import('./services/EntitySyncService');
				const syncService = new EntitySyncService(this);
				await syncService.syncEntity('item', item, oldItem);
			} catch {
				
				// Don't throw - sync failures shouldn't prevent saves
			}
		}
		
		this.app.metadataCache.trigger("dataview:refresh-views");
	}

	/**
	 * Load all plot items from the item folder
	 * @returns Array of plot item objects sorted by name
	 */
	async listPlotItems(): Promise<PlotItem[]> {
    await this.ensureItemFolder();
    const folderPath = this.getEntityFolder('item');
		const allFiles = this.app.vault.getMarkdownFiles();
        const prefix = normalizePath(folderPath) + '/';
        const files = allFiles.filter(file =>
            file.path.startsWith(prefix) &&
            file.extension === 'md' &&
            !file.path.slice(prefix.length).includes('/')
        );

		const items: PlotItem[] = [];
        for (const file of files) {
            let itemData = await this.parseFile<PlotItem>(file, { name: '', isPlotCritical: false }, 'item');
            if (itemData) itemData = this.normalizeEntityCustomFields('item', itemData);
            if (itemData) {
                items.push(itemData);
			}
		}
		return items.sort((a, b) => a.name.localeCompare(b.name));
	}

	/**
	 * Delete a plot item file by moving it to trash
	 * @param filePath Path to the item file to delete
	 */
	async deletePlotItem(filePath: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
		if (file instanceof TFile) {
			// Get entity ID before deletion for cleanup
			let itemId: string | undefined;
			let itemName: string | undefined;
			try {
				const item = await this.parseFile<PlotItem>(file, { name: '' }, 'item');
				if (item) {
					itemId = item.id || item.name;
					itemName = item.name;
				}
			} catch {
				// intentional
				
			}
			
			// Clean up references via EntitySyncService
			if (itemId) {
				try {
					const { EntitySyncService } = await import('./services/EntitySyncService');
					const syncService = new EntitySyncService(this);
					await syncService.handleEntityDeletion('item', itemId, itemName);
				} catch {
					// intentional
					
				}
			}

			await this.cleanupEntityMapMembership(file, 'item');
            await this.app.fileManager.trashFile(file);
			
			new Notice(`Item file "${file.basename}" moved to trash.`);
			this.app.metadataCache.trigger("dataview:refresh-views");
		} else {
			new Notice(`Error: Could not find item file to delete at ${filePath}`);
		}
	}

	/**
	 * Reference Data Management
	 */

	/** Save a reference to the vault as a markdown file */
	async saveReference(reference: Reference): Promise<void> {
		await this.ensureReferenceFolder();
		const folderPath = this.getEntityFolder('reference');

		const fileName = `${(reference.name || 'Untitled').replace(/[\\/:"*?<>|]+/g, '')}.md`;
		const filePath = normalizePath(`${folderPath}/${fileName}`);

        const refRecord = reference as unknown as Record<string, unknown>;
        const currentFilePath = refRecord.filePath as string | undefined;
        const content = refRecord.content as string | undefined;
        const rest: Record<string, unknown> = { ...refRecord };
        delete rest.filePath;
        delete rest.content;
        if (rest.sections) delete rest.sections;

		// Handle rename
		let finalFilePath = filePath;
		if (currentFilePath && currentFilePath !== filePath) {
			finalFilePath = await this.safeRenameFile(currentFilePath, filePath, 'File');
		}

		// Check if file exists and read existing frontmatter and sections for preservation
		const existingFile = this.app.vault.getAbstractFileByPath(finalFilePath);
		let existingSections: Record<string, string> = {};
		let originalFrontmatter: Record<string, unknown> | undefined;
		if (existingFile && existingFile instanceof TFile) {
			const fileCache = this.app.metadataCache.getFileCache(existingFile);
			originalFrontmatter = fileCache?.frontmatter;
			try {
				const existingContent = await this.app.vault.cachedRead(existingFile);
				existingSections = parseSectionsFromMarkdown(existingContent);
			} catch {
				// intentional
				
			}
		}

        // Build frontmatter (preserve any custom fields and original frontmatter)
        const preserveRef = new Set<string>(Object.keys(rest || {}));
        const mode = this.settings.customFieldsMode ?? 'flatten';
        const preparedRef = await this.serializeFrontmatterEntityReferences(rest);
        const definedRef = definedFieldSaveOptions(this.getCustomFieldDefinitions('reference'), preparedRef.source);
        const fm: Record<string, unknown> = buildFrontmatter('reference', definedRef.source, preserveRef, {
            customFieldsMode: mode,
            originalFrontmatter,
            omitOriginalKeys: [
                ...preparedRef.omitOriginalKeys,
                ...definedRef.omitKeys,
                ...this.removedFreeFormKeysFor('reference', originalFrontmatter, rest.customFields),
            ],
            multilineKeys: definedRef.multilineKeys,
        });

		// Validate that we're not losing any fields before serialization
		if (originalFrontmatter) {
			const validation = validateFrontmatterPreservation(fm, originalFrontmatter);
			if (validation.lostFields.length > 0) {
				// intentional
				
			}
		}

		// Body sections that move to or from frontmatter (see utils/SectionFieldPlacement.ts)
		const sectionPlan = planSectionFieldPlacement({
			entityType: 'reference',
			settings: this.settings.sectionFieldsInFrontmatter,
			released: this.settings.sectionFieldsReleasedToBody,
			entity: reference as unknown as Record<string, unknown>,
			originalFrontmatter,
			existingSections,
		});
		applySectionFieldPlanToFrontmatter(sectionPlan, fm);
		// Use custom serializer that preserves empty string values
		const frontmatterString = Object.keys(fm).length > 0
			? stringifyYamlWithLogging(fm, originalFrontmatter, `Reference: ${reference.name}`)
			: '';

		// Build sections from templates + provided data
		const providedSections = { Content: (content as string) || '' };
		const templateSections = getTemplateSections('reference', providedSections);
		const allSections: Record<string, string> = (existingFile && existingFile instanceof TFile)
			? { ...templateSections, ...existingSections }
			: templateSections;

		applySectionFieldPlanToSections(sectionPlan, allSections);
		let mdContent = `---\n${frontmatterString}---\n\n`;
		mdContent += Object.entries(allSections)
			.map(([key, val]) => `## ${key}\n${val || ''}`)
			.join('\n\n');
		if (!mdContent.endsWith('\n')) mdContent += '\n';

		if (existingFile && existingFile instanceof TFile) {
			await this.app.vault.modify(existingFile, mdContent);
		} else {
			await this.app.vault.create(finalFilePath, mdContent);
			new Notice('Note created with standard sections for easy editing.');
		}
		reference.filePath = finalFilePath;
		this.app.metadataCache.trigger('dataview:refresh-views');
	}

	/** List all references */
	async listReferences(): Promise<Reference[]> {
    await this.ensureReferenceFolder();
    const folderPath = this.getEntityFolder('reference');
        const allFiles = this.app.vault.getMarkdownFiles();
        const prefix = normalizePath(folderPath) + '/';
        const files = allFiles.filter(f => f.path.startsWith(prefix) && f.extension === 'md');
		const refs: Reference[] = [];
        for (const file of files) {
            const data = await this.parseFile<Reference>(file, { name: '' }, 'reference');
            if (data) refs.push(data);
        }
		return refs.sort((a, b) => a.name.localeCompare(b.name));
	}

	/** Delete a reference file */
	async deleteReference(filePath: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
		if (file instanceof TFile) {
			await this.cleanupEntityMapMembership(file, 'reference');
            await this.app.fileManager.trashFile(file);
			new Notice(`Reference file "${file.basename}" moved to trash.`);
			this.app.metadataCache.trigger('dataview:refresh-views');
		} else {
			new Notice(`Error: Could not find reference file to delete at ${filePath}`);
		}
	}

    /**
     * Chapter Data Management
     */

    async ensureChapterFolder(bookName?: string): Promise<void> {
        await this.ensureFolder(this.getEntityFolder('chapter', { bookName }));
    }

    /** Save a chapter to the vault as a markdown file */
    async saveChapter(chapter: Chapter): Promise<void> {
        await this.ensureChapterFolder(chapter.bookName);
        const folderPath = this.getEntityFolder('chapter', { bookName: chapter.bookName });
        const safeName = (chapter.name || 'Untitled').replace(/[\\/:"*?<>|]+/g, '');
        const fileName = `${safeName}.md`;
        const filePath = normalizePath(`${folderPath}/${fileName}`);

        // Ensure chapter has a stable id for linking
        if (!chapter.id) {
            chapter.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        }

        const chapRecord = chapter as unknown as Record<string, unknown>;
        const currentFilePath = chapRecord.filePath as string | undefined;
        const summary = chapRecord.summary as string | undefined;
        const linkedCharacters = chapRecord.linkedCharacters;
        const linkedLocations = chapRecord.linkedLocations;
        const linkedEvents = chapRecord.linkedEvents;
        const linkedItems = chapRecord.linkedItems;
        const linkedGroups = chapRecord.linkedGroups;
        const rest: Record<string, unknown> = { ...chapRecord };
        delete rest.filePath;
        delete rest.summary;
        delete rest.linkedCharacters;
        delete rest.linkedLocations;
        delete rest.linkedEvents;
        delete rest.linkedItems;
        delete rest.linkedGroups;
        if (rest.sections) delete rest.sections;

        // Rename if needed
        let finalFilePath = filePath;
        if (currentFilePath && currentFilePath !== filePath) {
            finalFilePath = await this.safeRenameFile(currentFilePath, filePath, 'File');
        }

        // Check if file exists and read existing frontmatter and sections for preservation
        const existingFile = this.app.vault.getAbstractFileByPath(finalFilePath);
        let existingSections: Record<string, string> = {};
        let originalFrontmatter: Record<string, unknown> | undefined;
        let oldChapter: Chapter | undefined;
        if (existingFile && existingFile instanceof TFile) {
            const fileCache = this.app.metadataCache.getFileCache(existingFile);
            originalFrontmatter = fileCache?.frontmatter;
            try {
                const existingContent = await this.app.vault.cachedRead(existingFile);
                existingSections = parseSectionsFromMarkdown(existingContent);
            } catch {
            	// intentional
                
            }
            // Load old chapter for sync diff (only when not already inside a sync operation)
            if (!(chapter as WithSyncFlags<Chapter>)._skipSync) {
                try {
                    const parsed = await this.parseFile<Chapter>(existingFile, { name: '' }, 'chapter');
                    if (parsed) oldChapter = parsed;
                } catch {
                	// intentional
                    
                }
            }
        }

        // Build frontmatter (preserve any custom fields and original frontmatter)
        const chapterSrc = { ...rest, linkedCharacters, linkedLocations, linkedEvents, linkedItems, linkedGroups } as Record<string, unknown>;
        const preserveChap = new Set<string>(Object.keys(chapterSrc));
        const mode = this.settings.customFieldsMode ?? 'flatten';
        const preparedChapter = await this.serializeFrontmatterEntityReferences(chapterSrc);
        const definedChapter = definedFieldSaveOptions(this.getCustomFieldDefinitions('chapter'), preparedChapter.source);
        const fm: Record<string, unknown> = buildFrontmatter('chapter', definedChapter.source, preserveChap, {
            customFieldsMode: mode,
            originalFrontmatter,
            omitOriginalKeys: [
                ...preparedChapter.omitOriginalKeys,
                ...definedChapter.omitKeys,
                ...this.removedFreeFormKeysFor('chapter', originalFrontmatter, chapterSrc.customFields),
            ],
            multilineKeys: definedChapter.multilineKeys,
        });

		// Validate that we're not losing any fields before serialization
		if (originalFrontmatter) {
			const validation = validateFrontmatterPreservation(fm, originalFrontmatter);
			if (validation.lostFields.length > 0) {
				// intentional
				
			}
		}

        // Body sections that move to or from frontmatter (see utils/SectionFieldPlacement.ts)
        const sectionPlan = planSectionFieldPlacement({
            entityType: 'chapter',
            settings: this.settings.sectionFieldsInFrontmatter,
            released: this.settings.sectionFieldsReleasedToBody,
            entity: chapter as unknown as Record<string, unknown>,
            originalFrontmatter,
            existingSections,
        });
        applySectionFieldPlanToFrontmatter(sectionPlan, fm);
		// Use custom serializer that preserves empty string values
        const frontmatterString = Object.keys(fm).length > 0
			? stringifyYamlWithLogging(fm, originalFrontmatter, `Chapter: ${chapter.name}`)
			: '';

        const providedSections: Record<string, string | undefined> = {
            Summary: summary !== undefined ? (summary || '') : undefined,
        };
        const templateSections = getTemplateSections('chapter', providedSections);
        const allSections: Record<string, string> = (existingFile && existingFile instanceof TFile)
            ? { ...templateSections, ...existingSections }
            : { ...templateSections };
        for (const [key, value] of Object.entries(providedSections)) {
            if (value !== undefined) allSections[key] = value;
        }

        applySectionFieldPlanToSections(sectionPlan, allSections);
        let mdContent = `---\n${frontmatterString}---\n\n`;
        mdContent += Object.entries(allSections)
            .map(([key, val]) => `## ${key}\n${val || ''}`)
            .join('\n\n');
        if (!mdContent.endsWith('\n')) mdContent += '\n';

        if (existingFile && existingFile instanceof TFile) {
            await this.app.vault.modify(existingFile, mdContent);
        } else {
            await this.app.vault.create(finalFilePath, mdContent);
            new Notice('Note created with standard sections for easy editing.');
        }
        chapter.filePath = finalFilePath;
        this.app.metadataCache.trigger('dataview:refresh-views');

        if (!(chapter as WithSyncFlags<Chapter>)._skipSync) {
            // Sync chapter into parent book's linkedChapters
            try {
                const newBid = chapter.bookId;
                const oldBid = oldChapter?.bookId;
                if (oldBid && oldBid !== newBid) {
                    await this._removeChapterFromBook(chapter.name, oldBid);
                }
                if (newBid) {
                    await this._addChapterToBook(chapter.name, newBid);
                }
            } catch {
            	// intentional
                
            }

            try {
                const { EntitySyncService } = await import('./services/EntitySyncService');
                const syncService = new EntitySyncService(this);
                await syncService.syncEntity('chapter', chapter, oldChapter);
            } catch {
            	// intentional
                
            }
        }
    }

    /** List all chapters (sorted by number then name) */
    async listChapters(): Promise<Chapter[]> {
        const resolver = this.getFolderResolver();
        let scanPaths: string[];

        if (resolver.usesBookName('chapter')) {
            // Scan one folder per book + the unassigned folder (empty bookName → normalizePath collapses double-slash)
            const books = await this.listBooks();
            const seenFolders = new Set<string>();
            scanPaths = [];
            for (const bookName of [...books.map(b => b.name), '']) {
                try {
                    const p = normalizePath(resolver.getEntityFolder('chapter', { bookName }));
                    if (!seenFolders.has(p)) {
                        seenFolders.add(p);
                        scanPaths.push(p);
                        await this.ensureFolder(p);
                    }
                } catch { /* skip if resolution fails (e.g. no active story) */ }
            }
        } else {
            await this.ensureChapterFolder();
            scanPaths = [normalizePath(this.getEntityFolder('chapter'))];
        }

        const allFiles = this.app.vault.getMarkdownFiles();
        const chapters: Chapter[] = [];
        const seenPaths = new Set<string>();
        for (const folderPath of scanPaths) {
            const prefix = folderPath + '/';
            const files = allFiles.filter(f => f.path.startsWith(prefix) && f.extension === 'md' && !seenPaths.has(f.path));
            for (const file of files) {
                seenPaths.add(file.path);
                const data = await this.parseFile<Chapter>(file, { name: '' }, 'chapter');
                if (data) chapters.push(data);
            }
        }
        return chapters.sort((a, b) => {
            const na = a.number ?? Number.MAX_SAFE_INTEGER;
            const nb = b.number ?? Number.MAX_SAFE_INTEGER;
            if (na !== nb) return na - nb;
            return a.name.localeCompare(b.name);
        });
    }

    /** Delete a chapter file */
    async deleteChapter(filePath: string): Promise<void> {
        const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
        if (file instanceof TFile) {
            // Remove from parent book's linkedChapters before trashing
            try {
                const chapter = await this.parseFile<Chapter>(file, { name: '' }, 'chapter');
                if (chapter?.bookId) {
                    await this._removeChapterFromBook(chapter.name, chapter.bookId);
                }
            } catch {
            	// intentional
                
            }
            await this.app.fileManager.trashFile(file);
            new Notice(`Chapter file "${file.basename}" moved to trash.`);
            this.app.metadataCache.trigger('dataview:refresh-views');
        } else {
            new Notice(`Error: Could not find chapter file to delete at ${filePath}`);
        }
    }

    /**
     * Scene Data Management
     */

    async ensureSceneFolder(bookName?: string): Promise<void> {
        await this.ensureFolder(this.getEntityFolder('scene', { bookName }));
    }

    async ensureCultureFolder(): Promise<void> {
        await this.ensureFolder(this.getEntityFolder('culture'));
    }

    async ensureEconomyFolder(): Promise<void> {
        await this.ensureFolder(this.getEntityFolder('economy'));
    }

    async ensureMagicSystemFolder(): Promise<void> {
        await this.ensureFolder(this.getEntityFolder('magicSystem'));
    }

    async ensureCompendiumFolder(): Promise<void> {
        await this.ensureFolder(this.getEntityFolder('compendiumEntry'));
    }

    async ensureBookFolder(): Promise<void> {
        await this.ensureFolder(this.getEntityFolder('book'));
    }

    // ─── Scalar parent-ID sync helpers ───────────────────────────────────────

    /** Add sceneName to the linkedScenes array of the chapter with the given id. */
    private async _addSceneToChapter(sceneName: string, chapterId: string): Promise<void> {
        const chapters = await this.listChapters();
        const chapter = chapters.find(c => c.id === chapterId);
        if (!chapter || !chapter.filePath) return;
        if (!Array.isArray(chapter.linkedScenes)) chapter.linkedScenes = [];
        if (!chapter.linkedScenes.includes(sceneName)) {
            chapter.linkedScenes = [...chapter.linkedScenes, sceneName];
            (chapter as WithSyncFlags<Chapter>)._skipSync = true;
            await this.saveChapter(chapter);
        }
    }

    /** Remove sceneName from the linkedScenes array of the chapter with the given id. */
    private async _removeSceneFromChapter(sceneName: string, chapterId: string): Promise<void> {
        const chapters = await this.listChapters();
        const chapter = chapters.find(c => c.id === chapterId);
        if (!chapter || !chapter.filePath) return;
        if (!Array.isArray(chapter.linkedScenes)) return;
        const filtered = chapter.linkedScenes.filter(n => n !== sceneName);
        if (filtered.length !== chapter.linkedScenes.length) {
            chapter.linkedScenes = filtered;
            (chapter as WithSyncFlags<Chapter>)._skipSync = true;
            await this.saveChapter(chapter);
        }
    }

    /** Add chapterName to the linkedChapters array of the book with the given id. */
    private async _addChapterToBook(chapterName: string, bookId: string): Promise<void> {
        const books = await this.listBooks();
        const book = books.find(b => b.id === bookId);
        if (!book || !book.filePath) return;
        if (!Array.isArray(book.linkedChapters)) book.linkedChapters = [];
        if (!book.linkedChapters.includes(chapterName)) {
            book.linkedChapters = [...book.linkedChapters, chapterName];
            (book as WithSyncFlags<Book>)._skipSync = true;
            await this.saveBook(book);
        }
    }

    /** Remove chapterName from the linkedChapters array of the book with the given id. */
    private async _removeChapterFromBook(chapterName: string, bookId: string): Promise<void> {
        const books = await this.listBooks();
        const book = books.find(b => b.id === bookId);
        if (!book || !book.filePath) return;
        if (!Array.isArray(book.linkedChapters)) return;
        const filtered = book.linkedChapters.filter(n => n !== chapterName);
        if (filtered.length !== book.linkedChapters.length) {
            book.linkedChapters = filtered;
            (book as WithSyncFlags<Book>)._skipSync = true;
            await this.saveBook(book);
        }
    }

    // ─── Book CRUD ────────────────────────────────────────────────────────────

    private buildFrontmatterForBook(src: Record<string, unknown>, originalFrontmatter?: Record<string, unknown>): Promise<Record<string, unknown>> {
        return this.buildLinkedFrontmatter('book', src, originalFrontmatter);
    }

    async saveBook(book: Book): Promise<void> {
        await this.ensureBookFolder();
        const folderPath = this.getEntityFolder('book');
        const safeName = (book.name || 'Untitled').replace(/[\\/:"*?<>|]+/g, '');
        const fileName = `${safeName}.md`;
        const filePath = normalizePath(`${folderPath}/${fileName}`);

        if (!book.id) {
            book.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        }

        const bookRecord = book as unknown as Record<string, unknown>;
        const currentFilePath = bookRecord.filePath as string | undefined;
        const description = bookRecord.description as string | undefined;
        const synopsis = bookRecord.synopsis as string | undefined;
        const linkedChapters = bookRecord.linkedChapters;
        const rest: Record<string, unknown> = { ...bookRecord };
        delete rest.filePath;
        delete rest.description;
        delete rest.synopsis;
        delete rest.linkedChapters;
        if (rest.sections) delete rest.sections;

        let finalFilePath = filePath;
        if (currentFilePath && currentFilePath !== filePath) {
            finalFilePath = await this.safeRenameFile(currentFilePath, filePath, 'File');
        }

        const existingFile = this.app.vault.getAbstractFileByPath(finalFilePath);
        let existingSections: Record<string, string> = {};
        let originalFrontmatter: Record<string, unknown> | undefined;
        if (existingFile && existingFile instanceof TFile) {
            const fileCache = this.app.metadataCache.getFileCache(existingFile);
            originalFrontmatter = fileCache?.frontmatter;
            try {
                const existingContent = await this.app.vault.cachedRead(existingFile);
                existingSections = parseSectionsFromMarkdown(existingContent);
            } catch {
            	// intentional
                
            }
        }

        const bookSrc = { ...rest, linkedChapters } as Record<string, unknown>;
        const fm = await this.buildFrontmatterForBook(bookSrc, originalFrontmatter);

        // Body sections that move to or from frontmatter (see utils/SectionFieldPlacement.ts)
        const sectionPlan = planSectionFieldPlacement({
            entityType: 'book',
            settings: this.settings.sectionFieldsInFrontmatter,
            released: this.settings.sectionFieldsReleasedToBody,
            entity: book as unknown as Record<string, unknown>,
            originalFrontmatter,
            existingSections,
        });
        applySectionFieldPlanToFrontmatter(sectionPlan, fm);
        const frontmatterString = Object.keys(fm).length > 0
            ? stringifyYamlWithLogging(fm, originalFrontmatter, `Book: ${book.name}`)
            : '';

        const providedSections = { Description: description || '', Synopsis: synopsis || '' };
        const templateSections = getTemplateSections('book', providedSections);
        const allSections: Record<string, string> = (existingFile && existingFile instanceof TFile)
            ? { ...templateSections, ...existingSections }
            : templateSections;

        applySectionFieldPlanToSections(sectionPlan, allSections);
        let mdContent = `---\n${frontmatterString}---\n\n`;
        mdContent += Object.entries(allSections)
            .map(([key, val]) => `## ${key}\n${val || ''}`)
            .join('\n\n');
        if (!mdContent.endsWith('\n')) mdContent += '\n';

        if (existingFile && existingFile instanceof TFile) {
            await this.app.vault.modify(existingFile, mdContent);
        } else {
            await this.app.vault.create(finalFilePath, mdContent);
            new Notice('Note created for book.');
        }
        book.filePath = finalFilePath;
        this.app.metadataCache.trigger('dataview:refresh-views');

        if (!(book as WithSyncFlags<Book>)._skipSync) {
            await this._syncBookChapterMembership(book);
        }
    }

    /**
     * Make each chapter's bookId agree with the book's linkedChapters. Chapters
     * added to the book take its id when they are unassigned; chapters removed
     * from it lose the id. A chapter that already belongs to another book is left alone.
     */
    private async _syncBookChapterMembership(book: Book): Promise<void> {
        const linked = new Set(Array.isArray(book.linkedChapters) ? book.linkedChapters : []);
        const chapters = await this.listChapters();
        for (const ch of chapters) {
            if (!ch.filePath) continue;
            const isMember = linked.has(ch.name);
            const belongsHere = ch.bookId === book.id;
            let next: Chapter | null = null;
            if (isMember && !ch.bookId) {
                next = { ...ch, bookId: book.id, bookName: book.name };
            } else if (!isMember && belongsHere) {
                next = { ...ch, bookId: undefined, bookName: undefined };
            }
            if (!next) continue;
            (next as WithSyncFlags<Chapter>)._skipSync = true;
            try {
                await this.saveChapter(next);
            } catch (e) {
                new Notice(`Could not update the book link on chapter "${ch.name}": ${e instanceof Error ? e.message : String(e)}`);
            }
        }
    }

    async listBooks(): Promise<Book[]> {
        await this.ensureBookFolder();
        const folderPath = this.getEntityFolder('book');
        const allFiles = this.app.vault.getMarkdownFiles();
        const prefix = normalizePath(folderPath) + '/';
        const files = allFiles.filter(f => f.path.startsWith(prefix) && f.extension === 'md');
        const books: Book[] = [];
        for (const file of files) {
            const data = await this.parseFile<Book>(file, { name: '' }, 'book');
            if (data) books.push(data);
        }
        return books.sort((a, b) => {
            const na = a.bookNumber ?? Number.MAX_SAFE_INTEGER;
            const nb = b.bookNumber ?? Number.MAX_SAFE_INTEGER;
            if (na !== nb) return na - nb;
            return a.name.localeCompare(b.name);
        });
    }

    async deleteBook(filePath: string): Promise<void> {
        // Clear bookId/bookName from all chapters that belong to this book before trashing
        const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
        if (file instanceof TFile) {
            const book = await this.parseFile<Book>(file, { name: '' }, 'book');
            if (book) {
                const chapters = await this.listChapters();
                for (const ch of chapters) {
                    if (ch.bookId === book.id && ch.filePath) {
                        ch.bookId = undefined;
                        ch.bookName = undefined;
                        (ch as WithSyncFlags<Chapter>)._skipSync = true;
                        await this.saveChapter(ch);
                    }
                }
            }
            await this.app.fileManager.trashFile(file);
            new Notice(`Book "${file.basename}" moved to trash.`);
            this.app.metadataCache.trigger('dataview:refresh-views');
        } else {
            new Notice(`Error: Could not find book file at ${filePath}`);
        }
    }

    // ─── Campaign Session CRUD ───────────────────────────────────────────────

    async ensureSessionsFolder(): Promise<void> {
        await this.ensureFolder(this.getEntityFolder('campaignSession'));
    }

    /**
     * Save a CampaignSession as a markdown file (frontmatter + ## Session Log body).
     * Preserves any existing ## Session Log content — only updates frontmatter.
     */
    async saveSession(session: CampaignSession): Promise<void> {
        await this.ensureSessionsFolder();
        const folderPath = this.getEntityFolder('campaignSession');
        const safeName = (session.name || 'Untitled Session').replace(/[\\/:"*?<>|]+/g, '');
        const fileName = `${safeName}.md`;
        // The note the session already points at wins, so a rename in Obsidian keeps the log in one file.
        // Only a session with no linked note gets the name-based path.
        const linkedPath = session.filePath;
        let filePath: string;
        if (!linkedPath) {
            filePath = normalizePath(`${folderPath}/${fileName}`);
        } else if (this.app.vault.getAbstractFileByPath(linkedPath) instanceof TFile) {
            filePath = linkedPath;
        } else {
            // The linked note moved or was deleted. Adopt the note that still has this session's identity;
            // creating a new note here would split the log.
            const found = await this.findSessionNoteByIdentity(session, folderPath);
            if (!found) {
                throw new Error(`Session note "${linkedPath}" is missing. Restore it, or reopen the session from its note, before saving; saving now would split the log into a new note.`);
            }
            filePath = found;
        }

        const now = new Date().toISOString();
        session.modified = now;
        if (!session.created) session.created = now;
        if (!session.id) session.id = `sess-${Date.now()}`;

        const preparedSession = await this.serializeFrontmatterEntityReferences(session as unknown as Record<string, unknown>);
        const existingFile = this.app.vault.getAbstractFileByPath(filePath);
        let originalFrontmatter: Record<string, unknown> | undefined;
        if (existingFile instanceof TFile) {
            const { parseFrontmatterFromContent } = await import('./yaml/EntitySections');
            originalFrontmatter = parseFrontmatterFromContent(await this.app.vault.cachedRead(existingFile));
        }
        const frontmatter = buildCampaignSessionFrontmatter(preparedSession.source, {
            omitOriginalKeys: preparedSession.omitOriginalKeys,
            originalFrontmatter,
        });
        const fm = stringifyYaml(frontmatter);

        if (existingFile instanceof TFile) {
            // Preserve existing log body
            await this.app.vault.process(existingFile, (content: string) => {
                const bodyStart = content.indexOf('\n---', 3);
                const existingBody = bodyStart !== -1 ? content.slice(bodyStart + 4).trim() : '';
                const logSection = existingBody || '## Session Log\n';
                return `---\n${fm}---\n\n${logSection}`;
            });
        } else {
            const content = `---\n${fm}---\n\n## Session Log\n`;
            await this.app.vault.create(filePath, content);
        }
        session.filePath = filePath;
    }

    /** Finds the session note of a session whose linked path is gone: by its `id`, else by name within the story. */
    private async findSessionNoteByIdentity(session: CampaignSession, folderPath: string): Promise<string | undefined> {
        const { parseFrontmatterFromContent } = await import('./yaml/EntitySections');
        const prefix = normalizePath(folderPath) + '/';
        let byName: string | undefined;
        for (const file of this.app.vault.getMarkdownFiles().filter(f => f.path.startsWith(prefix))) {
            const frontmatter = parseFrontmatterFromContent(await this.app.vault.cachedRead(file));
            if (!frontmatter) continue;
            if (session.id && frontmatter.id === session.id) return file.path;
            if (!byName && frontmatter.name === session.name && frontmatter.storyId === session.storyId) byName = file.path;
        }
        return byName;
    }

    /** List all campaign sessions for the active story. */
    async listSessions(): Promise<CampaignSession[]> {
        await this.ensureSessionsFolder();
        const folderPath = this.getEntityFolder('campaignSession');
        const prefix = normalizePath(folderPath) + '/';
        const allFiles = this.app.vault.getMarkdownFiles();
        const files = allFiles.filter(f => f.path.startsWith(prefix));
        const sessions: CampaignSession[] = [];
        for (const file of files) {
            const data = await this.parseFile<CampaignSession>(file, { name: '', storyId: '' }, 'campaignSession');
            if (data) sessions.push(normalizeCampaignSessionData(data));
        }
        return sessions.sort((a, b) => (b.modified ?? '').localeCompare(a.modified ?? ''));
    }

    async deleteSession(filePath: string): Promise<void> {
        const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
        if (file instanceof TFile) {
            await this.app.fileManager.trashFile(file);
            new Notice(`Session "${file.basename}" moved to trash.`);
        } else {
            new Notice(`Error: Could not find session file at ${filePath}`);
        }
    }

    /**
     * Returns the raw content of the ## Session Log section of a session file. Read from disk, not
     * the cache: the Campaign view shows the log right after writing to it, and the cached copy can
     * still hold the text from before that write.
     */
    async loadSessionLog(filePath: string): Promise<string> {
        const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
        if (!(file instanceof TFile)) return '';
        const content = await this.app.vault.read(file);
        return readSessionLogBody(content);
    }

    /**
     * Atomically appends log entries to the end of the ## Session Log section of a session file.
     * Written as plain lines, the same as the Partylog lines from the quick entry bar, so the log
     * reads as one list and Partylog reads each line (a `- ` bullet hid `tbl:` and `(note: ...)`).
     */
    async appendToSessionLogEntries(filePath: string, entries: string[]): Promise<void> {
        const cleaned = entries
            .map(entry => String(entry ?? '').trim())
            .filter(Boolean);
        if (!cleaned.length) return;
        await this.updateSessionLog(filePath, body => appendLogLines(body, cleaned));
    }

    /** Atomically appends a single log entry to the ## Session Log section of a session file. */
    async appendToSessionLog(filePath: string, entry: string): Promise<void> {
        await this.appendToSessionLogEntries(filePath, [entry]);
    }

    /**
     * Rewrites the body of the ## Session Log section in place. `update` receives the current
     * section text (without its heading) and returns the new text, which is written without any
     * list bullet. Used for Partylog lines and for replacing session header and end blocks.
     */
    async updateSessionLog(filePath: string, update: (body: string) => string): Promise<void> {
        const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
        // Fail rather than drop the write: the caller tells the DM and keeps the typed entry.
        if (!(file instanceof TFile)) throw new Error(`Session note "${filePath}" was not found.`);

        await this.app.vault.process(file, (content: string) => {
            const logHeader = '## Session Log';
            const idx = content.indexOf(logHeader);
            if (idx === -1) {
                const body = update('').replace(/\s+$/, '');
                return `${content.trimEnd()}\n\n${logHeader}\n${body ? `${body}\n` : ''}`;
            }

            const section = findSessionLogSection(content) ?? { start: content.length, end: content.length };
            const sectionStart = section.start;
            const nextSection = section.end;

            const existingBody = content.slice(sectionStart, nextSection).replace(/\s+$/, '');
            const updatedBody = update(existingBody).replace(/\s+$/, '');
            return content.slice(0, sectionStart) + (updatedBody ? `${updatedBody}\n` : '') + content.slice(nextSection);
        });
    }

    // ─── End Campaign Session CRUD ───────────────────────────────────────────

    async saveScene(scene: Scene): Promise<void> {
        // Resolve chapter info (name + bookName) for folder placement and display
        let sceneBookName: string | undefined;
        if (scene.chapterId) {
            const chapters = await this.listChapters();
            const picked = chapters.find(c => c.id === scene.chapterId);
            if (picked) {
                if (!scene.chapterName) scene.chapterName = picked.name;
                sceneBookName = picked.bookName;
            }
        }
        await this.ensureSceneFolder(sceneBookName);
        const folderPath = this.getEntityFolder('scene', { bookName: sceneBookName });
        const fileName = `${(scene.name || 'Untitled').replace(/[\\/:"*?<>|]+/g, '')}.md`;
        const filePath = normalizePath(`${folderPath}/${fileName}`);

        const sceneRecord = scene as unknown as Record<string, unknown>;
        const currentFilePath = sceneRecord.filePath as string | undefined;
        const content = sceneRecord.content;
        const beats = sceneRecord.beats;
        const linkedCharacters = sceneRecord.linkedCharacters;
        const linkedLocations = sceneRecord.linkedLocations;
        const linkedEvents = sceneRecord.linkedEvents;
        const linkedItems = sceneRecord.linkedItems;
        const linkedGroups = sceneRecord.linkedGroups;
        const rest: Record<string, unknown> = { ...sceneRecord };
        delete rest.filePath;
        delete rest.content;
        delete rest.beats;
        delete rest.linkedCharacters;
        delete rest.linkedLocations;
        delete rest.linkedEvents;
        delete rest.linkedItems;
        delete rest.linkedGroups;
        if (rest.sections) delete rest.sections;
        const sceneIcon = this.applyTimelineIconWrite(rest);

        // Rename if needed
        let finalFilePath = filePath;
        if (currentFilePath && currentFilePath !== filePath) {
            finalFilePath = await this.safeRenameFile(currentFilePath, filePath, 'File');
        }

        // Check if file exists and read existing frontmatter and sections for preservation
        const existingFile = this.app.vault.getAbstractFileByPath(finalFilePath);
        let existingSections: Record<string, string> = {};
        let originalFrontmatter: Record<string, unknown> | undefined;
        let oldSceneChapterId: string | undefined;
        let oldScene: Scene | undefined;
        if (existingFile && existingFile instanceof TFile) {
            const fileCache = this.app.metadataCache.getFileCache(existingFile);
            originalFrontmatter = fileCache?.frontmatter;
            // Capture old chapterId before overwriting for linkedScenes sync
            oldSceneChapterId = (originalFrontmatter?.chapterId as string | undefined) ?? undefined;
            try {
                const existingContent = await this.app.vault.cachedRead(existingFile);
                existingSections = parseSectionsFromMarkdown(existingContent);
                if (!(scene as WithSyncFlags<Scene>)._skipSync) {
                    oldScene = (await this.parseFile<Scene>(existingFile, { name: '' }, 'scene')) || undefined;
                }
            } catch {
            	// intentional
                
            }
        }

        // Build frontmatter (preserve any custom fields and original frontmatter)
        const sceneSrc = { ...rest, linkedCharacters, linkedLocations, linkedEvents, linkedItems, linkedGroups } as Record<string, unknown>;
        const preserveScene = new Set<string>(Object.keys(sceneSrc));
        const mode = this.settings.customFieldsMode ?? 'flatten';
        const preparedScene = await this.serializeFrontmatterEntityReferences(sceneSrc);
        const fm: Record<string, unknown> = buildFrontmatter('scene', preparedScene.source, preserveScene, {
            customFieldsMode: mode,
            originalFrontmatter,
            omitOriginalKeys: [...preparedScene.omitOriginalKeys, ...sceneIcon.omit],
        });

		// Validate that we're not losing any fields before serialization
		if (originalFrontmatter) {
			const validation = validateFrontmatterPreservation(fm, originalFrontmatter);
			if (validation.lostFields.length > 0) {
				// intentional
				
			}
		}

        // Body sections that move to or from frontmatter (see utils/SectionFieldPlacement.ts)
        const sectionPlan = planSectionFieldPlacement({
            entityType: 'scene',
            settings: this.settings.sectionFieldsInFrontmatter,
            released: this.settings.sectionFieldsReleasedToBody,
            entity: scene as unknown as Record<string, unknown>,
            originalFrontmatter,
            existingSections,
        });
        applySectionFieldPlanToFrontmatter(sectionPlan, fm);
		// Use custom serializer that preserves empty string values
        const frontmatterString = Object.keys(fm).length > 0
			? stringifyYamlWithLogging(fm, originalFrontmatter, `Scene: ${scene.name}`)
			: '';

        const beatsBlock = (beats && Array.isArray(beats) ? beats as string[] : undefined);
        const providedSections: Record<string, string | undefined> = {
            Content: content !== undefined ? ((content as string) || '') : undefined,
            Beats: beatsBlock !== undefined ? (beatsBlock.length > 0 ? beatsBlock.join('\n') : '') : undefined,
        };
        const templateSections = getTemplateSections('scene', providedSections);
        const allSections: Record<string, string> = (existingFile && existingFile instanceof TFile)
            ? { ...templateSections, ...existingSections }
            : { ...templateSections };
        for (const [key, value] of Object.entries(providedSections)) {
            if (value !== undefined) allSections[key] = value;
        }

        applySectionFieldPlanToSections(sectionPlan, allSections);
        let mdContent = `---\n${frontmatterString}---\n\n`;
        mdContent += Object.entries(allSections)
            .map(([key, val]) => `## ${key}\n${val || ''}`)
            .join('\n\n');
        if (!mdContent.endsWith('\n')) mdContent += '\n';

        if (existingFile && existingFile instanceof TFile) {
            await this.app.vault.modify(existingFile, mdContent);
        } else {
            await this.app.vault.create(finalFilePath, mdContent);
            new Notice('Note created with standard sections for easy editing.');
        }
        scene.filePath = finalFilePath;
        // Keep display name in sync post-save when chapterId is set
        if (scene.chapterId && !scene.chapterName) {
            const chapters = await this.listChapters();
            const picked = chapters.find(c => c.id === scene.chapterId);
            if (picked) scene.chapterName = picked.name;
        }
        
        // Sync scene into parent chapter's linkedScenes
        if (!(scene as WithSyncFlags<Scene>)._skipSync) {
            try {
                const newCid = scene.chapterId;
                const oldSceneName = oldScene?.name;
                if (oldSceneChapterId && (oldSceneChapterId !== newCid || (oldSceneName && oldSceneName !== scene.name))) {
                    await this._removeSceneFromChapter(oldSceneName || scene.name, oldSceneChapterId);
                }
                if (newCid) {
                    await this._addSceneToChapter(scene.name, newCid);
                }
            } catch {
            	// intentional
                
            }
        }

        // Sync bidirectional relationships (skip if _skipSync flag is set to prevent recursion)
        if (!(scene as WithSyncFlags<Scene>)._skipSync) {
            try {
                const { EntitySyncService } = await import('./services/EntitySyncService');
                const syncService = new EntitySyncService(this);
                await syncService.syncEntity('scene', scene, oldScene);
            } catch {
                
                // Don't throw - sync failures shouldn't prevent saves
            }
        }
        
        this.app.metadataCache.trigger('dataview:refresh-views');
    }

    async listScenes(): Promise<Scene[]> {
        const resolver = this.getFolderResolver();
        let scanPaths: string[];

        if (resolver.usesBookName('scene')) {
            const books = await this.listBooks();
            const seenFolders = new Set<string>();
            scanPaths = [];
            for (const bookName of [...books.map(b => b.name), '']) {
                try {
                    const p = normalizePath(resolver.getEntityFolder('scene', { bookName }));
                    if (!seenFolders.has(p)) {
                        seenFolders.add(p);
                        scanPaths.push(p);
                        await this.ensureFolder(p);
                    }
                } catch { /* skip */ }
            }
        } else {
            await this.ensureSceneFolder();
            scanPaths = [normalizePath(this.getEntityFolder('scene'))];
        }

        const allFiles = this.app.vault.getMarkdownFiles();
        const scenes: Scene[] = [];
        const seenPaths = new Set<string>();
        for (const folderPath of scanPaths) {
            const prefix = folderPath + '/';
            const files = allFiles.filter(f => f.path.startsWith(prefix) && f.extension === 'md' && !seenPaths.has(f.path));
            for (const file of files) {
                seenPaths.add(file.path);
                const data = await this.parseFile<Scene>(file, { name: '' }, 'scene');
                if (data) scenes.push(data);
            }
        }
        // Sort: chapter -> priority -> name
        return scenes.sort((a, b) => {
            const ca = a.chapterId ? 0 : 1;
            const cb = b.chapterId ? 0 : 1;
            if (ca !== cb) return ca - cb;
            const pa = a.priority ?? Number.MAX_SAFE_INTEGER;
            const pb = b.priority ?? Number.MAX_SAFE_INTEGER;
            if (pa !== pb) return pa - pb;
            return a.name.localeCompare(b.name);
        });
    }

    async deleteScene(filePath: string): Promise<void> {
        const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
        if (file instanceof TFile) {
            let sceneToDelete: Scene | null = null;
            // Remove from parent chapter's linkedScenes before trashing
            try {
                sceneToDelete = await this.parseFile<Scene>(file, { name: '' }, 'scene');
                if (sceneToDelete?.chapterId) {
                    await this._removeSceneFromChapter(sceneToDelete.name, sceneToDelete.chapterId);
                }
            } catch {
            	// intentional
                
            }

            if (sceneToDelete?.id || sceneToDelete?.name) {
                try {
                    const { EntitySyncService } = await import('./services/EntitySyncService');
                    const syncService = new EntitySyncService(this);
                    await syncService.handleEntityDeletion('scene', sceneToDelete.id || sceneToDelete.name);
                } catch {
                	// intentional
                    
                }
            }

            await this.cleanupEntityMapMembership(file, 'scene');
            await this.app.fileManager.trashFile(file);
            new Notice(`Scene file "${file.basename}" moved to trash.`);
            this.app.metadataCache.trigger('dataview:refresh-views');
        } else {
            new Notice(`Error: Could not find scene file to delete at ${filePath}`);
        }
    }

    /**
     * Culture Data Management
     * Methods for creating, reading, updating, and deleting culture entities
     */

    async saveCulture(culture: Culture): Promise<void> {
        await this.ensureCultureFolder();
        const folderPath = this.getEntityFolder('culture');

        const fileName = `${culture.name.replace(/[\\/:"*?<>|]+/g, '')}.md`;
        const filePath = normalizePath(`${folderPath}/${fileName}`);

        const cultureRecord = culture as unknown as Record<string, unknown>;
        const currentFilePath = cultureRecord.filePath as string | undefined;
        const description = cultureRecord.description as string | undefined;
        const values = cultureRecord.values as string | undefined;
        const religion = cultureRecord.religion as string | undefined;
        const socialStructure = cultureRecord.socialStructure as string | undefined;
        const history = cultureRecord.history as string | undefined;
        const namingConventions = cultureRecord.namingConventions as string | undefined;
        const customs = cultureRecord.customs as string | undefined;
        const rest: Record<string, unknown> = { ...cultureRecord };
        delete rest.filePath;
        delete rest.description;
        delete rest.values;
        delete rest.religion;
        delete rest.socialStructure;
        delete rest.history;
        delete rest.namingConventions;
        delete rest.customs;
        delete rest.ledger;
        const derivedBalance = isLedgerDerivedBalance(culture);
        if (derivedBalance) delete rest.balance;
        // Runtime-only flag (see isLedgerDerivedBalance); never written to the note.
        delete rest.balanceAuto;
        if (rest.sections) delete rest.sections;

        let finalFilePath = filePath;
        if (currentFilePath && currentFilePath !== filePath) {
            finalFilePath = await this.safeRenameFile(currentFilePath, filePath, 'File');
        }

        const existingFile = this.app.vault.getAbstractFileByPath(finalFilePath);
        let existingSections: Record<string, string> = {};
        let originalFrontmatter: Record<string, unknown> | undefined;
        let oldCulture: Culture | undefined;
        if (existingFile && existingFile instanceof TFile) {
            try {
                const existingContent = await this.app.vault.cachedRead(existingFile);
                existingSections = parseSectionsFromMarkdown(existingContent);

                const { parseFrontmatterFromContent } = await import('./yaml/EntitySections');
                const directFrontmatter = parseFrontmatterFromContent(existingContent);
                const fileCache = this.app.metadataCache.getFileCache(existingFile);
                const cachedFrontmatter = fileCache?.frontmatter;

                if (directFrontmatter || cachedFrontmatter) {
                    originalFrontmatter = { ...(cachedFrontmatter || {}), ...(directFrontmatter || {}) };
                }

                // Load old culture for sync comparison (only if not skipping sync)
                if (!(culture as WithSyncFlags<Culture>)._skipSync) {
                    const parsed = await this.parseFile<Culture>(existingFile, { name: '' }, 'culture');
                    if (parsed) {
                        oldCulture = this.normalizeEntityCustomFields('culture', parsed);
                    }
                }
            } catch {
            	// intentional
                
            }
        }

        const finalFrontmatter = await this.buildFrontmatterForCulture(rest, originalFrontmatter, derivedBalance ? ['balance'] : undefined);

        if (originalFrontmatter) {
            const validation = validateFrontmatterPreservation(finalFrontmatter, originalFrontmatter);
            if (validation.lostFields.length > 0) {
            	// intentional
                
            }
        }

        // Body sections that move to or from frontmatter (see utils/SectionFieldPlacement.ts)
        const sectionPlan = planSectionFieldPlacement({
            entityType: 'culture',
            settings: this.settings.sectionFieldsInFrontmatter,
            released: this.settings.sectionFieldsReleasedToBody,
            entity: culture as unknown as Record<string, unknown>,
            originalFrontmatter,
            existingSections,
        });
        applySectionFieldPlanToFrontmatter(sectionPlan, finalFrontmatter);
        const frontmatterString = Object.keys(finalFrontmatter).length > 0
            ? stringifyYamlWithLogging(finalFrontmatter, originalFrontmatter, `Culture: ${culture.name}`)
            : '';

        const providedSections = {
            Description: description !== undefined ? description : '',
            Values: values !== undefined ? values : '',
            Religion: religion !== undefined ? religion : '',
            'Social Structure': socialStructure !== undefined ? socialStructure : '',
            History: history !== undefined ? history : '',
            'Naming Conventions': namingConventions !== undefined ? namingConventions : '',
            Customs: customs !== undefined ? customs : ''
        };
        const templateSections = getTemplateSections('culture', providedSections);

        let allSections: Record<string, string>;
        if (existingFile && existingFile instanceof TFile) {
            allSections = { ...existingSections, ...templateSections };
            Object.entries(providedSections).forEach(([key, value]) => {
                allSections[key] = value;
            });
        } else {
            allSections = templateSections;
        }

        applySectionFieldPlanToSections(sectionPlan, allSections);
        let mdContent = `---\n${frontmatterString}---\n\n`;
        mdContent += Object.entries(allSections)
            .map(([key, content]) => `## ${key}\n${content || ''}`)
            .join('\n\n');
        if (!mdContent.endsWith('\n')) mdContent += '\n';

        if (existingFile && existingFile instanceof TFile) {
            await this.app.vault.modify(existingFile, mdContent);
        } else {
            await this.app.vault.create(finalFilePath, mdContent);
            new Notice('Note created with standard sections for easy editing.');
        }

        culture.filePath = finalFilePath;

        // Sync relationships (unless this save was triggered by a sync)
        if (!(culture as WithSyncFlags<Culture>)._skipSync) {
            try {
                const { EntitySyncService } = await import('./services/EntitySyncService');
                const syncService = new EntitySyncService(this);
                await syncService.syncEntity('culture', culture, oldCulture);
            } catch {
            	// intentional
                
            }
        }

        this.app.metadataCache.trigger("dataview:refresh-views");
    }

    async listCultures(): Promise<Culture[]> {
        await this.ensureCultureFolder();
        const folderPath = this.getEntityFolder('culture');
        const allFiles = this.app.vault.getMarkdownFiles();
        const files = allFiles.filter(f => f.path.startsWith(folderPath + '/') && f.extension === 'md');
        const cultures: Culture[] = [];
        for (const file of files) {
            const data = await this.parseFile<Culture>(file, { name: '' }, 'culture');
            if (data) cultures.push(data);
        }
        return cultures.sort((a, b) => a.name.localeCompare(b.name));
    }

    async deleteCulture(filePath: string): Promise<void> {
        const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
        if (file instanceof TFile) {
            await this.cleanupEntityMapMembership(file, 'culture');
            await this.app.fileManager.trashFile(file);
            new Notice(`Culture file "${file.basename}" moved to trash.`);
            this.app.metadataCache.trigger('dataview:refresh-views');
        } else {
            new Notice(`Error: Could not find culture file to delete at ${filePath}`);
        }
    }

    /**
     * Economy Data Management
     */

    async saveEconomy(economy: Economy): Promise<void> {
        await this.ensureEconomyFolder();
        const folderPath = this.getEntityFolder('economy');

        const fileName = `${economy.name.replace(/[\\/:"*?<>|]+/g, '')}.md`;
        const filePath = normalizePath(`${folderPath}/${fileName}`);

        const econRecord = economy as unknown as Record<string, unknown>;
        const currentFilePath = econRecord.filePath as string | undefined;
        const description = econRecord.description as string | undefined;
        const industries = econRecord.industries as string | undefined;
        const taxation = econRecord.taxation as string | undefined;
        const rest: Record<string, unknown> = { ...econRecord };
        delete rest.filePath;
        delete rest.description;
        delete rest.industries;
        delete rest.taxation;
        if (rest.sections) delete rest.sections;

        let finalFilePath = filePath;
        if (currentFilePath && currentFilePath !== filePath) {
            finalFilePath = await this.safeRenameFile(currentFilePath, filePath, 'File');
        }

        const existingFile = this.app.vault.getAbstractFileByPath(finalFilePath);
        let existingSections: Record<string, string> = {};
        let originalFrontmatter: Record<string, unknown> | undefined;
        let oldEconomy: Economy | undefined;
        if (existingFile && existingFile instanceof TFile) {
            try {
                const existingContent = await this.app.vault.cachedRead(existingFile);
                existingSections = parseSectionsFromMarkdown(existingContent);

                const { parseFrontmatterFromContent } = await import('./yaml/EntitySections');
                const directFrontmatter = parseFrontmatterFromContent(existingContent);
                const fileCache = this.app.metadataCache.getFileCache(existingFile);
                const cachedFrontmatter = fileCache?.frontmatter;

                if (directFrontmatter || cachedFrontmatter) {
                    originalFrontmatter = { ...(cachedFrontmatter || {}), ...(directFrontmatter || {}) };
                }

                // Load old economy for sync comparison (only if not skipping sync)
                if (!(economy as WithSyncFlags<Economy>)._skipSync) {
                    const parsed = await this.parseFile<Economy>(existingFile, { name: '' }, 'economy');
                    if (parsed) {
                        oldEconomy = this.normalizeEntityCustomFields('economy', parsed);
                    }
                }
            } catch {
            	// intentional
                
            }
        }

        const finalFrontmatter = await this.buildFrontmatterForEconomy(rest, originalFrontmatter);

        if (originalFrontmatter) {
            const validation = validateFrontmatterPreservation(finalFrontmatter, originalFrontmatter);
            if (validation.lostFields.length > 0) {
            	// intentional
                
            }
        }

        // Body sections that move to or from frontmatter (see utils/SectionFieldPlacement.ts)
        const sectionPlan = planSectionFieldPlacement({
            entityType: 'economy',
            settings: this.settings.sectionFieldsInFrontmatter,
            released: this.settings.sectionFieldsReleasedToBody,
            entity: economy as unknown as Record<string, unknown>,
            originalFrontmatter,
            existingSections,
        });
        applySectionFieldPlanToFrontmatter(sectionPlan, finalFrontmatter);
        const frontmatterString = Object.keys(finalFrontmatter).length > 0
            ? stringifyYamlWithLogging(finalFrontmatter, originalFrontmatter, `Economy: ${economy.name}`)
            : '';

        const providedSections = {
            Description: description !== undefined ? description : '',
            Industries: industries !== undefined ? industries : '',
            Taxation: taxation !== undefined ? taxation : ''
        };
        const templateSections = getTemplateSections('economy', providedSections);

        let allSections: Record<string, string>;
        if (existingFile && existingFile instanceof TFile) {
            allSections = { ...existingSections, ...templateSections };
            Object.entries(providedSections).forEach(([key, value]) => {
                allSections[key] = value;
            });
        } else {
            allSections = templateSections;
        }

        applySectionFieldPlanToSections(sectionPlan, allSections);
        let mdContent = `---\n${frontmatterString}---\n\n`;
        mdContent += Object.entries(allSections)
            .map(([key, content]) => `## ${key}\n${content || ''}`)
            .join('\n\n');
        if (!mdContent.endsWith('\n')) mdContent += '\n';

        if (existingFile && existingFile instanceof TFile) {
            await this.app.vault.modify(existingFile, mdContent);
        } else {
            await this.app.vault.create(finalFilePath, mdContent);
            new Notice('Note created with standard sections for easy editing.');
        }

        economy.filePath = finalFilePath;

        // Sync relationships (unless this save was triggered by a sync)
        if (!(economy as WithSyncFlags<Economy>)._skipSync) {
            const { EntitySyncService } = await import('./services/EntitySyncService');
            const syncService = new EntitySyncService(this);
            await syncService.syncEntity('economy', economy, oldEconomy);
        }

        this.app.metadataCache.trigger("dataview:refresh-views");
    }

    async listEconomies(): Promise<Economy[]> {
        await this.ensureEconomyFolder();
        const folderPath = this.getEntityFolder('economy');
        const allFiles = this.app.vault.getMarkdownFiles();
        const files = allFiles.filter(f => f.path.startsWith(folderPath + '/') && f.extension === 'md');
        const economies: Economy[] = [];
        for (const file of files) {
            const data = await this.parseFile<Economy>(file, { name: '' }, 'economy');
            if (data) economies.push(data);
        }
        return economies.sort((a, b) => a.name.localeCompare(b.name));
    }

    async deleteEconomy(filePath: string): Promise<void> {
        const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
        if (file instanceof TFile) {
            await this.cleanupEntityMapMembership(file, 'economy');
            await this.app.fileManager.trashFile(file);
            new Notice(`Economy file "${file.basename}" moved to trash.`);
            this.app.metadataCache.trigger('dataview:refresh-views');
        } else {
            new Notice(`Error: Could not find economy file to delete at ${filePath}`);
        }
    }

    /**
     * CompendiumEntry Data Management
     */

    async saveCompendiumEntry(entry: CompendiumEntry): Promise<void> {
        await this.ensureCompendiumFolder();
        const folderPath = this.getEntityFolder('compendiumEntry');

        const fileName = `${entry.name.replace(/[\\/:"*?<>|]+/g, '')}.md`;
        const filePath = normalizePath(`${folderPath}/${fileName}`);

        const entryRecord = entry as unknown as Record<string, unknown>;
        const currentFilePath = entryRecord.filePath as string | undefined;
        const description = entryRecord.description as string | undefined;
        const behavior = entryRecord.behavior as string | undefined;
        const properties = entryRecord.properties as string | undefined;
        const history = entryRecord.history as string | undefined;
        const dimorphism = entryRecord.dimorphism as string | undefined;
        const huntingNotes = entryRecord.huntingNotes as string | undefined;
        const rest: Record<string, unknown> = { ...entryRecord };
        delete rest.filePath;
        delete rest.description;
        delete rest.behavior;
        delete rest.properties;
        delete rest.history;
        delete rest.dimorphism;
        delete rest.huntingNotes;
        if (rest.sections) delete rest.sections;

        let finalFilePath = filePath;
        if (currentFilePath && currentFilePath !== filePath) {
            finalFilePath = await this.safeRenameFile(currentFilePath, filePath, 'File');
        }

        const existingFile = this.app.vault.getAbstractFileByPath(finalFilePath);
        let existingSections: Record<string, string> = {};
        let originalFrontmatter: Record<string, unknown> | undefined;
        let oldEntry: CompendiumEntry | undefined;
        if (existingFile && existingFile instanceof TFile) {
            try {
                const existingContent = await this.app.vault.cachedRead(existingFile);
                existingSections = parseSectionsFromMarkdown(existingContent);

                const { parseFrontmatterFromContent } = await import('./yaml/EntitySections');
                const directFrontmatter = parseFrontmatterFromContent(existingContent);
                const fileCache = this.app.metadataCache.getFileCache(existingFile);
                const cachedFrontmatter = fileCache?.frontmatter;

                if (directFrontmatter || cachedFrontmatter) {
                    originalFrontmatter = { ...(cachedFrontmatter || {}), ...(directFrontmatter || {}) };
                }

                if (!(entry as WithSyncFlags<CompendiumEntry>)._skipSync) {
                    const parsed = await this.parseFile<CompendiumEntry>(existingFile, { name: '' }, 'compendiumEntry');
                    if (parsed) oldEntry = parsed;
                }
            } catch {
            	// intentional
                
            }
        }

        const finalFrontmatter = await this.buildFrontmatterForCompendiumEntry(rest, originalFrontmatter);

        // Body sections that move to or from frontmatter (see utils/SectionFieldPlacement.ts)
        const sectionPlan = planSectionFieldPlacement({
            entityType: 'compendiumEntry',
            settings: this.settings.sectionFieldsInFrontmatter,
            released: this.settings.sectionFieldsReleasedToBody,
            entity: entry as unknown as Record<string, unknown>,
            originalFrontmatter,
            existingSections,
        });
        applySectionFieldPlanToFrontmatter(sectionPlan, finalFrontmatter);
        const frontmatterString = Object.keys(finalFrontmatter).length > 0
            ? stringifyYamlWithLogging(finalFrontmatter, originalFrontmatter, `CompendiumEntry: ${entry.name}`)
            : '';

        const providedSections = {
            Description: description !== undefined ? description : '',
            'Behavior & Ecology': behavior !== undefined ? behavior : '',
            Properties: properties !== undefined ? properties : '',
            'History & Lore': history !== undefined ? history : '',
            Dimorphism: dimorphism !== undefined ? dimorphism : '',
            'Hunting Notes': huntingNotes !== undefined ? huntingNotes : ''
        };
        const templateSections = getTemplateSections('compendiumEntry', providedSections);

        let allSections: Record<string, string>;
        if (existingFile && existingFile instanceof TFile) {
            allSections = { ...existingSections, ...templateSections };
            Object.entries(providedSections).forEach(([key, value]) => {
                allSections[key] = value;
            });
        } else {
            allSections = templateSections;
        }

        applySectionFieldPlanToSections(sectionPlan, allSections);
        let mdContent = `---\n${frontmatterString}---\n\n`;
        mdContent += Object.entries(allSections)
            .map(([key, content]) => `## ${key}\n${content || ''}`)
            .join('\n\n');
        if (!mdContent.endsWith('\n')) mdContent += '\n';

        if (existingFile && existingFile instanceof TFile) {
            await this.app.vault.modify(existingFile, mdContent);
        } else {
            await this.app.vault.create(finalFilePath, mdContent);
            new Notice('Note created with standard sections for easy editing.');
        }

        entry.filePath = finalFilePath;

        if (!(entry as WithSyncFlags<CompendiumEntry>)._skipSync) {
            const { EntitySyncService } = await import('./services/EntitySyncService');
            const syncService = new EntitySyncService(this);
            await syncService.syncEntity('compendiumentry', entry, oldEntry);
        }

        this.app.metadataCache.trigger('dataview:refresh-views');
    }

    async listCompendiumEntries(): Promise<CompendiumEntry[]> {
        await this.ensureCompendiumFolder();
        const folderPath = this.getEntityFolder('compendiumEntry');
        const allFiles = this.app.vault.getMarkdownFiles();
        const files = allFiles.filter(f => f.path.startsWith(folderPath + '/') && f.extension === 'md');
        const entries: CompendiumEntry[] = [];
        for (const file of files) {
            const data = await this.parseFile<CompendiumEntry>(file, { name: '' }, 'compendiumEntry');
            if (data) entries.push(data);
        }
        return entries.sort((a, b) => a.name.localeCompare(b.name));
    }

    async deleteCompendiumEntry(filePath: string): Promise<void> {
        const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
        if (file instanceof TFile) {
            await this.cleanupEntityMapMembership(file, 'compendiumentry');
            await this.app.fileManager.trashFile(file);
            new Notice(`Compendium entry "${file.basename}" moved to trash.`);
            this.app.metadataCache.trigger('dataview:refresh-views');
        } else {
            new Notice(`Error: Could not find compendium entry file to delete at ${filePath}`);
        }
    }

    /**
     * MagicSystem Data Management
     */

    async saveMagicSystem(magicSystem: MagicSystem): Promise<void> {
        await this.ensureMagicSystemFolder();
        const folderPath = this.getEntityFolder('magicSystem');

        const fileName = `${magicSystem.name.replace(/[\\/:"*?<>|]+/g, '')}.md`;
        const filePath = normalizePath(`${folderPath}/${fileName}`);

        const msRecord = magicSystem as unknown as Record<string, unknown>;
        const currentFilePath = msRecord.filePath as string | undefined;
        const description = msRecord.description as string | undefined;
        const rules = msRecord.rules as string | undefined;
        const source = msRecord.source as string | undefined;
        const costs = msRecord.costs as string | undefined;
        const limitations = msRecord.limitations as string | undefined;
        const training = msRecord.training as string | undefined;
        const history = msRecord.history as string | undefined;
        const rest: Record<string, unknown> = { ...msRecord };
        delete rest.filePath;
        delete rest.description;
        delete rest.rules;
        delete rest.source;
        delete rest.costs;
        delete rest.limitations;
        delete rest.training;
        delete rest.history;
        if (rest.sections) delete rest.sections;

        let finalFilePath = filePath;
        if (currentFilePath && currentFilePath !== filePath) {
            finalFilePath = await this.safeRenameFile(currentFilePath, filePath, 'File');
        }

        const existingFile = this.app.vault.getAbstractFileByPath(finalFilePath);
        let existingSections: Record<string, string> = {};
        let originalFrontmatter: Record<string, unknown> | undefined;
        let oldMagicSystem: MagicSystem | undefined;
        if (existingFile && existingFile instanceof TFile) {
            try {
                const existingContent = await this.app.vault.cachedRead(existingFile);
                existingSections = parseSectionsFromMarkdown(existingContent);

                const { parseFrontmatterFromContent } = await import('./yaml/EntitySections');
                const directFrontmatter = parseFrontmatterFromContent(existingContent);
                const fileCache = this.app.metadataCache.getFileCache(existingFile);
                const cachedFrontmatter = fileCache?.frontmatter;

                if (directFrontmatter || cachedFrontmatter) {
                    originalFrontmatter = { ...(cachedFrontmatter || {}), ...(directFrontmatter || {}) };
                }

                // Load old magic system for sync comparison (only if not skipping sync)
                if (!(magicSystem as WithSyncFlags<MagicSystem>)._skipSync) {
                    const parsed = await this.parseFile<MagicSystem>(existingFile, { name: '' }, 'magicSystem');
                    if (parsed) {
                        oldMagicSystem = this.normalizeEntityCustomFields('magicSystem', parsed);
                    }
                }
            } catch {
            	// intentional
                
            }
        }

        const finalFrontmatter = await this.buildFrontmatterForMagicSystem(rest, originalFrontmatter);

        if (originalFrontmatter) {
            const validation = validateFrontmatterPreservation(finalFrontmatter, originalFrontmatter);
            if (validation.lostFields.length > 0) {
            	// intentional
                
            }
        }

        // Body sections that move to or from frontmatter (see utils/SectionFieldPlacement.ts)
        const sectionPlan = planSectionFieldPlacement({
            entityType: 'magicSystem',
            settings: this.settings.sectionFieldsInFrontmatter,
            released: this.settings.sectionFieldsReleasedToBody,
            entity: magicSystem as unknown as Record<string, unknown>,
            originalFrontmatter,
            existingSections,
        });
        applySectionFieldPlanToFrontmatter(sectionPlan, finalFrontmatter);
        const frontmatterString = Object.keys(finalFrontmatter).length > 0
            ? stringifyYamlWithLogging(finalFrontmatter, originalFrontmatter, `MagicSystem: ${magicSystem.name}`)
            : '';

        const providedSections: Record<string, string | undefined> = {
            Description: description,
            Rules: rules,
            Source: source,
            Costs: costs,
            Limitations: limitations,
            Training: training,
            History: history
        };
        const templateSections = getTemplateSections('magicSystem', providedSections);

        const allSections: Record<string, string> = (existingFile && existingFile instanceof TFile)
            ? { ...templateSections, ...existingSections }
            : { ...templateSections };
        for (const [key, value] of Object.entries(providedSections)) {
            if (value !== undefined) allSections[key] = value;
        }

        applySectionFieldPlanToSections(sectionPlan, allSections);
        let mdContent = `---\n${frontmatterString}---\n\n`;
        mdContent += Object.entries(allSections)
            .map(([key, content]) => `## ${key}\n${content || ''}`)
            .join('\n\n');
        if (!mdContent.endsWith('\n')) mdContent += '\n';

        if (existingFile && existingFile instanceof TFile) {
            await this.app.vault.modify(existingFile, mdContent);
        } else {
            await this.app.vault.create(finalFilePath, mdContent);
            new Notice('Note created with standard sections for easy editing.');
        }

        magicSystem.filePath = finalFilePath;
        this.app.metadataCache.trigger("dataview:refresh-views");

        if (!(magicSystem as WithSyncFlags<MagicSystem>)._skipSync) {
            try {
                const { EntitySyncService } = await import('./services/EntitySyncService');
                const syncService = new EntitySyncService(this);
                await syncService.syncEntity('magicsystem', magicSystem, oldMagicSystem);
            } catch {
            	// intentional
                
            }
        }
    }

    async listMagicSystems(): Promise<MagicSystem[]> {
        await this.ensureMagicSystemFolder();
        const folderPath = this.getEntityFolder('magicSystem');
        const allFiles = this.app.vault.getMarkdownFiles();
        const files = allFiles.filter(f => f.path.startsWith(folderPath + '/') && f.extension === 'md');
        const magicSystems: MagicSystem[] = [];
        for (const file of files) {
            const data = await this.parseFile<MagicSystem>(file, { name: '' }, 'magicSystem');
            if (data) magicSystems.push(data);
        }
        return magicSystems.sort((a, b) => a.name.localeCompare(b.name));
    }

    async deleteMagicSystem(filePath: string): Promise<void> {
        const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));
        if (file instanceof TFile) {
            await this.cleanupEntityMapMembership(file, 'magicsystem');
            await this.app.fileManager.trashFile(file);
            new Notice(`Magic System file "${file.basename}" moved to trash.`);
            this.app.metadataCache.trigger('dataview:refresh-views');
        } else {
            new Notice(`Error: Could not find magic system file to delete at ${filePath}`);
        }
    }

    // ============================================================
    // Timeline Fork Management
    // ============================================================

    /**
     * Eras, tracks, forks, conflicts and causality links each describe one
     * story, but they live in a single flat array in data.json shared by every
     * story in the vault. Entities are story-scoped through the folder
     * resolver, so without this the two halves of the timeline disagree about
     * which story you are looking at: switch stories and the previous story's
     * eras stay painted across the view.
     *
     * Reads filter to the active story. Writes merge back over the other
     * stories' entries, which is the part that matters: a caller hands back
     * the list it was given, which holds only its own story's entries, and a
     * plain assignment would delete every other story's.
     *
     * With no active story there is nothing to scope by, so reads return
     * everything and writes replace everything, exactly as before scoping.
     */
    private scopeTimelineList<T extends StoryScoped>(list: T[] | undefined): T[] {
        return scopeToStory(list, this.settings.activeStoryId);
    }

    /** Stamp an entry with the active story on the way in. */
    private stampTimelineEntry<T extends StoryScoped>(entry: T): T {
        return stampStory(entry, this.settings.activeStoryId);
    }

    /** Replace the active story's slice of a shared array, keeping the rest. */
    private mergeTimelineList<T extends StoryScoped>(list: T[] | undefined, next: T[]): T[] {
        return mergeStoryScoped(list, next, this.settings.activeStoryId);
    }

    /**
     * Adopt pre-scoping entries into the active story, once.
     *
     * @returns whether anything changed
     */
    private backfillTimelineStoryIds(): boolean {
        return backfillStoryIds([
            this.settings.timelineForks,
            this.settings.timelineEras,
            this.settings.timelineTracks,
            this.settings.timelineConflicts,
            this.settings.causalityLinks
        ], this.settings.activeStoryId);
    }

    /** Timeline surfaces that hold a renderer outside the workspace leaves: embedded blocks and the timeline modal. */
    private liveTimelineSurfaces = new Set<{ refreshTimeline(): void }>();

    /** Put a surface on the refresh list. The returned function takes it off again. */
    registerLiveTimeline(surface: { refreshTimeline(): void }): () => void {
        this.liveTimelineSurfaces.add(surface);
        return () => { this.liveTimelineSurfaces.delete(surface); };
    }

    /** Redraw every open timeline, after data moved under it. */
    refreshTimelineViews(): void {
        this.app.workspace.getLeavesOfType(VIEW_TYPE_TIMELINE).forEach(leaf => {
            if (leaf.view instanceof TimelineView) void leaf.view.refresh();
        });
        for (const surface of this.liveTimelineSurfaces) surface.refreshTimeline();
    }

    /** Timelines read event notes from the cache, so an edit redraws them once it settles. */
    private refreshEventTimelines = debounce(() => this.refreshTimelineViews(), 300, true);

    /** Whether a vault path is an event note in the active story's event folder. */
    private isEventNotePath(path: string): boolean {
        const folder = this.tryGetEntityFolder('event').path;
        return !!folder && path.startsWith(folder + '/') && path.endsWith('.md');
    }

    /**
     * Write branch membership onto the events themselves, once.
     *
     * A branch has always recorded which events are its own. Now the event
     * records it too, which is the half that travels: hand someone an event
     * note and it says which timeline it belongs to. Only the missing direction
     * is filled in, so an event that already names the branch is left alone.
     *
     * Saves skip sync deliberately. Both sides are already correct here, and
     * letting the reverse sync run would rewrite every branch note with the
     * data it just supplied.
     */
    async backfillEventBranches(): Promise<number> {
        const branches = this.getTimelineForks();
        if (!branches.length) return 0;

        const events = await this.listEvents();
        const byKey = new Map<string, Event>();
        for (const event of events) {
            if (event.id) byKey.set(event.id, event);
            if (event.name) byKey.set(event.name, event);
        }

        const touched = new Set<Event>();
        for (const branch of branches) {
            for (const key of branch.linkedEvents || []) {
                const event = byKey.get(key);
                if (!event) continue;
                const existing = event.branches || [];
                if (existing.includes(branch.name)) continue;
                event.branches = [...existing, branch.name];
                touched.add(event);
            }
        }

        for (const event of touched) {
            (event as WithSyncFlags<Event>)._skipSync = true;
            (event as WithSyncFlags<Event>)._skipConflictDetection = true;
            await this.saveEvent(event);
        }
        return touched.size;
    }

    /**
     * Open the migration chooser, or say why it will not open.
     *
     * The command palette and the Timeline settings tab both come through
     * here, so the preconditions are explained the same way wherever the user
     * happens to find it.
     */
    openTimelineEntityMigration(onDone?: () => void): void {
        if (this.timelineEntities.migrated) {
            new Notice('Timeline eras, tracks and branches are already stored as notes.');
            return;
        }
        if (!this.hasUnmigratedTimelineEntities()) {
            new Notice('There is no timeline data left in settings to move.');
            return;
        }
        if (!this.settings.stories.length) {
            new Notice('Create a story first: notes need a story folder to live in.');
            return;
        }
        void import('./modals/TimelineMigrationModal').then(({ TimelineMigrationModal }) => {
            const onDismiss = () => { void (async () => {
                this.settings.timelineMigrationDeferred = true;
                await this.saveSettings();
            })(); };
            new TimelineMigrationModal(this.app, this, (storyId) => { void (async () => {
                // Answering the prompt clears an earlier dismissal, so undoing
                // this migration later can set the flag again meaningfully.
                this.settings.timelineMigrationDeferred = false;
                const counts = await this.timelineEntities.migrateFromSettings(storyId);
                await this.backfillEventBranches();
                await this.migrateCausalityLinksToEvents();
                const total = counts.eras + counts.tracks + counts.branches;
                new Notice(counts.skipped
                    ? `Moved ${total} into notes. ${counts.skipped} could not be filed and stay in the backup.`
                    : `Moved ${total} eras, tracks and branches into notes.`, 8000);
                this.refreshTimelineViews();
                onDone?.();
            })(); }, onDismiss).open();
        });
    }

    /** Put the settings arrays back. The notes stay where they are. */
    async rollbackTimelineEntityMigration(onDone?: () => void): Promise<void> {
        if (!this.settings.timelineEntityBackup) {
            new Notice('No timeline migration backup found.');
            return;
        }
        await this.timelineEntities.rollbackMigration();
        // Undoing is an answer, so stop offering to migrate. The command is
        // still there for anyone who changes their mind.
        this.settings.timelineMigrationDeferred = true;
        await this.saveSettings();
        new Notice('Timeline eras, tracks and branches are read from settings again. The notes were left in place.', 8000);
        this.refreshTimelineViews();
        onDone?.();
    }

    /** How many rows are still waiting in settings, for the settings tab to report. */
    unmigratedTimelineCounts(): { eras: number; tracks: number; branches: number; total: number } {
        const eras = this.settings.timelineEras?.length || 0;
        const tracks = this.settings.timelineTracks?.length || 0;
        const branches = this.settings.timelineForks?.length || 0;
        return { eras, tracks, branches, total: eras + tracks + branches };
    }

    /** Whether any settings-era timeline data is still waiting to become notes. */
    hasUnmigratedTimelineEntities(): boolean {
        if (this.timelineEntities.migrated) return false;
        return Boolean(
            this.settings.timelineEras?.length ||
            this.settings.timelineTracks?.length ||
            this.settings.timelineForks?.length
        );
    }

    /**
     * Run the notes migration when the answer to "which story owns this?" is
     * not a question.
     *
     * One story means every row belongs to it. More than one, and filing
     * someone's eras into the wrong story would be worse than waiting: the
     * command asks instead. No stories at all means there is nowhere to file
     * anything, so the settings arrays stay exactly as they are.
     */
    async migrateTimelineEntitiesIfUnambiguous(): Promise<void> {
        if (!this.hasUnmigratedTimelineEntities()) return;
        // Someone who undid the migration, or closed the prompt, has answered.
        // Without this a one-story vault migrates again on the next load and
        // the undo never survives a restart.
        if (this.settings.timelineMigrationDeferred) return;
        const stories = this.settings.stories || [];
        if (!canMigrateWithoutAsking(stories.length)) {
            // More than one story means the migration needs an answer only the
            // user has. Ask for it, once, in front of them. Burying it in
            // settings would leave the data sitting there unnoticed forever.
            if (stories.length && !this.settings.timelineMigrationDeferred) {
                this.app.workspace.onLayoutReady(() => this.openTimelineEntityMigration());
            }
            return;
        }
        const counts = await this.timelineEntities.migrateFromSettings(stories[0].id);
        await this.backfillEventBranches();
        await this.migrateCausalityLinksToEvents();
        const total = counts.eras + counts.tracks + counts.branches;
        if (total > 0) {
            new Notice(`Storyteller Suite: moved ${total} timeline eras, tracks and branches into notes.`, 8000);
        }
    }

    /**
     * Replace the active story's eras. Other stories' eras are preserved.
     */
    async setTimelineEras(eras: TimelineEra[]): Promise<void> {
        if (this.timelineEntities.migrated) {
            await this.timelineEntities.replaceAll('era', eras);
            return;
        }
        this.settings.timelineEras = this.mergeTimelineList(this.settings.timelineEras, eras);
        await this.saveSettings();
    }

    /**
     * Replace the active story's tracks. Other stories' tracks are preserved.
     */
    async setTimelineTracks(tracks: TimelineTrack[]): Promise<void> {
        if (this.timelineEntities.migrated) {
            await this.timelineEntities.replaceAll('track', tracks);
            return;
        }
        this.settings.timelineTracks = this.mergeTimelineList(this.settings.timelineTracks, tracks);
        await this.saveSettings();
    }

    /** Conflicts detected against the active story. */
    getTimelineConflicts(): TimelineConflict[] {
        return this.scopeTimelineList(this.settings.timelineConflicts);
    }

    /**
     * Replace the active story's conflicts. Detection runs over the active
     * story's events only, so the result describes this story alone and must
     * not be allowed to clear another story's recorded conflicts.
     */
    async setTimelineConflicts(conflicts: TimelineConflict[]): Promise<void> {
        this.settings.timelineConflicts = this.mergeTimelineList(this.settings.timelineConflicts, conflicts);
        await this.saveSettings();
    }

    /**
     * Create a new timeline fork (alternate timeline)
     * @param name - Name of the fork
     * @param divergenceEvent - Event where timeline diverges
     * @param divergenceDate - Date of divergence
     * @param description - Description of how this timeline differs
     * @returns The created TimelineFork object
     */
    async createTimelineFork(
        name: string,
        divergenceEvent: string,
        divergenceDate: string,
        description: string
    ): Promise<TimelineFork> {
        const fork: TimelineFork = {
            id: Date.now().toString(),
            name,
            parentTimelineId: undefined, // Main timeline
            divergenceEvent,
            divergenceDate,
            description,
            status: 'exploring',
            linkedEvents: [],
            alteredCharacters: [],
            alteredLocations: [],
            color: this.generateRandomColor(),
            created: new Date().toISOString(),
            notes: ''
        };

        if (this.timelineEntities.migrated) {
            await this.timelineEntities.save('branch', fork);
        } else {
            this.settings.timelineForks = this.settings.timelineForks || [];
            this.settings.timelineForks.push(this.stampTimelineEntry(fork));
            await this.saveSettings();
        }

        // Any open timeline has to be told, or the branch picker will not
        // list the branch that was just made and forks look like they do
        // nothing at all.
        this.refreshTimelineViews();
        new Notice(`Timeline fork "${name}" created`);
        return fork;
    }

    /**
     * Get all timeline forks
     * @returns Array of all timeline forks
     */
    getTimelineForks(): TimelineFork[] {
        return this.timelineEntities.migrated
            ? this.timelineEntities.getBranches()
            : this.scopeTimelineList(this.settings.timelineForks);
    }

    /**
     * Get a specific timeline fork by ID
     * @param forkId - ID of the fork to retrieve
     * @returns The timeline fork or undefined if not found
     */
    getTimelineFork(forkId: string): TimelineFork | undefined {
        return this.getTimelineForks().find(f => f.id === forkId);
    }

    /**
     * Update an existing timeline fork
     * @param fork - Updated fork object
     */
    async updateTimelineFork(fork: TimelineFork, options: { quiet?: boolean } = {}): Promise<void> {
        if (this.timelineEntities.migrated) {
            await this.timelineEntities.save('branch', fork);
            this.refreshTimelineViews();
            if (!options.quiet) new Notice(`Timeline fork "${fork.name}" updated`);
            return;
        }
        const index = this.settings.timelineForks?.findIndex(f => f.id === fork.id);
        if (index !== undefined && index >= 0) {
            this.settings.timelineForks![index] = this.stampTimelineEntry(fork);
            await this.saveSettings();
            this.refreshTimelineViews();
            if (!options.quiet) new Notice(`Timeline fork "${fork.name}" updated`);
        } else {
            new Notice(`Error: Timeline fork not found`);
        }
    }

    /**
     * Delete a timeline fork
     * @param forkId - ID of the fork to delete
     */
    async deleteTimelineFork(forkId: string): Promise<void> {
        const fork = this.getTimelineFork(forkId);
        if (!fork) { new Notice(`Error: Timeline fork not found`); return; }
        if (this.timelineEntities.migrated) {
            await this.timelineEntities.delete('branch', forkId);
        } else {
            this.settings.timelineForks = this.settings.timelineForks?.filter(f => f.id !== forkId);
            await this.saveSettings();
        }
        this.refreshTimelineViews();
        new Notice(`Timeline fork "${fork.name}" deleted`);
    }

    /**
     * Add an event to a timeline fork
     * @param forkId - ID of the fork
     * @param eventId - ID or name of the event to add
     */
    async addEventToFork(forkId: string, eventId: string, options: { quiet?: boolean } = {}): Promise<void> {
        const fork = this.getTimelineFork(forkId);
        if (!fork) {
            if (!options.quiet) new Notice(`Error: Timeline fork not found`);
            return;
        }

        if (!fork.linkedEvents) {
            fork.linkedEvents = [];
        }

        if (!fork.linkedEvents.includes(eventId)) {
            fork.linkedEvents.push(eventId);
            await this.updateTimelineFork(fork, options);
            await this.setEventBranchMembership(eventId, fork.name, true);
        }
    }

    /**
     * Remove an event from a timeline fork
     * @param forkId - ID of the fork
     * @param eventId - ID or name of the event to remove
     */
    async removeEventFromFork(forkId: string, eventId: string): Promise<void> {
        const fork = this.getTimelineFork(forkId);
        if (!fork) {
            new Notice(`Error: Timeline fork not found`);
            return;
        }

        if (fork.linkedEvents) {
            fork.linkedEvents = fork.linkedEvents.filter(id => id !== eventId);
            await this.updateTimelineFork(fork);
            await this.setEventBranchMembership(eventId, fork.name, false);
        }
    }

    /**
     * Keep the event's own record of its branches in step with the branch's.
     *
     * The pair is bidirectional, but this path writes the branch directly, so
     * without this the event note would quietly disagree with the branch note.
     * Sync is skipped because both sides are being set here on purpose.
     */
    private async setEventBranchMembership(eventKey: string, branchName: string, member: boolean): Promise<void> {
        const events = await this.listEvents();
        const event = events.find(candidate => candidate.id === eventKey || candidate.name === eventKey);
        if (!event) return;

        const current = event.branches || [];
        const next = member
            ? (current.includes(branchName) ? current : [...current, branchName])
            : current.filter(name => name !== branchName);
        if (next.length === current.length && next.every((name, index) => name === current[index])) return;

        event.branches = next;
        (event as WithSyncFlags<Event>)._skipSync = true;
        await this.saveEvent(event);
    }

    /**
     * Get all forks that contain a specific event
     * @param eventId - ID or name of the event
     * @returns Array of forks containing the event
     */
    getForksForEvent(eventId: string): TimelineFork[] {
        const forks = this.getTimelineForks();
        return forks.filter(fork => fork.linkedEvents?.includes(eventId));
    }

    /**
     * Generate a random color for timeline fork visualization
     * @returns Hex color string
     */
    generateRandomColor(): string {
        const colors = [
            '#FF6B6B', // Red
            '#4ECDC4', // Teal
            '#45B7D1', // Blue
            '#FFA07A', // Light Salmon
            '#98D8C8', // Mint
            '#F7DC6F', // Yellow
            '#BB8FCE', // Purple
            '#85C1E2', // Sky Blue
            '#F8B195', // Peach
            '#95E1D3'  // Aqua
        ];
        return colors[Math.floor(Math.random() * colors.length)];
    }

    // ============================================================
    // Timeline Era Management
    // ============================================================

    /**
     * Create a new timeline era
     * @param era - Era object to create
     */
    async createTimelineEra(era: TimelineEra): Promise<void> {
        if (this.timelineEntities.migrated) {
            await this.timelineEntities.save('era', era);
        } else {
            this.settings.timelineEras = this.settings.timelineEras || [];
            this.settings.timelineEras.push(this.stampTimelineEntry(era));
            await this.saveSettings();
        }
        new Notice(`Era "${era.name}" created`);
    }

    /**
     * Get all timeline eras
     * @returns Array of all eras
     */
    getTimelineEras(): TimelineEra[] {
        return this.timelineEntities.migrated
            ? this.timelineEntities.getEras()
            : this.scopeTimelineList(this.settings.timelineEras);
    }

    /**
     * Get a specific era by ID
     * @param eraId - ID of the era to retrieve
     * @returns The era or undefined if not found
     */
    getTimelineEra(eraId: string): TimelineEra | undefined {
        return this.getTimelineEras().find(e => e.id === eraId);
    }

    /**
     * Update an existing era
     * @param era - Updated era object
     */
    async updateTimelineEra(era: TimelineEra): Promise<void> {
        if (this.timelineEntities.migrated) {
            await this.timelineEntities.save('era', era);
            new Notice(`Era "${era.name}" updated`);
            return;
        }
        const index = this.settings.timelineEras?.findIndex(e => e.id === era.id);
        if (index !== undefined && index >= 0) {
            this.settings.timelineEras![index] = this.stampTimelineEntry(era);
            await this.saveSettings();
            new Notice(`Era "${era.name}" updated`);
        } else {
            new Notice(`Error: Era not found`);
        }
    }

    /**
     * Delete an era
     * @param eraId - ID of the era to delete
     */
    async deleteTimelineEra(eraId: string): Promise<void> {
        const era = this.getTimelineEra(eraId);
        if (!era) { new Notice(`Error: Era not found`); return; }
        if (this.timelineEntities.migrated) {
            await this.timelineEntities.delete('era', eraId);
        } else {
            this.settings.timelineEras = this.settings.timelineEras?.filter(e => e.id !== eraId);
            await this.saveSettings();
        }
        new Notice(`Era "${era.name}" deleted`);
    }

    // ============================================================
    // Timeline Track Management
    // ============================================================

    /**
     * Create a new timeline track
     * @param track - Track object to create
     */
    async createTimelineTrack(track: TimelineTrack): Promise<void> {
        if (this.timelineEntities.migrated) {
            await this.timelineEntities.save('track', track);
        } else {
            this.settings.timelineTracks = this.settings.timelineTracks || [];
            this.settings.timelineTracks.push(this.stampTimelineEntry(track));
            await this.saveSettings();
        }
        new Notice(`Track "${track.name}" created`);
    }

    /**
     * Get all timeline tracks
     * @returns Array of all tracks
     */
    getTimelineTracks(): TimelineTrack[] {
        return this.timelineEntities.migrated
            ? this.timelineEntities.getTracks()
            : this.scopeTimelineList(this.settings.timelineTracks);
    }

    /**
     * Get a specific track by ID
     * @param trackId - ID of the track to retrieve
     * @returns The track or undefined if not found
     */
    getTimelineTrack(trackId: string): TimelineTrack | undefined {
        return this.getTimelineTracks().find(t => t.id === trackId);
    }

    /**
     * Update an existing track
     * @param track - Updated track object
     */
    async updateTimelineTrack(track: TimelineTrack): Promise<void> {
        if (this.timelineEntities.migrated) {
            await this.timelineEntities.save('track', track);
            new Notice(`Track "${track.name}" updated`);
            return;
        }
        const index = this.settings.timelineTracks?.findIndex(t => t.id === track.id);
        if (index !== undefined && index >= 0) {
            this.settings.timelineTracks![index] = this.stampTimelineEntry(track);
            await this.saveSettings();
            new Notice(`Track "${track.name}" updated`);
        } else {
            new Notice(`Error: Track not found`);
        }
    }

    /**
     * Delete a track
     * @param trackId - ID of the track to delete
     */
    async deleteTimelineTrack(trackId: string): Promise<void> {
        const track = this.getTimelineTrack(trackId);
        if (!track) { new Notice(`Error: Track not found`); return; }
        if (this.timelineEntities.migrated) {
            await this.timelineEntities.delete('track', trackId);
        } else {
            this.settings.timelineTracks = this.settings.timelineTracks?.filter(t => t.id !== trackId);
            await this.saveSettings();
        }
        new Notice(`Track "${track.name}" deleted`);
    }

    // ============================================================
    // Causality Link Management
    // ============================================================

    /**
     * Cause and effect between two events.
     *
     * These used to be rows in a third list naming both events, invisible from
     * either event's note. They live on the events now, as `causes` on the
     * cause and `causedBy` on the effect, kept in step by EntitySyncService.
     *
     * The CausalityLink shape survives as the currency the UI speaks; it is
     * derived from the events rather than stored. Its id is the pair of event
     * names, so the same link always has the same id no matter which end it
     * was read from.
     */
    private causalityLinkId(causeEvent: string, effectEvent: string): string {
        return `${causeEvent}=>${effectEvent}`;
    }

    private causalityLinksFromEvent(event: Event): CausalityLink[] {
        const key = event.name;
        const out: CausalityLink[] = [];
        for (const ref of parseCausalityRefs(event.causes)) {
            out.push({
                id: this.causalityLinkId(key, ref.target),
                causeEvent: key,
                effectEvent: ref.target,
                linkType: ref.linkType,
                ...(ref.strength ? { strength: ref.strength } : {}),
                ...(ref.description ? { description: ref.description } : {})
            });
        }
        return out;
    }

    /**
     * Record that one event caused another.
     *
     * Only the cause is written. The reverse side is the sync service's job,
     * and writing both here would fight it.
     */
    async createCausalityLink(
        causeEvent: string,
        effectEvent: string,
        linkType: 'direct' | 'indirect' | 'conditional' | 'catalyst',
        description: string,
        strength?: 'weak' | 'moderate' | 'strong' | 'absolute'
    ): Promise<CausalityLink | null> {
        const events = await this.listEvents();
        const cause = events.find(event => event.id === causeEvent || event.name === causeEvent);
        const effect = events.find(event => event.id === effectEvent || event.name === effectEvent);
        if (!cause || !effect) {
            new Notice('Error: both events must exist before they can be linked');
            return null;
        }

        const ref = serializeCausalityRef({
            target: effect.name,
            linkType,
            ...(strength ? { strength } : { strength: 'strong' as const }),
            ...(description ? { description } : {})
        });
        const existing = cause.causes || [];
        cause.causes = [...existing.filter(entry => causalityRefTarget(entry) !== effect.name), ref];
        await this.saveEvent(cause);

        new Notice(`Causality link created: ${cause.name} to ${effect.name}`);
        return {
            id: this.causalityLinkId(cause.name, effect.name),
            causeEvent: cause.name,
            effectEvent: effect.name,
            linkType,
            strength: strength || 'strong',
            description
        };
    }

    /** Every causal link in the active story, read off the events. */
    async getCausalityLinks(): Promise<CausalityLink[]> {
        const events = await this.listEvents();
        return events.flatMap(event => this.causalityLinksFromEvent(event));
    }

    /** What caused this event, and what it caused in turn. */
    async getCausalityLinksForEvent(eventId: string): Promise<{ causes: CausalityLink[], effects: CausalityLink[] }> {
        const links = await this.getCausalityLinks();
        const events = await this.listEvents();
        const event = events.find(candidate => candidate.id === eventId || candidate.name === eventId);
        const key = event?.name || eventId;
        return {
            causes: links.filter(link => link.effectEvent === key),
            effects: links.filter(link => link.causeEvent === key)
        };
    }

    /** Rewrite a link in place, keyed on the pair of events it joins. */
    async updateCausalityLink(link: CausalityLink): Promise<void> {
        const events = await this.listEvents();
        const cause = events.find(event => event.name === link.causeEvent || event.id === link.causeEvent);
        if (!cause) {
            new Notice('Error: causality link not found');
            return;
        }
        const ref = serializeCausalityRef({
            target: link.effectEvent,
            linkType: link.linkType,
            ...(link.strength ? { strength: link.strength } : {}),
            ...(link.description ? { description: link.description } : {})
        });
        cause.causes = [
            ...(cause.causes || []).filter(entry => causalityRefTarget(entry) !== link.effectEvent),
            ref
        ];
        await this.saveEvent(cause);
        new Notice('Causality link updated');
    }

    /** Drop a link from the cause; sync removes it from the effect. */
    async deleteCausalityLink(linkId: string): Promise<void> {
        const links = await this.getCausalityLinks();
        const link = links.find(candidate => candidate.id === linkId);
        if (!link) {
            new Notice('Error: causality link not found');
            return;
        }
        const events = await this.listEvents();
        const cause = events.find(event => event.name === link.causeEvent);
        if (!cause) {
            new Notice('Error: causality link not found');
            return;
        }
        cause.causes = (cause.causes || []).filter(entry => causalityRefTarget(entry) !== link.effectEvent);
        await this.saveEvent(cause);
        new Notice('Causality link deleted');
    }

    /**
     * Move the old causality rows onto the events, once.
     *
     * Rows naming an event that no longer exists are left in settings rather
     * than dropped, so nothing disappears without the user seeing it.
     *
     * @returns how many rows became links
     */
    async migrateCausalityLinksToEvents(): Promise<number> {
        const links = this.settings.causalityLinks || [];
        if (!links.length) return 0;

        const events = await this.listEvents();
        const find = (key: string) => events.find(event => event.id === key || event.name === key);

        const touched = new Set<Event>();
        const unmigrated: CausalityLink[] = [];
        for (const link of links) {
            const cause = find(link.causeEvent);
            const effect = find(link.effectEvent);
            if (!cause || !effect) { unmigrated.push(link); continue; }
            const ref = serializeCausalityRef({
                target: effect.name,
                linkType: link.linkType,
                ...(link.strength ? { strength: link.strength } : {}),
                ...(link.description ? { description: link.description } : {})
            });
            const existing = cause.causes || [];
            if (existing.some(entry => causalityRefTarget(entry) === effect.name)) continue;
            cause.causes = [...existing, ref];
            touched.add(cause);
        }

        for (const event of touched) {
            // Sync runs here on purpose: it writes the causedBy side onto the
            // other event, which is the half the old rows never had. A migration
            // is not the user saving an event, so no conflict check per event.
            (event as WithSyncFlags<Event>)._skipConflictDetection = true;
            await this.saveEvent(event);
        }

        this.settings.causalityLinks = unmigrated;
        await this.saveSettings();
        return touched.size;
    }


	/**
	 * Story Board Management
	 * Methods for creating and managing visual story boards on canvas
	 */

	/**
	 * Create a visual story board on an Obsidian Canvas
	 * Organizes scenes visually by chapter, status, or timeline
	 */
	async createStoryBoard(): Promise<void> {
		try {
			// Get all scenes
			const scenes = await this.listScenes();

			if (scenes.length === 0) {
				new Notice('No scenes found. Create some scenes first!');
				return;
			}

			// Get all chapters
			const chapters = await this.listChapters();

			// Import the generator
			const { StoryBoardGenerator } = await import('./utils/StoryBoardGenerator');

			// Get settings or use defaults
			const layout = this.settings.storyBoardLayout || 'chapters';
			const cardWidth = this.settings.storyBoardCardWidth || 400;
			const cardHeight = this.settings.storyBoardCardHeight || 300;
			const colorBy = this.settings.storyBoardColorBy || 'status';
			const showEdges = this.settings.storyBoardShowEdges !== undefined ? this.settings.storyBoardShowEdges : false;

			// Generate canvas data
			const generator = new StoryBoardGenerator({ cardWidth, cardHeight });
			const canvasData = generator.generateCanvas(scenes, chapters, {
				layout: layout,
				colorBy: colorBy,
				showChapterHeaders: true,
				showEdges: showEdges
			});

			// Determine canvas file path
			const canvasPath = this.getStoryBoardPath();

			// Check if canvas already exists
			const existingFile = this.app.vault.getAbstractFileByPath(canvasPath);
			if (existingFile instanceof TFile) {
				// Ask user if they want to overwrite
				const userConfirmed = await confirmWithModal(this.app, {
					title: 'Overwrite Story Board?',
					body: 'A story board already exists. Do you want to overwrite it?',
				});

				if (userConfirmed) {
					// Overwrite existing canvas
					const canvasContent = JSON.stringify(canvasData, null, 2);
					await this.app.vault.modify(existingFile, canvasContent);
					new Notice('Story board updated!');
				} else {
					// User cancelled
					return;
				}
			} else {
				// Create new canvas file
				const canvasContent = JSON.stringify(canvasData, null, 2);
				await this.app.vault.create(canvasPath, canvasContent);
				new Notice('Story board created!');
			}

			// Open the canvas file
			const canvasFile = this.app.vault.getAbstractFileByPath(canvasPath);
			if (canvasFile instanceof TFile) {
				const leaf = this.app.workspace.getLeaf(false);
				await leaf.openFile(canvasFile);
			}

		} catch (error) {
			if (error instanceof Error && error.message === 'User cancelled') {
				// User chose not to overwrite, silently return
				return;
			}
			
			new Notice('Error creating story board. See console for details.');
		}
	}

	/**
	 * Update existing story board with current scenes
	 * Preserves manual user edits while adding/removing/updating scenes
	 */
	async updateStoryBoard(): Promise<void> {
		try {
			// Check if story board exists
			const canvasPath = this.getStoryBoardPath();
			const existingFile = this.app.vault.getAbstractFileByPath(canvasPath);

			if (!(existingFile instanceof TFile)) {
				new Notice('No story board found. Create one first using "create story board".');
				return;
			}

			// Get all scenes
			const scenes = await this.listScenes();

			if (scenes.length === 0) {
				new Notice('No scenes found. Create some scenes first!');
				return;
			}
			// Get all chapters
			const chapters = await this.listChapters();

			// Read existing canvas
			const existingContent = await this.app.vault.read(existingFile);
			let existingCanvas: StoryBoardCanvasData;
			try {
				existingCanvas = JSON.parse(existingContent) as StoryBoardCanvasData;
			} catch {
				new Notice('Error reading existing story board. It may be corrupted.');
				
				return;
			}

			// Import the generator
			const { StoryBoardGenerator } = await import('./utils/StoryBoardGenerator');

			// Get settings or use defaults
			const layout = this.settings.storyBoardLayout || 'chapters';
			const cardWidth = this.settings.storyBoardCardWidth || 400;
			const cardHeight = this.settings.storyBoardCardHeight || 300;
			const colorBy = this.settings.storyBoardColorBy || 'status';
			const showEdges = this.settings.storyBoardShowEdges !== undefined ? this.settings.storyBoardShowEdges : false;

			// Update canvas data (preserves manual edits)
			const generator = new StoryBoardGenerator({ cardWidth, cardHeight });
			const updatedCanvas = generator.updateCanvas(existingCanvas, scenes, chapters, {
				layout: layout,
				colorBy: colorBy,
				showChapterHeaders: true,
				showEdges: showEdges
			});

			// Save updated canvas
			const canvasContent = JSON.stringify(updatedCanvas, null, 2);
			await this.app.vault.modify(existingFile, canvasContent);
			new Notice('Story board updated! Manual edits preserved.');

			// Open the canvas file
			const leaf = this.app.workspace.getLeaf(false);
			await leaf.openFile(existingFile);

		} catch {
			
			new Notice('Error updating story board. See console for details.');
		}
	}

	/**
	 * Open the existing story board canvas
	 * Creates the story board if it doesn't exist
	 */
	async openStoryBoard(): Promise<void> {
		try {
			const canvasPath = this.getStoryBoardPath();
			const existingFile = this.app.vault.getAbstractFileByPath(canvasPath);

			if (!(existingFile instanceof TFile)) {
				// Story board doesn't exist - ask if user wants to create it
				const userConfirmed = await confirmWithModal(this.app, {
					title: 'Create Story Board?',
					body: 'No story board found. Would you like to create one?',
				});

				if (userConfirmed) {
					await this.createStoryBoard();
				}
				return;
			}

			// Open the canvas file
			const leaf = this.app.workspace.getLeaf(false);
			await leaf.openFile(existingFile);

		} catch {
			
			new Notice('Error opening story board. See console for details.');
		}
	}

	/**
	 * Get the file path for the story board canvas
	 */
	private getStoryBoardPath(): string {
		const activeStory = this.getActiveStory();
		const storyName = activeStory ? activeStory.name : 'Default';

		// Create a safe filename from story name
		const safeName = storyName.replace(/[\\/:*?"<>|]/g, '-');

		// Use story's base folder if in one-story mode, otherwise use Stories folder
		if (this.settings.enableOneStoryMode) {
			const baseFolder = this.sanitizeBaseFolderPath(this.settings.oneStoryBaseFolder);
			return normalizePath(`${baseFolder}/Story Board - ${safeName}.canvas`);
		} else {
			// Use Stories/StoryName folder structure
			const baseStoriesPath = 'StorytellerSuite/Stories';
			return normalizePath(`${baseStoriesPath}/${storyName}/Story Board - ${safeName}.canvas`);
		}
	}

	/**
	 * Gallery Data Management
	 * Methods for managing gallery images stored in plugin settings
	 * Gallery images are metadata-only - actual image files are stored in vault
	 */

	private isGalleryImageExtension(ext?: string): boolean {
		const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif']);
		return IMAGE_EXTS.has((ext || '').toLowerCase());
	}

	private normalizeGalleryFolderPath(path: string | undefined | null): string {
		return normalizePath((path || '').trim()).replace(/\/+$/, '');
	}

	private isGalleryManagedPath(filePath: string): boolean {
		const normalizedPath = normalizePath(filePath);
		return this.getGalleryManagedFolders().some(folder =>
			normalizedPath === folder || normalizedPath.startsWith(`${folder}/`)
		);
	}

	private isGalleryManagedImageFile(file: TFile): boolean {
		return this.isGalleryImageExtension(file.extension) && this.isGalleryManagedPath(file.path);
	}

	private getGalleryManagedFolders(): string[] {
		const folders = new Set<string>();
		const uploadFolder = this.normalizeGalleryFolderPath(this.settings.galleryUploadFolder || DEFAULT_SETTINGS.galleryUploadFolder);
		if (uploadFolder) folders.add(uploadFolder);
		const watchFolder = this.normalizeGalleryFolderPath(this.settings.galleryWatchFolder);
		if (watchFolder) folders.add(watchFolder);
		return Array.from(folders);
	}

	private async syncGalleryImageRecord(file: TFile): Promise<boolean> {
		if (!this.isGalleryManagedImageFile(file)) return false;
		if (!this.settings.galleryData) this.settings.galleryData = { images: [] };
		if (!this.settings.galleryData.images) this.settings.galleryData.images = [];

		const exists = this.settings.galleryData.images.some(img => img.filePath === file.path);
		if (exists) return false;

		this.settings.galleryData.images.unshift(this.withDefaultGalleryScope({
			id: `gallery-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
			filePath: file.path,
			title: file.basename,
			caption: '',
			description: '',
			tags: []
		}));
		await this.saveSettings();
		return true;
	}

	private getGalleryVisibleStoryIds(): string[] {
		const ids = new Set<string>();
		if (this.settings.activeStoryId) ids.add(this.settings.activeStoryId);
		for (const storyId of this.settings.gallerySharedStoryIds ?? []) {
			if (storyId) ids.add(storyId);
		}
		return Array.from(ids);
	}

	private withDefaultGalleryScope<T extends GalleryImage>(image: T): T {
		if ((this.settings.galleryScopeMode ?? 'vault') !== 'book') return image;
		if (!image.storyIds || image.storyIds.length === 0) {
			const storyIds = this.getGalleryVisibleStoryIds();
			if (storyIds.length > 0) image.storyIds = storyIds;
		}
		if (!image.bookIds) image.bookIds = [];
		return image;
	}

	private isGalleryImageVisible(image: GalleryImage, options?: { includeAll?: boolean; storyIds?: string[]; bookId?: string; bookIds?: string[] }): boolean {
		if (options?.includeAll) return true;
		if ((this.settings.galleryScopeMode ?? 'vault') === 'vault') return true;

		const visibleStoryIds = options?.storyIds?.length ? options.storyIds : this.getGalleryVisibleStoryIds();
		const imageStoryIds = image.storyIds ?? [];
		if (imageStoryIds.length > 0 && visibleStoryIds.length > 0 && !imageStoryIds.some(id => visibleStoryIds.includes(id))) {
			return false;
		}

		const requestedBookIds = options?.bookIds ?? (options?.bookId ? [options.bookId] : []);
		if (requestedBookIds.length > 0) {
			const imageBookIds = image.bookIds ?? [];
			return imageBookIds.some(id => requestedBookIds.includes(id));
		}

		return true;
	}

	/**
	 * Get all gallery images from plugin settings
	 * @returns Array of gallery image metadata
	 */
	getGalleryImages(options?: { includeAll?: boolean; storyIds?: string[]; bookId?: string; bookIds?: string[] }): GalleryImage[] {
		return (this.settings.galleryData.images || []).filter(image => this.isGalleryImageVisible(image, options));
	}

	/**
	 * Scan the gallery-managed folders and add any images not yet in the gallery.
	 * Uses the filename (without extension) as the default title.
	 */
	async syncGalleryWatchFolder(): Promise<void> {
		const folders = this.getGalleryManagedFolders();
		if (folders.length === 0) return;

		const files = this.app.vault.getFiles().filter(f => this.isGalleryManagedImageFile(f));

		if (!this.settings.galleryData) this.settings.galleryData = { images: [] };
		if (!this.settings.galleryData.images) this.settings.galleryData.images = [];

		const validPaths = new Set(files.map(file => file.path));
		let added = 0;
		for (const file of files) {
			const alreadyExists = this.settings.galleryData.images.some(
				img => img.filePath === file.path
			);
			if (!alreadyExists) {
				const id = `gallery-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
				this.settings.galleryData.images.push(this.withDefaultGalleryScope({
					id,
					filePath: file.path,
					title: file.basename,
					caption: '',
					description: '',
					tags: []
				}));
				added++;
			}
		}

		const beforeLength = this.settings.galleryData.images.length;
		this.settings.galleryData.images = this.settings.galleryData.images.filter(img => {
			if (!this.isGalleryManagedPath(img.filePath)) return true;
			return validPaths.has(img.filePath);
		});
		const removed = beforeLength - this.settings.galleryData.images.length;

		if (added > 0 || removed > 0) await this.saveSettings();
	}

	/**
	 * Rewrite gallery records and entity-file frontmatter image references
	 * after an image file or a folder containing images has been renamed/moved.
	 *
	 * Touches: galleryData.images[].filePath, plus the persisted image-path fields
	 * on every entity markdown file (profileImagePath, coverImagePath,
	 * backgroundImagePath, image, images[]).
	 */
	private async remapImagePathReferences(oldPath: string, newPath: string, isFolder: boolean): Promise<void> {
		if (!oldPath || !newPath || oldPath === newPath) return;

		const oldPrefix = isFolder ? `${oldPath}/` : null;
		const newPrefix = isFolder ? `${newPath}/` : null;

		const matches = (value: unknown): value is string => {
			if (typeof value !== 'string') return false;
			if (value === oldPath) return true;
			if (oldPrefix && value.startsWith(oldPrefix)) return true;
			return false;
		};
		const remap = (value: string): string => {
			if (value === oldPath) return newPath;
			if (oldPrefix && newPrefix && value.startsWith(oldPrefix)) {
				return newPrefix + value.substring(oldPrefix.length);
			}
			return value;
		};

		// Update gallery records
		let galleryChanged = false;
		const galleryImages = this.settings.galleryData?.images;
		if (galleryImages) {
			for (const img of galleryImages) {
				if (matches(img.filePath)) {
					img.filePath = remap(img.filePath);
					galleryChanged = true;
				}
			}
		}
		if (galleryChanged) await this.saveSettings();

		// Update entity file frontmatter
		const SCALAR_FIELDS = ['profileImagePath', 'coverImagePath', 'backgroundImagePath', 'image'];
		const ARRAY_FIELDS = ['images'];

		const mdFiles = this.app.vault.getMarkdownFiles();
		for (const mdFile of mdFiles) {
			const cache = this.app.metadataCache.getFileCache(mdFile);
			const fm = cache?.frontmatter;
			if (!fm) continue;

			let needsUpdate = false;
			for (const field of SCALAR_FIELDS) {
				if (matches(fm[field])) { needsUpdate = true; break; }
			}
			if (!needsUpdate) {
				for (const field of ARRAY_FIELDS) {
					const arr = fm[field] as unknown;
					if (Array.isArray(arr) && (arr as unknown[]).some(x => matches(x))) {
						needsUpdate = true;
						break;
					}
				}
			}
			if (!needsUpdate) continue;

			try {
				await this.app.fileManager.processFrontMatter(mdFile, (frontmatter: Record<string, unknown>) => {
					for (const field of SCALAR_FIELDS) {
						const v = frontmatter[field];
						if (matches(v)) frontmatter[field] = remap(v);
					}
					for (const field of ARRAY_FIELDS) {
						const arr = frontmatter[field];
						if (Array.isArray(arr)) {
							frontmatter[field] = (arr as unknown[]).map(x =>
								matches(x) ? remap(x) : x
							);
						}
					}
				});
			} catch {
				// intentional
				
			}
		}
	}

	/**
	 * Add a new image to the gallery
	 * Generates a unique ID and saves to plugin settings
	 * @param imageData Image metadata without ID
	 * @returns Complete gallery image object with generated ID
	 */
	async addGalleryImage(imageData: Omit<GalleryImage, 'id'>): Promise<GalleryImage> {
		const newImage = this.createGalleryImageRecord(imageData);
		
		// Add to gallery and save settings
		if (!this.settings.galleryData) this.settings.galleryData = { images: [] };
		if (!this.settings.galleryData.images) this.settings.galleryData.images = [];
		this.settings.galleryData.images.push(newImage);
		await this.saveSettings();
		
		return newImage;
	}

	private createGalleryImageRecord(imageData: Omit<GalleryImage, 'id'>): GalleryImage {
		const id = Date.now().toString() + Math.random().toString(36).slice(2, 11);
		return this.withDefaultGalleryScope({ ...imageData, id });
	}

	private sanitizeGalleryUploadName(fileName: string): string {
		const lastDot = fileName.lastIndexOf('.');
		const rawBase = lastDot > 0 ? fileName.slice(0, lastDot) : fileName;
		const rawExt = lastDot > 0 ? fileName.slice(lastDot + 1) : '';
		const safeBase = rawBase.replace(/[^\w\s.-]/g, '').replace(/\s+/g, '_').replace(/_+/g, '_').trim() || 'image';
		const safeExt = rawExt.replace(/[^\w]/g, '').toLowerCase();
		return safeExt ? `${safeBase}.${safeExt}` : safeBase;
	}

	private async getUniqueGalleryUploadPath(fileName: string): Promise<string> {
		const uploadFolderPath = normalizePath(this.settings.galleryUploadFolder || DEFAULT_SETTINGS.galleryUploadFolder);
		const sanitizedName = this.sanitizeGalleryUploadName(fileName);
		const lastDot = sanitizedName.lastIndexOf('.');
		const baseName = lastDot > 0 ? sanitizedName.slice(0, lastDot) : sanitizedName;
		const extension = lastDot > 0 ? sanitizedName.slice(lastDot) : '';

		let counter = 0;
		let candidateName = sanitizedName;
		let candidatePath = normalizePath(`${uploadFolderPath}/${candidateName}`);
		while (this.app.vault.getAbstractFileByPath(candidatePath)) {
			counter++;
			candidateName = `${baseName}_${counter}${extension}`;
			candidatePath = normalizePath(`${uploadFolderPath}/${candidateName}`);
		}

		return candidatePath;
	}

	async importGalleryUploads(files: Iterable<File>): Promise<{ imported: GalleryImage[]; failed: Array<{ name: string; error: unknown }> }> {
		const imported: GalleryImage[] = [];
		const failed: Array<{ name: string; error: unknown }> = [];
		const pendingRecords: GalleryImage[] = [];
		const fileList = Array.from(files || []);
		if (fileList.length === 0) {
			return { imported, failed };
		}

		const uploadFolderPath = normalizePath(this.settings.galleryUploadFolder || DEFAULT_SETTINGS.galleryUploadFolder);
		await this.ensureFolder(uploadFolderPath);

		for (const file of fileList) {
			if (!file) continue;
			try {
				const filePath = await this.getUniqueGalleryUploadPath(file.name);
				const arrayBuffer = await file.arrayBuffer();
				const createdFile = await this.app.vault.createBinary(filePath, arrayBuffer);
				const newImage = this.createGalleryImageRecord({
					filePath,
					title: createdFile.basename
				});
				pendingRecords.push(newImage);
				imported.push(newImage);
			} catch (error) {
				
				failed.push({ name: file?.name ?? 'unknown', error });
			}
		}

		if (pendingRecords.length > 0) {
			if (!this.settings.galleryData) this.settings.galleryData = { images: [] };
			if (!this.settings.galleryData.images) this.settings.galleryData.images = [];
			this.settings.galleryData.images.push(...pendingRecords);
			await this.saveSettings();
		}

		return { imported, failed };
	}

	/**
	 * Update an existing gallery image
	 * @param updatedImage Complete image object with updates
	 */
	async updateGalleryImage(updatedImage: GalleryImage): Promise<void> {
		const images = this.settings.galleryData.images;
		const index = images.findIndex(img => img.id === updatedImage.id);
		
		if (index !== -1) {
			// Replace existing image data
			images[index] = updatedImage;
			await this.saveSettings();
		} else {
			
			new Notice(`Error: Gallery image not found for update`);
		}
	}

	/**
	 * Delete a gallery image by ID
	 * @param imageId Unique identifier of the image to delete
	 */
	async deleteGalleryImage(imageId: string): Promise<void> {
		const images = this.settings.galleryData.images;
		const initialLength = images.length;
		
		// Filter out the image with matching ID
		this.settings.galleryData.images = images.filter(img => img.id !== imageId);
		
		if (this.settings.galleryData.images.length < initialLength) {
			// Image was found and removed
			await this.saveSettings();
			new Notice('Image removed from gallery');
		} else {
			// Image not found
			
			new Notice(`Error: Gallery image not found`);
		}
	}

	/**
	 * GROUP MANAGEMENT LOGIC
	 * Backend methods for creating, updating, deleting groups and managing members
	 */

	/**
	 * Create a new group and persist it
	 */
	async createGroup(name: string, description?: string, color?: string): Promise<Group> {
		const activeStory = this.getActiveStory();
		if (!activeStory) throw new Error('No active story selected');
		
		const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
		const group: Group = { id, storyId: activeStory.id, name, description, color, members: [] };
		await this.saveGroupFull(group);
		return group;
	}

	/**
	 * Update an existing group (name, description, color)
	 */
	async updateGroup(id: string, updates: Partial<Omit<Group, 'id' | 'members'>>): Promise<void> {
		const activeStory = this.getActiveStory();
		if (!activeStory) throw new Error('No active story selected');
		
		const group = this.settings.groups.find(g => g.id === id && g.storyId === activeStory.id);
		if (!group) throw new Error('Group not found');
		await this.saveGroupFull({
			...group,
			name: updates.name ?? group.name,
			description: updates.description ?? group.description,
			color: updates.color ?? group.color,
		});
	}

	/**
	 * Delete a group and remove its id from all member entities
	 */
	async deleteGroup(id: string): Promise<void> {
		const activeStory = this.getActiveStory();
		if (!activeStory) throw new Error('No active story selected');
		
		// Verify the group belongs to the active story before deleting
		const group = this.settings.groups.find(g => g.id === id && g.storyId === activeStory.id);
		if (!group) throw new Error('Group not found');
		
		await this.deleteGroupFile(group);
		// Keep the known owner as evidence against adopting misplaced stale copies.
		this.archiveGroupRecords([group]);
		this.settings.groups = this.settings.groups.filter(g => g.id !== id || g.storyId !== group.storyId);
		await this.saveSettings();
		this.invalidateFrontmatterReferenceIndexes();
		this.emitGroupsChanged();
        await detachFromMaps(this, 'group', id, group.name);
		// Remove group id from all member entities
		await this.removeGroupIdFromAllEntities(id);
	}

	/**
	 * Get all groups for the active story
	 */
	getGroups(): Group[] {
		const activeStory = this.getActiveStory();
		if (!activeStory) return [];
		return this.settings.groups.filter(group => group.storyId === activeStory.id);
	}

	/**
	 * Add a member (character, event, or location) to a group
	 */
	async addMemberToGroup(groupId: string, memberType: 'character' | 'event' | 'location' | 'item' | 'compendiumEntry', memberId: string): Promise<void> {
		const activeStory = this.getActiveStory();
		if (!activeStory) throw new Error('No active story selected');
		
		const group = this.settings.groups.find(g => g.id === groupId && g.storyId === activeStory.id);
		if (!group) throw new Error('Group not found');
		// Prevent duplicate
		if (!group.members.some(m => m.type === memberType && m.id === memberId)) {
			await this.saveGroupFull({ ...group, members: [...group.members, { type: memberType, id: memberId }] });
		}
		await this.addGroupIdToEntity(memberType, memberId, groupId);
	}

	/**
	 * Remove a member from a group
	 */
	async removeMemberFromGroup(groupId: string, memberType: 'character' | 'event' | 'location' | 'item' | 'compendiumEntry', memberId: string): Promise<void> {
		const activeStory = this.getActiveStory();
		if (!activeStory) throw new Error('No active story selected');
		
		const group = this.settings.groups.find(g => g.id === groupId && g.storyId === activeStory.id);
		if (!group) throw new Error('Group not found');
		await this.saveGroupFull({
			...group,
			members: group.members.filter(m => !(m.type === memberType && m.id === memberId)),
		});
		await this.removeGroupIdFromEntity(memberType, memberId, groupId);
	}

	// ─── Group Vault File Helpers ──────────────────────────────────────────

	/**
	 * Build the safe filename for a group's vault note.
	 */
	private groupFileName(name: string): string {
		return `${name.replace(/[\\/:"*?<>|]+/g, '').trim()}.md`;
	}

	/** Returns the actual path of a group note, including notes renamed in Obsidian. */
	getGroupFilePath(group: Group): string | null {
		return this.groupNotePaths.get(group.id) ?? null;
	}

	private groupFileIdentity(fm: Record<string, unknown>): { id: string; storyId: string } | null {
		const type = (scalarText(fm['storyteller-type'] ?? fm['entityType'] ?? fm['type']) ?? '').trim().toLowerCase();
		// Untagged legacy notes need a group-specific field; generic ownership keys
		// are also used by other entity types in shared custom folders.
		if (type !== 'group' && (type || (fm['group-type'] === undefined && !Array.isArray(fm['members'])))) return null;
		return {
			id: (scalarText(fm['storyteller-id'] ?? fm['id']) ?? '').trim(),
			storyId: (scalarText(fm['storyteller-story-id'] ?? fm['storyId'] ?? fm['story-id']) ?? '').trim(),
		};
	}

	private groupFileMatches(group: Group, path: string, fm: Record<string, unknown>): boolean {
		const identity = this.groupFileIdentity(fm);
		if (!identity) return false;
		const indexed = this.groupNotePaths.get(group.id) === path;
		const idMatches = identity.id ? identity.id === group.id : indexed;
		if (!idMatches) return false;
		if (this.settings.stories.some(story => story.id === identity.storyId)) {
			return identity.storyId === group.storyId;
		}
		// Stale or absent owner: only act on the note the read-only scan matched.
		return indexed;
	}

	/** Serialize an explicit save into the owner's folder, never the active story's. */
	async saveGroupToFile(group: Group): Promise<void> {
		try {
			const folderPath = this.getGroupFolders().get(group.storyId);
			if (!folderPath) throw new Error('Group has no known story.');
			const expectedPath = normalizePath(`${folderPath}/${this.groupFileName(group.name)}`);
			const existingPath = this.getGroupFilePath(group);
			if (existingPath && !existingPath.startsWith(`${folderPath}/`)) throw new Error('Group note is outside its story folder.');
			const filePath = existingPath ?? expectedPath;
			this.invalidateFrontmatterReferenceIndexes();
			const toWikiLink = (value: unknown): string | undefined => {
				const stripped = this.stripWikiLinkValue(value);
				return stripped ? `[[${stripped}]]` : undefined;
			};

			// Build frontmatter object (scalar / array fields only)
			const fm: Record<string, unknown> = {
				'storyteller-type': 'group',
				'storyteller-id': group.id,
				'storyteller-story-id': group.storyId,
				name: group.name,
			};
			if (group.color)             fm['color']              = group.color;
			if (group.groupType)         fm['group-type']         = group.groupType;
			if (group.tags?.length)      fm['tags']               = group.tags;
			if (group.profileImagePath)  fm['profile-image']      = group.profileImagePath;
			if (group.strength)          fm['strength']           = group.strength;
			if (group.status)            fm['status']             = group.status;
			if (group.emblem)            fm['emblem']             = group.emblem;
			if (group.motto)             fm['motto']              = group.motto;
			if (group.militaryPower !== undefined) fm['military-power']   = group.militaryPower;
			if (group.economicPower !== undefined) fm['economic-power']   = group.economicPower;
			if (group.politicalInfluence !== undefined) fm['political-influence'] = group.politicalInfluence;
			if (group.colors?.length)    fm['colors']             = group.colors;
			if (group.territories?.length) fm['territories']      = await Promise.all(group.territories.map(async territory => {
				const name = await this.resolveFrontmatterReferenceName('location', territory, undefined, group.storyId);
				return toWikiLink(name ?? territory) ?? territory;
			}));
			if (group.linkedEvents?.length) fm['linked-events']   = await Promise.all(group.linkedEvents.map(async eventRef => {
				const name = await this.resolveFrontmatterReferenceName('event', eventRef, undefined, group.storyId);
				return toWikiLink(name ?? eventRef) ?? eventRef;
			}));
			if (group.linkedCulture) {
				const linkedCultureName = await this.resolveFrontmatterReferenceName('culture', group.linkedCulture, undefined, group.storyId);
				fm['linked-culture'] = toWikiLink(linkedCultureName ?? group.linkedCulture) ?? group.linkedCulture;
			}
			if (group.parentGroup) {
				const parentGroupName = await this.resolveFrontmatterReferenceName('group', group.parentGroup, undefined, group.storyId);
				fm['parent-group'] = toWikiLink(parentGroupName ?? group.parentGroup) ?? group.parentGroup;
			}
			if (group.subgroups?.length) fm['subgroups']          = await Promise.all(group.subgroups.map(async subgroup => {
				const name = await this.resolveFrontmatterReferenceName('group', subgroup, undefined, group.storyId);
				return toWikiLink(name ?? subgroup) ?? subgroup;
			}));
			if (group.members?.length)   fm['members']            = await Promise.all(group.members.map(async m => {
				const obj: Record<string, unknown> = { ...m, type: m.type };
				const memberType: EntityFolderType =
					m.type === 'compendiumEntry' ? 'compendiumEntry' : m.type;
				const memberName = await this.resolveFrontmatterReferenceName(memberType, m.id, m.name, group.storyId);
				obj['id'] = memberName ? `[[${memberName}]]` : (this.stripWikiLinkValue(m.id) ?? m.id);
				delete obj['name'];
				return obj;
			}));
			if (group.groupRelationships?.length) fm['group-relationships'] = await Promise.all(group.groupRelationships.map(async rel => {
				const groupName = await this.resolveFrontmatterReferenceName('group', rel.groupName, undefined, group.storyId);
				return {
					...rel,
					groupName: toWikiLink(groupName ?? rel.groupName) ?? rel.groupName,
				};
			}));
			if (group.connections?.length) fm['connections']      = group.connections;
			if (group.customFields && Object.keys(group.customFields).length) {
				fm['custom-fields'] = group.customFields;
			}
			// Typed fields defined for groups live top-level, like other entities.
			// Empty values are left out, and their keys are owned, so a cleared field is removed from the note.
			const groupRecord = group as unknown as Record<string, unknown>;
			const typedKeys = this.getCustomFieldDefinitions('faction').map(definition => definition.key);
			for (const definition of this.getCustomFieldDefinitions('faction')) {
				const value = groupRecord[definition.key];
				if (value === undefined || value === null || value === '') continue;
				if (Array.isArray(value) && value.length === 0) continue;
				if (!(definition.key in fm)) fm[definition.key] = value;
			}

			// Only the frontmatter keys and body sections the plugin owns are replaced.
			// Unknown keys and hand-written sections in the existing note are kept.
			const sectionValues = [
				{ heading: 'Description', value: group.description },
				{ heading: 'History', value: group.history },
				{ heading: 'Structure', value: group.structure },
				{ heading: 'Goals', value: group.goals },
				{ heading: 'Resources', value: group.resources },
			];
			const existing = this.app.vault.getAbstractFileByPath(filePath);
			if (existing instanceof TFile) {
				const mergeNote = (current: string): string => {
					const split = splitNoteContent(current);
					if (existing.path !== filePath || !split || !this.groupFileMatches(group, filePath, split.frontmatter)) {
						throw new Error(`Group note path is occupied: ${filePath}`);
					}
					const merged = mergeOwnedFrontmatter(split.frontmatter, fm, [...GROUP_OWNED_FRONTMATTER_KEYS, ...typedKeys]);
					return composeNote(merged, replaceOwnedSections(split.body, sectionValues));
				};
				const current = await this.app.vault.read(existing);
				if (mergeNote(current) !== current) await this.app.vault.process(existing, mergeNote);
			} else {
				if (existing || existingPath) throw new Error(`Group note moved or path is occupied: ${filePath}`);
				await this.ensureFolder(folderPath);
				await this.app.vault.create(filePath, composeNote(fm, replaceOwnedSections('', sectionValues)));
			}
			this.groupNotePaths.set(group.id, filePath);
			this.groupNotesRevision++;
		} catch (error) {
			new Notice(t('failedToSave', t('group')));
			throw error;
		}
	}

	/** Trash only the selected group note, never a same-named note or a duplicate copy. */
	async deleteGroupFile(group: Group): Promise<void> {
		const filePath = this.getGroupFilePath(group);
		const file = filePath ? this.app.vault.getAbstractFileByPath(filePath) : null;
		if (file instanceof TFile) {
			const split = splitNoteContent(await this.app.vault.read(file));
			const folder = this.getGroupFolders().get(group.storyId);
			if (!folder || file.path !== filePath || !file.path.startsWith(`${folder}/`) || !split || !this.groupFileMatches(group, file.path, split.frontmatter)) {
				throw new Error('Group note ownership changed. Refresh groups before deleting.');
			}
			await this.app.fileManager.trashFile(file);
		}
		this.groupNotePaths.delete(group.id);
		this.groupNotesRevision++;
	}

	/** Persist an explicit edit to the note before publishing it to the settings cache. */
	async saveGroupFull(group: Group): Promise<void> {
		const existing = this.settings.groups.find(g => g.id === group.id);
		if (existing && existing.storyId !== group.storyId) throw new Error('Group belongs to another story.');
		await this.saveGroupToFile(group);
		const current = this.settings.groups.find(g => g.id === group.id && g.storyId === group.storyId);
		if (current) Object.assign(current, group);
		else this.settings.groups.push({ ...group });
		await this.saveSettings();
		this.emitGroupsChanged();
	}

	private archiveGroupRecords(groups: Group[]): boolean {
		const recovery = this.settings.groupRecovery ?? [];
		const archived = new Set(recovery.map(group => JSON.stringify(group)));
		const additions = groups.filter(group => !archived.has(JSON.stringify(group)));
		if (!additions.length) return false;
		this.settings.groupRecovery = [...recovery, ...additions];
		return true;
	}

	/** Rebuild the cache from notes in all known story folders, without writing notes. */
	async syncGroupsFromVault(): Promise<void> {
		try {
			const revision = ++this.groupNotesRevision;
			const folders = [...this.getGroupFolders()];
			// An existing folder not yet loaded by Obsidian is not an empty folder.
			const unindexed = await Promise.all([...new Set(folders.map(([, path]) => path))]
				.filter(path => !this.app.vault.getAbstractFileByPath(path))
				.map(path => this.app.vault.adapter.exists(path)));
			if (unindexed.some(Boolean) || revision !== this.groupNotesRevision) return;
			const knownStories = new Set(this.settings.stories.map(story => story.id));
			const candidates = new Map<string, Array<{
				file: TFile; frontmatter: Record<string, unknown>; content: string;
				storyId?: string; verified: boolean;
			}>>();
			for (const file of this.app.vault.getMarkdownFiles()) {
				const parents = folders.filter(([, folder]) => file.path.startsWith(`${folder}/`));
				if (!parents.length) continue;
				const content = await this.app.vault.cachedRead(file);
				const frontmatter = parseFrontmatterFromContent(content);
				if (!frontmatter) continue;
				const identity = this.groupFileIdentity(frontmatter);
				if (!identity) continue;
				const mostSpecific = Math.max(...parents.map(([, folder]) => folder.length));
				const owners = parents.filter(([, folder]) => folder.length === mostSpecific).map(([id]) => id);
				const verified = owners.includes(identity.storyId);
				// A known owner in the wrong folder marks a misplaced copy, not a new group.
				const storyId = verified ? identity.storyId :
					!knownStories.has(identity.storyId) && owners.length === 1 ? owners[0] : undefined;
				const id = identity.id || `group-${file.basename.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
				const copies = candidates.get(id) ?? [];
				copies.push({ file, frontmatter, content, storyId, verified });
				candidates.set(id, copies);
			}

			const previous = new Map(this.settings.groups.map(group => [group.id, group]));
			const recovery = this.settings.groupRecovery ?? [];
			const knownOwnerById = new Map<string, string>();
			for (const group of [...recovery, ...this.settings.groups]) {
				if (knownStories.has(group.storyId)) knownOwnerById.set(group.id, group.storyId);
			}
			const groups = new Map<string, Group>();
			const paths = new Map<string, string>();
			for (const [id, copies] of candidates) {
				const verified = copies.filter(note => note.verified);
				// Prefer a sole correctly filed, tagged note. Infer a stale owner only if
				// there is exactly one copy of that ID. Do not invent IDs for duplicates.
				const selected = verified.length === 1 ? verified[0] : copies.length === 1 ? copies[0] : undefined;
				const storyId = selected?.storyId;
				if (!selected || !storyId) continue;
				// Do not adopt a remaining stale copy from a different story after the
				// original was deleted. A valid owner tag still takes precedence.
				const knownOwner = knownOwnerById.get(id);
				if (!selected.verified && knownOwner && knownOwner !== storyId) continue;
				const { file, frontmatter: fmr, content } = selected;
				const sections = parseSectionsFromMarkdown(content);
				const description = sections['Description'] ?? '';
				const history = sections['History'] ?? '';
				const structure = sections['Structure'] ?? '';
				const goals = sections['Goals'] ?? '';
				const resources = sections['Resources'] ?? '';

				const stripScalar = (value: unknown): string | undefined => this.stripWikiLinkValue(value);
				const stripArray = (value: unknown): string[] | undefined => {
					if (!Array.isArray(value)) return undefined;
					return value
						.map(item => this.stripWikiLinkValue(item))
						.filter((item): item is string => Boolean(item));
				};
				const rawMembers = Array.isArray(fmr['members']) ? (fmr['members'] as unknown[]).map(m => m as Record<string, unknown>) : [];
				const members = await Promise.all(rawMembers.map(async member => {
					const typeValue = (scalarText(member?.['type']) ?? '').trim();
					const memberType: EntityFolderType | null =
						typeValue === 'compendiumEntry'
							? 'compendiumEntry'
							: ['character', 'event', 'location', 'item'].includes(typeValue)
								? typeValue as EntityFolderType
								: null;
					const memberName = stripScalar(member?.['name']);
					const memberId = memberType
						? await this.resolveFrontmatterReferenceId(memberType, member?.['id'], memberName, storyId)
						: stripScalar(member?.['id']);
					const resolvedName = memberType
						? await this.resolveFrontmatterReferenceName(memberType, member?.['id'], memberName, storyId)
						: memberName;
					const cleanedMember: Record<string, unknown> = { ...member };
					if (memberId) cleanedMember['id'] = memberId;
					if (resolvedName) cleanedMember['name'] = resolvedName;
					return cleanedMember;
				}));
				const groupRelationships = Array.isArray(fmr['group-relationships'])
					? (fmr['group-relationships'] as unknown[]).map(r => {
						const rel = r as Record<string, unknown>;
						return { ...rel, groupName: stripScalar(rel['groupName']) ?? scalarText(rel['groupName']) ?? '' };
					})
					: undefined;

				const fromFile: Group = {
					id,
					storyId,
					name:               stripScalar(fmr['name']) ?? file.basename,
					color:              fmr['color'] as string | undefined,
					groupType:          fmr['group-type'] as Group['groupType'],
					tags:               Array.isArray(fmr['tags']) ? (fmr['tags'] as unknown[]).map(String) : [],
					profileImagePath:   fmr['profile-image'] as string | undefined,
					strength:           fmr['strength'] as string | undefined,
					status:             fmr['status'] as string | undefined,
					emblem:             fmr['emblem'] as string | undefined,
					motto:              fmr['motto'] as string | undefined,
					militaryPower:      typeof fmr['military-power'] === 'number' ? fmr['military-power'] : undefined,
					economicPower:      typeof fmr['economic-power'] === 'number' ? fmr['economic-power'] : undefined,
					politicalInfluence: typeof fmr['political-influence'] === 'number' ? fmr['political-influence'] : undefined,
					colors:             Array.isArray(fmr['colors']) ? (fmr['colors'] as unknown[]).map(String) : undefined,
					territories:        stripArray(fmr['territories']),
					linkedEvents:       stripArray(fmr['linked-events']),
					linkedCulture:      stripScalar(fmr['linked-culture']),
					parentGroup:        stripScalar(fmr['parent-group']),
					subgroups:          stripArray(fmr['subgroups']),
					members:            members as unknown as GroupMemberDetails[],
					groupRelationships: groupRelationships as GroupRelationship[] | undefined,
					connections:        fmr['connections'] as Group['connections'],
					customFields:       fmr['custom-fields'] as Record<string, string> | undefined,
					description,
					history,
					structure,
					goals,
					resources,
				};
				const fromFileRecord = fromFile as unknown as Record<string, unknown>;
				// Typed fields the note no longer has are set to undefined, so Object.assign
				// clears the value held in memory instead of leaving it in place.
				for (const definition of this.getCustomFieldDefinitions('faction')) {
					if (definition.key in fromFileRecord) continue;
					fromFileRecord[definition.key] = definition.key in fmr ? fmr[definition.key] : undefined;
				}

				groups.set(id, fromFile);
				paths.set(id, file.path);
			}

			// Another scan or explicit note write finished while this one was reading.
			if (revision !== this.groupNotesRevision) return;
			const before = JSON.stringify(this.settings.groups);
			const pathsChanged = paths.size !== this.groupNotePaths.size ||
				[...paths].some(([id, path]) => this.groupNotePaths.get(id) !== path);
			const archived = this.archiveGroupRecords(this.settings.groups.filter(group => {
				const match = groups.get(group.id);
				return !match || (knownStories.has(group.storyId) && group.storyId !== match.storyId);
			}));

			// Keep the order and references of still-live records held by open views.
			const orderedIds = new Set([...previous.keys(), ...groups.keys()]);
			const nextGroups: Group[] = [];
			for (const id of orderedIds) {
				const group = groups.get(id);
				if (!group) continue;
				const cached = previous.get(id);
				nextGroups.push(cached?.storyId === group.storyId ? Object.assign(cached, group) : group);
			}
			this.settings.groups = nextGroups;
			this.groupNotePaths = paths;
			const cacheChanged = archived || JSON.stringify(nextGroups) !== before;
			if (cacheChanged || pathsChanged) {
				this.invalidateFrontmatterReferenceIndexes();
				if (cacheChanged) await this.saveSettings();
				this.emitGroupsChanged();
			}
		} catch (error) {
			console.error('Storyteller Suite: could not read group notes', error);
		}
	}

	/**
	 * Remove a group id from all entities (used when deleting a group)
	 */
	private async removeGroupIdFromAllEntities(groupId: string): Promise<void> {
		// Remove from characters
		const characters = await this.listCharacters();
		for (const character of characters) {
			if (character.groups && character.groups.includes(groupId)) {
				character.groups = character.groups.filter(gid => gid !== groupId);
				await this.saveCharacter(character);
			}
		}
		// Remove from locations
		const locations = await this.listLocations();
		for (const location of locations) {
			if (location.groups && location.groups.includes(groupId)) {
				location.groups = location.groups.filter(gid => gid !== groupId);
				await this.saveLocation(location);
			}
		}
		// Remove from events
		const events = await this.listEvents();
		for (const event of events) {
			if (event.groups && event.groups.includes(groupId)) {
				event.groups = event.groups.filter(gid => gid !== groupId);
				await this.saveEvent(event);
			}
		}
		// Remove from items
		const items = await this.listPlotItems();
		for (const item of items) {
			if (item.groups && item.groups.includes(groupId)) {
				item.groups = item.groups.filter(gid => gid !== groupId);
				await this.savePlotItem(item);
			}
		}
	}

	/**
	 * Add a group id to an entity's groups array
	 */
    async addGroupIdToEntity(type: 'character' | 'event' | 'location' | 'item' | 'compendiumEntry', id: string, groupId: string): Promise<void> {
        if (type === 'character') {
            const characters = await this.listCharacters();
            const character = characters.find(c => (c.id || c.name) === id);
            if (character) {
                if (!character.groups) character.groups = [];
                if (!character.groups.includes(groupId)) {
                    character.groups.push(groupId);
                    await this.saveCharacter(character);
                }
            }
        } else if (type === 'location') {
            const locations = await this.listLocations();
            const location = locations.find(l => (l.id || l.name) === id);
            if (location) {
                if (!location.groups) location.groups = [];
                if (!location.groups.includes(groupId)) {
                    location.groups.push(groupId);
                    await this.saveLocation(location);
                }
            }
        } else if (type === 'event') {
            const events = await this.listEvents();
            const event = events.find(e => (e.id || e.name) === id);
            if (event) {
                if (!event.groups) event.groups = [];
                if (!event.groups.includes(groupId)) {
                    event.groups.push(groupId);
                    await this.saveEvent(event);
                }
            }
        }
        else if (type === 'item') {
            const items = await this.listPlotItems();
            const item = items.find(i => (i.id || i.name) === id);
            if (item) {
                if (!item.groups) item.groups = [];
                if (!item.groups.includes(groupId)) {
                    item.groups.push(groupId);
                    await this.savePlotItem(item);
                }
            }
        } else if (type === 'compendiumEntry') {
            const entries = await this.listCompendiumEntries();
            const entry = entries.find(e => (e.id || e.name) === id);
            if (entry) {
                if (!entry.groups) entry.groups = [];
                if (!entry.groups.includes(groupId)) {
                    entry.groups.push(groupId);
                    await this.saveCompendiumEntry(entry);
                }
            }
        }
    }

	/**
	 * Remove a group id from an entity's groups array
	 */
    private async removeGroupIdFromEntity(type: 'character' | 'event' | 'location' | 'item' | 'compendiumEntry', id: string, groupId: string): Promise<void> {
        if (type === 'character') {
            const characters = await this.listCharacters();
            const character = characters.find(c => (c.id || c.name) === id);
            if (character && character.groups && character.groups.includes(groupId)) {
                character.groups = character.groups.filter(gid => gid !== groupId);
                await this.saveCharacter(character);
            }
        } else if (type === 'location') {
            const locations = await this.listLocations();
            const location = locations.find(l => (l.id || l.name) === id);
            if (location && location.groups && location.groups.includes(groupId)) {
                location.groups = location.groups.filter(gid => gid !== groupId);
                await this.saveLocation(location);
            }
        } else if (type === 'event') {
            const events = await this.listEvents();
            const event = events.find(e => (e.id || e.name) === id);
            if (event && event.groups && event.groups.includes(groupId)) {
                event.groups = event.groups.filter(gid => gid !== groupId);
                await this.saveEvent(event);
            }
        }
         else if (type === 'item') {
            const items = await this.listPlotItems();
            const item = items.find(i => (i.id || i.name) === id);
            if (item && item.groups && item.groups.includes(groupId)) {
                item.groups = item.groups.filter(gid => gid !== groupId);
                await this.savePlotItem(item);
            }
        } else if (type === 'compendiumEntry') {
            const entries = await this.listCompendiumEntries();
            const entry = entries.find(e => (e.id || e.name) === id);
            if (entry && entry.groups && entry.groups.includes(groupId)) {
                entry.groups = entry.groups.filter(gid => gid !== groupId);
                await this.saveCompendiumEntry(entry);
            }
        }
    }

	/**
	 * Settings Management
	 * Methods for loading and saving plugin configuration
	 */

	/**
	 * Load plugin settings from Obsidian's data store
	 * Merges with defaults for missing settings (backward compatibility)
	 * Adds migration logic for multi-story support
	 */
    isRelevantDashboardFile(filePath: string): boolean {
        try {
            const entityFolders = [
                this.getEntityFolder('character'),
                this.getEntityFolder('location'),
                this.getEntityFolder('event'),
                this.getEntityFolder('item'),
                this.getEntityFolder('reference'),
                this.getEntityFolder('chapter'),
                this.getEntityFolder('scene'),
                this.getEntityFolder('map'),
                this.getEntityFolder('culture'),
                this.getEntityFolder('economy'),
                this.getEntityFolder('magicSystem'),
                this.getEntityFolder('compendiumEntry'),
                this.getEntityFolder('book'),
                this.getEntityFolder('campaignSession'),
                this.getEntityFolder('group'),
            ];

            return entityFolders.some(folder => filePath.startsWith(folder + '/')) ||
                filePath.startsWith(this.settings.galleryUploadFolder + '/');
        } catch {
            return false;
        }
    }
    private normalizeEntityRefLookupValue(value: unknown): string {
        if (typeof value !== 'string') return '';
        return value.replace(/^\[\[|\]\]$/g, '').trim().toLowerCase();
    }

    private normalizeEntityRefType(value: unknown): string {
        const raw = this.normalizeEntityRefLookupValue(value);
        if (raw === 'magicsystem') return 'magicsystem';
        if (raw === 'compendiumentry') return 'compendiumentry';
        return raw;
    }

    private async buildEntityRefLookup(): Promise<Map<string, Map<string, { id?: string; name?: string }>>> {
        const lookup = new Map<string, Map<string, { id?: string; name?: string }>>();
        const register = (type: string, entities: Array<{ id?: string; name?: string }>) => {
            const bucket = new Map<string, { id?: string; name?: string }>();
            for (const entity of entities) {
                const idKey = this.normalizeEntityRefLookupValue(entity.id);
                const nameKey = this.normalizeEntityRefLookupValue(entity.name);
                if (idKey) bucket.set(idKey, entity);
                if (nameKey) bucket.set(nameKey, entity);
            }
            lookup.set(type, bucket);
        };

        register('character', await this.listCharacters());
        register('location', await this.listLocations());
        register('event', await this.listEvents());
        register('item', await this.listPlotItems());
        register('scene', await this.listScenes());
        register('culture', await this.listCultures());
        register('economy', await this.listEconomies());
        register('group', this.getGroups());
        register('reference', await this.listReferences());
        register('magicsystem', await this.listMagicSystems());
        register('compendiumentry', await this.listCompendiumEntries());

        return lookup;
    }

    async repairLocationEntityRefs(): Promise<number> {
        try {
            const locations = await this.listLocations();
            if (locations.length === 0) return 0;

            const lookup = await this.buildEntityRefLookup();
            let updatedCount = 0;

            for (const location of locations) {
                const refs = Array.isArray(location.entityRefs) ? location.entityRefs : [];
                if (refs.length === 0) continue;

                let changed = false;
                const seenRefs = new Set<string>();
                const repairedRefs = refs.flatMap((ref: EntityRef) => {
                    const typeKey = this.normalizeEntityRefType(ref.entityType);
                    const bucket = lookup.get(typeKey);
                    if (!bucket) return [ref];

                    const resolved = bucket.get(this.normalizeEntityRefLookupValue(ref.entityId))
                        || bucket.get(this.normalizeEntityRefLookupValue(ref.entityName));

                    if (!resolved) {
                        changed = true;
                        return [];
                    }

                    const nextId: string = resolved.id || ref.entityId || resolved.name || ref.entityId;
                    const nextName: string = resolved.name || ref.entityName || ref.entityId;
                    const dedupeKey = `${typeKey}:${this.normalizeEntityRefLookupValue(nextId || nextName)}`;

                    if (seenRefs.has(dedupeKey)) {
                        changed = true;
                        return [];
                    }
                    seenRefs.add(dedupeKey);

                    if (ref.entityId !== nextId || ref.entityName !== nextName) {
                        changed = true;
                        return [{ ...ref, entityId: nextId, entityName: nextName }];
                    }

                    return [ref];
                });

                if (changed) {
                    location.entityRefs = repairedRefs;
                    await this.saveLocation(location);
                    updatedCount += 1;
                }
            }

            return updatedCount;
        } catch {
            
            return 0;
        }
    }

    async backfillEntityTypeFrontmatter(): Promise<number> {
        const entityTypes: EntityFolderType[] = [
            'character',
            'location',
            'event',
            'item',
            'reference',
            'chapter',
            'scene',
            'map',
            'culture',
            'faction',
            'economy',
            'magicSystem',
            'compendiumEntry',
            'book',
            'campaignSession',
        ];

        const updatedPaths = new Set<string>();
        let updatedCount = 0;

        for (const entityType of entityTypes) {
            let scanPaths: string[] = [];
            try {
                scanPaths = await this.getReferenceScanPaths(entityType);
            } catch {
                continue;
            }

            const normalizedPrefixes = scanPaths
                .map(path => normalizePath(path))
                .filter(Boolean)
                .map(path => `${path}/`);

            const files = this.app.vault.getMarkdownFiles().filter(file =>
                normalizedPrefixes.some(prefix => file.path.startsWith(prefix))
            );

            for (const file of files) {
                if (updatedPaths.has(file.path)) continue;

                let content: string;
                try {
                    content = await this.app.vault.cachedRead(file);
                } catch {
                    continue;
                }

                const existingFrontmatter = parseFrontmatterFromContent(content) || {};
                if (normalizeEntityType(existingFrontmatter['entityType'])) continue;

                const stampedFrontmatter = { ...existingFrontmatter, entityType };
                this.canonicalizeWikiLinkFields(stampedFrontmatter);
                const frontmatterString = stringifyYamlWithLogging(
                    stampedFrontmatter,
                    existingFrontmatter,
                    `Entity type backfill: ${file.path}`
                );

                const body = content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
                const nextContent = `---\n${frontmatterString}---\n\n${body.replace(/^\r?\n+/, '')}`;

                await this.app.vault.modify(file, nextContent);
                updatedPaths.add(file.path);
                updatedCount += 1;
            }
        }

        return updatedCount;
    }
	async loadSettings() {
		// Load old settings if present
		const loadedRaw = await this.loadData() as Record<string, unknown> | null | undefined;
		const loaded = loadedRaw ?? {};
        const isFreshInstall = !loadedRaw || Object.keys(loaded).length === 0;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, loaded);
		// A fresh array per load, so saved presets never live in the shared defaults.
		if (!Array.isArray(this.settings.inkPresets)) this.settings.inkPresets = [];

		let settingsUpdated = false;

        // Never delete user story registrations based on names or startup file counts.
        // The vault index can be incomplete during onload, and test campaigns are valid data.

		// MIGRATION: If no stories exist but old folders/data exist, migrate
		if ((!this.settings.stories || this.settings.stories.length === 0)) {
			// Try to detect old folders with data
			const vault = this.app.vault;
			const oldCharacterFolder = (loaded['characterFolder'] as string | undefined) || 'StorytellerSuite/Characters';
			const oldLocationFolder = (loaded['locationFolder'] as string | undefined) || 'StorytellerSuite/Locations';
			const oldEventFolder = (loaded['eventFolder'] as string | undefined) || 'StorytellerSuite/Events';
			// Check if any files exist in these folders
			const hasOldData = vault.getMarkdownFiles().some(f =>
				f.path.startsWith(oldCharacterFolder + '/') ||
				f.path.startsWith(oldLocationFolder + '/') ||
				f.path.startsWith(oldEventFolder + '/')
			);
			if (hasOldData) {
				// Create default story
				const defaultName = 'My First Story';
				const story = await this.createStory(defaultName, 'Migrated from previous version');
				// Move files from old folders to new story folders
				const moveFiles = async (oldFolder: string, type: 'character'|'location'|'event') => {
					const files = vault.getMarkdownFiles().filter(f => f.path.startsWith(oldFolder + '/'));
					for (const file of files) {
						const newFolder = this.getEntityFolder(type);
						const newPath = `${newFolder}/${file.name}`;
						await this.ensureFolder(newFolder);
						await this.app.fileManager.renameFile(file, newPath);
					}
				};
				await moveFiles(oldCharacterFolder, 'character');
				await moveFiles(oldLocationFolder, 'location');
				await moveFiles(oldEventFolder, 'event');
				this.settings.activeStoryId = story.id;
				settingsUpdated = true;
			}
		}

		// Note: Story discovery now happens after workspace is ready (see discoverExistingStories method)
		// This ensures the vault file system is fully available before scanning for folders
		
		// Ensure backward compatibility for new settings
        if (!this.settings.galleryUploadFolder) {
			this.settings.galleryUploadFolder = DEFAULT_SETTINGS.galleryUploadFolder;
			settingsUpdated = true;
		}
        if (!this.settings.galleryData) {
			this.settings.galleryData = DEFAULT_SETTINGS.galleryData;
			settingsUpdated = true;
		}
		if (!('galleryScopeMode' in this.settings) || !this.settings.galleryScopeMode) {
			this.settings.galleryScopeMode = DEFAULT_SETTINGS.galleryScopeMode;
			settingsUpdated = true;
		}
		if (!Array.isArray(this.settings.gallerySharedStoryIds)) {
			this.settings.gallerySharedStoryIds = [];
			settingsUpdated = true;
		}
        // Defaults for newly added settings (backward-compatible)
        if (this.settings.enableCustomEntityFolders === undefined) {
            this.settings.enableCustomEntityFolders = DEFAULT_SETTINGS.enableCustomEntityFolders;
            settingsUpdated = true;
        }
        if (this.settings.enableOneStoryMode === undefined) {
            this.settings.enableOneStoryMode = DEFAULT_SETTINGS.enableOneStoryMode;
            settingsUpdated = true;
        }
        if (!('oneStoryBaseFolder' in this.settings) || !this.settings.oneStoryBaseFolder) {
            this.settings.oneStoryBaseFolder = DEFAULT_SETTINGS.oneStoryBaseFolder;
            settingsUpdated = true;
        }
        if (!('characterFolderPath' in this.settings)) { this.settings.characterFolderPath = DEFAULT_SETTINGS.characterFolderPath; settingsUpdated = true; }
        if (!('locationFolderPath' in this.settings)) { this.settings.locationFolderPath = DEFAULT_SETTINGS.locationFolderPath; settingsUpdated = true; }
        if (!('eventFolderPath' in this.settings)) { this.settings.eventFolderPath = DEFAULT_SETTINGS.eventFolderPath; settingsUpdated = true; }
        if (!('itemFolderPath' in this.settings)) { this.settings.itemFolderPath = DEFAULT_SETTINGS.itemFolderPath; settingsUpdated = true; }
        if (!('referenceFolderPath' in this.settings)) { this.settings.referenceFolderPath = DEFAULT_SETTINGS.referenceFolderPath; settingsUpdated = true; }
        if (!('chapterFolderPath' in this.settings)) { this.settings.chapterFolderPath = DEFAULT_SETTINGS.chapterFolderPath; settingsUpdated = true; }
        if (!('sceneFolderPath' in this.settings)) { this.settings.sceneFolderPath = DEFAULT_SETTINGS.sceneFolderPath; settingsUpdated = true; }
        if (!('groupFolderPath' in this.settings)) { this.settings.groupFolderPath = DEFAULT_SETTINGS.groupFolderPath; settingsUpdated = true; }
        if (!('compendiumFolderPath' in this.settings)) { this.settings.compendiumFolderPath = DEFAULT_SETTINGS.compendiumFolderPath; settingsUpdated = true; }
        if (!('bookFolderPath' in this.settings)) { this.settings.bookFolderPath = DEFAULT_SETTINGS.bookFolderPath; settingsUpdated = true; }
        if (!('sessionsFolderPath' in this.settings)) { this.settings.sessionsFolderPath = DEFAULT_SETTINGS.sessionsFolderPath; settingsUpdated = true; }
        if (!('eraFolderPath' in this.settings)) { this.settings.eraFolderPath = DEFAULT_SETTINGS.eraFolderPath; settingsUpdated = true; }
        if (!('trackFolderPath' in this.settings)) { this.settings.trackFolderPath = DEFAULT_SETTINGS.trackFolderPath; settingsUpdated = true; }
        if (!('branchFolderPath' in this.settings)) { this.settings.branchFolderPath = DEFAULT_SETTINGS.branchFolderPath; settingsUpdated = true; }

        // Timeline icon settings: an unsafe key falls back to the default rather than
        // writing odd frontmatter. Changing the key never rewrites notes.
        if (!isSafeFrontmatterKey(this.settings.timelineIconProperty)) {
            this.settings.timelineIconProperty = DEFAULT_SETTINGS.timelineIconProperty;
            settingsUpdated = true;
        }
        if (typeof this.settings.timelineIconColorProperty !== 'string'
            || (this.settings.timelineIconColorProperty !== '' && !isSafeFrontmatterKey(this.settings.timelineIconColorProperty))) {
            this.settings.timelineIconColorProperty = DEFAULT_SETTINGS.timelineIconColorProperty;
            settingsUpdated = true;
        }
        if (typeof this.settings.timelineShowIcons !== 'boolean') this.settings.timelineShowIcons = DEFAULT_SETTINGS.timelineShowIcons;
        if (typeof this.settings.timelineUseCoverImage !== 'boolean') this.settings.timelineUseCoverImage = DEFAULT_SETTINGS.timelineUseCoverImage;
        if (!Array.isArray(this.settings.iconPickerRecent)) {
            this.settings.iconPickerRecent = [];
            settingsUpdated = true;
        }

        // A vault with no eras, tracks or branches in settings has nothing to
        // migrate, so it can start on notes and never meet the migration at
        // all. Only the vaults that actually hold old data get asked.
        if (!this.settings.timelineEntitiesInNotes
            && !this.settings.timelineEras?.length
            && !this.settings.timelineTracks?.length
            && !this.settings.timelineForks?.length) {
            this.settings.timelineEntitiesInNotes = true;
            settingsUpdated = true;
        }

        if (!('compileWorkflows' in this.settings) || !Array.isArray(this.settings.compileWorkflows)) {
            this.settings.compileWorkflows = [];
            settingsUpdated = true;
        }
        if (!('customCompileSteps' in this.settings) || !Array.isArray(this.settings.customCompileSteps)) {
            this.settings.customCompileSteps = [];
            settingsUpdated = true;
        }
        if (!this.settings.defaultCompileWorkflow || this.settings.defaultCompileWorkflow === 'Default Workflow') {
            this.settings.defaultCompileWorkflow = DEFAULT_SETTINGS.defaultCompileWorkflow;
            settingsUpdated = true;
        }
        if (Array.isArray(this.settings.storyDrafts)) {
            for (const draft of this.settings.storyDrafts) {
                if (draft.workflow === 'Default Workflow') {
                    draft.workflow = DEFAULT_SETTINGS.defaultCompileWorkflow;
                    settingsUpdated = true;
                }
            }
        }
        if (!this.settings.groups) {
            this.settings.groups = [];
            settingsUpdated = true;
        }
        // Ensure language setting exists for backward compatibility
        if (!this.settings.language) {
            this.settings.language = DEFAULT_SETTINGS.language;
            settingsUpdated = true;
        }
        if (!('hasCompletedOnboarding' in this.settings)) {
            this.settings.hasCompletedOnboarding = !isFreshInstall;
            settingsUpdated = true;
        }
        if (!('lastSeenReleaseNotesVersion' in this.settings) || typeof this.settings.lastSeenReleaseNotesVersion !== 'string') {
            this.settings.lastSeenReleaseNotesVersion = isFreshInstall ? this.manifest.version : '';
            settingsUpdated = true;
        }
        if (!('staleEntityRefsPrunedVersion' in this.settings) || typeof this.settings.staleEntityRefsPrunedVersion !== 'string') {
            this.settings.staleEntityRefsPrunedVersion = '';
            settingsUpdated = true;
        }
        if (!('entityTypeBackfilledVersion' in this.settings) || typeof this.settings.entityTypeBackfilledVersion !== 'string') {
            this.settings.entityTypeBackfilledVersion = '';
            settingsUpdated = true;
        }
        // Ensure new optional fields exist on groups for backward compatibility
        if (this.settings.groups.length > 0) {
            for (const g of this.settings.groups) {
                if (!g.tags) g.tags = [];
                // profileImagePath may be undefined; leave as-is if missing
            }
        }

        if (this.backfillTimelineStoryIds()) {
            settingsUpdated = true;
        }

		if(settingsUpdated){
			await this.saveSettings();
		}

	}

    openGettingStartedGuide(): void {
        new StorytellerGuideModal(this.app, this, 'getting-started').open();
    }

    openWhatsNewGuide(): void {
        new StorytellerGuideModal(this.app, this, 'whats-new').open();
    }

    private scheduleDeferredStartupMaintenance(delayMs = 1200): void {
        if (this.deferredStartupMaintenanceTimer !== null) {
            window.clearTimeout(this.deferredStartupMaintenanceTimer);
        }

        this.deferredStartupMaintenanceTimer = window.setTimeout(() => {
            this.deferredStartupMaintenanceTimer = null;
            void this.runDeferredStartupMaintenance();
        }, delayMs);
    }

    private async runDeferredStartupMaintenance(): Promise<void> {
        try {
            const beforeCount = this.templateManager.getAllTemplates().filter(t => t.isNoteBased).length;
            await this.templateNoteManager.initialize();
            const afterCount = this.templateManager.getAllTemplates().filter(t => t.isNoteBased).length;
            if (afterCount > beforeCount) {
            	// intentional
                
            }
        } catch {
        	// intentional
            
        }

        try {
            await this.syncGalleryWatchFolder();
        } catch {
        	// intentional
            
        }

        try {
            if (!this.settings.relationshipsMigrated) {
                await this.migrateRelationshipsToTyped();
                this.settings.relationshipsMigrated = true;
                await this.saveSettings();
            }
        } catch {
        	// intentional
            
        }

        try {
            if (this.settings.bidirectionalLinksBackfilledVersion !== this.manifest.version) {
                await this.backfillBidirectionalRelationships();
                this.settings.bidirectionalLinksBackfilledVersion = this.manifest.version;
                this.settings.bidirectionalLinksBackfilled = true;
                await this.saveSettings();
            }
        } catch {
        	// intentional
            
        }

        try {
            if (this.settings.staleEntityRefsPrunedVersion !== this.manifest.version) {
                await this.repairLocationEntityRefs();
                this.settings.staleEntityRefsPrunedVersion = this.manifest.version;
                await this.saveSettings();
            }
        } catch {
        	// intentional
            
        }

        try {
            if (this.settings.entityTypeBackfilledVersion !== this.manifest.version) {
                await this.backfillEntityTypeFrontmatter();
                this.settings.entityTypeBackfilledVersion = this.manifest.version;
                await this.saveSettings();
            }
        } catch {
        	// intentional
            
        }
    }

    private async maybeShowStartupGuides(): Promise<void> {
        if (!this.settings.hasCompletedOnboarding) {
            this.settings.hasCompletedOnboarding = true;
            this.settings.lastSeenReleaseNotesVersion = this.manifest.version;
            await this.saveSettings();

            window.setTimeout(() => {
                this.openGettingStartedGuide();
            }, 350);
            return;
        }

        if (this.settings.lastSeenReleaseNotesVersion === this.manifest.version) {
            return;
        }

        this.settings.lastSeenReleaseNotesVersion = this.manifest.version;
        await this.saveSettings();

        window.setTimeout(() => {
            this.openWhatsNewGuide();
        }, 450);
    }

  /**
   * Lightweight event to notify views when groups have changed without relying on vault events
   */
  emitGroupsChanged(): void {
    try {
      this.app.workspace.trigger('storyteller:groups-changed');
      // Ping the dashboard view to refresh if the groups tab is active
      const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_DASHBOARD);
      const view = leaves[0]?.view instanceof DashboardView ? leaves[0].view : null;
      if (view && view.activeTabId === 'groups') {
        view.refreshCurrentTab();
      }
    } catch {
      // no-op
    }
  }

	/**
	 * Apply template with variable collection
	 * Opens modal to collect variable values if template has variables,
	 * then applies the template to the current story
	 */
	async applyTemplateWithPrompt(
		template: Template,
		options?: Partial<TemplateApplicationOptions>
	): Promise<void> {
		

		// Ensure we have an active story
		const activeStory = this.getActiveStory();
		

		if (!activeStory) {
			new Notice('Please select or create a story first');
			return;
		}

		// Always show modal for entity naming (and variable collection if needed)
		const { TemplateApplicationModal } = await import('./modals/TemplateApplicationModal');

			new TemplateApplicationModal(
				this.app,
				this,
				template,
				(variableValues: TemplateVariableValues, entityFileNames: EntityFileName[], existingEntityLinkSelections?: ExistingEntityLinkSelections) => { void (async () => {



					// Build field overrides from entity file names (file name becomes entity name)
					const fieldOverrides = new Map<string, { name?: string }>();
					entityFileNames.forEach(entityInfo => {
						const override: { name?: string } = {};
						if (entityInfo.fileName) {
							override.name = entityInfo.fileName;
						}
						if (Object.keys(override).length > 0) {
							fieldOverrides.set(entityInfo.templateId, override);
						}
					});

				// Apply template with variable values, field overrides, and existing-entity links
				await this.applyTemplateInternal(
					template,
					activeStory.id,
					variableValues,
					{ ...options, fieldOverrides, existingEntityLinkSelections }
				);
			})(); }
		).open();
	}

	/**
	 * Internal method to apply template with variable values
	 */
	private async applyTemplateInternal(
		template: Template,
		storyId: string,
		variableValues: TemplateVariableValues,
		additionalOptions?: Partial<TemplateApplicationOptions>
	): Promise<void> {
		

		try {
			const { TemplateApplicator } = await import('./templates/TemplateApplicator');

			const applicator = new TemplateApplicator(this);

			const options: TemplateApplicationOptions = {
				storyId,
				mode: 'merge',
				variableValues,
				...additionalOptions
			};

			
			const result = await applicator.applyTemplate(template, options);
			

			if (result.success) {
				const entityCount = this.countCreatedEntities(result.created);
				
				new Notice(`Template "${template.name}" applied successfully! Created ${entityCount} entities.`);

				// Refresh views if needed
				this.app.workspace.trigger('storyteller:entities-changed');
			} else {
				
				new Notice(`Failed to apply template: ${result.error || 'Unknown error'}`);
			}
		} catch (error) {

			new Notice(`Error applying template: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	/**
	 * Count total entities created from template application
	 */
	private countCreatedEntities(created: TemplateApplicationResult['created']): number {
		let count = 0;
		count += created.characters.length;
		count += created.locations.length;
		count += created.events.length;
		count += created.items.length;
		count += created.groups.length;
		count += created.maps.length;
		count += created.cultures.length;
		count += created.economies.length;
		count += created.magicSystems.length;
		count += created.chapters.length;
		count += created.scenes.length;
		count += created.references.length;
		count += created.compendiumEntries.length;
		count += created.books.length;
		count += created.campaignSessions.length;
		return count;
	}

	/**
	 * Save current plugin settings to Obsidian's data store
	 */
	async saveSettings() {
		await this.saveData(this.settings);
	}

	/**
	 * Applies Storyteller-specific mobile CSS classes to the activeDocument body.
	 * Obsidian owns the core platform classes on <body>; do not rewrite them here.
	 */
	private applyMobilePlatformClasses(): void {
		const body = activeDocument.body;
		if (!body) {
			
			return;
		}

		if (PlatformUtils.isMobile()) {
			body.classList.add('storyteller-mobile-enabled');
		} else {
			body.classList.remove('storyteller-mobile-enabled');
		}
	}

	/**
	 * Removes mobile-specific CSS classes from the activeDocument body
	 * Used during plugin cleanup to prevent class leakage
	 */
	private removeMobilePlatformClasses(): void {
		const body = activeDocument.body;
		if (!body) {
			
			return;
		}

		try {
			// Only remove Storyteller suite specific class
			// Leave platform classes (is-mobile, is-ios, etc.) as they may be used by Obsidian core or other plugins
			if (body.classList.contains('storyteller-mobile-enabled')) {
				body.classList.remove('storyteller-mobile-enabled');
			}
		} catch {
			// Silently fail to prevent plugin unload from being blocked
			
		}
	}

	/**
	 * Sets up orientation change and resize event listeners for mobile/tablet devices
	 * This ensures maps and modals properly resize when device orientation changes
	 */
	private setupMobileOrientationHandlers(): void {
		// Only set up handlers on mobile/tablet devices
		if (!PlatformUtils.isMobile()) {
			return;
		}

		// Create handler for orientation changes and window resize
		const handleOrientationChange = () => {

			// Trigger a layout recalculation for open views
			this.app.workspace.getLeavesOfType(VIEW_TYPE_TIMELINE).forEach(leaf => {
				if (leaf.view instanceof TimelineView) {
					// Timeline view may need to redraw after orientation change
					void leaf.view.refresh();
				}
			});

			// Force reflow to apply new CSS media query styles
			void activeDocument.body.offsetHeight;  
		};

		// Debounced resize handler to avoid excessive recalculations
		let resizeTimeout: number | null = null;
		const handleResize = () => {
			if (resizeTimeout) {
				window.clearTimeout(resizeTimeout);
			}
			resizeTimeout = window.setTimeout(() => {
				handleOrientationChange();
			}, 150); // 150ms debounce
		};

		// Store handlers for cleanup
		this.orientationChangeHandler = handleOrientationChange;
		this.resizeHandler = handleResize;

		// Listen for orientation changes (mobile/tablet specific)
		window.addEventListener('orientationchange', this.orientationChangeHandler);

		// Also listen for window resize (works on all devices, including tablets in split-screen)
		window.addEventListener('resize', this.resizeHandler);
	}

	/**
	 * Removes orientation change and resize event listeners
	 * Called during plugin cleanup
	 */
	private cleanupMobileOrientationHandlers(): void {
		if (this.orientationChangeHandler) {
			window.removeEventListener('orientationchange', this.orientationChangeHandler);
			this.orientationChangeHandler = null;
		}

		if (this.resizeHandler) {
			window.removeEventListener('resize', this.resizeHandler);
			this.resizeHandler = null;
		}
	}
}

// Ensure this is the very last line of the file
export {};
