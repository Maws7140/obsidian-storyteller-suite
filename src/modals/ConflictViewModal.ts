import { App, Modal, Setting, Notice } from 'obsidian';
import { DetectedConflict, ConflictDetector, conflictDetailDisplay, conflictMessageDisplay } from '../utils/ConflictDetector';
import { Event, Location } from '../types';
import { t } from '../i18n/strings';
import { enumLabel } from '../i18n/enumLabels';
import StorytellerSuitePlugin from '../main';

type ConflictSeverityFilter = 'all' | 'error' | 'warning' | 'info';
type ConflictTypeFilter = 'all' | 'location' | 'character' | 'temporal' | 'dependency';

/**
 * Modal for viewing and managing timeline conflicts
 * Shows detected conflicts grouped by type and severity
 */
export class ConflictViewModal extends Modal {
    private plugin: StorytellerSuitePlugin;
    private conflicts: DetectedConflict[];
    private filteredConflicts: DetectedConflict[];
    private selectedSeverity: ConflictSeverityFilter = 'all';
    private selectedType: ConflictTypeFilter = 'all';
    private conflictListEl: HTMLElement | null = null;
    private locations: Location[] = [];

    constructor(
        app: App,
        plugin: StorytellerSuitePlugin,
        conflicts: DetectedConflict[]
    ) {
        super(app);
        this.plugin = plugin;
        this.conflicts = conflicts;
        this.filteredConflicts = conflicts;
    }

    async onOpen(): Promise<void> {
        const { contentEl } = this;
        contentEl.empty();
        this.modalEl.addClass('storyteller-modal-scroll');
        contentEl.addClass('storyteller-conflict-viewer');

        // Load locations for name resolution
        this.locations = await this.plugin.listLocations();

        // Title
        contentEl.createEl('h2', { text: t('conflictListModalTimelineConflicts') });

        // Summary stats
        this.renderSummary(contentEl);

        // Filters
        this.renderFilters(contentEl);

        // Export button
        new Setting(contentEl)
            .setName(t('conflictViewModalExportReport'))
            .setDesc(t('conflictViewModalGenerateAMarkdownReportOf'))
            .addButton(btn => btn
                .setButtonText(t('export'))
                .onClick(() => this.exportReport())
            );

        // Conflict list container
        this.conflictListEl = contentEl.createDiv({ cls: 'storyteller-conflict-list' });
        this.renderConflictList();

        // Close button
        const buttonContainer = new Setting(contentEl);
        buttonContainer.addButton(btn => btn
            .setButtonText(t('close'))
            .onClick(() => this.close())
        );

        // Styles are loaded from styles.css.
    }

    private renderSummary(containerEl: HTMLElement): void {
        const summaryEl = containerEl.createDiv({ cls: 'storyteller-conflict-summary' });

        const errors = this.conflicts.filter(c => c.severity === 'error');
        const warnings = this.conflicts.filter(c => c.severity === 'warning');
        const info = this.conflicts.filter(c => c.severity === 'info');

        summaryEl.createEl('div', {
            text: t('conflictViewModalTotal0', this.conflicts.length),
            cls: 'storyteller-conflict-stat'
        });

        if (errors.length > 0) {
            summaryEl.createEl('div', {
                text: t('conflictViewModalErrors0', errors.length),
                cls: 'storyteller-conflict-stat storyteller-conflict-error'
            });
        }

        if (warnings.length > 0) {
            summaryEl.createEl('div', {
                text: t('conflictViewModalWarnings0', warnings.length),
                cls: 'storyteller-conflict-stat storyteller-conflict-warning'
            });
        }

        if (info.length > 0) {
            summaryEl.createEl('div', {
                text: t('conflictViewModalInfo0', info.length),
                cls: 'storyteller-conflict-stat storyteller-conflict-info'
            });
        }

        if (this.conflicts.length === 0) {
            summaryEl.createEl('div', {
                text: t('conflictViewModalNoConflictsDetected'),
                cls: 'storyteller-conflict-none'
            });
        }
    }

    private renderFilters(containerEl: HTMLElement): void {
        const filtersEl = containerEl.createDiv({ cls: 'storyteller-conflict-filters' });

        // Severity filter
        new Setting(filtersEl)
            .setName(t('conflictViewModalFilterBySeverity'))
            .addDropdown(dropdown => {
                dropdown
                    .addOption('all', t('all'))
                    .addOption('error', t('conflictViewModalErrorsOnly'))
                    .addOption('warning', t('conflictViewModalWarningsOnly'))
                    .addOption('info', t('conflictViewModalInfoOnly'))
                    .setValue(this.selectedSeverity)
                    .onChange(value => {
                        this.selectedSeverity = value as ConflictSeverityFilter;
                        this.applyFilters();
                    });
            });

        // Type filter
        new Setting(filtersEl)
            .setName(t('conflictViewModalFilterByType'))
            .addDropdown(dropdown => {
                dropdown
                    .addOption('all', t('conflictViewModalAllTypes'))
                    .addOption('location', t('conflictViewModalLocationConflicts'))
                    .addOption('character', t('conflictViewModalCharacterConflicts'))
                    .addOption('temporal', t('conflictViewModalTemporalConflicts'))
                    .addOption('dependency', t('conflictViewModalDependencyConflicts'))
                    .setValue(this.selectedType)
                    .onChange(value => {
                        this.selectedType = value as ConflictTypeFilter;
                        this.applyFilters();
                    });
            });
    }

    private applyFilters(): void {
        let filtered = this.conflicts;

        // Apply severity filter
        if (this.selectedSeverity !== 'all') {
            filtered = ConflictDetector.getConflictsBySeverity(this.selectedSeverity, filtered);
        }

        // Apply type filter
        if (this.selectedType !== 'all') {
            filtered = ConflictDetector.getConflictsByType(this.selectedType, filtered);
        }

        this.filteredConflicts = filtered;
        this.renderConflictList();
    }

    private renderConflictList(): void {
        if (!this.conflictListEl) return;
        this.conflictListEl.empty();

        if (this.filteredConflicts.length === 0) {
            this.conflictListEl.createDiv({
                text: t('conflictViewModalNoConflictsMatchTheSelected'),
                cls: 'storyteller-empty-state'
            });
            return;
        }

        // Group by type
        const grouped = this.groupConflictsByType(this.filteredConflicts);

        for (const [type, typeConflicts] of Object.entries(grouped)) {
            if (typeConflicts.length === 0) continue;

            const typeSection = this.conflictListEl.createDiv({
                cls: 'storyteller-conflict-type-section'
            });

            typeSection.createEl('h3', {
                text: t('conflictViewModal0Conflicts1', enumLabel('conflictKind', type), typeConflicts.length)
            });

            typeConflicts.forEach(conflict => {
                this.renderConflict(typeSection, conflict);
            });
        }
    }

    private renderConflict(containerEl: HTMLElement, conflict: DetectedConflict): void {
        const conflictEl = containerEl.createDiv({
            cls: `storyteller-conflict-item storyteller-conflict-${conflict.severity}`
        });

        // Header with severity badge
        const headerEl = conflictEl.createDiv({ cls: 'storyteller-conflict-header' });

        headerEl.createSpan({
            text: enumLabel('conflictSeverity', conflict.severity),
            cls: `storyteller-conflict-badge storyteller-conflict-badge-${conflict.severity}`
        });

        headerEl.createSpan({
            text: conflictMessageDisplay(conflict),
            cls: 'storyteller-conflict-message'
        });

        // Details
        const detailsEl = conflictEl.createDiv({ cls: 'storyteller-conflict-details' });

        if (conflict.character) {
            detailsEl.createEl('div', {
                text: t('campaignTagCharacter', conflict.character),
                cls: 'storyteller-conflict-detail'
            });
        }

        const detailText = conflictDetailDisplay(conflict);
        if (detailText) {
            detailsEl.createEl('div', {
                text: detailText,
                cls: 'storyteller-conflict-description'
            });
        }

        // Involved events
        if (conflict.events.length > 0) {
            const eventsEl = detailsEl.createDiv({ cls: 'storyteller-conflict-events' });
            eventsEl.createEl('strong', { text: t('conflictViewModalInvolvedEvents') });

            const eventList = eventsEl.createEl('ul');
            conflict.events.forEach(event => {
                const eventItem = eventList.createEl('li');
                const eventLink = eventItem.createEl('a', {
                    text: event.name,
                    cls: 'storyteller-conflict-event-link'
                });
                eventLink.addEventListener('click', () => {
                    void this.openEvent(event);
                });

                if (event.dateTime) {
                    eventItem.createSpan({
                        text: ` (${event.dateTime})`,
                        cls: 'storyteller-conflict-event-date'
                    });
                }

                if (event.location) {
                    eventItem.createSpan({
                        text: ` @ ${this.resolveLocationName(event.location)}`,
                        cls: 'storyteller-conflict-event-location'
                    });
                }
            });
        }

        // Time overlap details
        if (conflict.details.timeOverlap) {
            const overlap = conflict.details.timeOverlap;
            detailsEl.createEl('div', {
                text: t('conflictViewModalOverlap01', overlap.start.toLocaleString(), overlap.end.toLocaleString()),
                cls: 'storyteller-conflict-overlap'
            });
        }

        // Locations (for location conflicts)
        if (conflict.details.locations && conflict.details.locations.length > 0) {
            const locationNames = conflict.details.locations.map(loc => this.resolveLocationName(loc));
            detailsEl.createEl('div', {
                text: t('conflictViewModalLocations0', locationNames.join(', ')),
                cls: 'storyteller-conflict-locations'
            });
        }
    }

    private groupConflictsByType(conflicts: DetectedConflict[]): Record<string, DetectedConflict[]> {
        return {
            location: conflicts.filter(c => c.type === 'location'),
            character: conflicts.filter(c => c.type === 'character'),
            temporal: conflicts.filter(c => c.type === 'temporal'),
            dependency: conflicts.filter(c => c.type === 'dependency')
        };
    }


    /**
     * Resolve a location ID or name to its display name
     */
    private resolveLocationName(locationValue: string): string {
        // First, try to find by ID
        const locationById = this.locations.find(loc => loc.id === locationValue);
        if (locationById) {
            return locationById.name;
        }
        // If not found by ID, try to find by name (in case it's already a name)
        const locationByName = this.locations.find(loc => loc.name === locationValue);
        if (locationByName) {
            return locationByName.name;
        }
        // Return original value if no match found
        return locationValue;
    }

    private async openEvent(event: Event): Promise<void> {
        // Close this modal
        this.close();

        // Find and open the event file
        const file = this.app.vault.getAbstractFileByPath(event.filePath || '');
        if (file) {
            await this.app.workspace.openLinkText(event.filePath || '', '', false);
        } else {
            new Notice(t('conflictViewModalCouldNotFindFileFor', event.name));
        }
    }

    private async exportReport(): Promise<void> {
        const report = ConflictDetector.generateConflictReport(this.conflicts);

        // Create a new note with the report
        const fileName = `Timeline Conflict Report ${new Date().toISOString().split('T')[0]}.md`;
        const filePath = `${fileName}`;

        try {
            await this.app.vault.create(filePath, report);
            new Notice(t('conflictViewModalConflictReportExportedTo0', fileName));
        } catch (error) {
            new Notice(t('conflictViewModalFailedToExportReport0', String(error)));
        }
    }
    onClose(): void {
        const { contentEl } = this;
        contentEl.empty();
    }
}
