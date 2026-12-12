import { enumLabel } from '../i18n/enumLabels';
import { App, Modal, Notice } from 'obsidian';
import { TimelineEra } from '../types';
import StorytellerSuitePlugin from '../main';
import { EraModal } from './EraModal';
import { EraManager } from '../utils/EraManager';
import { ResponsiveModal } from './ResponsiveModal';
import { t, tPlural } from '../i18n/strings';

export class EraListModal extends ResponsiveModal {
    plugin: StorytellerSuitePlugin;
    private eras: TimelineEra[];
    private listContainer: HTMLElement;

    constructor(app: App, plugin: StorytellerSuitePlugin) {
        super(app);
        this.plugin = plugin;
        this.eras = plugin.getTimelineEras();
        this.modalEl.addClass('storyteller-era-list-modal');
    }

    onOpen() {
        super.onOpen();
        const { contentEl, footerEl } = this.createStructuredModalLayout();

        contentEl.createEl('h2', { text: t('eraListModalTimelineErasPeriods') });

        contentEl.createEl('p', {
            text: t('eraListModalOrganizeYourTimelineIntoActs'),
            cls: 'storyteller-modal-description'
        });

        // Create New Era Button
        const headerContainer = contentEl.createDiv('storyteller-list-header');
        headerContainer.createEl('button', {
            text: t('eraListModalCreateNewEra'),
            cls: 'mod-cta'
        }, btn => {
            btn.addEventListener('click', () => {
                this.openEraModal(null);
            });
        });

        headerContainer.createEl('button', {
            text: t('eraListModalDetectFromEventGaps')
        }, btn => {
            btn.addEventListener('click', () => { void this.detectErasFromEventGaps(); });
        });

        // Era count
        headerContainer.createEl('span', {
            text: tPlural('eraCountOne', 'eraCountOther', this.eras.length),
            cls: 'storyteller-list-count'
        });

        // List Container
        this.listContainer = contentEl.createDiv('storyteller-era-list');
        this.renderEraList();

        // Close button
        footerEl.createDiv({ cls: 'storyteller-modal-button-spacer', attr: { 'aria-hidden': 'true' } });
        this.createFooterButton(footerEl, 'Close', () => {
            this.close();
        });
    }

    private renderEraList() {
        this.listContainer.empty();

        if (this.eras.length === 0) {
            this.listContainer.createEl('p', {
                text: t('eraListModalNoErasCreatedYetCreate'),
                cls: 'storyteller-empty-state'
            });
            return;
        }

        // Sort eras by start date. Hidden eras stay in this list so they can be
        // shown again; the timeline itself is what filters them out.
        const sortedEras = EraManager.sortEras(this.eras);

        for (const era of sortedEras) {
            const eraCard = this.listContainer.createDiv('storyteller-era-card');

            // Color indicator
            const colorBar = eraCard.createDiv('storyteller-era-color-bar');
            if (era.color) {
                colorBar.setCssStyles({ backgroundColor: era.color });
            }

            // Era content
            const eraContent = eraCard.createDiv('storyteller-era-content');

            // Header row
            const headerRow = eraContent.createDiv('storyteller-era-header');
            headerRow.createEl('h3', { text: era.name });

            if (era.abbreviation) {
                headerRow.createEl('span', {
                    text: era.abbreviation,
                    cls: 'storyteller-era-type-badge'
                });
            }

            if (era.visible === false) {
                headerRow.createEl('span', {
                    text: t('eraListModalHidden'),
                    cls: 'storyteller-era-hidden-badge'
                });
            }

            if (era.type && era.type !== 'custom') {
                headerRow.createEl('span', {
                    text: enumLabel('eraType', era.type),
                    cls: 'storyteller-era-type-badge'
                });
            }

            // Date range
            eraContent.createDiv('storyteller-era-dates', div => {
                div.createEl('strong', { text: t('eraListModalPeriod') });
                div.createSpan({ text: `${era.startDate} → ${era.endDate}` });
            });

            // Duration
            const validation = EraManager.validateEra(era);
            if (validation.valid) {
                eraContent.createDiv('storyteller-era-duration', div => {
                    div.createEl('strong', { text: t('eraListModalDuration') });
                    div.createSpan({ text: EraManager.getEraDuration(era) });
                });
            } else {
                eraContent.createDiv('storyteller-era-error', div => {
                    div.createEl('strong', { text: t('eraListModalInvalid') });
                    div.createSpan({ text: validation.errors.join(', ') });
                });
            }

            // Description (if present)
            if (era.description) {
                eraContent.createDiv('storyteller-era-description', div => {
                    const desc = era.description && era.description.length > 100
                        ? era.description.slice(0, 100) + '...'
                        : era.description || '';
                    div.createSpan({ text: desc });
                });
            }

            // Event count
            const events = this.plugin.listEvents ? (async () => {
                const allEvents = await this.plugin.listEvents();
                return EraManager.getEventsInEra(era, allEvents);
            })() : Promise.resolve([]);

            void events.then(eventsInEra => {
                eraContent.createDiv('storyteller-era-events', div => {
                    div.createEl('strong', { text: t('conflictListModalEvents') });
                    div.createSpan({ text: eventsInEra.length.toString() });
                });
            });

            // Action buttons
            const actionRow = eraContent.createDiv('storyteller-era-actions');

            actionRow.createEl('button', {
                text: t('edit'),
                cls: 'storyteller-era-action-btn'
            }, btn => {
                btn.addEventListener('click', () => {
                    this.openEraModal(era);
                });
            });

            actionRow.createEl('button', {
                text: era.visible === false ? t('campaignShow') : t('eraListModalHide'),
                cls: 'storyteller-era-action-btn'
            }, btn => {
                btn.addEventListener('click', () => { void (async () => {
                    era.visible = era.visible === false ? true : false;
                    await this.plugin.updateTimelineEra(era);
                    this.renderEraList();
                })(); });
            });

            actionRow.createEl('button', {
                text: t('delete'),
                cls: 'storyteller-era-action-btn mod-warning'
            }, btn => {
                btn.addEventListener('click', () => { void (async () => {
                    const confirm = await this.confirmDelete(era.name);
                    if (confirm) {
                        await this.plugin.deleteTimelineEra(era.id);
                        this.eras = this.plugin.getTimelineEras();
                        this.renderEraList();
                    }
                })(); });
            });
        }
    }

    private async detectErasFromEventGaps(): Promise<void> {
        if (this.eras.length) {
            new Notice(t('eraListModalAutomaticEraDetectionWillNot'));
            return;
        }

        const suggestions = EraManager.inferErasFromEventGaps(await this.plugin.listEvents());
        if (!suggestions.length) {
            new Notice(t('eraListModalNoClearEraBoundariesFound'));
            return;
        }

        for (const era of suggestions) await this.plugin.createTimelineEra(era);
        this.eras = this.plugin.getTimelineEras();
        this.renderEraList();
        new Notice(t('eraListModalSuggested0EditableErasFrom', suggestions.length));
    }

    private openEraModal(era: TimelineEra | null) {
        const modal = new EraModal(
            this.app,
            this.plugin,
            era,
            async (updatedEra) => {
                if (era) {
                    // Update existing era
                    await this.plugin.updateTimelineEra(updatedEra);
                } else {
                    // Create new era
                    await this.plugin.createTimelineEra(updatedEra);
                }
                // Refresh the list
                this.eras = this.plugin.getTimelineEras();
                this.renderEraList();
            },
            async (eraToDelete) => {
                await this.plugin.deleteTimelineEra(eraToDelete.id);
                this.eras = this.plugin.getTimelineEras();
                this.renderEraList();
            }
        );
        modal.open();
    }

    private async confirmDelete(eraName: string): Promise<boolean> {
        return new Promise<boolean>(resolve => {
            const confirmModal = new Modal(this.app);
            confirmModal.contentEl.createEl('h3', { text: t('eraListModalDeleteEra') });
            confirmModal.contentEl.createEl('p', {
                text: t('eraListModalAreYouSureYouWant', eraName)
            });

            const btnContainer = confirmModal.contentEl.createDiv('modal-button-container');
            btnContainer.createEl('button', { text: t('cancel') }, cancelBtn => {
                cancelBtn.addEventListener('click', () => {
                    resolve(false);
                    confirmModal.close();
                });
            });
            btnContainer.createEl('button', {
                text: t('delete'),
                cls: 'mod-warning'
            }, deleteBtn => {
                deleteBtn.addEventListener('click', () => {
                    resolve(true);
                    confirmModal.close();
                });
            });

            confirmModal.open();
        });
    }

    onClose() {
        const { contentEl } = this;
        contentEl.empty();
    }
}
