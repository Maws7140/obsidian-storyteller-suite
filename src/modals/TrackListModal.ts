import { enumLabel } from '../i18n/enumLabels';
import { App, Modal } from 'obsidian';
import { TimelineTrack } from '../types';
import StorytellerSuitePlugin from '../main';
import { TimelineTrackModal } from './TimelineTrackModal';
import { TimelineTrackManager } from '../utils/TimelineTrackManager';
import { ResponsiveModal } from './ResponsiveModal';
import { t, tPlural } from '../i18n/strings';

export class TrackListModal extends ResponsiveModal {
    plugin: StorytellerSuitePlugin;
    private tracks: TimelineTrack[];
    private listContainer: HTMLElement;

    constructor(app: App, plugin: StorytellerSuitePlugin) {
        super(app);
        this.plugin = plugin;
        this.tracks = plugin.getTimelineTracks();
        this.modalEl.addClass('storyteller-track-list-modal');
    }

    onOpen() {
        super.onOpen();
        const { contentEl, footerEl } = this.createStructuredModalLayout();

        contentEl.createEl('h2', { text: t('trackListModalTimelineTracks') });

        contentEl.createEl('p', {
            text: t('trackListModalCreateCustomTimelineViewsFiltered'),
            cls: 'storyteller-modal-description'
        });

        // Create New Track Button
        const headerContainer = contentEl.createDiv('storyteller-list-header');
        headerContainer.createEl('button', {
            text: t('trackListModalCreateNewTrack'),
            cls: 'mod-cta'
        }, btn => {
            btn.addEventListener('click', () => {
                this.openTrackModal(null);
            });
        });

        // Track count
        headerContainer.createSpan({
            text: tPlural('trackCountOne', 'trackCountOther', this.tracks.length),
            cls: 'storyteller-list-count'
        });

        // List Container
        this.listContainer = contentEl.createDiv('storyteller-track-list');
        this.renderTrackList();

        // Close button
        footerEl.createDiv({ cls: 'storyteller-modal-button-spacer', attr: { 'aria-hidden': 'true' } });
        this.createFooterButton(footerEl, t('uiClose'), () => {
            this.close();
        });
    }

    private renderTrackList() {
        this.listContainer.empty();

        if (this.tracks.length === 0) {
            this.listContainer.createEl('p', {
                text: t('trackListModalNoTracksCreatedYetClick'),
                cls: 'storyteller-empty-state'
            });
            return;
        }

        // Sort tracks by sort order and name
        const sortedTracks = [...this.tracks].sort((a, b) => {
            const orderA = a.sortOrder ?? 999;
            const orderB = b.sortOrder ?? 999;
            if (orderA !== orderB) return orderA - orderB;
            return a.name.localeCompare(b.name);
        });

        for (const track of sortedTracks) {
            const trackCard = this.listContainer.createDiv('storyteller-track-card');

            // Color indicator
            const colorBar = trackCard.createDiv('storyteller-track-color-bar');
            if (track.color) {
                colorBar.setCssStyles({ backgroundColor: track.color });
            }

            // Track content
            const trackContent = trackCard.createDiv('storyteller-track-content');

            // Header row
            const headerRow = trackContent.createDiv('storyteller-track-header');
            headerRow.createEl('h3', { text: track.name });

            if (track.visible === false) {
                headerRow.createSpan({
                    text: t('eraListModalHidden'),
                    cls: 'storyteller-track-hidden-badge'
                });
            }

            if (track.type && track.type !== 'custom') {
                headerRow.createSpan({
                    text: enumLabel('trackType', track.type),
                    cls: 'storyteller-track-type-badge'
                });
            }

            // Description (if present)
            if (track.description) {
                trackContent.createDiv('storyteller-track-description', div => {
                    const desc = track.description!.length > 100
                        ? track.description!.slice(0, 100) + '...'
                        : track.description!;
                    div.createSpan({ text: desc });
                });
            }

            // Filter criteria summary
            if (track.filterCriteria) {
                const criteriaDiv = trackContent.createDiv('storyteller-track-criteria');
                criteriaDiv.createEl('strong', { text: t('trackListModalFilters') });

                const criteria: string[] = [];
                if (track.filterCriteria.characters && track.filterCriteria.characters.length > 0) {
                    criteria.push(t('trackFilterCharacters', track.filterCriteria.characters.join(', ')));
                }
                if (track.filterCriteria.locations && track.filterCriteria.locations.length > 0) {
                    criteria.push(t('trackFilterLocations', track.filterCriteria.locations.join(', ')));
                }
                if (track.filterCriteria.groups && track.filterCriteria.groups.length > 0) {
                    criteria.push(t('trackFilterGroups', track.filterCriteria.groups.join(', ')));
                }
                if (track.filterCriteria.tags && track.filterCriteria.tags.length > 0) {
                    criteria.push(t('trackFilterTags', track.filterCriteria.tags.join(', ')));
                }
                if (track.filterCriteria.milestonesOnly) {
                    criteria.push(t('milestonesOnly'));
                }

                if (criteria.length > 0) {
                    criteriaDiv.createSpan({ text: criteria.join(' • ') });
                } else {
                    criteriaDiv.createSpan({ text: t('trackListModalNoFiltersShowsAllEvents'), cls: 'storyteller-track-no-filters' });
                }
            }

            // Event count (async)
            const validation = TimelineTrackManager.validateTrack(track);
            if (validation.valid) {
                const events = this.plugin.listEvents ? (async () => {
                    const allEvents = await this.plugin.listEvents();
                    return TimelineTrackManager.getEventsForTrack(track, allEvents);
                })() : Promise.resolve([]);

                void events.then(eventsInTrack => {
                    trackContent.createDiv('storyteller-track-events', div => {
                        div.createEl('strong', { text: t('conflictListModalEvents') });
                        div.createSpan({ text: eventsInTrack.length.toString() });
                    });
                });
            } else {
                trackContent.createDiv('storyteller-track-error', div => {
                    div.createEl('strong', { text: t('eraListModalInvalid') });
                    div.createSpan({ text: validation.errors.join(', ') });
                });
            }

            // Action buttons
            const actionRow = trackContent.createDiv('storyteller-track-actions');

            actionRow.createEl('button', {
                text: t('edit'),
                cls: 'storyteller-track-action-btn'
            }, btn => {
                btn.addEventListener('click', () => {
                    this.openTrackModal(track);
                });
            });

            actionRow.createEl('button', {
                text: track.visible === false ? t('campaignShow') : t('eraListModalHide'),
                cls: 'storyteller-track-action-btn'
            }, btn => {
                btn.addEventListener('click', () => { void (async () => {
                    track.visible = track.visible === false ? true : false;
                    await this.plugin.updateTimelineTrack(track);
                    this.renderTrackList();
                })(); });
            });

            actionRow.createEl('button', {
                text: t('delete'),
                cls: 'storyteller-track-action-btn mod-warning'
            }, btn => {
                btn.addEventListener('click', () => { void (async () => {
                    const confirm = await this.confirmDelete(track.name);
                    if (confirm) {
                        await this.plugin.deleteTimelineTrack(track.id);
                        this.tracks = this.plugin.getTimelineTracks();
                        this.renderTrackList();
                    }
                })(); });
            });
        }
    }

    private openTrackModal(track: TimelineTrack | null) {
        const modal = new TimelineTrackModal(
            this.app,
            this.plugin,
            track,
            async (updatedTrack) => {
                if (track) {
                    // Update existing track
                    await this.plugin.updateTimelineTrack(updatedTrack);
                } else {
                    // Create new track
                    await this.plugin.createTimelineTrack(updatedTrack);
                }
                // Refresh the list
                this.tracks = this.plugin.getTimelineTracks();
                this.renderTrackList();
            },
            async (trackToDelete) => {
                await this.plugin.deleteTimelineTrack(trackToDelete.id);
                this.tracks = this.plugin.getTimelineTracks();
                this.renderTrackList();
            }
        );
        modal.open();
    }

    private async confirmDelete(trackName: string): Promise<boolean> {
        return new Promise<boolean>(resolve => {
            const confirmModal = new Modal(this.app);
            confirmModal.contentEl.createEl('h3', { text: t('timelineTrackModalDeleteTrack') });
            confirmModal.contentEl.createEl('p', {
                text: t('eraListModalAreYouSureYouWant', trackName)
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
