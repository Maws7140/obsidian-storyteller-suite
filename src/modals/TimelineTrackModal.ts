import { App, Modal, Setting, Notice } from 'obsidian';
import { TimelineTrack } from '../types';
import StorytellerSuitePlugin from '../main';
import { TimelineTrackManager } from '../utils/TimelineTrackManager';
import { ResponsiveModal } from './ResponsiveModal';
import { t } from '../i18n/strings';

export type TrackModalSubmitCallback = (track: TimelineTrack) => Promise<void>;
export type TrackModalDeleteCallback = (track: TimelineTrack) => Promise<void>;

export class TimelineTrackModal extends ResponsiveModal {
    track: TimelineTrack;
    plugin: StorytellerSuitePlugin;
    onSubmit: TrackModalSubmitCallback;
    onDelete?: TrackModalDeleteCallback;
    isNew: boolean;

    constructor(
        app: App,
        plugin: StorytellerSuitePlugin,
        track: TimelineTrack | null,
        onSubmit: TrackModalSubmitCallback,
        onDelete?: TrackModalDeleteCallback
    ) {
        super(app);
        this.plugin = plugin;
        this.isNew = track === null;

        // Initialize with default values for new track
        const initialTrack: TimelineTrack = track ? { ...track } : {
            id: `track-${Date.now()}`,
            name: '',
            type: 'custom',
            description: '',
            color: TimelineTrackManager.generateTrackColor(0),
            filterCriteria: {},
            sortOrder: 0,
            visible: true
        };

        this.track = initialTrack;
        this.onSubmit = onSubmit;
        this.onDelete = onDelete;
        this.modalEl.addClass('storyteller-track-modal');
    }

    onOpen() {
        super.onOpen();
        const { contentEl, footerEl } = this.createStructuredModalLayout();

        contentEl.createEl('h2', {
            text: this.isNew ? t('timelineTrackModalCreateTimelineTrack') : t('timelineTrackModalEditTrack0', this.track.name)
        });

        // Name
        new Setting(contentEl)
            .setName(t('timelineTrackModalTrackName'))
            .setDesc(t('timelineTrackModalNameOfThisTimelineTrack'))
            .addText(text => text
                .setPlaceholder(t('timelineTrackModalEGMainCharacterPolitical'))
                .setValue(this.track.name)
                .onChange(value => {
                    this.track.name = value;
                })
                .inputEl.addClass('storyteller-modal-input-large'));

        // Type
        new Setting(contentEl)
            .setName(t('timelineTrackModalTrackType'))
            .setDesc(t('timelineTrackModalCategoryOfThisTrack'))
            .addDropdown(dropdown => {
                dropdown
                    .addOption('global', t('timelineTrackModalGlobalAllEvents'))
                    .addOption('character', t('timelineTrackModalCharacterSpecific'))
                    .addOption('location', t('timelineTrackModalLocationSpecific'))
                    .addOption('group', t('timelineTrackModalGroupSpecific'))
                    .addOption('custom', t('timelineTrackModalCustomFilter'))
                    .setValue(this.track.type || 'custom')
                    .onChange(value => {
                        this.track.type = value as TimelineTrack['type'];
                    });
            });

        // Entity ID (for character/location/group types)
        if (this.track.type && ['character', 'location', 'group'].includes(this.track.type)) {
            new Setting(contentEl)
                .setName(t('timelineTrackModalEntityId'))
                .setDesc(t('timelineTrackModalIdOfThe0This', this.track.type))
                .addText(text => text
                    .setPlaceholder(t('timelineTrackModalEnterEntityId'))
                    .setValue(this.track.entityId || '')
                    .onChange(value => {
                        this.track.entityId = value || undefined;
                    }));
        }

        // Color
        new Setting(contentEl)
            .setName(t('timelineTrackModalTrackColor'))
            .setDesc(t('timelineTrackModalColorForThisTrackHex'))
            .addText(text => {
                text
                    .setPlaceholder(t('timelineTrackModalRrggbbOrHslHS'))
                    .setValue(this.track.color || '')
                    .onChange(value => {
                        this.track.color = value || TimelineTrackManager.generateTrackColor(0);
                    });
                text.inputEl.setCssStyles({ width: '150px' });
            })
            .addButton(button => button
                .setButtonText(t('eraModalRandom'))
                .setTooltip(t('eraModalGenerateRandomColor'))
                .onClick(() => {
                    const randomColor = TimelineTrackManager.generateTrackColor(Math.floor(Math.random() * 10));
                    this.track.color = randomColor;
                    const inputEl = contentEl.querySelector('input[placeholder*="RRGGBB"]') as HTMLInputElement;
                    if (inputEl) {
                        inputEl.value = randomColor;
                    }
                    new Notice(t('eraModalColorSetTo0', randomColor));
                }));

        // Description
        new Setting(contentEl)
            .setName(t('description'))
            .setDesc(t('timelineTrackModalWhatThisTrackShows'))
            .setClass('storyteller-modal-setting-vertical')
            .addTextArea(text => {
                text
                    .setPlaceholder(t('timelineTrackModalDescribeWhatEventsShouldAppear'))
                    .setValue(this.track.description || '')
                    .onChange(value => {
                        this.track.description = value || undefined;
                    });
                text.inputEl.rows = 3;
                text.inputEl.addClass('storyteller-modal-textarea');
            });

        // Filter Criteria Section
        contentEl.createEl('h3', { text: t('timelineTrackModalFilterCriteria') });
        contentEl.createEl('p', {
            text: t('timelineTrackModalDefineWhichEventsShouldAppear'),
            cls: 'storyteller-modal-description'
        });

        if (!this.track.filterCriteria) {
            this.track.filterCriteria = {};
        }

        // Character filter
        new Setting(contentEl)
            .setName(t('characters'))
            .setDesc(t('timelineTrackModalShowEventsWithTheseCharacters'))
            .addText(text => text
                .setPlaceholder(t('timelineTrackModalCharacter1Character2'))
                .setValue(this.track.filterCriteria?.characters?.join(', ') || '')
                .onChange(value => {
                    if (!this.track.filterCriteria) this.track.filterCriteria = {};
                    this.track.filterCriteria.characters = value
                        ? value.split(',').map(s => s.trim()).filter(s => s)
                        : undefined;
                }));

        // Location filter
        new Setting(contentEl)
            .setName(t('locations'))
            .setDesc(t('timelineTrackModalShowEventsAtTheseLocations'))
            .addText(text => text
                .setPlaceholder(t('timelineTrackModalLocation1Location2'))
                .setValue(this.track.filterCriteria?.locations?.join(', ') || '')
                .onChange(value => {
                    if (!this.track.filterCriteria) this.track.filterCriteria = {};
                    this.track.filterCriteria.locations = value
                        ? value.split(',').map(s => s.trim()).filter(s => s)
                        : undefined;
                }));

        // Group filter
        new Setting(contentEl)
            .setName(t('groups'))
            .setDesc(t('timelineTrackModalShowEventsInTheseGroups'))
            .addText(text => text
                .setPlaceholder(t('timelineTrackModalGroup1Group2'))
                .setValue(this.track.filterCriteria?.groups?.join(', ') || '')
                .onChange(value => {
                    if (!this.track.filterCriteria) this.track.filterCriteria = {};
                    this.track.filterCriteria.groups = value
                        ? value.split(',').map(s => s.trim()).filter(s => s)
                        : undefined;
                }));

        // Tag filter
        new Setting(contentEl)
            .setName(t('tags'))
            .setDesc(t('timelineTrackModalShowEventsWithTheseTags'))
            .addText(text => text
                .setPlaceholder(t('timelineTrackModalTag1Tag2'))
                .setValue(this.track.filterCriteria?.tags?.join(', ') || '')
                .onChange(value => {
                    if (!this.track.filterCriteria) this.track.filterCriteria = {};
                    this.track.filterCriteria.tags = value
                        ? value.split(',').map(s => s.trim()).filter(s => s)
                        : undefined;
                }));

        // Milestones only
        new Setting(contentEl)
            .setName(t('milestonesOnly'))
            .setDesc(t('timelineTrackModalShowOnlyMilestoneEvents'))
            .addToggle(toggle => toggle
                .setValue(this.track.filterCriteria?.milestonesOnly || false)
                .onChange(value => {
                    if (!this.track.filterCriteria) this.track.filterCriteria = {};
                    this.track.filterCriteria.milestonesOnly = value;
                }));

        // Visible Toggle
        new Setting(contentEl)
            .setName(t('timelineTrackModalVisibleInTrackSelector'))
            .setDesc(t('timelineTrackModalShowThisTrackInThe'))
            .addToggle(toggle => toggle
                .setValue(this.track.visible !== false)
                .onChange(value => {
                    this.track.visible = value;
                }));

        // Sort Order
        new Setting(contentEl)
            .setName(t('eraModalSortOrder'))
            .setDesc(t('timelineTrackModalLowerNumbersAppearFirstIn'))
            .addText(text => text
                .setPlaceholder('0')
                .setValue(this.track.sortOrder?.toString() || '')
                .onChange(value => {
                    const num = parseInt(value);
                    this.track.sortOrder = isNaN(num) ? undefined : num;
                })
                .inputEl.setAttribute('type', 'number'));

        // Action Buttons
        if (!this.isNew && this.onDelete) {
            this.createFooterButton(footerEl, t('timelineTrackModalDeleteTrack2'), async () => {
                const confirm = await new Promise<boolean>(resolve => {
                    const confirmModal = new Modal(this.app);
                    confirmModal.contentEl.createEl('h3', { text: t('timelineTrackModalDeleteTrack') });
                    confirmModal.contentEl.createEl('p', {
                        text: t('eraListModalAreYouSureYouWant', this.track.name)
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

                if (confirm && this.onDelete) {
                    await this.onDelete(this.track);
                    this.close();
                }
            }, { warning: true });
        }
        footerEl.createDiv({ cls: 'storyteller-modal-button-spacer', attr: { 'aria-hidden': 'true' } });
        this.createFooterButton(footerEl, t('uiCancel'), () => {
            this.close();
        });
        this.createFooterButton(footerEl, this.isNew ? t('timelineTrackModalCreateTrack') : t('templateVariableEditorModalSaveChanges'), async () => {
            const validation = TimelineTrackManager.validateTrack(this.track);
            if (!validation.valid) {
                new Notice(t('eraModalValidationFailed0', validation.errors.join('\n')));
                return;
            }

            try {
                await this.onSubmit(this.track);
                new Notice(t(this.isNew ? 'trackSaved' : 'trackUpdated', this.track.name));
                this.close();
            } catch {
                
                new Notice(t('timelineTrackModalErrorSavingTrackCheckConsole'));
            }
        }, { cta: true });
    }

    onClose() {
        const { contentEl } = this;
        contentEl.empty();
    }
}
