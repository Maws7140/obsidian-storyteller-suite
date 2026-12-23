// Network Graph View - Full workspace view for network visualization
// Provides a dedicated panel for viewing and interacting with the entity relationship graph

import { ItemView, WorkspaceLeaf, setIcon, Menu } from 'obsidian';
import StorytellerSuitePlugin from '../main';
import { t } from '../i18n/strings';
import { NetworkGraphRenderer } from './NetworkGraphRenderer';
import { GraphEntityType, GraphFilters } from '../types';
import { LinkSuggestionsModal } from '../modals/LinkSuggestionsModal';
import { createTimelineThemeDropdown } from '../utils/TimelineControlsBuilder';
import {
    GRAPH_COLOR_MODES,
    GRAPH_LAYOUTS,
    GRAPH_SPACINGS,
    activeGraphLayers,
    sanitizeGraphDisplay,
} from '../utils/GraphAppearance';
import type { GraphColorMode, GraphDisplayOptions } from '../utils/GraphAppearance';

export const VIEW_TYPE_NETWORK_GRAPH = 'storyteller-network-graph-view';

type ZoomableGraphRenderer = {
    cy?: {
        on: (event: 'zoom', handler: () => void) => void;
        zoom: () => number;
    } | null;
};

/**
 * NetworkGraphView provides a full-screen dedicated view for the network graph
 * Users can open this in any workspace leaf for a larger, more detailed visualization
 * 
 * UI Structure (Optimized for vertical space):
 * - Toolbar: theme, colour by, Show menu, layout, export, refresh, zoom
 *   (the theme is the story's timeline theme, shared with the timeline)
 * - Entity Filters: Inline icon toggles for character/location/event/item
 * - Advanced Filters (collapsible): Search, timeline range
 * - Graph Container: Flex-grow to fill remaining space
 * - Status Footer: Entity count display
 */
export class NetworkGraphView extends ItemView {
    plugin: StorytellerSuitePlugin;
    private graphRenderer: NetworkGraphRenderer | null = null;
    private currentFilters: GraphFilters = {
        entityTypes: ['character', 'location', 'event', 'item', 'culture', 'economy', 'magicsystem', 'group']
    };
    
    // UI Elements
    private toolbarEl: HTMLElement | null = null;
    private entityFilterEl: HTMLElement | null = null;
    private advancedFiltersEl: HTMLElement | null = null;
    private advancedFiltersContent: HTMLElement | null = null;
    private graphContainer: HTMLElement | null = null;
    private footerEl: HTMLElement | null = null;
    private footerStatusEl: HTMLElement | null = null;
    private colorSelect: HTMLSelectElement | null = null;
    private syncShowBadge: (() => void) | null = null;
    
    // Filter inputs
    private searchInput: HTMLInputElement | null = null;
    private startDateInput: HTMLInputElement | null = null;
    private endDateInput: HTMLInputElement | null = null;
    
    // State
    private advancedFiltersExpanded = false;
    private filterDebounceTimer = 0;
    private resizeObserver: ResizeObserver | null = null;
    
    // (keyboard shortcuts removed)

    constructor(leaf: WorkspaceLeaf, plugin: StorytellerSuitePlugin) {
        super(leaf);
        this.plugin = plugin;
    }

    getViewType(): string {
        return VIEW_TYPE_NETWORK_GRAPH;
    }

    getDisplayText(): string {
        return t('networkGraph');
    }

    getIcon(): string {
        return 'git-fork';
    }

    async onOpen(): Promise<void> {
        const container = this.containerEl.children[1] as HTMLElement;
        container.empty();
        container.addClass('storyteller-network-graph-view');

        // Create main sections with flex layout
        this.toolbarEl = container.createDiv('storyteller-graph-toolbar');
        this.entityFilterEl = container.createDiv('storyteller-graph-entity-filters');
        this.advancedFiltersEl = container.createDiv('storyteller-graph-advanced-filters');
        this.graphContainer = container.createDiv('storyteller-graph-container');
        this.footerEl = container.createDiv('storyteller-graph-footer');

        // Build each section
        this.buildToolbar();
        this.buildEntityFilters();
        this.buildAdvancedFilters();
        await this.buildGraph();
        this.buildFooter();
        
        // Setup resize observer for responsive layout
        this.setupResizeObserver();
        
        // Keyboard shortcuts removed - no keyboard listener attached
    }

    /**
     * Build slim toolbar with icon buttons
     */
    private buildToolbar(): void {
        if (!this.toolbarEl) return;
        this.toolbarEl.empty();

        // Theme: the story's timeline theme, so the graph and the timeline match
        createTimelineThemeDropdown(this.plugin, this.toolbarEl);

        // Colour by: the graph's version of the timeline's grouping dropdown
        this.colorSelect = this.toolbarEl.createEl('select', {
            cls: 'dropdown storyteller-graph-color-select',
            attr: { 'aria-label': t('networkGraphViewColourNodesBy'), title: t('networkGraphViewColourNodesBy') }
        });
        const currentColor = this.display().colorMode;
        GRAPH_COLOR_MODES.forEach(mode => {
            const option = this.colorSelect!.createEl('option', { value: mode.value, text: t('networkGraphViewColour0', mode.label) });
            if (mode.value === currentColor) option.selected = true;
        });
        this.colorSelect.addEventListener('change', () => {
            void this.graphRenderer?.setDisplay({ colorMode: this.colorSelect!.value as GraphColorMode });
        });

        this.createShowMenu(this.toolbarEl);

        // Layout toggle button
        const layoutBtn = this.toolbarEl.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: { 
                'aria-label': t('layout'),
                'title': t('layout')
            }
        });
        setIcon(layoutBtn, 'layout-grid');
        layoutBtn.addEventListener('click', () => this.showLayoutMenu(layoutBtn));

        // Export button (prominent)
        const exportBtn = this.toolbarEl.createEl('button', {
            cls: 'storyteller-export-button',
            text: t('exportGraph'),
            attr: { 
                'aria-label': t('exportGraph') + ' (Ctrl+E)',
                'title': t('exportGraph') + ' (Ctrl+E)'
            }
        });
        const exportIcon = exportBtn.createSpan();
        setIcon(exportIcon, 'download');
        exportBtn.addEventListener('click', () => this.showExportMenu(exportBtn));

        // Suggest implied links (shared groups, family fields, co-presence)
        const suggestBtn = this.toolbarEl.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: {
                'aria-label': t('suggestLinks'),
                'title': t('suggestLinks')
            }
        });
        setIcon(suggestBtn, 'link');
        suggestBtn.addEventListener('click', () => {
            new LinkSuggestionsModal(this.app, this.plugin, () => { void this.refresh(); }).open();
        });

        // Refresh button
        const refreshBtn = this.toolbarEl.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: { 
                'aria-label': t('refresh'),
                'title': t('refresh')
            }
        });
        setIcon(refreshBtn, 'refresh-cw');
        refreshBtn.addEventListener('click', () => { void (async () => {
            await this.graphRenderer?.refresh();
            this.updateFooterStatus();
        })(); });

        // Zoom in button
        const zoomInBtn = this.toolbarEl.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: { 
                'aria-label': t('zoomIn'),
                'title': t('zoomIn')
            }
        });
        setIcon(zoomInBtn, 'zoom-in');
        zoomInBtn.addEventListener('click', () => this.graphRenderer?.zoomIn());

        // Zoom out button
        const zoomOutBtn = this.toolbarEl.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: { 
                'aria-label': t('zoomOut'),
                'title': t('zoomOut')
            }
        });
        setIcon(zoomOutBtn, 'zoom-out');
        zoomOutBtn.addEventListener('click', () => this.graphRenderer?.zoomOut());

        // Fit to view button
        const fitBtn = this.toolbarEl.createEl('button', {
            cls: 'clickable-icon storyteller-toolbar-btn',
            attr: { 
                'aria-label': t('fitToView') + ' (F)',
                'title': t('fitToView') + ' (F)'
            }
        });
        setIcon(fitBtn, 'maximize-2');
        fitBtn.addEventListener('click', () => this.graphRenderer?.fitToView());
        
        // (keyboard shortcuts button removed)
    }

    /**
     * Build entity type filter icon bar
     */
    private buildEntityFilters(): void {
        if (!this.entityFilterEl) return;
        this.entityFilterEl.empty();

        const entityTypes: Array<{
            type: GraphEntityType;
            icon: string;
            label: string;
        }> = [
            { type: 'character', icon: 'user', label: t('characters') },
            { type: 'location', icon: 'map-pin', label: t('locations') },
            { type: 'event', icon: 'calendar', label: t('events') },
            { type: 'item', icon: 'package', label: t('items') },
            { type: 'culture', icon: 'landmark', label: t('cultures') || t('cultures') },
            { type: 'economy', icon: 'coins', label: t('economies') || t('economies') },
            { type: 'magicsystem', icon: 'sparkles', label: t('magicSystems') || t('mapViewMagic') },
            { type: 'group', icon: 'users', label: t('groups') || t('groups') }
        ];

        entityTypes.forEach(({ type, icon, label }) => {
            if (!this.entityFilterEl) return;
            
            const btn = this.entityFilterEl.createEl('button', {
                cls: 'storyteller-entity-filter-btn clickable-icon is-active',
                attr: { 
                    'aria-label': label,
                    'aria-pressed': 'true',
                    'data-entity-type': type,
                    'title': label
                }
            });
            setIcon(btn, icon);
            
            btn.addEventListener('click', () => {
                const isActive = btn.hasClass('is-active');
                if (isActive) {
                    btn.removeClass('is-active');
                } else {
                    btn.addClass('is-active');
                }
                btn.setAttribute('aria-pressed', !isActive ? 'true' : 'false');
                this.onFilterChange();
            });

            // Keyboard support
            btn.tabIndex = 0;
            btn.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    btn.click();
                }
            });
        });
    }

    /**
     * Build collapsible advanced filters section
     */
    private buildAdvancedFilters(): void {
        if (!this.advancedFiltersEl) return;
        this.advancedFiltersEl.empty();

        // Header with collapse toggle
        const header = this.advancedFiltersEl.createDiv('storyteller-advanced-filters-header');
        const chevron = header.createSpan({ cls: 'collapse-icon' });
        setIcon(chevron, 'chevron-right');
        header.createSpan({ text: t('filters') });

        // Content section (initially hidden)
        this.advancedFiltersContent = this.advancedFiltersEl.createDiv('storyteller-advanced-filters-content');
        this.advancedFiltersContent.setCssStyles({ display: 'none' });

        // Search input
        const searchContainer = this.advancedFiltersContent.createDiv('storyteller-filter-row');
        searchContainer.createEl('label', { text: t('search') });
        this.searchInput = searchContainer.createEl('input', {
            type: 'text',
            placeholder: t('searchEntities'),
            attr: { 'aria-label': t('searchEntities') }
        });
        this.searchInput.addEventListener('input', () => this.onFilterChange());

        // Timeline date range
        const timelineContainer = this.advancedFiltersContent.createDiv('storyteller-filter-row');
        timelineContainer.createEl('label', { text: t('filterByTimeline') });
        const dateRow = timelineContainer.createDiv('storyteller-date-range');
        this.startDateInput = dateRow.createEl('input', { 
            type: 'date',
            attr: { 'aria-label': t('timelineStart') }
        });
        dateRow.createSpan({ text: '—', cls: 'date-separator' });
        this.endDateInput = dateRow.createEl('input', { 
            type: 'date',
            attr: { 'aria-label': t('timelineEnd') }
        });
        this.startDateInput.addEventListener('change', () => this.onFilterChange());
        this.endDateInput.addEventListener('change', () => this.onFilterChange());

        // Toggle behavior
        header.addEventListener('click', () => {
            this.advancedFiltersExpanded = !this.advancedFiltersExpanded;
            if (this.advancedFiltersContent) {
                this.advancedFiltersContent.setCssStyles({ display: this.advancedFiltersExpanded ? 'block' : 'none' });
            }
            chevron.empty();
            setIcon(chevron, this.advancedFiltersExpanded ? 'chevron-down' : 'chevron-right');
            header.setAttribute('aria-expanded', this.advancedFiltersExpanded ? 'true' : 'false');
        });
        header.setAttribute('aria-expanded', 'false');
        header.setAttribute('role', 'button');
        header.tabIndex = 0;
        
        // Keyboard support for toggle
        header.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                header.click();
            }
        });
    }

    /**
     * Build graph container and initialize renderer
     */
    private async buildGraph(): Promise<void> {
        if (!this.graphContainer) return;
        this.graphContainer.empty();

        // Show loading state
        const loader = this.graphContainer.createDiv('storyteller-graph-loader');
        loader.createDiv('storyteller-loader-spinner');
        loader.createEl('p', { text: t('loadingNodes') });

        // Initialize graph renderer asynchronously
        try {
            await new Promise(resolve => window.setTimeout(resolve, 0)); // Yield to UI thread
            loader.remove();
            
            this.graphRenderer = new NetworkGraphRenderer(this.graphContainer, this.plugin);
            await this.graphRenderer.initializeCytoscape();
            await new Promise(resolve => window.requestAnimationFrame(resolve));
            await this.applyCurrentFilters();
            
            // Add zoom indicator
            this.addZoomIndicator();
        } catch (err) {
            console.error('[Storyteller] Network graph init error:', err);
            loader.remove();
            this.graphContainer.createEl('p', {
                text: t('networkGraphLoadFailed'),
                cls: 'storyteller-empty-state'
            });
        }
    }

    /**
     * Build status footer
     */
    private buildFooter(): void {
        if (!this.footerEl) return;
        this.footerEl.empty();
        
        this.footerStatusEl = this.footerEl.createSpan({
            cls: 'storyteller-graph-status',
            attr: { 'aria-live': 'polite' }
        });
        this.updateFooterStatus();
    }

    /**
     * Update footer status text
     */
    private updateFooterStatus(): void {
        if (!this.footerStatusEl || !this.graphRenderer) return;
        
        const nodeCount = this.graphRenderer.getNodeCount();
        const edgeCount = this.graphRenderer.getEdgeCount();
        
        if (nodeCount === 0 && edgeCount === 0) {
            this.footerStatusEl.setText(t('emptyGraphMessage'));
        } else {
            this.footerStatusEl.setText(
                `${t('showingXNodes', nodeCount)} • ${t('showingXEdges', edgeCount)}`
            );
        }
    }

    /**
     * Setup resize observer for responsive layout
     */
    private setupResizeObserver(): void {
        this.resizeObserver?.disconnect();
        this.resizeObserver = new ResizeObserver(() => {
            this.onResize();
        });
        this.resizeObserver.observe(this.containerEl);
    }

    /**
     * Handle resize events
     * Note: We don't call fitToView here to preserve user's zoom level
     * We only call resize() to update the canvas dimensions
     */
    onResize(): void {
        if (this.graphRenderer) {
            // Tell Cytoscape to update canvas size, but keep zoom/pan position
            this.graphRenderer.resize();
        }
    }

    /**
     * Get currently active entity types from filter buttons
     */
    private getActiveEntityTypes(): GraphEntityType[] {
        if (!this.entityFilterEl) return ['character', 'location', 'event', 'item', 'culture', 'economy', 'magicsystem', 'group'];
        
        const activeButtons = this.entityFilterEl.querySelectorAll('.storyteller-entity-filter-btn.is-active');
        const types: GraphEntityType[] = [];
        
        activeButtons.forEach(btn => {
            const type = btn.getAttribute('data-entity-type') as GraphEntityType;
            if (type) types.push(type);
        });
        
        // No active type means nothing is shown; the renderer draws an empty graph.
        return types;
    }

    /**
     * Handle filter changes with debouncing
     */
    private onFilterChange(): void {
        window.clearTimeout(this.filterDebounceTimer);
        this.filterDebounceTimer = window.setTimeout(() => { void (async () => {
            await this.applyCurrentFilters();
            this.updateFooterStatus();
        })(); }, 250);
    }

    /**
     * Apply current filter settings to graph
     */
    private async applyCurrentFilters(): Promise<void> {
        const activeTypes = this.getActiveEntityTypes();
        const searchQuery = this.searchInput?.value.trim() || '';
        const startDate = this.startDateInput?.value || '';
        const endDate = this.endDateInput?.value || '';

        this.currentFilters = {
            entityTypes: activeTypes,
            timelineStart: startDate || undefined,
            timelineEnd: endDate || undefined
        };

        if (this.graphRenderer) {
            await this.graphRenderer.applyFilters(this.currentFilters);
            
            // Apply search highlight if needed
            if (searchQuery) {
                this.graphRenderer.searchAndHighlight(searchQuery);
            } else {
                this.graphRenderer.clearSearch();
            }
        }
    }

    /** Display options: from the renderer once it exists, else as saved. */
    private display(): GraphDisplayOptions {
        return this.graphRenderer?.getDisplay() ?? sanitizeGraphDisplay(this.plugin.settings.networkGraphDisplay);
    }

    /**
     * The "Show" menu, built like the timeline's: what is drawn, as checked
     * items, with a badge counting the layers that are on so the state reads
     * without opening it. Spacing sits below, like the timeline's row density.
     */
    private createShowMenu(container: HTMLElement): void {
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

        const syncBadge = () => {
            const on = activeGraphLayers(this.display());
            badge.setText(String(on.length));
            badge.toggleClass('is-empty', on.length === 0);
            const summary = on.length ? on.join(', ') : t('noExtraLayers');
            btn.setAttribute('aria-label', t('timelineControlsBuilderShow0', summary));
            btn.setAttribute('title', t('timelineControlsBuilderShowing0', summary));
        };
        this.syncShowBadge = syncBadge;
        syncBadge();

        btn.addEventListener('click', clickEvent => {
            const display = this.display();
            const menu = new Menu();
            const set = (patch: Partial<GraphDisplayOptions>) => {
                void this.graphRenderer?.setDisplay(patch).then(() => {
                    syncBadge();
                    this.updateFooterStatus();
                });
            };
            const check = (title: string, key: keyof GraphDisplayOptions) => {
                menu.addItem(item => item.setTitle(title).setChecked(display[key] === true)
                    .onClick(() => set({ [key]: !display[key] })));
            };
            check(t('graphMenuImages'), 'showImages');
            check(t('graphAppearanceRelationshipLabels'), 'showEdgeLabels');
            check(t('graphAppearanceEndedRelationships'), 'showEnded');
            check(t('graphAppearanceImpliedRelationships'), 'showImplied');
            check(t('networkGraphViewGroupMembershipLines'), 'showMembership');
            check(t('graphAppearanceUnconnectedEntities'), 'showIsolated');
            menu.addSeparator();
            check(t('networkGraphViewSizeByConnections'), 'sizeByConnections');
            check(t('graphMenuLegend'), 'legendVisible');
            menu.addSeparator();
            GRAPH_SPACINGS.forEach(spacing => {
                menu.addItem(item => item.setTitle(t('networkGraphView0Spacing', spacing.label))
                    .setChecked(display.spacing === spacing.value)
                    .onClick(() => set({ spacing: spacing.value })));
            });
            menu.showAtMouseEvent(clickEvent);
        });
    }

    /**
     * Show layout menu
     */
    private showLayoutMenu(buttonEl: HTMLElement): void {
        const menu = new Menu();
        const current = this.display().layout;
        const labels: Record<string, string> = {
            cose: t('forceDirected'),
            circle: t('circle'),
            grid: t('grid'),
            concentric: t('concentric')
        };

        GRAPH_LAYOUTS.forEach(layout => {
            menu.addItem((item) => {
                item.setTitle(labels[layout.value] || layout.label)
                    .setIcon('layout')
                    .setChecked(layout.value === current)
                    .onClick(() => {
                        this.graphRenderer?.changeLayout(layout.value);
                    });
            });
        });

        menu.showAtMouseEvent(new MouseEvent('click', { 
            clientX: buttonEl.getBoundingClientRect().left,
            clientY: buttonEl.getBoundingClientRect().bottom
        }));
    }

    /**
     * Show export menu
     */
    private showExportMenu(buttonEl: HTMLElement): void {
        const menu = new Menu();
        
        menu.addItem((item) => {
            item.setTitle(t('exportAsPNG'))
                .setIcon('image')
                .onClick(() => {
                    void this.graphRenderer?.exportAsImage('png');
                });
        });

        menu.addItem((item) => {
            item.setTitle(t('exportAsJPG'))
                .setIcon('image')
                .onClick(() => {
                    void this.graphRenderer?.exportAsImage('jpg');
                });
        });

        menu.showAtMouseEvent(new MouseEvent('click', { 
            clientX: buttonEl.getBoundingClientRect().left,
            clientY: buttonEl.getBoundingClientRect().bottom
        }));
    }

    async onClose(): Promise<void> {
        // No keyboard listener to clean up (shortcuts removed)
        
        // Clean up resize observer
        if (this.resizeObserver) {
            this.resizeObserver.disconnect();
            this.resizeObserver = null;
        }

        // Clean up debounce timer
        window.clearTimeout(this.filterDebounceTimer);

        // Clean up graph renderer
        if (this.graphRenderer) {
            this.graphRenderer.destroy();
            this.graphRenderer = null;
        }
    }
    
    /**
     * Handle keyboard shortcuts for the graph view
     */
    // keyboard shortcuts removed

    /**
     * Refresh the graph with current data
     */
    async refresh(): Promise<void> {
        if (this.graphRenderer) {
            await this.graphRenderer.refresh();
            this.updateFooterStatus();
        }
    }
    
    /**
     * Add zoom indicator overlay
     */
    private addZoomIndicator(): void {
        if (!this.graphContainer) return;
        
        const zoomIndicator = this.graphContainer.createDiv('storyteller-zoom-indicator');
        zoomIndicator.setText('100%');
        
        // Update zoom on zoom events
        if (this.graphRenderer) {
             
            const cy = (this.graphRenderer as unknown as ZoomableGraphRenderer).cy;
            if (cy) {
                cy.on('zoom', () => {
                    const zoom = cy.zoom();
                    zoomIndicator.setText(`${Math.round(zoom * 100)}%`);
                });
            }
        }
    }
    
    /**
     * Show keyboard shortcuts modal
     */
    // keyboard shortcuts modal removed
}
