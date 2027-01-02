import { App, Modal, Setting, Notice, ButtonComponent, setIcon } from 'obsidian';
import { t } from '../i18n/strings';
import { Event, TimelineUIState } from '../types';
import StorytellerSuitePlugin from '../main';
import { EventModal } from './EventModal';
import { TimelineRenderer } from '../utils/NativeTimelineRenderer';
import { TimelineControlsBuilder, TimelineControlCallbacks } from '../utils/TimelineControlsBuilder';
import { TimelineFilterBuilder, TimelineFilterCallbacks } from '../utils/TimelineFilterBuilder';
import { PlatformUtils } from '../utils/PlatformUtils';

export class TimelineModal extends Modal {
    plugin: StorytellerSuitePlugin;
    events: Event[];
    timelineContainer: HTMLElement;
    renderer: TimelineRenderer | null = null;
    /** Bumped by each renderTimeline call, so a superseded render can tell it is stale. */
    private renderGeneration = 0;
    legendEl?: HTMLElement;
    detailsEl?: HTMLElement;

    // Shared state and builders
    private currentState: TimelineUIState;
    private controlsBuilder: TimelineControlsBuilder;
    private filterBuilder: TimelineFilterBuilder;
    private unregisterLive: (() => void) | null = null;

    // UI state
    private defaultGanttDuration = 1;
    private filterPanelVisible = false;
    private filterChipsEl: HTMLElement | null = null;
    private timelineSearchInputEl: HTMLInputElement | null = null;
    private timelineSearchDropdownEl: HTMLElement | null = null;

    constructor(app: App, plugin: StorytellerSuitePlugin, events: Event[]) {
        super(app);
        this.plugin = plugin;
        this.events = events;
        this.modalEl.addClass('storyteller-list-modal');
        this.modalEl.addClass('storyteller-timeline-modal');
        if (PlatformUtils.shouldUseSimplifiedUI()) {
            this.modalEl.addClass('storyteller-timeline-modal--mobile');
        }

        // Initialize state using shared utility
        this.currentState = TimelineControlsBuilder.createDefaultState(plugin);
        this.defaultGanttDuration = plugin.settings.ganttDefaultDuration ?? 1;

        // Create control callbacks
        const controlCallbacks: TimelineControlCallbacks = {
            onStateChange: () => {
                if (this.filterChipsEl) {
                    this.filterBuilder.renderFilterChips(this.filterChipsEl);
                }
                this.updateSearchDropdown();
            },
            onRendererUpdate: () => { void this.renderTimeline(); },
            getRenderer: () => this.renderer,
            getEvents: () => this.events
        };

        // Create filter callbacks
        const filterCallbacks: TimelineFilterCallbacks = {
            onFilterChange: () => {
                if (this.filterChipsEl) {
                    this.filterBuilder.renderFilterChips(this.filterChipsEl);
                }
                this.updateSearchDropdown();
            },
            getRenderer: () => this.renderer
        };

        // Initialize builders
        this.controlsBuilder = new TimelineControlsBuilder(plugin, this.currentState, controlCallbacks);
        this.filterBuilder = new TimelineFilterBuilder(plugin, this.currentState, filterCallbacks);
        this.unregisterLive = plugin.registerLiveTimeline(this);
    }

    /** Called by the plugin when timeline data or the story's today has moved under this modal. */
    refreshTimeline(): void {
        if (this.renderer) void this.renderer.refresh();
    }

    async onOpen() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl('h2', { text: t('timeline') });

        // Controls toolbar using shared builder
        const toolbarContainer = contentEl.createDiv('storyteller-timeline-toolbar');

        // Create toolbar controls using shared builder
        this.controlsBuilder.createViewModeSegment(toolbarContainer);
        this.controlsBuilder.createZoomInButton(toolbarContainer);
        this.controlsBuilder.createZoomOutButton(toolbarContainer);
        this.controlsBuilder.createGroupingDropdown(toolbarContainer);
        this.controlsBuilder.createIconsDropdown(toolbarContainer);
        this.controlsBuilder.createFitButton(toolbarContainer);
        this.controlsBuilder.createFitGroupsButton(toolbarContainer);
        this.controlsBuilder.createDecadeButton(toolbarContainer);
        this.controlsBuilder.createCenturyButton(toolbarContainer);
        this.controlsBuilder.createTodayButton(toolbarContainer);
        this.controlsBuilder.createEditModeToggle(toolbarContainer);
        this.controlsBuilder.createCopyRangeButton(toolbarContainer);
        this.controlsBuilder.createDensityPresetButton(toolbarContainer);
        this.controlsBuilder.createThemeDropdown(toolbarContainer);

        // Quick jump-to-event search
        const searchWrap = toolbarContainer.createDiv('storyteller-timeline-search-wrap');
        this.timelineSearchInputEl = searchWrap.createEl('input', {
            type: 'search',
            cls: 'storyteller-timeline-search-input',
            placeholder: t('timelineModalJumpToEvent')
        });
        this.timelineSearchDropdownEl = searchWrap.createDiv('storyteller-timeline-search-dropdown');
        const searchBtn = searchWrap.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: { 'aria-label': t('timelineModalJumpToEvent2'), 'title': t('timelineModalJumpToEvent2') }
        });
        searchBtn.setText(t('campaignGo'));
        searchBtn.addEventListener('click', () => this.runEventSearch());

        const milestonesBtn = searchWrap.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn' + (this.currentState.filters.milestonesOnly ? ' is-active' : ''),
            attr: { 'aria-label': t('milestonesOnly'), 'title': t('milestonesOnly') }
        });
        setIcon(milestonesBtn, 'star');
        milestonesBtn.addEventListener('click', () => {
            const next = !this.currentState.filters.milestonesOnly;
            this.currentState.filters.milestonesOnly = next;
            milestonesBtn.toggleClass('is-active', next);
            this.renderer?.applyFilters(this.currentState.filters);
            if (this.filterChipsEl) this.filterBuilder.renderFilterChips(this.filterChipsEl);
            this.updateSearchDropdown();
        });

        this.timelineSearchInputEl.addEventListener('input', () => this.updateSearchDropdown());
        this.timelineSearchInputEl.addEventListener('focus', () => this.updateSearchDropdown());
        this.timelineSearchInputEl.addEventListener('blur', () => window.setTimeout(() => this.hideSearchDropdown(), 120));
        this.timelineSearchInputEl.addEventListener('keydown', (e: KeyboardEvent) => {
            if (e.key === 'Enter') this.runEventSearch();
            if (e.key === 'Escape') this.hideSearchDropdown();
        });

        // Filter panel
        const filterPanelContainer = contentEl.createDiv('storyteller-filter-panel-container');
        new ButtonComponent(filterPanelContainer)
            .setButtonText(t('filters'))
            .setIcon('filter')
            .onClick(() => {
                this.filterPanelVisible = !this.filterPanelVisible;
                filterPanel.setCssStyles({ display: this.filterPanelVisible ? 'block' : 'none' });
            });

        const filterPanel = filterPanelContainer.createDiv('storyteller-filter-panel');
        filterPanel.setCssStyles({ display: this.filterPanelVisible ? 'block' : 'none' });

        // Use shared filter builder for all filter controls
        await this.filterBuilder.buildFilterPanel(filterPanel, this.events);

        // Active filter chips
        this.filterChipsEl = contentEl.createDiv('storyteller-filter-chips');
        this.filterBuilder.renderFilterChips(this.filterChipsEl);

        // Timeline container
        this.timelineContainer = contentEl.createDiv('storyteller-timeline-container');
        this.timelineContainer.setCssStyles({ height: 'clamp(360px, 58vh, 680px)' });
        this.timelineContainer.setCssStyles({ minHeight: '360px' });
        this.timelineContainer.setCssStyles({ marginBottom: '0.75rem' });

        // Legend container
        this.legendEl = contentEl.createDiv('storyteller-timeline-legend');
        // Selection details container
        this.detailsEl = contentEl.createDiv('storyteller-timeline-details');

        // Build timeline now
        await this.renderTimeline();
        this.controlsBuilder.applyDefaultZoomPreset();
        // No secondary list render

        // Add New button
        new Setting(contentEl)
            .addButton(button => {
                const hasActiveStory = !!this.plugin.getActiveStory();
                button
                    .setButtonText(t('createNewEvent'))
                    .setCta()
                    .onClick(() => {
                        if (!this.plugin.getActiveStory()) {
                            new Notice(t('selectOrCreateStoryFirst'));
                            return;
                        }
                        this.close();
                        new EventModal(this.app, this.plugin, null, async (eventData: Event) => {
                            await this.plugin.saveEvent(eventData);
                            new Notice(t('created', t('event'), eventData.name));
                        }).open();
                    });
                if (!hasActiveStory) {
                    button.setDisabled(true).setTooltip(t('selectOrCreateStoryFirst'));
                }
            });
    }

    // List UI removed

    private async renderTimeline() {
        // A later render supersedes this one. Its renderer is destroyed below, and this
        // generation check keeps a superseded render from reporting into the newer one.
        const generation = ++this.renderGeneration;
        // Clear existing renderer if present
        if (this.renderer) {
            this.renderer.destroy();
            this.renderer = null;
        }

        // Clear legend and details
        if (this.legendEl) {
            this.legendEl.empty();
        }
        if (this.detailsEl) {
            this.detailsEl.empty();
        }

        // Initialize new renderer with current settings from shared state
        this.renderer = new TimelineRenderer(this.timelineContainer, this.plugin, {
            ganttMode: this.currentState.ganttMode,
            calendarMode: this.currentState.calendarMode === true,
            timelineLayout: this.currentState.timelineLayout,
            timelineOrientation: this.currentState.timelineOrientation,
            groupMode: this.currentState.groupMode,
            stackEnabled: this.currentState.stackEnabled,
            density: this.currentState.density,
            editMode: this.currentState.editMode,
            defaultGanttDuration: this.defaultGanttDuration,
            showProgressBars: this.plugin.settings.ganttShowProgressBars ?? true,
            dependencyArrowStyle: this.plugin.settings.ganttArrowStyle ?? 'solid',
            showDependencies: true,
            showEras: this.currentState.showEras,
            showPresence: this.currentState.showPresence,
            narrativeOrder: this.currentState.narrativeOrder,
            iconMode: this.currentState.icons,
            minimal: this.currentState.minimal === true,
            getReferenceDate: () => this.plugin.getReferenceTodayDate()
        });

        try {
            const renderer = this.renderer;
            await renderer.initialize();
            if (generation !== this.renderGeneration) return;

            // Apply filters using shared utility
            if (this.filterBuilder.hasActiveFilters()) {
                renderer.applyFilters(this.currentState.filters);
            }
            this.scheduleTimelineRedraw();
            this.updateSearchDropdown();
        } catch {
            if (generation !== this.renderGeneration) return;
            
            this.timelineContainer.empty();
            const errorEl = this.timelineContainer.createDiv('storyteller-timeline-error');
            errorEl.createEl('h3', { text: t('timelineModalTimelineError') });
            errorEl.createEl('p', { text: t('timelineModalFailedToInitializeTimelineData') });
            new Notice(t('timelineModalTimelineFailedToLoadCheck'));
        }
    }

    private scheduleTimelineRedraw(): void {
        window.requestAnimationFrame(() => {
            this.renderer?.redraw();
            window.setTimeout(() => this.renderer?.redraw(), 80);
        });
    }


    onClose() {
        this.unregisterLive?.();
        this.unregisterLive = null;
        this.contentEl.empty();
        if (this.renderer) {
            this.renderer.destroy();
            this.renderer = null;
        }
    }

    private runEventSearch(): void {
        const q = this.timelineSearchInputEl?.value?.trim() || '';
        if (!q || !this.renderer) return;
        const found = this.renderer.focusEventByQuery(q);
        if (!found) {
            new Notice(t('timelineModalNoEventFoundFor0', q));
            return;
        }
        this.hideSearchDropdown();
    }

    private updateSearchDropdown(): void {
        if (!this.timelineSearchDropdownEl || !this.renderer) return;
        const query = (this.timelineSearchInputEl?.value || '').trim().toLowerCase();
        this.timelineSearchDropdownEl.empty();

        if (!query) {
            this.hideSearchDropdown();
            return;
        }

        const matches = this.renderer.searchVisibleEvents(query, 12);

        if (matches.length === 0) {
            const empty = this.timelineSearchDropdownEl.createDiv('storyteller-timeline-search-empty');
            empty.setText(t('timelineModalNoMatchingEvents'));
            this.timelineSearchDropdownEl.addClass('is-open');
            return;
        }

        for (const evt of matches) {
            const row = this.timelineSearchDropdownEl.createEl('button', {
                cls: 'storyteller-timeline-search-row',
                type: 'button'
            });
            row.createSpan({ cls: 'storyteller-timeline-search-row-name', text: evt.name || t('timelineModalUntitledEvent') });
            row.createSpan({ cls: 'storyteller-timeline-search-row-date', text: evt.dateTime || t('timelineModalUndated') });
            row.addEventListener('mousedown', (e) => e.preventDefault());
            row.addEventListener('click', () => {
                this.renderer?.focusEvent(evt);
                this.hideSearchDropdown();
            });
        }

        this.timelineSearchDropdownEl.addClass('is-open');
    }

    private hideSearchDropdown(): void {
        if (!this.timelineSearchDropdownEl) return;
        this.timelineSearchDropdownEl.removeClass('is-open');
        this.timelineSearchDropdownEl.empty();
    }
}
