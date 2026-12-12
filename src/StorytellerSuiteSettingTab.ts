import {
    App,
    PluginSettingTab,
    Setting,
    Notice,
    Platform,
    TFolder,
    setIcon,
    requireApiVersion,
    SettingPage,
    TextComponent,
    type SettingDefinitionItem,
} from 'obsidian';
import StorytellerSuitePlugin from './main';
import { NewStoryModal } from './modals/NewStoryModal';
import { EditStoryModal } from './modals/EditStoryModal';
import type { StoryFolderOverrides } from './folders/FolderResolver';
import type { TimelineGroupMode } from './types';
import { MODAL_FIELD_SETS, isModalFieldVisible, setModalFieldHidden } from './modals/entity/ModalFieldVisibility';
import { getConfigurableSectionFields, getFrontmatterSectionFields } from './utils/SectionFieldPlacement';
import {
    CUSTOM_FIELD_LINK_TARGETS,
    CUSTOM_FIELD_TYPE_LABELS,
    CUSTOM_FIELD_TYPES,
    CustomFieldDefinition,
    CustomFieldType,
    checkDefaultCustomFieldNames,
    isLinkFieldType,
    validateCustomFieldKey,
} from './modals/entity/CustomFieldDefinitions';
import { FolderSuggestModal } from './modals/FolderSuggestModal';
import { CustomSheetTemplateModal } from './modals/CustomSheetTemplateModal';
import { getGettingStartedGuide, renderGuideDocument } from './tutorial/StorytellerGuideContent';
import { BUILT_IN_SHEET_TEMPLATES } from './utils/CharacterSheetTemplates';
import { setLocale, t, getAvailableLanguages, getLanguageName, isLanguageAvailable } from './i18n/strings';
import { VIEW_TYPE_DASHBOARD } from './views/DashboardView';
import { confirmWithModal } from './modals/ui/ConfirmModal';
import type { TemplateEntityType } from './templates/TemplateTypes';
import type { EntityType } from './yaml/EntitySections';
import { CalendarRegistry } from './calendar/CalendarRegistry';
import { parseReferenceDate } from './utils/DateParsing';
import { todayTextProblem } from './calendar/ReferenceToday';
import { iconColorKey, isSafeFrontmatterKey } from './utils/EntityIcon';
import { encodeShareCode, makeCalendarDocument, makeThemeDocument } from './calendar/TimelineDocuments';
import { CalendarManagerModal } from './modals/CalendarManagerModal';
import { TimelineThemeManagerModal, openActiveTimelineThemeEditor } from './modals/TimelineThemeModal';
import { PlatformUtils } from './utils/PlatformUtils';
import { importPortableFile } from './utils/PortableImport';

type TabId = 'stories' | 'dashboard' | 'modals' | 'folders' | 'timeline' | 'maps' | 'templates' | 'gallery' | 'help';

// Video walkthrough for the Help tab. Empty shows a coming-soon state.
const TUTORIAL_VIDEO_URL = 'https://www.youtube.com/watch?v=HL0i6bUpVn0';

interface TabDef { id: TabId; icon: string; label: string; }

/** Entity types whose modals honour the field toggles. */
const MODAL_CUSTOMIZABLE_ENTITY_TYPES = [
    'character', 'event', 'item', 'location', 'faction', 'culture', 'economy', 'magicSystem',
    'compendiumEntry', 'reference', 'scene', 'chapter', 'book', 'map',
] as const;

/**
 * Entity types whose body-section fields can be stored as frontmatter. Each
 * one's save path honours sectionFieldsInFrontmatter (main.ts saveX methods).
 * Faction (Group) and timeline types write through other paths and are left out.
 */
const SECTION_FIELD_ENTITY_TYPES: ReadonlyArray<EntityType> = [
    'character', 'location', 'map', 'event', 'item', 'reference', 'chapter', 'book', 'scene',
    'culture', 'economy', 'compendiumEntry', 'magicSystem',
];

/** Entity types whose modals lay out the "Default custom fields" list on creation. */
const DEFAULT_CUSTOM_FIELD_ENTITY_TYPES: readonly string[] = ['character', 'event', 'item'];

/** Entity types whose modal can ask for typed fields (matches the modal editors). */
const DEFINED_FIELD_ENTITY_TYPES: ReadonlyArray<{ value: EntityType; label: string }> = [
    { value: 'character', label: 'Character' },
    { value: 'location', label: 'Location' },
    { value: 'event', label: 'Event' },
    { value: 'item', label: 'Item' },
    { value: 'reference', label: 'Reference' },
    { value: 'chapter', label: 'Chapter' },
    { value: 'map', label: 'Map' },
    { value: 'culture', label: 'Culture' },
    { value: 'economy', label: 'Economy' },
    { value: 'magicSystem', label: 'Magic system' },
    { value: 'compendiumEntry', label: 'Compendium entry' },
    { value: 'book', label: 'Book' },
    { value: 'faction', label: 'Group' },
];

const MODAL_ENTITY_LABELS: Record<(typeof MODAL_CUSTOMIZABLE_ENTITY_TYPES)[number], string> = {
    character: 'Character',
    event: 'Event',
    item: 'Item',
    location: 'Location',
    faction: 'Group',
    culture: 'Culture',
    economy: 'Economy',
    magicSystem: 'Magic system',
    compendiumEntry: 'Compendium entry',
    reference: 'Reference',
    scene: 'Scene',
    chapter: 'Chapter',
    book: 'Book',
    map: 'Map',
};

interface ReopenableView {
    onOpen(): Promise<void> | void;
}

export class StorytellerSuiteSettingTab extends PluginSettingTab {
    plugin: StorytellerSuitePlugin;
    private activeTab: TabId = 'stories';

    private readonly TABS: TabDef[] = [
        { id: 'stories',   icon: 'book-open',       label: 'Stories'   },
        { id: 'dashboard', icon: 'layout-dashboard', label: 'Dashboard' },
        { id: 'modals',    icon: 'sliders-horizontal', label: 'Modals'    },
        { id: 'folders',   icon: 'folder',           label: 'Folders'   },
        { id: 'timeline',  icon: 'clock',            label: 'Timeline'  },
        { id: 'maps',      icon: 'map',              label: 'Maps'      },
        { id: 'templates', icon: 'file-text',        label: 'Templates' },
        { id: 'gallery',   icon: 'image',            label: 'Gallery'   },
        { id: 'help',      icon: 'circle-help',      label: 'Help'      },
    ];

    constructor(app: App, plugin: StorytellerSuitePlugin) {
        super(app, plugin);
        this.plugin = plugin;

        // Obsidian 1.13 moves settings content into a separate window. On some
        // devices the move leaves this connected container empty even though
        // the tab and its declarative definitions are registered correctly.
        // Use Obsidian's window-migration hook so recovery runs in the target
        // window after the move has completed.
        //
        // The hook is a desktop window helper, so it may be missing on mobile
        // builds (Android, Obsidian 1.15). A throw here would stop the settings
        // tab from ever being registered, leaving a blank options page
        // (issue #146), so the whole thing is guarded.
        try {
            const removeWindowMigrationListener = this.containerEl.onWindowMigrated?.(win => {
                win.setTimeout(() => {
                    if (!this.containerEl.isConnected) return;
                    const wrapper = this.containerEl.querySelector('.sts-settings-wrapper');
                    if (this.containerEl.childElementCount === 0 ||
                        (wrapper && win.getComputedStyle(wrapper).display !== 'flex')) {
                        this.renderWithGuard();
                    }
                }, 0);
            });
            if (removeWindowMigrationListener) plugin.register(removeWindowMigrationListener);
        } catch (error) {
            console.error('[STS] settings window-migration hook unavailable:', error);
        }
    }

    private declarativeContainer: HTMLElement | null = null;

    getSettingDefinitions(): SettingDefinitionItem[] {
        if (requireApiVersion('1.13.0') && Platform.isMobile) {
            const showPage = (tabId: typeof this.TABS[number]['id'], container: HTMLElement) =>
                this.renderDeclarativePage(tabId, container);
            const hidePage = (container: HTMLElement) => {
                if (this.declarativeContainer === container) this.declarativeContainer = null;
            };
            return this.TABS.map(tab => ({
                type: 'page',
                name: tab.label,
                page: () => new class extends SettingPage {
                    constructor() {
                        super();
                        this.title = tab.label;
                    }

                    display(): void {
                        showPage(tab.id, this.containerEl);
                    }

                    hide(): void {
                        hidePage(this.containerEl);
                        super.hide();
                    }
                }(),
            }));
        }
        // Desktop and older Obsidian versions use the settings tab's display().
        return [];
    }

    display(): void {
        this.renderWithGuard();
    }

    private renderDeclarativePage(tabId: TabId, containerEl: HTMLElement): void {
        this.activeTab = tabId;
        this.declarativeContainer = containerEl;
        containerEl.empty();
        containerEl.addClass('sts-settings-root');
        this.ensureSettingsCollections();
        try {
            this.renderSection(tabId, containerEl);
        } catch (error) {
            this.renderFailure(containerEl, error);
        }
    }

    private refreshSettingsView(): void {
        if (this.declarativeContainer?.isConnected) {
            this.renderDeclarativePage(this.activeTab, this.declarativeContainer);
            return;
        }
        this.renderWithGuard();
    }

    private renderWithGuard(): void {
        try {
            this.renderSettings();
        } catch (error) {
            console.error('[STS] settings display() failed:', error);
            this.renderFailure(this.containerEl, error);
        }
    }

    private renderFailure(containerEl: HTMLElement, error: unknown): void {
        const msg = error instanceof Error ? (error.stack || error.message) : String(error);
        try {
            containerEl.empty();
            containerEl.addClass('sts-settings-root');
            new Setting(containerEl).setName(t('settingsErrorHeading')).setHeading();
            containerEl.createEl('pre', {
                text: msg,
                cls: 'setting-item-description',
            });
        } catch { /* last resort: swallow */ }
    }

    private ensureSettingsCollections(): void {
        if (!Array.isArray(this.plugin.settings.stories)) {
            this.plugin.settings.stories = [];
        }
        if (!Array.isArray(this.plugin.settings.groups)) {
            this.plugin.settings.groups = [];
        }
    }

    private renderSettings(): void {
        const { containerEl } = this;
        containerEl.empty();
        containerEl.addClass('sts-settings-root');

        // Defensive: settings loaded from disk may be missing collections (older or
        // partially-migrated data). Without this guard a later `.forEach` throws and
        // the whole settings pane renders blank.
        this.ensureSettingsCollections();

        const wrapper = containerEl.createDiv('sts-settings-wrapper');
        const nav     = wrapper.createDiv('sts-settings-nav');
        const content = wrapper.createDiv('sts-settings-content');

        // Settings can migrate to a window where Obsidian has not attached
        // the plugin stylesheet. Keep the pane usable in that window.
        const view = wrapper.ownerDocument.defaultView;
        if (view?.getComputedStyle(wrapper).display !== 'flex') {
            containerEl.setCssStyles({ minBlockSize: '360px' });
            wrapper.setCssStyles({ display: 'flex', alignItems: 'flex-start', minBlockSize: '360px', inlineSize: '100%' });
            nav.setCssStyles({ display: 'flex', flexDirection: 'column', flexShrink: '0', inlineSize: '160px' });
            content.setCssStyles({ flex: '1', minInlineSize: '0' });
        }

        const tabBtns: HTMLElement[] = [];
        this.TABS.forEach(tab => {
            const btn = nav.createDiv('sts-settings-tab-btn');
            if (this.activeTab === tab.id) btn.addClass('is-active');
            setIcon(btn.createSpan('sts-tab-icon'), tab.icon);
            btn.createSpan('sts-tab-label').setText(tab.label);
            tabBtns.push(btn);
            btn.addEventListener('click', () => {
                tabBtns.forEach(b => b.removeClass('is-active'));
                btn.addClass('is-active');
                this.activeTab = tab.id;
                content.empty();
                this.renderSection(tab.id, content);
            });
        });

        this.renderSection(this.activeTab, content);
    }

    private renderSection(tabId: TabId, container: HTMLElement): void {
        try {
            switch (tabId) {
                case 'stories':   this.renderStoriesTab(container);   break;
                case 'dashboard': this.renderDashboardTab(container); break;
                case 'modals':    this.renderModalsTab(container);    break;
                case 'folders':   this.renderFoldersTab(container);   break;
                case 'timeline':  this.renderTimelineTab(container);  break;
                case 'maps':      this.renderMapsTab(container);      break;
                case 'templates': this.renderTemplatesTab(container); break;
                case 'gallery':   this.renderGalleryTab(container);   break;
                case 'help':      this.renderHelpTab(container);      break;
            }
        } catch (error) {
            // Surface a message instead of leaving the settings pane blank.
            container.empty();
            container.createEl('p', {
                text: t('settingsSectionRenderFailed', error instanceof Error ? error.message : String(error)),
                cls: 'setting-item-description'
            });
        }
    }

    // ─── Utility: inline info toggle ─────────────────────────────────────────
    private addInfoToggle(setting: Setting, infoText: string): void {
        const panel = setting.settingEl.createDiv('sts-info-panel');
        panel.setText(infoText);
        panel.addClass('is-hidden');
        setting.addExtraButton(btn => btn
            .setIcon('info')
            .setTooltip(t('moreInfo'))
            .onClick(() => panel.toggleClass('is-hidden', !panel.hasClass('is-hidden')))
        );
    }

    // ─── Utility: folder path setting ────────────────────────────────────────
    private addFolderPathSetting(
        container: HTMLElement,
        name: string,
        desc: string,
        getValue: () => string,
        setValue: (v: string) => void,
        placeholder = ''
    ): Setting {
        return new Setting(container)
            .setName(name)
            .setDesc(desc)
            .addText(text => {
                const comp = text
                    .setPlaceholder(placeholder)
                    .setValue(getValue())
                    .onChange(async (value) => {
                        setValue(value);
                        await this.plugin.saveSettings();
                    });
                let suppress = false;
                const openSuggest = () => {
                    if (suppress) return;
                    new FolderSuggestModal(
                        this.app,
                        (folderPath) => { void (async () => {
                            setValue(folderPath);
                            comp.setValue(folderPath);
                            await this.plugin.saveSettings();
                        })(); },
                        () => {
                            suppress = true;
                            window.setTimeout(() => { suppress = false; }, 300);
                            window.setTimeout(() => comp.inputEl.focus(), 0);
                        }
                    ).open();
                };
                comp.inputEl.addEventListener('keydown', (e: KeyboardEvent) => {
                    if (e.key === 'ArrowDown' || (e.ctrlKey && e.key.toLowerCase() === ' ')) {
                        e.preventDefault();
                        openSuggest();
                    }
                });
                comp.inputEl.addEventListener('focus', openSuggest);
                comp.inputEl.addEventListener('click', openSuggest);
                return comp;
            });
    }

    // ─── Utility: all vault folder paths (sorted) ────────────────────────────
    private getVaultFolderPaths(): string[] {
        const paths = this.app.vault.getAllLoadedFiles()
            .filter((file): file is TFolder => file instanceof TFolder)
            .map(folder => folder.path)
            .filter(path => path && path !== '/');
        return Array.from(new Set(paths)).sort((a, b) => a.localeCompare(b));
    }

    // ─── Utility: folder dropdown setting ────────────────────────────────────
    private addFolderDropdownSetting(
        container: HTMLElement,
        name: string,
        desc: string,
        getValue: () => string,
        setValue: (v: string) => void
    ): Setting {
        return new Setting(container)
            .setName(name)
            .setDesc(desc)
            .addDropdown(dropdown => {
                dropdown.addOption('', t('vaultRoot'));
                const folders = this.getVaultFolderPaths();
                const current = getValue();
                // Keep the saved value selectable even if that folder no longer exists.
                if (current && !folders.includes(current)) {
                    dropdown.addOption(current, t('settingsMissingFolder', current));
                }
                folders.forEach(path => { dropdown.addOption(path, path); });
                dropdown.setValue(current ?? '');
                dropdown.onChange(async (value) => {
                    setValue(value);
                    await this.plugin.saveSettings();
                });
            });
    }

    // ─── Tab: Stories ─────────────────────────────────────────────────────────
    private renderStoriesTab(container: HTMLElement): void {
        new Setting(container)
            .setName(t('language'))
            .setDesc(t('selectLanguage'))
            .addDropdown(dropdown => {
                const availableLanguages = getAvailableLanguages();
                availableLanguages.forEach(lang => { dropdown.addOption(lang, getLanguageName(lang)); });
                const currentLang = isLanguageAvailable(this.plugin.settings.language)
                    ? this.plugin.settings.language : 'en';
                dropdown.setValue(currentLang);
                dropdown.onChange(async (value) => {
                    this.plugin.settings.language = value;
                    await this.plugin.saveSettings();
                    setLocale(value);
                    new Notice(t('languageChanged'));
                    this.refreshSettingsView();
                });
            });

        new Setting(container).setName(t('stories')).setHeading();

        this.plugin.settings.stories.forEach(story => {
            const isActive = this.plugin.settings.activeStoryId === story.id;
            new Setting(container)
                .setName(story.name)
                .setDesc(story.description || '')
                .addButton(btn => btn
                    .setButtonText(isActive ? t('active') : t('setActive'))
                    .setCta()
                    .setDisabled(isActive)
                    .onClick(async () => {
                        await this.plugin.setActiveStory(story.id);
                        this.refreshSettingsView();
                    })
                )
                .addExtraButton(btn => btn
                    .setIcon('pencil')
                    .setTooltip(t('editStory'))
                    .onClick(async () => {
                        const existingNames = this.plugin.settings.stories.map(s => s.name);
                        new EditStoryModal(
                            this.app, this.plugin, story, existingNames,
                            async (name: string, description?: string, folderOverrides?: StoryFolderOverrides) => {
                                await this.plugin.updateStory(story.id, name, description, folderOverrides);
                                this.refreshSettingsView();
                            }
                        ).open();
                    })
                )
                .addExtraButton(btn => btn
                    .setIcon('trash')
                    .setTooltip(t('delete'))
                    .onClick(async () => {
                        if (await confirmWithModal(this.app, {
                            title: t('delete'),
                            body: t('confirmDeleteStory', story.name),
                            confirmText: t('delete')
                        })) {
                            this.plugin.settings.stories = this.plugin.settings.stories.filter(s => s.id !== story.id);
                            if (this.plugin.settings.activeStoryId === story.id) {
                                this.plugin.settings.activeStoryId = this.plugin.settings.stories[0]?.id || '';
                            }
                            await this.plugin.saveSettings();
                            this.refreshSettingsView();
                        }
                    })
                );
        });

        new Setting(container)
            .addButton(btn => btn
                .setButtonText(t('createNewStory'))
                .setCta()
                .onClick(async () => {
                    const existingNames = this.plugin.settings.stories.map(s => s.name);
                    new NewStoryModal(
                        this.app, this.plugin, existingNames,
                        async (name: string, description?: string) => {
                            await this.plugin.createStory(name, description);
                            this.refreshSettingsView();
                        }
                    ).open();
                })
            );

        new Setting(container)
            .setName(t('storyDiscovery'))
            .setDesc(t('scanVaultDesc'))
            .addButton(btn => btn
                .setButtonText(t('refreshDiscovery'))
                .setTooltip(t('scanVaultDesc'))
                .onClick(async () => {
                    btn.setDisabled(true);
                    try {
                        await this.plugin.refreshStoryDiscovery();
                    } finally {
                        btn.setDisabled(false);
                        this.refreshSettingsView();
                    }
                })
            );
    }

    // ─── Tab: Dashboard ───────────────────────────────────────────────────────

    private renderDashboardTab(container: HTMLElement): void {
        new Setting(container).setName(t('settingsWritingGoal')).setHeading();

        new Setting(container)
            .setName(t('settingsDailyWritingGoal'))
            .setDesc(t('settingsDailyWritingGoalDesc'))
            .addText(text => text
                .setPlaceholder('1000')
                .setValue(String(this.plugin.settings.dailyWordCountGoal ?? 0))
                .onChange(async (value) => {
                    const n = parseInt(value, 10);
                    const goal = isNaN(n) || n < 0 ? 0 : n;
                    if (this.plugin.wordTracker) {
                        await this.plugin.wordTracker.setDailyGoal(goal);
                    } else {
                        this.plugin.settings.dailyWordCountGoal = goal;
                        await this.plugin.saveSettings();
                    }
                })
            );

        new Setting(container)
            .setName(t('settingsWritingGoalFolders'))
            .setDesc(t('settingsWritingGoalFoldersDesc'))
            .addTextArea(text => {
                text
                    .setPlaceholder('Drafts\nmanuscript/scenes')
                    .setValue((this.plugin.settings.dailyWordCountGoalFolders || []).join('\n'))
                    .onChange(async (value) => {
                        const folders = value
                            .split(/\r?\n/)
                            .map(folder => folder.trim())
                            .filter(Boolean);
                        if (this.plugin.wordTracker) {
                            await this.plugin.wordTracker.setDailyGoalFolders(folders);
                        } else {
                            this.plugin.settings.dailyWordCountGoalFolders = folders;
                            await this.plugin.saveSettings();
                        }
                    });
                text.inputEl.rows = 3;
            });

        new Setting(container)
            .setName(t('settingsAccentBorders'))
            .setDesc(t('settingsAccentBordersDesc'))
            .addToggle(toggle => toggle
                .setValue(!!this.plugin.settings.dashboardAccentBorders)
                .onChange(async (value) => {
                    this.plugin.settings.dashboardAccentBorders = value;
                    await this.plugin.saveSettings();
                    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_DASHBOARD);
                    await Promise.all(leaves.map(async (leaf) => {
                        const view = leaf.view as unknown as Partial<ReopenableView>;
                        if (typeof view.onOpen === 'function') {
                            await view.onOpen();
                        }
                    }));
                })
            );

        new Setting(container).setName(t('settingsInterface')).setHeading();

        new Setting(container)
            .setName(t('settingsInterfaceLayout'))
            .setDesc(t('settingsInterfaceLayoutDesc'))
            .addDropdown(dropdown => dropdown
                .addOption('auto', t('settingsLayoutAuto'))
                .addOption('desktop', t('settingsLayoutDesktop'))
                .addOption('tablet', t('settingsLayoutTablet'))
                .addOption('phone', t('settingsLayoutPhone'))
                .setValue(this.plugin.settings.interfaceMode ?? 'auto')
                .onChange(async (value) => {
                    const mode = value as import('./utils/PlatformUtils').InterfaceLayoutOverride;
                    this.plugin.settings.interfaceMode = mode;
                    PlatformUtils.setLayoutOverride(mode);
                    await this.plugin.saveSettings();
                })
            );

        new Setting(container).setName(t('compile')).setHeading();

        new Setting(container)
            .setName(t('settingsCustomJsSteps'))
            .setDesc(t('settingsCustomJsStepsDesc'))
            .addToggle(toggle => toggle
                .setValue(!!this.plugin.settings.enableCustomCompileJs)
                .onChange(async (value) => {
                    this.plugin.settings.enableCustomCompileJs = value;
                    await this.plugin.saveSettings();
                    if (value) {
                        new Notice(t('settingsCustomJsStepsOn'));
                    }
                })
            );

        new Setting(container).setName(t('dashboardTabVisibility')).setHeading();
        new Setting(container).setDesc(t('dashboardTabVisibilityDesc'));

        const availableTabs = [
            { id: 'characters',   name: t('characters') },
            { id: 'locations',    name: t('locations') },
            { id: 'events',       name: t('timeline') },
            { id: 'items',        name: t('items') },
            { id: 'maps',         name: t('maps') },
            { id: 'network',      name: t('networkGraph') },
            { id: 'gallery',      name: t('gallery') },
            { id: 'groups',       name: t('groups') },
            { id: 'references',   name: t('references') },
            { id: 'writing',      name: t('writing') },
            { id: 'compile',      name: t('compile') },
            { id: 'chapters',     name: t('chapters') },
            { id: 'scenes',       name: t('scenes') },
            { id: 'cultures',     name: t('cultures') },
            { id: 'economies',    name: t('economies') },
            { id: 'magicsystems', name: t('magicSystems') },
            { id: 'compendium',   name: 'Compendium' },
            { id: 'books',        name: 'Books' },
            { id: 'campaign',     name: 'Campaign' },
            { id: 'templates',    name: t('templates') },
            { id: 'analytics',    name: t('analytics') }
        ];

        availableTabs.forEach(tab => {
            const hiddenTabs = this.plugin.settings.hiddenDashboardTabs || [];
            const isVisible = !hiddenTabs.includes(tab.id);
            new Setting(container)
                .setName(tab.name)
                .addToggle(toggle => toggle
                    .setValue(isVisible)
                    .setTooltip(isVisible ? t('tabIsVisible') : t('tabIsHidden'))
                    .onChange(async (value) => {
                        const hidden = this.plugin.settings.hiddenDashboardTabs || [];
                        if (value) {
                            this.plugin.settings.hiddenDashboardTabs = hidden.filter(id => id !== tab.id);
                        } else {
                            if (!hidden.includes(tab.id)) {
                                this.plugin.settings.hiddenDashboardTabs = [...hidden, tab.id];
                            }
                        }
                        await this.plugin.saveSettings();
                        const noticeText = value ? t('tabShown', tab.name) : t('tabHidden', tab.name);
                        new Notice(noticeText + t('refreshDashboardToSeeChanges'));
                    })
                );
        });

    }

    /**
     * One toggle per body-section field of a type. On: the field is stored as a
     * frontmatter property (Bases and Properties can query it). Off: a body section.
     */
    private renderSectionFieldToggles(container: HTMLElement, entityType: EntityType): void {
        const fields = getConfigurableSectionFields(entityType);
        if (fields.length === 0) return;
        container.createEl('p', {
            cls: 'setting-item-description',
            text: t('settingsSectionFieldsIntro'),
        });
        const configured = getFrontmatterSectionFields(this.plugin.settings.sectionFieldsInFrontmatter, entityType);
        for (const { field, sectionName } of fields) {
            new Setting(container)
                .setName(t('settingsStoreAsProperty', sectionName))
                .addToggle(toggle => toggle
                    .setValue(configured.includes(field))
                    .setTooltip(configured.includes(field) ? t('settingsStoredAsProperty') : t('settingsStoredAsSection'))
                    .onChange(async (value) => {
                        const current = getFrontmatterSectionFields(this.plugin.settings.sectionFieldsInFrontmatter, entityType);
                        const next = value
                            ? [...current.filter(name => name !== field), field]
                            : current.filter(name => name !== field);
                        const map = { ...(this.plugin.settings.sectionFieldsInFrontmatter ?? {}) };
                        if (next.length > 0) map[entityType] = next;
                        else delete map[entityType];
                        this.plugin.settings.sectionFieldsInFrontmatter = map;
                        // Remember fields switched off, so their property copies move back into
                        // the body on save; hand-written properties on other fields are untouched.
                        const released = { ...(this.plugin.settings.sectionFieldsReleasedToBody ?? {}) };
                        const releasedForType = (released[entityType] ?? []).filter(name => name !== field);
                        if (!value) releasedForType.push(field);
                        if (releasedForType.length > 0) released[entityType] = releasedForType;
                        else delete released[entityType];
                        this.plugin.settings.sectionFieldsReleasedToBody = released;
                        await this.plugin.saveSettings();
                    })
                );
        }
    }

    // ─── Tab: Modals ──────────────────────────────────────────────────────────
    private renderModalsTab(container: HTMLElement): void {
        container.createEl('p', {
            text: t('settingsModalFieldsIntro'),
            cls: 'setting-item-description'
        });
        container.createEl('p', {
            text: t('settingsHiddenSectionsNote'),
            cls: 'setting-item-description'
        });

        for (const entityType of MODAL_CUSTOMIZABLE_ENTITY_TYPES) {
            new Setting(container).setName(MODAL_ENTITY_LABELS[entityType]).setHeading();

            let lastGroup: string | undefined;
            for (const field of MODAL_FIELD_SETS[entityType] ?? []) {
                if (field.group && field.group !== lastGroup) {
                    container.createEl('p', { cls: 'setting-item-description', text: field.group });
                    lastGroup = field.group;
                }
                const isVisible = isModalFieldVisible(
                    this.plugin.settings.hiddenModalFields,
                    entityType,
                    field.key
                );
                new Setting(container)
                    .setName(field.label)
                    .setDesc(field.description ?? '')
                    .addToggle(toggle => toggle
                        .setValue(isVisible)
                        .setTooltip(isVisible ? t('settingsFieldShown') : t('settingsFieldHidden'))
                        .onChange(async (shown) => {
                            this.plugin.settings.hiddenModalFields = setModalFieldHidden(
                                this.plugin.settings.hiddenModalFields,
                                entityType,
                                field.key,
                                !shown
                            );
                            await this.plugin.saveSettings();
                        })
                    );
            }

            if (SECTION_FIELD_ENTITY_TYPES.includes(entityType)) {
                this.renderSectionFieldToggles(container, entityType);
            }

            if (DEFAULT_CUSTOM_FIELD_ENTITY_TYPES.includes(entityType)) {
                const defaults = this.plugin.settings.defaultCustomFields?.[entityType] ?? [];
                const defaultsSetting = new Setting(container)
                    .setName(t('settingsDefaultCustomFields'))
                    .setDesc(t('settingsDefaultCustomFieldsDesc', MODAL_ENTITY_LABELS[entityType].toLowerCase()))
                    .addTextArea(text => {
                        text.setPlaceholder(t('settingsOneFieldPerLine'))
                            .setValue(defaults.join('\n'))
                            .onChange(async (value) => {
                                const check = checkDefaultCustomFieldNames(
                                    entityType,
                                    value.split('\n'),
                                    this.plugin.getCustomFieldDefinitions(entityType),
                                    this.plugin.getSectionFrontmatterFields(entityType)
                                );
                                for (const refused of check.rejected) {
                                    new Notice(t('settingsDefaultFieldRefused', refused.name, refused.problem));
                                }
                                const names = check.accepted;
                                const map = { ...(this.plugin.settings.defaultCustomFields ?? {}) };
                                if (names.length > 0) map[entityType] = names;
                                else delete map[entityType];
                                this.plugin.settings.defaultCustomFields = map;
                                await this.plugin.saveSettings();
                            });
                        text.inputEl.rows = 4;
                    });
                this.addInfoToggle(defaultsSetting,
                    'Custom fields are written as ordinary frontmatter properties when "Custom fields mode" is set to flatten, ' +
                    'which is the default. A field named intent becomes an intent: property on the note, editable from ' +
                    'Obsidian\'s own Properties panel and queryable from Bases and Dataview.'
                );
            }
        }

        this.renderDefinedFieldsSettings(container);
    }

    /** Typed fields the entity modals ask for, per entity type (issue #138). */
    private renderDefinedFieldsSettings(container: HTMLElement): void {
        new Setting(container).setName(t('settingsDefinedFields')).setHeading();
        container.createEl('p', {
            text: t('settingsDefinedFieldsIntro'),
            cls: 'setting-item-description'
        });

        const host = container.createDiv();
        let selected: EntityType = 'character';
        const render = (): void => {
            host.empty();
            new Setting(host)
                .setName(t('settingsEntityType'))
                .addDropdown(dropdown => {
                    for (const option of DEFINED_FIELD_ENTITY_TYPES) {
                        dropdown.addOption(option.value, option.label);
                    }
                    dropdown.setValue(selected).onChange(value => {
                        selected = value as EntityType;
                        render();
                    });
                });
            this.renderDefinedFieldRows(host, selected, render);
        };
        render();
    }

    private renderDefinedFieldRows(host: HTMLElement, entityType: EntityType, rerender: () => void): void {
        const current = (): CustomFieldDefinition[] =>
            [...(this.plugin.settings.customFieldDefinitions?.[entityType] ?? [])];
        const persist = async (next: CustomFieldDefinition[]): Promise<void> => {
            const map = { ...(this.plugin.settings.customFieldDefinitions ?? {}) };
            if (next.length > 0) map[entityType] = next;
            else delete map[entityType];
            this.plugin.settings.customFieldDefinitions = map;
            await this.plugin.saveSettings();
        };
        const update = async (index: number, patch: Partial<CustomFieldDefinition>): Promise<void> => {
            const next = current();
            if (!next[index]) return;
            next[index] = { ...next[index], ...patch };
            await persist(next);
            rerender();
        };

        const list = current();
        if (list.length === 0) {
            host.createEl('p', { cls: 'setting-item-description', text: t('settingsNoDefinedFields') });
        }

        list.forEach((definition, index) => {
            const setting = new Setting(host).setName(t('settingsFieldNumber', index + 1));

            setting.addText(text => {
                text.setPlaceholder(t('settingsPropertyName'))
                    .setValue(definition.key)
                    .onChange(async (value) => {
                        const key = value.trim();
                        const taken = current().filter((_, i) => i !== index).map(d => d.key);
                        // Only a valid name is saved. The error is shown when the field is left.
                        if (key !== '' && validateCustomFieldKey(key, entityType, taken) !== null) return;
                        const next = current();
                        if (!next[index]) return;
                        next[index] = { ...next[index], key };
                        await persist(next);
                    });
                text.inputEl.addEventListener('blur', () => {
                    const key = (current()[index]?.key ?? '');
                    const taken = current().filter((_, i) => i !== index).map(d => d.key);
                    const error = validateCustomFieldKey(text.getValue().trim(), entityType, taken);
                    if (error && text.getValue().trim() !== '') {
                        new Notice(error);
                        text.setValue(key);
                    }
                });
            });

            setting.addText(text => text
                .setPlaceholder(t('settingsLabelOptional'))
                .setValue(definition.label ?? '')
                .onChange(async (value) => {
                    const next = current();
                    if (!next[index]) return;
                    const edited: CustomFieldDefinition = { ...next[index] };
                    delete edited.label;
                    const label = value.trim();
                    if (label) edited.label = label;
                    next[index] = edited;
                    await persist(next);
                }));

            setting.addDropdown(dropdown => {
                for (const type of CUSTOM_FIELD_TYPES) {
                    dropdown.addOption(type, CUSTOM_FIELD_TYPE_LABELS[type]);
                }
                dropdown.setValue(definition.type).onChange(async (value) => {
                    const type = value as CustomFieldType;
                    const patch: Partial<CustomFieldDefinition> = { type };
                    if (isLinkFieldType(type) && !definition.target) patch.target = 'character';
                    await update(index, patch);
                });
            });

            if (isLinkFieldType(definition.type)) {
                setting.addDropdown(dropdown => {
                    for (const target of CUSTOM_FIELD_LINK_TARGETS) {
                        dropdown.addOption(target.value, target.label);
                    }
                    dropdown.setValue(definition.target ?? 'character').onChange(async (value) => {
                        await update(index, { target: value });
                    });
                });
            }

            setting.addExtraButton(button => button
                .setIcon('arrow-up')
                .setTooltip(t('moveUp'))
                .setDisabled(index === 0)
                .onClick(async () => {
                    const next = current();
                    [next[index - 1], next[index]] = [next[index], next[index - 1]];
                    await persist(next);
                    rerender();
                }));
            setting.addExtraButton(button => button
                .setIcon('arrow-down')
                .setTooltip(t('moveDown'))
                .setDisabled(index === list.length - 1)
                .onClick(async () => {
                    const next = current();
                    [next[index], next[index + 1]] = [next[index + 1], next[index]];
                    await persist(next);
                    rerender();
                }));
            setting.addExtraButton(button => button
                .setIcon('trash')
                .setTooltip(t('settingsRemoveField'))
                .onClick(async () => {
                    const next = current().filter((_, i) => i !== index);
                    await persist(next);
                    rerender();
                }));
        });

        new Setting(host).addButton(button => button
            .setButtonText(t('settingsAddField'))
            .setIcon('plus')
            .onClick(async () => {
                // A blank row is kept until it is named, and ignored at runtime until then.
                await persist([...current(), { key: '', type: 'text' }]);
                rerender();
            }));
    }

    // ─── Tab: Folders ─────────────────────────────────────────────────────────
    private renderFoldersTab(container: HTMLElement): void {
        // ── Custom entity folders ──
        new Setting(container).setName(t('useCustomEntityFolders')).setHeading();

        const customToggleSetting = new Setting(container)
            .setName(t('useCustomEntityFolders'))
            .setDesc(t('useCustomFoldersDesc'))
            .addToggle(toggle => toggle
                .setValue(!!this.plugin.settings.enableCustomEntityFolders)
                .onChange(async (value) => {
                    this.plugin.settings.enableCustomEntityFolders = value;
                    await this.plugin.saveSettings();
                    if (value) {
                        await this.plugin.autoDetectCustomEntityFolders();
                        const paths = [
                            this.plugin.settings.storyRootFolderTemplate,
                            this.plugin.settings.characterFolderPath,
                            this.plugin.settings.locationFolderPath,
                            this.plugin.settings.eventFolderPath,
                            this.plugin.settings.itemFolderPath,
                            this.plugin.settings.referenceFolderPath,
                            this.plugin.settings.chapterFolderPath,
                            this.plugin.settings.sceneFolderPath,
                            this.plugin.settings.cultureFolderPath,
                            this.plugin.settings.economyFolderPath,
                            this.plugin.settings.factionFolderPath,
                            this.plugin.settings.magicSystemFolderPath,
                            this.plugin.settings.groupFolderPath,
                            this.plugin.settings.bookFolderPath,
                            this.plugin.settings.sessionsFolderPath,
                            this.plugin.settings.eraFolderPath,
                            this.plugin.settings.trackFolderPath,
                            this.plugin.settings.branchFolderPath,
                        ];
                        const hasStoryPlaceholder = paths.some(p => (p || '').match(/\{story(Name|Slug|Id)\}/i));
                        if (hasStoryPlaceholder && !this.plugin.settings.activeStoryId) {
                            const banner = container.createDiv({ cls: 'mod-warning' });
                            banner.setCssStyles({ marginTop: '8px' });
                            banner.setText(t('customFoldersPlaceholderWarning'));
                        } else {
                            await this.plugin.refreshCustomFolderDiscovery();
                        }
                    }
                    this.refreshSettingsView();
                })
            );
        this.addInfoToggle(customToggleSetting,
            'Enable per-entity folder paths with optional {storyName}, {storySlug}, or {storyId} placeholders. ' +
            'Leave a path empty to fall back to the story root. ' +
            'Use "Preview resolved folders" to verify paths before saving content.'
        );

        if (this.plugin.settings.enableCustomEntityFolders) {
            // These paths are global. Without a story placeholder every story writes
            // into the same folders, so a second story silently lands on top of the
            // first one's entities. Say so instead of letting it happen quietly.
            const configuredPaths = [
                this.plugin.settings.storyRootFolderTemplate,
                this.plugin.settings.characterFolderPath,
                this.plugin.settings.locationFolderPath,
                this.plugin.settings.eventFolderPath,
                this.plugin.settings.itemFolderPath,
                this.plugin.settings.referenceFolderPath,
                this.plugin.settings.chapterFolderPath,
                this.plugin.settings.sceneFolderPath,
                this.plugin.settings.mapFolderPath,
                this.plugin.settings.cultureFolderPath,
                this.plugin.settings.economyFolderPath,
                this.plugin.settings.factionFolderPath,
                this.plugin.settings.magicSystemFolderPath,
                this.plugin.settings.groupFolderPath,
                this.plugin.settings.bookFolderPath,
                this.plugin.settings.sessionsFolderPath,
                this.plugin.settings.eraFolderPath,
                this.plugin.settings.trackFolderPath,
                this.plugin.settings.branchFolderPath,
            ].filter((p): p is string => Boolean(p && p.trim()));
            const hasStoryPlaceholder = configuredPaths.some(p => /\{story(Name|Slug|Id)\}/i.test(p));
            if (configuredPaths.length > 0 && !hasStoryPlaceholder && this.plugin.settings.stories.length > 1) {
                const shared = container.createDiv({ cls: 'mod-warning sts-shared-folder-warning' });
                shared.setText(
                    'These folder paths contain no {storyName}, {storySlug}, or {storyId} placeholder, ' +
                    'so all ' + this.plugin.settings.stories.length + ' of your stories read and write the same folders. ' +
                    'Add a placeholder to a path (for example Stories/{storyName}/Characters), or set a folder ' +
                    'layout on the individual story, to keep each story separate.'
                );
            }

            new Setting(container)
                .setName(t('previewResolvedFolders'))
                .setDesc(t('previewFoldersDesc'))
                .addButton(btn => btn
                    .setButtonText(t('previewBtn'))
                    .onClick(() => {
                        const resolver = this.plugin.getFolderResolver() || null;
                        if (!resolver) return;
                        const results = resolver.resolveAll();
                        const table = container.createEl('pre', { cls: 'sts-folder-preview' });
                        const lines: string[] = [];
                        for (const [k, v] of Object.entries(results as Record<string, { path?: string; error?: string }>)) {
                            lines.push(`${k.padEnd(12)}: ${v.path || v.error || '—'}`);
                        }
                        table.setText(lines.join('\n'));
                    }));

            this.addFolderPathSetting(container,
                t('storyRootFolderOptional'), t('storyRootDesc'),
                () => this.plugin.settings.storyRootFolderTemplate || '',
                v => { this.plugin.settings.storyRootFolderTemplate = v; },
                t('storyRootFolderPh')
            );
            this.addFolderPathSetting(container,
                t('charactersFolder'), t('charactersFolderDesc'),
                () => this.plugin.settings.characterFolderPath || '',
                v => { this.plugin.settings.characterFolderPath = v; },
                t('charactersFolderPh')
            );
            this.addFolderPathSetting(container,
                t('locationsFolder'), t('locationsFolderDesc'),
                () => this.plugin.settings.locationFolderPath || '',
                v => { this.plugin.settings.locationFolderPath = v; },
                t('locationsFolderPh')
            );
            this.addFolderPathSetting(container,
                t('eventsFolder'), t('eventsFolderDesc'),
                () => this.plugin.settings.eventFolderPath || '',
                v => { this.plugin.settings.eventFolderPath = v; },
                t('eventsFolderPh')
            );
            this.addFolderPathSetting(container,
                t('itemsFolder'), t('itemsFolderDesc'),
                () => this.plugin.settings.itemFolderPath || '',
                v => { this.plugin.settings.itemFolderPath = v; },
                t('itemsFolderPh')
            );
            this.addFolderPathSetting(container,
                t('referencesFolder'), t('referencesFolderDesc'),
                () => this.plugin.settings.referenceFolderPath || '',
                v => { this.plugin.settings.referenceFolderPath = v; },
                t('referencesFolderPh')
            );
            this.addFolderPathSetting(container,
                t('scenesFolder'), t('scenesFolderDesc'),
                () => this.plugin.settings.sceneFolderPath || '',
                v => { this.plugin.settings.sceneFolderPath = v; },
                t('scenesFolderPh')
            );
            this.addFolderPathSetting(container,
                t('chaptersFolder'), t('chaptersFolderDesc'),
                () => this.plugin.settings.chapterFolderPath || '',
                v => { this.plugin.settings.chapterFolderPath = v; },
                t('chaptersFolderPh')
            );
            this.addFolderPathSetting(container,
                'Books folder',
                'Custom folder path for book vault files. Supports {storyName}, {storySlug}, {storyId}. Tip: set Chapters to MyWorld/{storyName}/{bookName}/Chapters and Scenes to MyWorld/{storyName}/{bookName}/Scenes to automatically organise story assets per book.',
                () => this.plugin.settings.bookFolderPath || '',
                v => { this.plugin.settings.bookFolderPath = v; },
                'e.g. MyWorld/Stories/{storyName}/Books'
            );
            this.addFolderPathSetting(container,
                t('culturesFolder'), t('culturesFolderDesc'),
                () => this.plugin.settings.cultureFolderPath || '',
                v => { this.plugin.settings.cultureFolderPath = v; },
                t('culturesFolderPh')
            );
            this.addFolderPathSetting(container,
                t('economiesFolder'), t('economiesFolderDesc'),
                () => this.plugin.settings.economyFolderPath || '',
                v => { this.plugin.settings.economyFolderPath = v; },
                t('economiesFolderPh')
            );
            this.addFolderPathSetting(container,
                t('factionsFolder'), t('factionsFolderDesc'),
                () => this.plugin.settings.factionFolderPath || '',
                v => { this.plugin.settings.factionFolderPath = v; },
                t('factionsFolderPh')
            );
            this.addFolderPathSetting(container,
                t('magicSystemsFolder'), t('magicSystemsFolderDesc'),
                () => this.plugin.settings.magicSystemFolderPath || '',
                v => { this.plugin.settings.magicSystemFolderPath = v; },
                t('magicSystemsFolderPh')
            );
            this.addFolderPathSetting(container,
                'Groups folder',
                'Custom folder path for group vault files. Supports {storyName}, {storySlug}, {storyId}.',
                () => this.plugin.settings.groupFolderPath || '',
                v => { this.plugin.settings.groupFolderPath = v; },
                'e.g. MyWorld/Groups'
            );
            this.addFolderPathSetting(container,
                'Sessions folder',
                'Custom folder path for campaign session files. Supports {storyName}, {storySlug}, {storyId}.',
                () => this.plugin.settings.sessionsFolderPath || '',
                v => { this.plugin.settings.sessionsFolderPath = v; },
                'e.g. MyWorld/Stories/{storyName}/Sessions'
            );
            this.addFolderPathSetting(container,
                'Eras folder',
                'Custom folder path for timeline era files. Supports {storyName}, {storySlug}, {storyId}.',
                () => this.plugin.settings.eraFolderPath || '',
                v => { this.plugin.settings.eraFolderPath = v; },
                'e.g. MyWorld/Stories/{storyName}/Eras'
            );
            this.addFolderPathSetting(container,
                'Tracks folder',
                'Custom folder path for timeline track files. Supports {storyName}, {storySlug}, {storyId}.',
                () => this.plugin.settings.trackFolderPath || '',
                v => { this.plugin.settings.trackFolderPath = v; },
                'e.g. MyWorld/Stories/{storyName}/Tracks'
            );
            this.addFolderPathSetting(container,
                'Branches folder',
                'Custom folder path for timeline branch files. Supports {storyName}, {storySlug}, {storyId}.',
                () => this.plugin.settings.branchFolderPath || '',
                v => { this.plugin.settings.branchFolderPath = v; },
                'e.g. MyWorld/Stories/{storyName}/Branches'
            );
        }

        // ── One Story Mode ──
        new Setting(container).setName(t('oneStoryMode')).setHeading();

        const oneStoryModeSetting = new Setting(container)
            .setName(t('oneStoryMode'))
            .setDesc(t('oneStoryModeDesc'))
            .addToggle(toggle => toggle
                .setValue(!!this.plugin.settings.enableOneStoryMode)
                .onChange(async (value) => {
                    this.plugin.settings.enableOneStoryMode = value;
                    await this.plugin.saveSettings();
                    if (value) await this.plugin.initializeOneStoryModeIfNeeded();
                    this.refreshSettingsView();
                })
            );
        this.addInfoToggle(oneStoryModeSetting,
            'One Story Mode flattens the folder structure — all entity folders live directly under a single base folder ' +
            'instead of StorytellerSuite/Stories/{storyName}/…. Ideal if you only ever work on one project at a time.'
        );

        if (!this.plugin.settings.enableCustomEntityFolders && this.plugin.settings.enableOneStoryMode) {
            // Handled manually because of path normalization + initializeOneStoryModeIfNeeded
            new Setting(container)
                .setName(t('oneStoryBaseFolder'))
                .setDesc(t('oneStoryBaseFolderDesc'))
                .addText(text => {
                    const comp = text
                        .setPlaceholder(t('oneStoryBaseFolderPh'))
                        .setValue(this.plugin.settings.oneStoryBaseFolder || 'StorytellerSuite')
                        .onChange(async (value) => {
                            const normalized = (value && value.trim() === '/') ? '' : (value || 'StorytellerSuite');
                            this.plugin.settings.oneStoryBaseFolder = normalized;
                            await this.plugin.saveSettings();
                            await this.plugin.initializeOneStoryModeIfNeeded();
                        });
                    let suppress = false;
                    const openSuggest = () => {
                        if (suppress) return;
                        new FolderSuggestModal(
                            this.app,
                            (folderPath) => { void (async () => {
                                const chosen = (!folderPath || folderPath === '/') ? '' : folderPath;
                                this.plugin.settings.oneStoryBaseFolder = chosen || 'StorytellerSuite';
                                comp.setValue(chosen);
                                await this.plugin.saveSettings();
                                await this.plugin.initializeOneStoryModeIfNeeded();
                            })(); },
                            () => {
                                suppress = true;
                                window.setTimeout(() => { suppress = false; }, 300);
                                window.setTimeout(() => comp.inputEl.focus(), 0);
                            }
                        ).open();
                    };
                    comp.inputEl.addEventListener('keydown', (e: KeyboardEvent) => {
                        if (e.key === 'ArrowDown' || (e.ctrlKey && e.key.toLowerCase() === ' ')) {
                            e.preventDefault();
                            openSuggest();
                        }
                    });
                    comp.inputEl.addEventListener('focus', openSuggest);
                    comp.inputEl.addEventListener('click', openSuggest);
                    return comp;
                });
        }
    }

    // ─── Tab: Timeline ────────────────────────────────────────────────────────
    private renderTimelineTab(container: HTMLElement): void {
        this.renderTimelineStorageSection(container);

        new Setting(container).setName(t('timelineAndParsing')).setHeading();

        const calendarRegistry = new CalendarRegistry(this.plugin);
        const activeCalendar = calendarRegistry.getActiveCalendar();
        const activeTheme = calendarRegistry.getActiveTheme();

        new Setting(container)
            .setName(t('settingsDatingSystem'))
            .setDesc(t('settingsDatingSystemDesc'))
            .addDropdown(dropdown => {
                for (const calendar of calendarRegistry.listCalendars()) dropdown.addOption(calendar.id, calendar.name);
                dropdown.setValue(activeCalendar.id).onChange(async id => {
                    await calendarRegistry.setActiveCalendar(id);
                    new Notice(t('settingsDatingChanged', calendarRegistry.getActiveCalendar().name));
                });
            })
            .addButton(button => button
                .setButtonText(t('settingsManageCalendars'))
                .setTooltip(t('settingsManageCalendarsDesc'))
                .onClick(() => {
                    new CalendarManagerModal(this.app, this.plugin, () => this.refreshSettingsView()).open();
                }))
            .addExtraButton(button => button.setIcon('copy').setTooltip(t('settingsCopyCalendarShareCode')).onClick(() => { void (async () => {
                await navigator.clipboard.writeText(encodeShareCode(makeCalendarDocument(calendarRegistry.getActiveCalendar())));
                new Notice(t('settingsCalendarShareCopied'));
            })(); }));

        new Setting(container)
            .setName(t('settingsTimelineTheme'))
            .setDesc(t('settingsTimelineThemeDesc'))
            .addDropdown(dropdown => {
                for (const theme of calendarRegistry.listThemes()) dropdown.addOption(theme.id, theme.name);
                dropdown.setValue(activeTheme.id).onChange(async id => {
                    await calendarRegistry.setActiveTheme(id);
                    new Notice(t('settingsThemeChanged', calendarRegistry.getActiveTheme().name));
                });
            })
            .addButton(button => button
                .setButtonText(t('settingsManageThemes'))
                .setTooltip(t('settingsManageThemesDesc'))
                .onClick(() => {
                    new TimelineThemeManagerModal(this.app, this.plugin, () => this.refreshSettingsView()).open();
                }))
            .addExtraButton(button => button.setIcon('pencil').setTooltip(t('settingsEditThisTheme')).onClick(() => {
                openActiveTimelineThemeEditor(this.app, this.plugin, () => this.refreshSettingsView());
            }))
            .addExtraButton(button => button.setIcon('copy').setTooltip(t('settingsCopyThemeShareCode')).onClick(() => { void (async () => {
                await navigator.clipboard.writeText(encodeShareCode(makeThemeDocument(calendarRegistry.getActiveTheme())));
                new Notice(t('settingsThemeShareCopied'));
            })(); }));

        const activeStory = this.plugin.getActiveStory();
        if (activeStory) {
            const inherited = this.plugin.settings.customTodayISO?.trim();
            new Setting(container)
                .setName(t('settingsTodayForStory'))
                .setDesc(t('settingsTodayForStoryDesc', activeStory.name, inherited ? t('settingsDefaultCustomTodayNamed', inherited) : t('settingsSystemDate')))
                .addText(text => {
                    text.setPlaceholder(inherited || t('settingsSystemDateShort'))
                        .setValue(activeStory.customToday || '')
                        .onChange(async (value) => {
                            await this.plugin.setStoryToday(activeStory.id, value);
                        });
                    // Checked once the field is left, not per keystroke: "2026-0" is unreadable on the way to a good date.
                    text.inputEl.addEventListener('blur', () => {
                        const problem = todayTextProblem(text.getValue(), activeCalendar);
                        if (problem) new Notice(t('settingsTodayProblem', problem));
                    });
                })
                .addExtraButton(btn => btn
                    .setIcon('reset')
                    .setTooltip(t('settingsUseDefaultToday'))
                    .onClick(async () => {
                        await this.plugin.setStoryToday(activeStory.id, undefined);
                        this.refreshSettingsView();
                    }));
        }

        let portableImport = '';
        new Setting(container)
            .setName(t('settingsImportDatingOrTheme'))
            .setDesc(t('settingsImportDatingOrThemeDesc'))
            .addTextArea(text => text.setPlaceholder('Storyteller:cal:1:...').onChange(value => { portableImport = value; }))
            .addButton(button => button.setButtonText(t('importBtn')).setCta().onClick(async () => {
                try {
                    const imported = await calendarRegistry.importText(portableImport, 'copy');
                    new Notice(imported.kind === 'storyteller-calendar' ? t('settingsDatingImported') : t('settingsThemeImported'));
                    this.refreshSettingsView();
                } catch (error) {
                    new Notice(t('settingsImportFailed', error instanceof Error ? error.message : String(error)));
                }
            }))
            .addButton(button => button.setButtonText(t('settingsImportFromFile')).setTooltip(t('settingsImportFromFileDesc')).onClick(async () => {
                if (await importPortableFile(calendarRegistry)) this.refreshSettingsView();
            }));

        const cfSetting = new Setting(container)
            .setName(t('customFieldsSerialization'))
            .setDesc(t('customFieldsDesc'))
            .addDropdown(dd => dd
                .addOption('flatten', t('flattenCustomFields'))
                .addOption('nested', t('nestedCustomFields'))
                .setValue(this.plugin.settings.customFieldsMode || 'flatten')
                .onChange(async (v) => {
                    this.plugin.settings.customFieldsMode = v as 'flatten' | 'nested';
                    await this.plugin.saveSettings();
                }));
        this.addInfoToggle(cfSetting,
            '"Flatten" writes custom fields directly into the frontmatter root (e.g. my-field: value) — best for Dataview queries. ' +
            '"Nested" groups them under a custom-fields: key to avoid polluting the frontmatter namespace.'
        );

        new Setting(container)
            .setName(t('forwardDateBias'))
            .setDesc(t('forwardDateBiasDesc'))
            .addToggle(toggle => toggle
                .setValue(false)
                .onChange(async (_value) => {
                    // Reserved for future persistence if we store parsing settings
                    await this.plugin.saveSettings();
                }));

        new Setting(container)
            .setName(t('customToday'))
            .setDesc(t('customTodayDesc'))
            .addText(text => text
                .setPlaceholder(t('customTodayPh'))
                .setValue(this.plugin.settings.customTodayISO || '')
                .onChange(async (value) => {
                    const trimmed = value.trim();
                    this.plugin.settings.customTodayISO = trimmed || undefined;
                    await this.plugin.saveSettings();
                    // Say so when the value cannot be read, rather than silently using the system clock.
                    if (trimmed && !parseReferenceDate(trimmed)) {
                        new Notice(t('settingsDateUnreadable', trimmed));
                    }
                    this.plugin.refreshTimelineViews();
                }))
            .addExtraButton(btn => btn
                .setIcon('reset')
                .setTooltip(t('clearCustomToday'))
                .onClick(async () => {
                    this.plugin.settings.customTodayISO = undefined;
                    await this.plugin.saveSettings();
                    this.plugin.refreshTimelineViews();
                    this.refreshSettingsView();
                }));

        // Timeline defaults
        new Setting(container).setName(t('defaultTimelineGrouping')).setHeading();

        new Setting(container)
            .setName(t('defaultTimelineGrouping'))
            .addDropdown(dd => dd
                .addOptions({ none: t('noGrouping'), location: t('byLocation'), group: t('byGroup'), character: t('byCharacter'), track: t('byTrack'), item: t('byItem'), culture: t('byCulture'), magicSystem: t('byMagicSystem') })
                .setValue(this.plugin.settings.defaultTimelineGroupMode || 'none')
                .onChange(async (v) => {
                    this.plugin.settings.defaultTimelineGroupMode = v as TimelineGroupMode;
                    await this.plugin.saveSettings();
                }));

        new Setting(container)
            .setName(t('defaultZoomPreset'))
            .addDropdown(dd => dd
                .addOptions({ none: t('noneOption'), fit: t('fitOption'), decade: t('decadeOption'), century: t('centuryOption') })
                .setValue(this.plugin.settings.defaultTimelineZoomPreset || 'none')
                .onChange(async (v) => {
                    this.plugin.settings.defaultTimelineZoomPreset = v as 'none' | 'decade' | 'century' | 'fit';
                    await this.plugin.saveSettings();
                }));

        new Setting(container)
            .setName(t('defaultStacking'))
            .addToggle(tg => tg
                .setValue(this.plugin.settings.defaultTimelineStack ?? true)
                .onChange(async (v) => { this.plugin.settings.defaultTimelineStack = v; await this.plugin.saveSettings(); }));

        new Setting(container)
            .setName(t('defaultDensity'))
            .addSlider(sl => sl
                .setLimits(0, 100, 5)
                .setValue(this.plugin.settings.defaultTimelineDensity ?? 50)
                .onChange(async (v) => { this.plugin.settings.defaultTimelineDensity = v; await this.plugin.saveSettings(); }));

        new Setting(container)
            .setName(t('showLegendByDefault'))
            .addToggle(tg => tg
                .setValue(this.plugin.settings.showTimelineLegend ?? true)
                .onChange(async (v) => { this.plugin.settings.showTimelineLegend = v; await this.plugin.saveSettings(); }));

        // Gantt
        new Setting(container).setName(t('ganttViewSettings')).setHeading();

        new Setting(container)
            .setName(t('showProgressBarsInGantt'))
            .setDesc(t('showProgressBarsInGanttDesc'))
            .addToggle(tg => tg
                .setValue(this.plugin.settings.ganttShowProgressBars ?? true)
                .onChange(async (v) => { this.plugin.settings.ganttShowProgressBars = v; await this.plugin.saveSettings(); }));

        new Setting(container)
            .setName(t('defaultGanttDuration'))
            .setDesc(t('defaultGanttDurationDesc'))
            .addText(text => text
                .setPlaceholder('1')
                .setValue(String(this.plugin.settings.ganttDefaultDuration ?? 1))
                .onChange(async (v) => {
                    const num = parseInt(v, 10);
                    if (!isNaN(num) && num > 0) {
                        this.plugin.settings.ganttDefaultDuration = num;
                        await this.plugin.saveSettings();
                    }
                }));

        new Setting(container)
            .setName(t('dependencyArrowStyle'))
            .setDesc(t('dependencyArrowStyleDesc'))
            .addDropdown(dd => dd
                .addOption('solid', t('solid'))
                .addOption('dashed', t('dashed'))
                .addOption('dotted', t('dotted'))
                .setValue(this.plugin.settings.ganttArrowStyle ?? 'solid')
                .onChange(async (v: 'solid' | 'dashed' | 'dotted') => {
                    this.plugin.settings.ganttArrowStyle = v;
                    await this.plugin.saveSettings();
                }));

        new Setting(container)
            .setName(t('timelineDefaultHeight'))
            .setDesc(t('timelineHeightDesc'))
            .addText(text => text
                .setPlaceholder(t('timelineHeightPh'))
                .setValue('380px')
                .onChange(async () => { /* no-op stub; future setting */ }));

        // Vault note inclusion
        new Setting(container).setName(t('settingsVaultNoteInclusion')).setHeading();

        const watchPropSetting = new Setting(container)
            .setName(t('settingsWatchProperty'))
            .setDesc(t('settingsWatchPropertyDesc'))
            .addText(text => text
                .setPlaceholder('Timeline-date')
                .setValue(this.plugin.settings.timelineWatchProperty || 'timeline-date')
                .onChange(async (v) => {
                    this.plugin.settings.timelineWatchProperty = v.trim() || 'timeline-date';
                    await this.plugin.saveSettings();
                }));
        this.addInfoToggle(watchPropSetting,
            'Any vault note that has this frontmatter key will appear on the timeline. ' +
            'Example: add "timeline-date: 2025-01-15" to a note to pin it to that date on your story timeline.'
        );

        const watchTagSetting = new Setting(container)
            .setName(t('settingsWatchTag'))
            .setDesc(t('settingsWatchTagDesc'))
            .addText(text => text
                .setPlaceholder('Timeline')
                .setValue(this.plugin.settings.timelineWatchTag || 'timeline')
                .onChange(async (v) => {
                    this.plugin.settings.timelineWatchTag = v.trim() || 'timeline';
                    await this.plugin.saveSettings();
                }));
        this.addInfoToggle(watchTagSetting,
            'Alternative to the watch property: tag any note with this tag (e.g. #timeline) ' +
            'and give it a "date" frontmatter field to include it on the timeline.'
        );

        this.renderTimelineIconSettings(container);
    }

    /** Timeline icons: which frontmatter keys hold an event or scene icon, and what the timeline shows. */
    private renderTimelineIconSettings(container: HTMLElement): void {
        new Setting(container).setName(t('settingsTimelineIcons')).setHeading();

        let colorText: TextComponent | undefined;
        const iconSetting = new Setting(container)
            .setName(t('settingsIconProperty'))
            .setDesc(t('settingsIconPropertyDesc'));
        const errorEl = iconSetting.descEl.createDiv({ cls: ['mod-warning', 'storyteller-hidden'] });
        iconSetting.addText(text => text
            .setPlaceholder(t('settingsPropertyName'))
            .setValue(this.plugin.settings.timelineIconProperty || 'icon')
            .onChange(async (v) => {
                const value = v.trim() || 'icon';
                if (!isSafeFrontmatterKey(value)) {
                    errorEl.setText(t('settingsIconPropertyInvalid'));
                    errorEl.removeClass('storyteller-hidden');
                    return;
                }
                errorEl.addClass('storyteller-hidden');
                this.plugin.settings.timelineIconProperty = value;
                colorText?.setPlaceholder(iconColorKey(value));
                await this.plugin.saveSettings();
            }));

        new Setting(container)
            .setName(t('settingsIconColorProperty'))
            .setDesc(t('settingsIconColorPropertyDesc'))
            .addText(text => {
                colorText = text;
                text
                    .setPlaceholder(iconColorKey(this.plugin.settings.timelineIconProperty || 'icon'))
                    .setValue(this.plugin.settings.timelineIconColorProperty || '')
                    .onChange(async (v) => {
                        const value = v.trim();
                        if (value && !isSafeFrontmatterKey(value)) return;
                        this.plugin.settings.timelineIconColorProperty = value;
                        await this.plugin.saveSettings();
                    });
            });

        new Setting(container)
            .setName(t('settingsShowIcons'))
            .setDesc(t('settingsShowIconsDesc'))
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.timelineShowIcons ?? true)
                .onChange(async (v) => {
                    this.plugin.settings.timelineShowIcons = v;
                    await this.plugin.saveSettings();
                    this.plugin.refreshTimelineViews();
                }));

        new Setting(container)
            .setName(t('settingsCoverFallback'))
            .setDesc(t('settingsCoverFallbackDesc'))
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.timelineUseCoverImage ?? true)
                .onChange(async (v) => {
                    this.plugin.settings.timelineUseCoverImage = v;
                    await this.plugin.saveSettings();
                    this.plugin.refreshTimelineViews();
                }));
    }

    // ─── Timeline storage section ─────────────────────────────────────────────

    /**
     * Where eras, tracks and branches are kept, and the button that moves them.
     *
     * A vault with more than one story cannot be migrated without being asked
     * which story adopts the unlabelled rows, so the move has to be triggered
     * by hand. This is that trigger somewhere a user will actually find it,
     * rather than only in the command palette.
     */
    private renderTimelineStorageSection(container: HTMLElement): void {
        const plugin = this.plugin;
        const pending = plugin.unmigratedTimelineCounts();
        const migrated = plugin.timelineEntities.migrated;

        if (!migrated && pending.total === 0) return;

        new Setting(container).setName(t('settingsTimelineStorage')).setHeading();

        if (migrated) {
            const setting = new Setting(container)
                .setName(t('settingsTimelineAreNotes'))
                .setDesc(t('settingsTimelineAreNotesDesc'));
            if (plugin.settings.timelineEntityBackup) {
                setting.addButton(button => button
                    .setButtonText(t('settingsUndoMigration'))
                    .onClick(() => { void plugin.rollbackTimelineEntityMigration(() => this.refreshSettingsView()); }));
            }
            return;
        }

        const parts: string[] = [];
        if (pending.eras) parts.push(`${pending.eras} era${pending.eras === 1 ? '' : 's'}`);
        if (pending.tracks) parts.push(`${pending.tracks} track${pending.tracks === 1 ? '' : 's'}`);
        if (pending.branches) parts.push(`${pending.branches} branch${pending.branches === 1 ? '' : 'es'}`);

        const hasStory = plugin.settings.stories.length > 0;
        const desc =
            `${parts.join(', ')} waiting to move into your story folders.` +
            (hasStory ? '' : ' Create a story first: notes need a story folder to live in.');

        const setting = new Setting(container)
            .setName(t('settingsTimelineStillInSettings'))
            .setDesc(desc);

        if (hasStory) {
            setting.addButton(button => button
                .setButtonText(t('settingsMoveIntoNotes'))
                .setCta()
                .onClick(() => plugin.openTimelineEntityMigration(() => this.refreshSettingsView())));
        }
    }

    // ─── Tab: Maps ────────────────────────────────────────────────────────────
    private renderMapsTab(container: HTMLElement): void {
        new Setting(container).setName(t('mapSettings')).setHeading();

        new Setting(container)
            .setName(t('enableFrontmatterMarkers'))
            .setDesc(t('enableFrontmatterMarkersDesc'))
            .addToggle(toggle => toggle
                .setValue(!!this.plugin.settings.enableFrontmatterMarkers)
                .onChange(async (value) => {
                    this.plugin.settings.enableFrontmatterMarkers = value;
                    await this.plugin.saveSettings();
                }));

        new Setting(container)
            .setName(t('locationPinsOpenMap'))
            .setDesc(t('locationPinsOpenMapDesc'))
            .addToggle(toggle => toggle
                .setValue(!!this.plugin.settings.locationPinsOpenMap)
                .onChange(async (value) => {
                    this.plugin.settings.locationPinsOpenMap = value;
                    await this.plugin.saveSettings();
                }));

        const leafletSetting = new Setting(container)
            .setName(t('settingsLeafletGlobal'))
            .setDesc(t('settingsLeafletGlobalDesc'))
            .addToggle(toggle => toggle
                .setValue(!!this.plugin.settings.disableLeafletGlobalExposure)
                .onChange(async (value) => {
                    this.plugin.settings.disableLeafletGlobalExposure = value;
                    await this.plugin.saveSettings();
                    new Notice(t('settingsReloadRestart'));
                }));
        this.addInfoToggle(leafletSetting,
            'The standalone "Obsidian Leaflet" plugin and Storyteller Suite both bundle Leaflet. ' +
            'If you notice issues like the distance measurement tool not working, enable this toggle. ' +
            'Storyteller Suite\'s MapView will continue to work as it imports Leaflet directly.'
        );

        // Map tiles
        new Setting(container).setName(t('settingsMapTiles')).setHeading();

        new Setting(container)
            .setName(t('settingsAutoTiles'))
            .setDesc(t('settingsAutoTilesDesc'))
            .addToggle(toggle => toggle
                .setValue((this.plugin.settings.tiling?.autoGenerateThreshold || 0) > 0)
                .onChange(async (value) => {
                    if (!this.plugin.settings.tiling) {
                        this.plugin.settings.tiling = { autoGenerateThreshold: 2000, tileSize: 256, showProgressNotifications: true };
                    }
                    this.plugin.settings.tiling.autoGenerateThreshold = value ? 2000 : -1;
                    await this.plugin.saveSettings();
                }));

        new Setting(container)
            .setName(t('settingsTileThreshold'))
            .setDesc(t('settingsTileThresholdDesc'))
            .addText(text => text
                .setPlaceholder('2000')
                .setValue(String(this.plugin.settings.tiling?.autoGenerateThreshold || 2000))
                .onChange(async (value) => {
                    const num = parseInt(value);
                    if (!isNaN(num) && num > 0) {
                        if (!this.plugin.settings.tiling) {
                            this.plugin.settings.tiling = { autoGenerateThreshold: 2000, tileSize: 256, showProgressNotifications: true };
                        }
                        this.plugin.settings.tiling.autoGenerateThreshold = num;
                        await this.plugin.saveSettings();
                    }
                }));

        new Setting(container)
            .setName(t('settingsTileSize'))
            .setDesc(t('settingsTileSizeDesc'))
            .addDropdown(dropdown => dropdown
                .addOption('128', t('settingsTilePx', '128'))
                .addOption('256', t('settingsTilePxRecommended', '256'))
                .addOption('512', t('settingsTilePx', '512'))
                .setValue(String(this.plugin.settings.tiling?.tileSize || 256))
                .onChange(async (value) => {
                    if (!this.plugin.settings.tiling) {
                        this.plugin.settings.tiling = { autoGenerateThreshold: 2000, tileSize: 256, showProgressNotifications: true };
                    }
                    this.plugin.settings.tiling.tileSize = parseInt(value);
                    await this.plugin.saveSettings();
                }));

        new Setting(container)
            .setName(t('settingsTileProgress'))
            .setDesc(t('settingsTileProgressDesc'))
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.tiling?.showProgressNotifications ?? true)
                .onChange(async (value) => {
                    if (!this.plugin.settings.tiling) {
                        this.plugin.settings.tiling = { autoGenerateThreshold: 2000, tileSize: 256, showProgressNotifications: true };
                    }
                    this.plugin.settings.tiling.showProgressNotifications = value;
                    await this.plugin.saveSettings();
                }));
        this.renderMapDrawingSettings(container);
    }

    // ─── Tab: Templates ───────────────────────────────────────────────────────

    /** Map Ink defaults for new drawing, and the presets saved from the inspector. */
    private renderMapDrawingSettings(container: HTMLElement): void {
        new Setting(container).setName(t('settingsMapDrawing')).setHeading();

        new Setting(container)
            .setName(t('settingsScaleWithMap'))
            .setDesc(t('settingsScaleWithMapDesc'))
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.inkScaleWithMap !== false)
                .onChange(async (value) => {
                    this.plugin.settings.inkScaleWithMap = value;
                    await this.plugin.saveSettings();
                }));

        new Setting(container)
            .setName(t('settingsDefaultFont'))
            .setDesc(t('settingsDefaultFontDesc'))
            .addDropdown(dropdown => dropdown
                .addOptions({ serif: t('settingsFontSerif'), sans: t('settingsFontSans'), hand: t('settingsFontHand'), mono: t('settingsFontMono') })
                .setValue(this.plugin.settings.inkTextFont ?? 'serif')
                .onChange(async (value) => {
                    this.plugin.settings.inkTextFont = value as 'serif' | 'sans' | 'hand' | 'mono';
                    await this.plugin.saveSettings();
                }));

        new Setting(container).setName(t('settingsSavedPresets')).setHeading();
        const presets = this.plugin.settings.inkPresets ?? [];
        if (presets.length === 0) {
            new Setting(container)
                .setName(t('settingsNoPresets'))
                .setDesc(t('settingsNoPresetsDesc'));
        }
        for (const preset of presets) {
            const fit = preset.fits === 'path' ? 'lines' : preset.fits === 'area' ? 'areas' : preset.fits === 'text' ? 'text' : 'stamps';
            new Setting(container)
                .setName(preset.name)
                .setDesc(t('settingsPresetFor', fit))
                .addButton(button => button
                    .setIcon('trash')
                    .setTooltip(t('settingsDeletePreset', preset.name))
                    .onClick(async () => {
                        // Remove in place, so the settings keep the same array.
                        const list = this.plugin.settings.inkPresets;
                        const index = list.findIndex(existing => existing.id === preset.id);
                        if (index >= 0) list.splice(index, 1);
                        await this.plugin.saveSettings();
                        this.refreshSettingsView();
                    }));
        }
    }

    private renderTemplatesTab(container: HTMLElement): void {
        new Setting(container).setName(t('defaultTemplates')).setHeading();

        new Setting(container)
            .setName(t('settingsNoAutoFolders'))
            .setDesc(t('settingsNoAutoFoldersDesc'))
            .addToggle(toggle => toggle
                .setValue(!!this.plugin.settings.disableAutoFolderCreation)
                .onChange(async (value) => {
                    this.plugin.settings.disableAutoFolderCreation = value;
                    await this.plugin.saveSettings();
                    new Notice(t('settingsReloadRequired'));
                }));

        new Setting(container).setDesc(t('defaultTemplatesDesc'));

        const entityTypesWithTemplates: Array<{ key: TemplateEntityType; label: string }> = [
            { key: 'character',   label: t('character') },
            { key: 'location',    label: t('location') },
            { key: 'event',       label: t('event') },
            { key: 'item',        label: t('item') },
            { key: 'group',       label: t('group') },
            { key: 'culture',     label: t('cultures') },
            { key: 'economy',     label: t('economies') },
            { key: 'magicSystem', label: t('magicSystems') },
            { key: 'chapter',     label: t('chapter') },
            { key: 'scene',       label: t('scene') },
            { key: 'reference',   label: t('reference') }
        ];

        for (const entityType of entityTypesWithTemplates) {
            const templates = this.plugin.templateManager?.getTemplatesByEntityType(entityType.key) || [];
            const currentTemplateId = this.plugin.settings.defaultTemplates?.[entityType.key] || '';
            new Setting(container)
                .setName(t('defaultTemplateFor', entityType.label))
                .addDropdown(dropdown => {
                    dropdown.addOption('', t('noDefaultTemplate'));
                    templates.forEach(template => { dropdown.addOption(template.id, template.name); });
                    dropdown.setValue(currentTemplateId);
                    dropdown.onChange(async (value) => {
                        if (!this.plugin.settings.defaultTemplates) {
                            this.plugin.settings.defaultTemplates = {};
                        }
                        if (value) {
                            this.plugin.settings.defaultTemplates[entityType.key] = value;
                            const template = templates.find(tpl => tpl.id === value);
                            new Notice(t('defaultTemplateSet', entityType.label, template?.name || value));
                        } else {
                            delete this.plugin.settings.defaultTemplates[entityType.key];
                            new Notice(t('defaultTemplateCleared', entityType.label));
                        }
                        await this.plugin.saveSettings();
                    });
                });
        }

        this.renderCharacterSheetTemplatesSection(container);
    }

    // ─── Character Sheet Templates section ────────────────────────────────────

    private renderCharacterSheetTemplatesSection(container: HTMLElement): void {
        new Setting(container).setName(t('settingsSheetTemplates')).setHeading();

        // Default template picker
        new Setting(container)
            .setName(t('settingsDefaultTemplate'))
            .setDesc(t('settingsDefaultTemplateDesc'))
            .addDropdown(drop => {
                for (const tpl of BUILT_IN_SHEET_TEMPLATES) drop.addOption(tpl.id, tpl.name);
                for (const tpl of (this.plugin.settings.characterSheetTemplates ?? [])) {
                    drop.addOption(tpl.id, t('settingsCustomSuffix', tpl.name));
                }
                drop.setValue(this.plugin.settings.defaultCharacterSheetTemplateId ?? 'classic');
                drop.onChange(async value => {
                    this.plugin.settings.defaultCharacterSheetTemplateId = value;
                    await this.plugin.saveSettings();
                });
            });

        // Built-in template cards (read-only)
        const builtInGrid = container.createDiv('sts-sheet-tpl-grid');
        for (const tpl of BUILT_IN_SHEET_TEMPLATES) {
            const card = builtInGrid.createDiv('sts-sheet-tpl-card sts-sheet-tpl-card--builtin');
            card.createEl('div', { text: tpl.name, cls: 'sts-sheet-tpl-card-name' });
            card.createEl('div', { text: tpl.description, cls: 'sts-sheet-tpl-card-desc' });
        }

        // Custom templates list
        new Setting(container)
            .setName(t('settingsCustomTemplates'))
            .setHeading();

        this.renderCustomTemplatesList(container);
    }

    private renderCustomTemplatesList(container: HTMLElement): void {
        // Remove existing list if re-rendering
        container.querySelectorAll('.sts-custom-tpl-list, .sts-custom-tpl-empty, .sts-cstpl-add-btn-row').forEach(el => el.remove());

        const customTemplates = this.plugin.settings.characterSheetTemplates ?? [];

        if (customTemplates.length === 0) {
            container.createDiv({ text: t('settingsNoCustomTemplates'), cls: 'sts-custom-tpl-empty' });
        } else {
            const list = container.createDiv('sts-custom-tpl-list');
            for (const tpl of customTemplates) {
                const row = list.createDiv('sts-custom-tpl-row');
                const info = row.createDiv('sts-custom-tpl-info');
                info.createEl('span', { text: tpl.name,        cls: 'sts-custom-tpl-name' });
                info.createEl('span', { text: tpl.description, cls: 'sts-custom-tpl-desc' });

                const actions = row.createDiv('sts-custom-tpl-actions');

                const editBtn = actions.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': t('edit') } });
                setIcon(editBtn, 'pencil');
                editBtn.addEventListener('click', () => {
                    new CustomSheetTemplateModal(this.app, tpl, updated => { void (async () => {
                        const idx = (this.plugin.settings.characterSheetTemplates ?? []).findIndex(t => t.id === tpl.id);
                        if (idx !== -1 && this.plugin.settings.characterSheetTemplates) {
                            this.plugin.settings.characterSheetTemplates[idx] = updated;
                            await this.plugin.saveSettings();
                            this.renderCharacterSheetTemplatesSection_refresh(container);
                        }
                    })(); }).open();
                });

                const delBtn = actions.createEl('button', { cls: 'clickable-icon mod-warning', attr: { 'aria-label': t('delete') } });
                setIcon(delBtn, 'trash');
                delBtn.addEventListener('click', () => { void (async () => {
                    this.plugin.settings.characterSheetTemplates = (this.plugin.settings.characterSheetTemplates ?? []).filter(t => t.id !== tpl.id);
                    if (this.plugin.settings.defaultCharacterSheetTemplateId === tpl.id) {
                        this.plugin.settings.defaultCharacterSheetTemplateId = 'classic';
                    }
                    await this.plugin.saveSettings();
                    this.renderCharacterSheetTemplatesSection_refresh(container);
                })(); });
            }
        }

        const addRow = container.createDiv('sts-cstpl-add-btn-row');
        const addBtn = addRow.createEl('button', { text: t('settingsAddCustomTemplate'), cls: 'mod-cta' });
        addBtn.addEventListener('click', () => {
            new CustomSheetTemplateModal(this.app, null, tpl => { void (async () => {
                if (!this.plugin.settings.characterSheetTemplates) this.plugin.settings.characterSheetTemplates = [];
                this.plugin.settings.characterSheetTemplates.push(tpl);
                await this.plugin.saveSettings();
                this.renderCharacterSheetTemplatesSection_refresh(container);
            })(); }).open();
        });
    }

    /** Re-render only the custom templates list + default dropdown inside the templates tab container. */
    private renderCharacterSheetTemplatesSection_refresh(container: HTMLElement): void {
        // Re-render the whole section by removing it and re-adding
        container.querySelectorAll(
            '.sts-sheet-tpl-grid, .sts-sheet-tpl-grid + *, .sts-custom-tpl-list, .sts-custom-tpl-empty, .sts-cstpl-add-btn-row'
        ).forEach(el => el.remove());
        // Find and remove the section heading + default setting
        // Simpler: re-render just the list portion
        this.renderCustomTemplatesList(container);
    }

    // ─── Tab: Gallery ─────────────────────────────────────────────────────────
    private renderGalleryTab(container: HTMLElement): void {
        new Setting(container).setName(t('gallery')).setHeading();

        new Setting(container)
            .setName(t('settingsGalleryScope'))
            .setDesc(t('settingsGalleryScopeDesc'))
            .addDropdown(dropdown => dropdown
                .addOption('vault', t('settingsGalleryVaultWide'))
                .addOption('book', t('settingsGalleryScoped'))
                .setValue(this.plugin.settings.galleryScopeMode ?? 'vault')
                .onChange(async (value) => {
                    this.plugin.settings.galleryScopeMode = value as 'vault' | 'book';
                    await this.plugin.saveSettings();
                    this.refreshSettingsView();
                }));

        if ((this.plugin.settings.galleryScopeMode ?? 'vault') === 'book') {
            new Setting(container)
                .setName(t('settingsSharedGallery'))
                .setDesc(t('settingsSharedGalleryDesc'))
                .setHeading();

            const sharedStoryIds = new Set(this.plugin.settings.gallerySharedStoryIds ?? []);
            for (const story of this.plugin.settings.stories) {
                const isActive = story.id === this.plugin.settings.activeStoryId;
                new Setting(container)
                    .setName(story.name)
                    .setDesc(isActive ? t('settingsGalleryActiveStory') : t('settingsGalleryIncludeStory'))
                    .addToggle(toggle => toggle
                        .setValue(isActive || sharedStoryIds.has(story.id))
                        .setDisabled(isActive)
                        .onChange(async (value) => {
                            const next = new Set(this.plugin.settings.gallerySharedStoryIds ?? []);
                            if (value) next.add(story.id);
                            else next.delete(story.id);
                            next.delete(this.plugin.settings.activeStoryId);
                            this.plugin.settings.gallerySharedStoryIds = Array.from(next);
                            await this.plugin.saveSettings();
                        }));
            }
        }

        this.addFolderDropdownSetting(container,
            t('galleryUploadFolder'), t('galleryFolderDesc'),
            () => this.plugin.settings.galleryUploadFolder,
            v => { this.plugin.settings.galleryUploadFolder = v; }
        );

        new Setting(container)
            .setName(t('settingsGalleryWatch'))
            .setDesc(t('settingsGalleryWatchDesc'))
            .addText(text => text
                .setPlaceholder(t('settingsGalleryWatchPh'))
                .setValue(this.plugin.settings.galleryWatchFolder ?? '')
                .onChange(async (value) => {
                    this.plugin.settings.galleryWatchFolder = value;
                    await this.plugin.saveSettings();
                }));
    }

    // ─── Tab: Help ────────────────────────────────────────────────────────────
    // Help tab
    private renderHelpTab(container: HTMLElement): void {
        new Setting(container)
            .setName(t('settingsGuides'))
            .setHeading();

        new Setting(container)
            .setName(t('settingsOpenGuide'))
            .setDesc(t('settingsOpenGuideDesc'))
            .addButton(button => button
                .setButtonText(t('settingsOpenGuideBtn'))
                .setCta()
                .onClick(() => this.plugin.openGettingStartedGuide()));

        new Setting(container)
            .setName(t('settingsOpenHighlights'))
            .setDesc(t('settingsOpenHighlightsDesc', this.plugin.manifest.version))
            .addButton(button => button
                .setButtonText(t('settingsOpenHighlightsBtn'))
                .onClick(() => this.plugin.openWhatsNewGuide()));

        if (TUTORIAL_VIDEO_URL) {
            new Setting(container)
                .setName(t('settingsVideoTutorial'))
                .setDesc(t('settingsVideoTutorialDesc'))
                .addButton(button => button
                    .setButtonText(t('settingsWatchVideo'))
                    .setCta()
                    .onClick(() => window.open(TUTORIAL_VIDEO_URL, '_blank')));
        } else {
            new Setting(container)
                .setName(t('settingsVideoTutorial'))
                .setDesc(t('settingsVideoSoon'))
                .addButton(button => button
                    .setButtonText(t('settingsComingSoon'))
                    .setDisabled(true));
        }

        new Setting(container)
            .setName(t('showTutorialSection'))
            .setDesc(t('showTutorialDesc'))
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.showTutorial)
                .onChange(async (value) => {
                    this.plugin.settings.showTutorial = value;
                    await this.plugin.saveSettings();
                    this.refreshSettingsView();
                }));

        if (this.plugin.settings.showTutorial) {
            this.addTutorialSection(container);
        }

        new Setting(container).setName(t('support')).setHeading();

        new Setting(container)
            .setName(t('supportDevelopment'))
            .setDesc(t('supportDevDesc'))
            .addButton(button => button
                .setButtonText(t('buyMeACoffee'))
                .setTooltip(t('settingsKofiTooltip'))
                .onClick(() => window.open('https://ko-fi.com/kingmaws', '_blank'))
            );

        new Setting(container).setName(t('about')).setHeading();

        new Setting(container)
            .setName(t('pluginInformation'))
            .setDesc(t('pluginInfoDesc'))
            .addButton(button => button
                .setButtonText(t('github'))
                .setTooltip(t('settingsSourceTooltip'))
                .onClick(() => window.open('https://github.com/Maws7140/obsidian-storyteller-suite', '_blank'))
            );

        new Setting(container)
            .setName(t('settingsContact'))
            .setDesc(t('settingsContactDesc'))
            .addButton(button => button
                .setButtonText(t('settingsOpenIssue'))
                .setTooltip(t('settingsIssueTooltip'))
                .onClick(() => window.open('https://github.com/Maws7140/obsidian-storyteller-suite/issues', '_blank'))
            );
    }

    private addTutorialSection(containerEl: HTMLElement): void {
        new Setting(containerEl).setName(t('settingsGettingStarted')).setHeading();
        renderGuideDocument(containerEl, getGettingStartedGuide(this.plugin.manifest.version), {
            collapsible: true,
            openFirstCount: 1,
            hideTitle: true,
        });
    }
}
