// Timeline Controls Builder - Shared toolbar control creation for Timeline UI components
// Provides factory methods for creating common timeline toolbar controls

import { setIcon, Menu, Notice, Setting, DropdownComponent } from 'obsidian';
import { t, tPlural } from '../i18n/strings';
import { themeDisplayName } from '../calendar/themes';
import StorytellerSuitePlugin from '../main';
import { TimelineRenderer } from './NativeTimelineRenderer';
import { TimelineUIState, TimelineGroupMode, Event, Story } from '../types';
import { TrackManagerModal } from '../modals/TrackManagerModal';
import { ConflictViewModal } from '../modals/ConflictViewModal';
import { TagTimelineModal } from '../modals/TagTimelineModal';
import { ConflictDetector } from './ConflictDetector';
import { CalendarRegistry, onTimelineThemeChange } from '../calendar/CalendarRegistry';
import { defaultTimelineIconMode, parseTimelineIconMode } from './TimelineIconLayout';
import { openNewEventModal } from './OpenNewEventModal';
import { PromptModal } from '../modals/ui/PromptModal';
import { todayTextProblem } from '../calendar/ReferenceToday';

/**
 * Callbacks for control state changes
 */
export interface TimelineControlCallbacks {
    /** Called when state changes and UI needs refresh */
    onStateChange: () => void;
    /** Called when renderer needs to be updated */
    onRendererUpdate: () => void;
    /** Get the current renderer instance */
    getRenderer: () => TimelineRenderer | null;
    /** Get current events (for filter population) */
    getEvents: () => Event[] | Promise<Event[]>;
    /** Redraw after the New event button saved one. Defaults to refreshing the renderer. */
    onEventCreated?: () => void | Promise<void>;
}

/** The top-level views. Horizontal/vertical are orientations of Timeline. */
export type TimelineViewMode = 'chronology' | 'timeline' | 'gantt' | 'calendar';

/**
 * Resolve the top-level view without confusing Timeline orientation for a view.
 * Calendar wins over Gantt and the layouts; setViewMode keeps them from both being on.
 */
export function timelineViewMode(state: Pick<TimelineUIState, 'ganttMode' | 'timelineLayout'> & { calendarMode?: boolean }): TimelineViewMode {
    if (state.calendarMode) return 'calendar';
    return state.ganttMode ? 'gantt' : state.timelineLayout;
}

/**
 * Display toggles the view owns rather than the shared UI state, passed in so
 * the Display menu can present every display option in one place.
 */
export interface DisplayMenuExtras {
    getShowScenes: () => boolean;
    setShowScenes: (value: boolean) => void;
    getShowPathsNotTaken: () => boolean;
    setShowPathsNotTaken: (value: boolean) => void;
    getShowWatchedNotes: () => boolean;
    setShowWatchedNotes: (value: boolean) => void;
    /** Era management lives beside the era layer rather than in an overflow. */
    onManageEras: () => void;
}

const DENSITY_PRESETS = [
    { key: 'compact', value: 30, get label() { return t('timelineControlsBuilderCompactRows'); } },
    { key: 'balanced', value: 50, get label() { return t('timelineControlsBuilderBalancedRows'); } },
    { key: 'spacious', value: 70, get label() { return t('timelineControlsBuilderSpaciousRows'); } }
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const EDIT_THEME_OPTION = '__edit-theme__';
const MANAGE_THEMES_OPTION = '__manage-themes__';

/**
 * The timeline theme picker, with its editor and manager as the last options.
 * The theme belongs to the story, so every timeline and the network graph
 * restyle when it changes. The list keeps itself current when a theme is
 * saved or deleted elsewhere, and lets go of its subscription once the
 * toolbar it sat in has been rebuilt.
 */
export function createTimelineThemeDropdown(plugin: StorytellerSuitePlugin, container: HTMLElement): DropdownComponent {
    const registry = new CalendarRegistry(plugin);
    const dropdown = new DropdownComponent(container);
    dropdown.selectEl.addClass('storyteller-theme-select');
    dropdown.selectEl.setAttr('aria-label', t('settingsTimelineTheme'));
    const populate = () => {
        dropdown.selectEl.empty();
        registry.listThemes().forEach(theme => { dropdown.addOption(theme.id, themeDisplayName(theme)); });
        dropdown.addOption(EDIT_THEME_OPTION, t('timelineControlsBuilderEditTheme'));
        dropdown.addOption(MANAGE_THEMES_OPTION, t('timelineControlsBuilderManageThemes'));
        dropdown.setValue(registry.getActiveTheme().id);
    };
    populate();
    const unsubscribe = onTimelineThemeChange(() => {
        if (!dropdown.selectEl.isConnected) { unsubscribe(); return; }
        populate();
    });
    dropdown.onChange(value => {
        if (value === EDIT_THEME_OPTION || value === MANAGE_THEMES_OPTION) {
            dropdown.setValue(registry.getActiveTheme().id);
            void (async () => {
                const { TimelineThemeManagerModal, openActiveTimelineThemeEditor } = await import('../modals/TimelineThemeModal');
                if (value === EDIT_THEME_OPTION) openActiveTimelineThemeEditor(plugin.app, plugin);
                else new TimelineThemeManagerModal(plugin.app, plugin).open();
            })();
            return;
        }
        void registry.setActiveTheme(value).catch((error: unknown) => {
            dropdown.setValue(registry.getActiveTheme().id);
            new Notice(error instanceof Error ? error.message : String(error));
        });
    });
    return dropdown;
}

/**
 * The visible span in the largest unit that still reads as a whole number, so
 * the readout says "3 decades" rather than "10957 days".
 *
 * Each threshold sits where the next unit first rounds to one of itself. Cut
 * over any earlier and the readout jumps straight from "18 months" to "2
 * years", skipping a value it should have passed through.
 */
export function formatSpan(ms: number): string {
    const days = Math.max(ms, 0) / DAY_MS;
    if (days < 1.5) return t('spanADay');
    if (days < 45) return tPlural('spanDayOne', 'spanDayOther', Math.round(days));
    const months = days / 30.44;
    if (months < 22) return tPlural('spanMonthOne', 'spanMonthOther', Math.round(months));
    const years = days / 365.25;
    if (years < 20) return tPlural('spanYearOne', 'spanYearOther', Math.round(years));
    if (years < 100) return tPlural('spanDecadeOne', 'spanDecadeOther', Math.round(years / 10));
    if (years < 1000) return tPlural('spanCenturyOne', 'spanCenturyOther', Math.round(years / 100));
    return tPlural('spanMillenniumOne', 'spanMillenniumOther', Math.round(years / 1000));
}

function nearestDensity(density: number): typeof DENSITY_PRESETS[number] {
    return DENSITY_PRESETS.reduce(
        (best, preset) => Math.abs(preset.value - density) < Math.abs(best.value - density) ? preset : best,
        DENSITY_PRESETS[1]
    );
}

/**
 * TimelineControlsBuilder provides factory methods for creating timeline toolbar controls
 * Used by both TimelineView and TimelineModal to reduce code duplication
 */
export class TimelineControlsBuilder {
    private plugin: StorytellerSuitePlugin;
    private state: TimelineUIState;
    private callbacks: TimelineControlCallbacks;
    /** Zoom and fit controls. The Calendar view pages by month, so they are hidden there. */
    private zoomElements: HTMLElement[] = [];
    /** Span readout inside the zoom control, refreshed from the draw loop. */
    private zoomReadoutEl: HTMLElement | null = null;

    constructor(
        plugin: StorytellerSuitePlugin,
        state: TimelineUIState,
        callbacks: TimelineControlCallbacks
    ) {
        this.plugin = plugin;
        this.state = state;
        this.callbacks = callbacks;
    }

    /**
     * Create initial state from plugin settings
     */
    static createDefaultState(plugin: StorytellerSuitePlugin): TimelineUIState {
        return {
            ganttMode: false,
            calendarMode: false,
            timelineLayout: 'chronology',
            timelineOrientation: 'horizontal',
            groupMode: (plugin.settings.defaultTimelineGroupMode || 'location'),
            filters: {},
            stackEnabled: plugin.settings.defaultTimelineStack ?? true,
            density: plugin.settings.defaultTimelineDensity ?? 50,
            editMode: false,
            showEras: false,
            showPresence: false,
            narrativeOrder: false,
            icons: defaultTimelineIconMode(plugin.settings.timelineShowIcons),
            minimal: false
        };
    }

    /**
     * Create Gantt/Timeline toggle button
     */
    createGanttToggle(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: {
                'aria-label': this.state.ganttMode ? t('timelineView') : t('ganttView'),
                'title': this.state.ganttMode ? t('timelineView') : t('ganttView')
            }
        });
        setIcon(btn, this.state.ganttMode ? 'bar-chart-2' : 'clock');

        btn.addEventListener('click', () => {
            this.state.ganttMode = !this.state.ganttMode;
            setIcon(btn, this.state.ganttMode ? 'bar-chart-2' : 'clock');
            btn.setAttribute('aria-label', this.state.ganttMode ? t('timelineView') : t('ganttView'));
            btn.setAttribute('title', this.state.ganttMode ? t('timelineView') : t('ganttView'));
            this.callbacks.getRenderer()?.setGanttMode(this.state.ganttMode);
            const orientationButton = container.querySelector<HTMLButtonElement>('.storyteller-orientation-toggle');
            if (orientationButton) {
                orientationButton.disabled = this.state.ganttMode;
                orientationButton.setAttribute('aria-disabled', String(this.state.ganttMode));
            }
            
            // Toggle gantt-mode class on the timeline view container
            const timelineView = container.closest('.storyteller-timeline-view');
            if (timelineView) {
                if (this.state.ganttMode) {
                    timelineView.addClass('gantt-mode');
                } else {
                    timelineView.removeClass('gantt-mode');
                }
            }
            
            this.callbacks.onStateChange();
        });

        return btn;
    }

    /** Toggle horizontal/vertical inside the Timeline view. */
    createOrientationToggle(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: `clickable-icon storyteller-toolbar-btn storyteller-orientation-toggle${this.state.timelineOrientation === 'vertical' ? ' is-active' : ''}`,
            attr: {
                'aria-label': this.state.timelineOrientation === 'vertical' ? t('timelineControlsBuilderUseHorizontalTimeline') : t('timelineControlsBuilderUseVerticalTimeline'),
                'title': this.state.timelineOrientation === 'vertical' ? t('timelineControlsBuilderHorizontalTimeline') : t('timelineControlsBuilderVerticalTimeline')
            }
        });
        const sync = () => {
            const vertical = this.state.timelineOrientation === 'vertical';
            setIcon(btn, vertical ? 'move-horizontal' : 'move-vertical');
            btn.toggleClass('is-active', vertical);
            const disabled = this.state.ganttMode || this.state.timelineLayout !== 'timeline';
            btn.disabled = disabled;
            btn.setAttribute('aria-disabled', String(disabled));
        };
        sync();
        btn.addEventListener('click', () => {
            if (this.state.ganttMode || this.state.timelineLayout !== 'timeline') return;
            this.state.timelineOrientation = this.state.timelineOrientation === 'horizontal' ? 'vertical' : 'horizontal';
            sync();
            this.callbacks.getRenderer()?.setTimelineOrientation(this.state.timelineOrientation);
            this.callbacks.onStateChange();
        });
        return btn;
    }

    /**
     * Create grouping mode dropdown
     */
    /**
     * The timeline theme picker, with its editor and manager as the last
     * options, the same way the track and branch pickers carry theirs.
     *
     * The theme belongs to the story, so picking one here restyles every open
     * timeline of it, not only this one. The list keeps itself current when a
     * theme is saved or deleted elsewhere, and lets go of its subscription
     * once the toolbar it sat in has been rebuilt.
     */
    createThemeDropdown(container: HTMLElement): DropdownComponent {
        return createTimelineThemeDropdown(this.plugin, container);
    }

    createGroupingDropdown(container: HTMLElement): HTMLSelectElement {
        const groupingContainer = container.createDiv('storyteller-grouping-container');
        const select = groupingContainer.createEl('select', {
            cls: 'dropdown storyteller-grouping-select',
            attr: { 'aria-label': t('timelineControlsBuilderGroupingMode') }
        });

        [
            { value: 'none', label: t('noGrouping') },
            { value: 'location', label: t('byLocation') },
            { value: 'group', label: t('byGroup') },
            { value: 'character', label: t('byCharacter') },
            { value: 'track', label: t('timelineControlsBuilderByTrack') },
            { value: 'item', label: t('timelineControlsBuilderByItem') },
            { value: 'culture', label: t('timelineControlsBuilderByCulture') },
            { value: 'magicSystem', label: t('timelineControlsBuilderByMagicSystem') }
        ].forEach(opt => {
            const option = select.createEl('option', { value: opt.value, text: opt.label });
            if (opt.value === this.state.groupMode) {
                option.selected = true;
            }
        });

        select.addEventListener('change', () => {
            this.state.groupMode = select.value as TimelineGroupMode;
            this.callbacks.getRenderer()?.setGroupMode(this.state.groupMode);
            this.callbacks.onStateChange();
        });

        return select;
    }

    /**
     * Create fit-to-view button
     */
    createFitButton(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: {
                'aria-label': t('fit'),
                'title': t('fit')
            }
        });
        setIcon(btn, 'maximize-2');
        btn.addEventListener('click', () => this.callbacks.getRenderer()?.fitToView());
        this.registerZoomElement(btn);
        return btn;
    }

    createZoomInButton(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: { 'aria-label': t('timelineControlsBuilderZoomIn'), 'title': t('timelineControlsBuilderZoomIn') }
        });
        setIcon(btn, 'zoom-in');
        btn.addEventListener('click', () => this.callbacks.getRenderer()?.zoomBy(0.25));
        this.registerZoomElement(btn);
        return btn;
    }

    createZoomOutButton(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: { 'aria-label': t('timelineControlsBuilderZoomOut'), 'title': t('timelineControlsBuilderZoomOut') }
        });
        setIcon(btn, 'zoom-out');
        btn.addEventListener('click', () => this.callbacks.getRenderer()?.zoomBy(4));
        this.registerZoomElement(btn);
        return btn;
    }

    /**
     * Create fit visible groups button (same core action as fit, labeled for grouped workflows)
     */
    createFitGroupsButton(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: {
                'aria-label': t('timelineControlsBuilderFitVisibleGroups'),
                'title': t('timelineControlsBuilderFitVisibleGroups')
            }
        });
        setIcon(btn, 'rows-3');
        btn.addEventListener('click', () => this.callbacks.getRenderer()?.fitToView());
        this.registerZoomElement(btn);
        return btn;
    }

    /**
     * Create decade zoom button
     */
    createDecadeButton(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: {
                'aria-label': t('decade'),
                'title': t('decade')
            }
        });
        setIcon(btn, 'calendar');
        btn.addEventListener('click', () => this.callbacks.getRenderer()?.zoomPresetYears(10));
        this.registerZoomElement(btn);
        return btn;
    }

    /**
     * Create century zoom button
     */
    createCenturyButton(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: {
                'aria-label': t('century'),
                'title': t('century')
            }
        });
        setIcon(btn, 'calendar-days');
        btn.addEventListener('click', () => this.callbacks.getRenderer()?.zoomPresetYears(100));
        this.registerZoomElement(btn);
        return btn;
    }

    /**
     * Create today button
     */
    createTodayButton(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: {
                'aria-label': t('today'),
                'title': t('today')
            }
        });
        setIcon(btn, 'calendar-clock');
        btn.addEventListener('click', () => this.callbacks.getRenderer()?.moveToToday());
        return btn;
    }

    /** Ask for the story's own today, then show it. Blank goes back to the default. */
    private promptStoryToday(story: Story, onSet: () => void): void {
        const calendar = new CalendarRegistry(this.plugin).calendarFor(story);
        new PromptModal(this.plugin.app, {
            title: t('timelineControlsBuilderTodayIn0', story.name),
            label: t('timelineControlsBuilderADateIn0Leave', calendar.name),
            defaultValue: story.customToday ?? '',
            validator: value => todayTextProblem(value, calendar),
            onSubmit: value => { void this.plugin.setStoryToday(story.id, value).then(onSet); },
        }).open();
    }

    /**
     * Edit mode, as a labelled toggle.
     *
     * It used to show a padlock when off and a pencil when on. A padlock says
     * "this is protected" rather than "click here to edit", and swapping the
     * glyph between states left the button with no stable identity: the pencil
     * only ever appeared once you had already found the thing you were looking
     * for. One icon, one word, and a pressed state instead.
     */
    createEditModeToggle(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'storyteller-toolbar-btn-labelled storyteller-toolbar-toggle',
            attr: {
                'aria-label': t('editMode'),
                'title': t('editModeTooltip')
            }
        });
        const icon = btn.createSpan('storyteller-toolbar-btn-icon');
        setIcon(icon, 'pencil');
        const label = btn.createSpan({ cls: 'storyteller-toolbar-btn-text' });

        const sync = () => {
            const on = this.state.editMode;
            label.setText(on ? t('timelineControlsBuilderEditing') : t('edit'));
            btn.toggleClass('is-active', on);
            btn.setAttribute('aria-pressed', String(on));
        };
        sync();

        btn.addEventListener('click', () => {
            this.state.editMode = !this.state.editMode;
            sync();
            this.callbacks.getRenderer()?.setEditMode(this.state.editMode);
            new Notice(this.state.editMode ? t('editModeEnabled') : t('editModeDisabled'));
        });

        return btn;
    }

    /**
     * Create narrative order toggle button
     */
    createNarrativeOrderToggle(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: `clickable-icon storyteller-toolbar-btn${this.state.narrativeOrder ? ' is-active' : ''}`,
            attr: {
                'aria-label': t('timelineControlsBuilderToggleNarrativeOrder'),
                'title': this.state.narrativeOrder ? t('timelineControlsBuilderShowChronologicalOrder') : t('timelineControlsBuilderShowNarrativeOrder')
            }
        });
        setIcon(btn, 'book-open');

        btn.addEventListener('click', () => {
            this.state.narrativeOrder = !this.state.narrativeOrder;
            btn.toggleClass('is-active', this.state.narrativeOrder);
            btn.setAttribute('title', this.state.narrativeOrder ? t('timelineControlsBuilderShowChronologicalOrder') : t('timelineControlsBuilderShowNarrativeOrder'));
            this.callbacks.getRenderer()?.setNarrativeOrder(this.state.narrativeOrder);
        });

        return btn;
    }

    /**
     * Create era backgrounds toggle button
     */
    createEraToggle(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: `clickable-icon storyteller-toolbar-btn${this.state.showEras ? ' is-active' : ''}`,
            attr: {
                'aria-label': t('timelineControlsBuilderToggleEraBackgrounds'),
                'title': this.state.showEras ? t('timelineControlsBuilderHideEraBackgrounds') : t('timelineControlsBuilderShowEraBackgrounds')
            }
        });
        setIcon(btn, 'layers');

        btn.addEventListener('click', () => {
            this.state.showEras = !this.state.showEras;
            btn.toggleClass('is-active', this.state.showEras);
            btn.setAttribute('title', this.state.showEras ? t('timelineControlsBuilderHideEraBackgrounds') : t('timelineControlsBuilderShowEraBackgrounds'));
            this.callbacks.getRenderer()?.setShowEras(this.state.showEras);
        });

        return btn;
    }

    /**
     * New event, dated to the middle of whatever is on screen. Every view mode
     * shares this toolbar, so every mode gets the button.
     */
    createNewEventButton(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'storyteller-toolbar-btn-labelled',
            attr: { 'aria-label': t('timelineBlockExtensionCreateANewEvent'), 'title': t('timelineBlockExtensionCreateANewEvent') }
        });
        setIcon(btn.createSpan('storyteller-toolbar-btn-icon'), 'calendar-plus');
        btn.createSpan({ cls: 'storyteller-toolbar-btn-text', text: t('timelineBlockExtensionNewEvent') });
        btn.addEventListener('click', () => {
            const renderer = this.callbacks.getRenderer();
            void openNewEventModal(this.plugin, {
                seed: renderer ? { dateTime: renderer.getCenterDateText() } : undefined,
                onCreated: async () => {
                    if (this.callbacks.onEventCreated) await this.callbacks.onEventCreated();
                    else await this.callbacks.getRenderer()?.refresh();
                    this.callbacks.onStateChange();
                }
            });
        });
        return btn;
    }

    /**
     * Create refresh button
     */
    createRefreshButton(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: {
                'aria-label': t('refresh'),
                'title': t('refresh')
            }
        });
        setIcon(btn, 'refresh-cw');
        btn.addEventListener('click', () => { void (async () => {
            await this.callbacks.getRenderer()?.refresh();
            this.callbacks.onStateChange();
        })(); });
        return btn;
    }

    /**
     * Chronology remains the original grouped lane view. Timeline is a separate
     * view with horizontal and vertical orientations; Gantt remains its own
     * duration view. Orientation is deliberately nested under Timeline.
     */
    createViewModeSegment(container: HTMLElement): HTMLElement {
        const wrapper = container.createDiv('storyteller-view-mode-controls');
        const group = wrapper.createDiv('storyteller-segment');
        group.setAttribute('role', 'radiogroup');
        group.setAttribute('aria-label', t('timelineControlsBuilderTimelineView'));

        const modes: { id: TimelineViewMode; label: string; icon: string; hint: string }[] = [
            { id: 'chronology', label: t('timelineControlsBuilderChronology'), icon: 'list-tree', hint: t('timelineControlsBuilderOriginalGroupedChronologicalLanes') },
            { id: 'timeline', label: t('timeline'), icon: 'git-branch', hint: t('timelineControlsBuilderCardTimelineWithHorizontalOr') },
            { id: 'gantt', label: t('timelineControlsBuilderGantt'), icon: 'align-left', hint: t('timelineControlsBuilderDurationsAsBarsWithDependencies') },
            { id: 'calendar', label: t('timelineControlsBuilderCalendar'), icon: 'calendar', hint: t('timelineControlsBuilderMonthGridInTheStory') }
        ];

        const current = (): TimelineViewMode => timelineViewMode(this.state);

        const buttons = modes.map(mode => {
            const btn = group.createEl('button', {
                cls: 'storyteller-segment-btn',
                attr: { role: 'radio', title: mode.hint, 'aria-label': mode.label }
            });
            const icon = btn.createSpan('storyteller-segment-icon');
            setIcon(icon, mode.icon);
            btn.createSpan({ cls: 'storyteller-segment-label', text: mode.label });
            btn.addEventListener('click', () => this.setViewMode(mode.id, sync));
            return { mode, btn };
        });

        const orientation = wrapper.createDiv('storyteller-segment storyteller-timeline-orientation-segment');
        orientation.setAttribute('role', 'radiogroup');
        orientation.setAttribute('aria-label', t('timelineControlsBuilderTimelineOrientation'));
        const orientationButtons = (['horizontal', 'vertical'] as const).map(value => {
            const label = value === 'horizontal' ? t('timelineHorizontal') : t('timelineVertical');
            const btn = orientation.createEl('button', {
                cls: 'storyteller-segment-btn',
                attr: { role: 'radio', title: t('timelineControlsBuilder0Timeline', label), 'aria-label': label }
            });
            const icon = btn.createSpan('storyteller-segment-icon');
            setIcon(icon, value === 'horizontal' ? 'move-horizontal' : 'move-vertical');
            btn.createSpan({ cls: 'storyteller-segment-label', text: label });
            btn.addEventListener('click', () => {
                if (this.state.ganttMode || this.state.timelineLayout !== 'timeline') return;
                if (this.state.timelineOrientation === value) return;
                this.state.timelineOrientation = value;
                this.callbacks.getRenderer()?.setTimelineOrientation(value);
                sync();
                this.callbacks.onStateChange();
            });
            return { value, btn };
        });

        // Minimal: a Timeline-only toggle that draws each event as just its icon
        // or image, with the details on hover.
        const minimal = wrapper.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn storyteller-minimal-toggle',
            attr: { 'aria-label': t('timelineControlsBuilderMinimalTimelineIconsOnlyDetails'), title: t('timelineControlsBuilderMinimalIconsOnlyDetailsOn') }
        });
        setIcon(minimal.createSpan('storyteller-segment-icon'), 'circle-dot');
        minimal.createSpan({ cls: 'storyteller-segment-label', text: t('timelineControlsBuilderMinimal') });
        minimal.addEventListener('click', () => {
            if (this.state.ganttMode || this.state.timelineLayout !== 'timeline') return;
            this.state.minimal = !this.state.minimal;
            this.callbacks.getRenderer()?.setMinimal(this.state.minimal);
            sync();
            this.callbacks.onStateChange();
        });

        const sync = () => {
            const active = current();
            buttons.forEach(({ mode, btn }) => {
                const on = mode.id === active;
                btn.toggleClass('is-active', on);
                btn.setAttribute('aria-checked', String(on));
            });
            const timelineActive = active === 'timeline';
            orientation.toggleClass('is-hidden', !timelineActive);
            orientationButtons.forEach(({ value, btn }) => {
                const on = timelineActive && this.state.timelineOrientation === value;
                btn.toggleClass('is-active', on);
                btn.setAttribute('aria-checked', String(on));
                btn.disabled = !timelineActive;
            });
            minimal.toggleClass('is-hidden', !timelineActive);
            minimal.toggleClass('is-active', timelineActive && this.state.minimal === true);
            minimal.setAttribute('aria-pressed', String(timelineActive && this.state.minimal === true));
            minimal.disabled = !timelineActive;
            this.syncZoomVisibility();
        };
        sync();
        return wrapper;
    }

    private registerZoomElement(el: HTMLElement): void {
        this.zoomElements.push(el);
        el.toggleClass('storyteller-calendar-hidden', this.state.calendarMode === true);
    }

    /** Hide zoom and fit while the Calendar view is on; it moves a month at a time instead. */
    private syncZoomVisibility(): void {
        const calendar = this.state.calendarMode === true;
        this.zoomElements = this.zoomElements.filter(el => el.isConnected);
        for (const el of this.zoomElements) el.toggleClass('storyteller-calendar-hidden', calendar);
    }

    private setViewMode(mode: TimelineViewMode, sync: () => void): void {
        const calendar = mode === 'calendar';
        const gantt = mode === 'gantt';
        // Calendar is a view of its own, so the Timeline layout and Gantt are both off while it is on.
        const layout = mode === 'timeline' ? 'timeline' : 'chronology';
        const changed = gantt !== this.state.ganttMode || layout !== this.state.timelineLayout || calendar !== (this.state.calendarMode === true);
        if (!changed) return;
        this.state.ganttMode = gantt;
        this.state.timelineLayout = layout;
        this.state.calendarMode = calendar;
        sync();
        const renderer = this.callbacks.getRenderer();
        renderer?.setTimelineLayout(layout);
        renderer?.setGanttMode(gantt);
        renderer?.setCalendarMode(calendar);
        this.callbacks.onStateChange();
    }

    /**
     * Zoom, as one control: minus, the span you are currently looking at, plus.
     *
     * The two magnifiers had no readout, so nothing told you how much time was
     * on screen, and the decade and century presets sat in a separate menu as
     * though they were a different axis. Putting the span between the two
     * buttons gives zooming feedback and makes the presets obviously the same
     * dimension: they set the number the readout shows.
     */
    createZoomControl(container: HTMLElement): HTMLElement {
        const group = container.createDiv('storyteller-zoom-control');

        const out = group.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: { 'aria-label': t('timelineControlsBuilderZoomOut'), 'title': t('timelineControlsBuilderShowMoreTime') }
        });
        setIcon(out, 'zoom-out');
        out.addEventListener('click', () => {
            this.callbacks.getRenderer()?.zoomBy(4);
            this.updateZoomReadout();
        });

        const readout = group.createEl('button', {
            cls: 'storyteller-zoom-readout',
            attr: { 'aria-label': t('timelineControlsBuilderTimeOnScreen'), 'aria-haspopup': 'menu', 'title': t('timelineControlsBuilderJumpToASpan') }
        });
        this.zoomReadoutEl = readout.createSpan({ cls: 'storyteller-zoom-readout-text' });
        const caret = readout.createSpan('storyteller-toolbar-caret');
        setIcon(caret, 'chevron-down');

        readout.addEventListener('click', clickEvent => {
            const renderer = this.callbacks.getRenderer();
            const jump = (apply: () => void) => { apply(); this.updateZoomReadout(); };
            const menu = new Menu();
            menu.addItem(item => item.setTitle(t('timelineControlsBuilderFitEveryEvent')).setIcon('maximize-2')
                .onClick(() => jump(() => renderer?.fitToView())));
            menu.addSeparator();
            menu.addItem(item => item.setTitle(t('timelineControlsBuilderShowADecade')).setIcon('calendar-range')
                .onClick(() => jump(() => renderer?.zoomPresetYears(10))));
            menu.addItem(item => item.setTitle(t('timelineControlsBuilderShowACentury')).setIcon('calendar-range')
                .onClick(() => jump(() => renderer?.zoomPresetYears(100))));
            menu.addItem(item => item.setTitle(t('timelineControlsBuilderJumpToToday')).setIcon('calendar-clock')
                .onClick(() => jump(() => renderer?.moveToToday())));
            const story = this.plugin.getActiveStory();
            if (story) {
                menu.addItem(item => item.setTitle(t('timelineControlsBuilderSetTodayForThisStory')).setIcon('pencil')
                    .onClick(() => this.promptStoryToday(story, () => jump(() => this.callbacks.getRenderer()?.moveToToday()))));
                if (story.customToday) {
                    menu.addItem(item => item.setTitle(t('settingsUseDefaultToday')).setIcon('rotate-ccw')
                        .onClick(() => { void this.plugin.setStoryToday(story.id, undefined).then(() => jump(() => this.callbacks.getRenderer()?.moveToToday())); }));
                }
            }
            menu.showAtMouseEvent(clickEvent);
        });

        const zoomIn = group.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: { 'aria-label': t('timelineControlsBuilderZoomIn'), 'title': t('timelineControlsBuilderShowLessTime') }
        });
        setIcon(zoomIn, 'zoom-in');
        zoomIn.addEventListener('click', () => {
            this.callbacks.getRenderer()?.zoomBy(0.25);
            this.updateZoomReadout();
        });

        this.updateZoomReadout();
        this.registerZoomElement(group);
        return group;
    }

    /**
     * Refresh the span readout. Wired to the renderer's draw loop so panning,
     * pinching and the scroll wheel keep it honest, not just the buttons.
     */
    updateZoomReadout(): void {
        if (!this.zoomReadoutEl?.isConnected) return;
        const range = this.callbacks.getRenderer()?.getVisibleRange();
        const text = range ? formatSpan(range.end.getTime() - range.start.getTime()) : '';
        if (this.zoomReadoutEl.textContent !== text) this.zoomReadoutEl.setText(text);
    }

    /**
     * The layers and the shape of the drawing, named rather than iconified.
     *
     * These were the least discoverable part of the old toolbar: toggles whose
     * only clue was an icon and whose only feedback was a highlight. A menu
     * states what each one does and shows its state as a checkmark. The badge
     * on the button carries the part a menu otherwise hides, which layers are
     * on, so the state is still readable without opening anything.
     */
    createDisplayMenu(container: HTMLElement, extras: DisplayMenuExtras): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'storyteller-toolbar-btn-labelled',
            attr: { 'aria-haspopup': 'menu' }
        });
        const icon = btn.createSpan('storyteller-toolbar-btn-icon');
        setIcon(icon, 'sliders-horizontal');
        btn.createSpan({ cls: 'storyteller-toolbar-btn-text', text: t('campaignShow') });
        const badge = btn.createSpan({ cls: 'storyteller-toolbar-badge' });
        const caret = btn.createSpan('storyteller-toolbar-caret');
        setIcon(caret, 'chevron-down');

        // Only the three layers count here. Stacking, narrative order and
        // density change how the same events are arranged, not what is on
        // screen, so folding them into the number would make it mean nothing.
        const layers = () => [
            { name: t('timelineControlsBuilderEraBackgrounds'), on: this.state.showEras },
            { name: t('timelineControlsBuilderPresenceBands'), on: this.state.showPresence === true },
            { name: t('scenes'), on: extras.getShowScenes() },
            { name: t('timelineControlsBuilderPathsNotTaken'), on: extras.getShowPathsNotTaken() },
            { name: t('timelineControlsBuilderVaultNotes'), on: extras.getShowWatchedNotes() }
        ];

        const syncBadge = () => {
            const on = layers().filter(layer => layer.on);
            badge.setText(String(on.length));
            badge.toggleClass('is-empty', on.length === 0);
            const summary = on.length ? on.map(layer => layer.name).join(', ') : t('noExtraLayers');
            btn.setAttribute('aria-label', t('timelineControlsBuilderShow0', summary));
            btn.setAttribute('title', t('timelineControlsBuilderShowing0', summary));
        };
        syncBadge();

        btn.addEventListener('click', clickEvent => {
            const renderer = this.callbacks.getRenderer();
            const menu = new Menu();
            const check = (title: string, on: boolean, apply: () => void) => {
                menu.addItem(item => item.setTitle(title).setChecked(on).onClick(() => {
                    apply();
                    syncBadge();
                    this.callbacks.onStateChange();
                }));
            };

            check(t('timelineControlsBuilderEraBackgrounds'), this.state.showEras, () => {
                this.state.showEras = !this.state.showEras;
                renderer?.setShowEras(this.state.showEras);
            });
            // Named for what it does rather than for the grouping it needs, and
            // the hint carries the condition, because a checked layer that
            // draws nothing reads as broken.
            menu.addItem(item => item
                .setTitle(this.state.groupMode === 'character' ? t('timelineControlsBuilderPresenceBands') : t('timelineControlsBuilderPresenceBandsGroupByCharacter'))
                .setChecked(this.state.showPresence === true)
                .setDisabled(this.state.groupMode !== 'character')
                .onClick(() => {
                    this.state.showPresence = !this.state.showPresence;
                    renderer?.setShowPresence(this.state.showPresence);
                    syncBadge();
                    this.callbacks.onStateChange();
                }));
            check(t('timelineMenuScenes'), extras.getShowScenes(), () => extras.setShowScenes(!extras.getShowScenes()));
            // Choices a campaign passed over, from Campaign mode's scene events.
            check(t('timelineControlsBuilderPathsNotTaken'), extras.getShowPathsNotTaken(), () => extras.setShowPathsNotTaken(!extras.getShowPathsNotTaken()));
            check(t('timelineControlsBuilderVaultNotes'), extras.getShowWatchedNotes(), () => extras.setShowWatchedNotes(!extras.getShowWatchedNotes()));
            menu.addItem(item => item.setTitle(t('timelineControlsBuilderManageEras')).setIcon('calendar-range')
                .onClick(() => extras.onManageEras()));

            menu.addSeparator();
            check(t('timelineControlsBuilderStackOverlappingEvents'), this.state.stackEnabled, () => {
                this.state.stackEnabled = !this.state.stackEnabled;
                this.callbacks.onRendererUpdate();
            });
            check(t('timelineControlsBuilderNarrativeOrder'), this.state.narrativeOrder, () => {
                this.state.narrativeOrder = !this.state.narrativeOrder;
                renderer?.setNarrativeOrder(this.state.narrativeOrder);
            });

            menu.addSeparator();
            DENSITY_PRESETS.forEach(preset => {
                menu.addItem(item => item
                    .setTitle(preset.label)
                    .setChecked(nearestDensity(this.state.density).key === preset.key)
                    .onClick(() => {
                        this.state.density = preset.value;
                        renderer?.setDensity(preset.value);
                        this.callbacks.onStateChange();
                    }));
            });
            menu.showAtMouseEvent(clickEvent);
        });
        return btn;
    }

    /**
     * Icon mode select: off, icons, or icons with cover image strips on cards.
     * The mode is saved with the view and with each embedded block.
     */
    createIconsDropdown(container: HTMLElement): HTMLSelectElement {
        const select = container.createEl('select', {
            cls: 'dropdown storyteller-icons-select',
            attr: { 'aria-label': t('timelineControlsBuilderIconsOnTheTimeline') }
        });
        const current = parseTimelineIconMode(this.state.icons) ?? defaultTimelineIconMode(this.plugin.settings.timelineShowIcons);
        [
            { value: 'off', label: t('timelineControlsBuilderOff') },
            { value: 'icons', label: t('iconPickerModalIcons') },
            { value: 'images', label: t('timelineControlsBuilderIconsAndImages') }
        ].forEach(opt => {
            const option = select.createEl('option', { value: opt.value, text: opt.label });
            if (opt.value === current) option.selected = true;
        });
        select.addEventListener('change', () => {
            const next = parseTimelineIconMode(select.value) ?? 'icons';
            this.state.icons = next;
            this.callbacks.getRenderer()?.setIconMode(next);
            this.callbacks.onStateChange();
        });
        return select;
    }

    /**
     * Create density preset cycle button (Compact -> Balanced -> Spacious)
     */
    createDensityPresetButton(container: HTMLElement): HTMLButtonElement {
        const presets = [
            { key: 'compact', value: 30, label: t('timelineControlsBuilderCompactDensity') },
            { key: 'balanced', value: 50, label: t('timelineControlsBuilderBalancedDensity') },
            { key: 'spacious', value: 70, label: t('timelineControlsBuilderSpaciousDensity') }
        ];
        const nearest = presets.reduce((best, p) => Math.abs(p.value - this.state.density) < Math.abs(best.value - this.state.density) ? p : best, presets[1]);
        let idx = presets.findIndex(p => p.key === nearest.key);

        const btn = container.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: {
                'aria-label': presets[idx].label,
                'title': presets[idx].label
            }
        });
        setIcon(btn, 'panel-top');

        btn.addEventListener('click', () => {
            idx = (idx + 1) % presets.length;
            const next = presets[idx];
            this.state.density = next.value;
            btn.setAttribute('aria-label', next.label);
            btn.setAttribute('title', next.label);
            this.callbacks.getRenderer()?.setDensity(next.value);
            this.callbacks.onStateChange();
        });

        return btn;
    }

    /**
     * Create stack toggle (returns toggle control for use with Setting)
     */
    addStackToggle(setting: Setting): void {
        setting.addToggle(toggle => {
            toggle.setTooltip(t('timelineControlsBuilderStackItems'))
                .setValue(this.state.stackEnabled)
                .onChange(value => {
                    this.state.stackEnabled = value;
                    this.callbacks.onRendererUpdate();
                });
            return toggle;
        });
    }

    /**
     * Create copy range button
     */
    createCopyRangeButton(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: {
                'aria-label': t('copyRange'),
                'title': t('copyRange')
            }
        });
        setIcon(btn, 'copy');

        btn.addEventListener('click', () => {
            const renderer = this.callbacks.getRenderer();
            if (!renderer) return;

            try {
                const range = renderer.getVisibleRange();
                if (!range) return;
                const text = t('timelineControlsBuilderTimelineRange', range.start.toISOString(), range.end.toISOString());
                void navigator.clipboard?.writeText(text);
                new Notice(t('copyRange'));
            } catch {
                new Notice(t('timelineControlsBuilderCouldNotCopyTimelineRange'));
            }
        });

        return btn;
    }

    /**
     * Check if there are active filters
     */
    hasActiveFilters(): boolean {
        const f = this.state.filters;
        return (f.characters && f.characters.size > 0) ||
            (f.locations && f.locations.size > 0) ||
            (f.groups && f.groups.size > 0) ||
            (f.tags && f.tags.size > 0) ||
            f.milestonesOnly === true;
    }

    /**
     * Clear all filters
     */
    clearAllFilters(): void {
        this.state.filters = {};
        this.callbacks.getRenderer()?.applyFilters(this.state.filters);
        this.callbacks.onStateChange();
    }

    /**
     * Apply default zoom preset based on settings
     */
    applyDefaultZoomPreset(): void {
        const renderer = this.callbacks.getRenderer();
        if (!renderer) return;

        const preset = this.plugin.settings.defaultTimelineZoomPreset || 'none';
        if (preset === 'fit') {
            renderer.fitToView();
        } else if (preset === 'decade') {
            renderer.zoomPresetYears(10);
        } else if (preset === 'century') {
            renderer.zoomPresetYears(100);
        }
    }

    /**
     * Get the current state
     */
    getState(): TimelineUIState {
        return this.state;
    }

    /**
     * Get the plugin instance
     */
    getPlugin(): StorytellerSuitePlugin {
        return this.plugin;
    }

    /**
     * Create manage tracks button
     */
    createManageTracksButton(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: {
                'aria-label': t('cmdManageTracks'),
                'title': t('cmdManageTracks')
            }
        });
        setIcon(btn, 'layers-2');

        btn.addEventListener('click', () => {
            const tracks = this.plugin.getTimelineTracks();
            new TrackManagerModal(
                this.plugin.app,
                this.plugin,
                tracks,
                (updatedTracks) => { void (async () => {
                    await this.plugin.setTimelineTracks(updatedTracks);
                    this.callbacks.onRendererUpdate();
                })(); }
            ).open();
        });

        return btn;
    }

    /**
     * Create manage eras button
     */
    createManageErasButton(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: {
                'aria-label': t('timelineControlsBuilderManageTimelineEras'),
                'title': t('cmdManageEras')
            }
        });
        setIcon(btn, 'calendar-range');

        btn.addEventListener('click', () => { void (async () => {
            const { EraListModal } = await import('../modals/EraListModal');
            new EraListModal(this.plugin.app, this.plugin).open();
        })(); });

        return btn;
    }

    /**
     * Create check conflicts button
     */
    createCheckConflictsButton(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: {
                'aria-label': t('timelineControlsBuilderCheckTimelineConflicts'),
                'title': t('cmdDetectConflicts')
            }
        });
        setIcon(btn, 'alert-triangle');

        btn.addEventListener('click', () => { void (async () => {
            const eventsPromise = this.callbacks.getEvents();
            const events = Array.isArray(eventsPromise) ? eventsPromise : await eventsPromise;
            const conflicts = ConflictDetector.detectAllConflicts(events, [], [], this.plugin.getReferenceTodayDate());

            new ConflictViewModal(this.plugin.app, this.plugin, conflicts).open();

            // Show quick summary
            const errorCount = conflicts.filter(c => c.severity === 'error').length;
            const warningCount = conflicts.filter(c => c.severity === 'warning').length;

            if (conflicts.length === 0) {
                new Notice(t('timelineControlsBuilderNoTimelineConflictsDetected'));
            } else {
                new Notice(t('timelineControlsBuilderFound0ErrorS1', errorCount, warningCount));
            }
        })(); });

        return btn;
    }

    /**
     * Create generate from tags button
     */
    createGenerateFromTagsButton(container: HTMLElement): HTMLButtonElement {
        const btn = container.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: {
                'aria-label': t('cmdTimelineFromTags'),
                'title': t('timelineControlsBuilderGenerateEventsFromTaggedNotes')
            }
        });
        setIcon(btn, 'hash');

        btn.addEventListener('click', () => {
            new TagTimelineModal(this.plugin.app, this.plugin).open();
        });

        return btn;
    }
}
