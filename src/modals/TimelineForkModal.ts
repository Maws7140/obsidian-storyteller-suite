import { App, Modal, Setting, Notice, TextComponent } from 'obsidian';
import type StorytellerSuitePlugin from '../main';
import type { TimelineFork, Event } from '../types';
import { EventSuggestModal } from './EventSuggestModal';
import { setButtonDestructive } from '../utils/ButtonStyles';
import { t } from '../i18n/strings';

export type TimelineForkModalSubmitCallback = (fork: TimelineFork) => Promise<void>;
export type TimelineForkModalDeleteCallback = (fork: TimelineFork) => Promise<void>;

/**
 * Modal for creating and editing timeline forks (alternate timelines)
 */
export class TimelineForkModal extends Modal {
    fork: TimelineFork;
    plugin: StorytellerSuitePlugin;
    onSubmit: TimelineForkModalSubmitCallback;
    onDelete?: TimelineForkModalDeleteCallback;
    isNew: boolean;

    constructor(
        app: App,
        plugin: StorytellerSuitePlugin,
        fork: TimelineFork | null,
        onSubmit: TimelineForkModalSubmitCallback,
        onDelete?: TimelineForkModalDeleteCallback
    ) {
        super(app);
        this.plugin = plugin;
        this.onSubmit = onSubmit;
        this.onDelete = onDelete;
        this.isNew = fork === null;

        this.fork = fork || {
            id: Date.now().toString(),
            name: '',
            parentTimelineId: undefined,
            divergenceEvent: '',
            divergenceDate: '',
            description: '',
            status: 'exploring',
            linkedEvents: [],
            alteredCharacters: [],
            alteredLocations: [],
            color: this.plugin.generateRandomColor(),
            created: new Date().toISOString(),
            notes: ''
        };

        this.modalEl.addClass('storyteller-timeline-fork-modal', 'storyteller-modal-scroll');
    }

    async onOpen(): Promise<void> {
        const { contentEl } = this;
        contentEl.empty();

        contentEl.createEl('h2', {
            text: this.isNew ? t('timelineForkModalCreateTimelineFork') : t('timelineForkModalEditTimelineFork0', this.fork.name)
        });

        // Name
        new Setting(contentEl)
            .setName(t('timelineForkModalForkName'))
            .setDesc(t('timelineForkModalDescriptiveNameForThisAlternate'))
            .addText(text => text
                .setPlaceholder(t('timelineForkModalEGWhatIfThe'))
                .setValue(this.fork.name)
                .onChange(value => this.fork.name = value)
            );

        // Divergence Event (with suggester)
        const divergenceEventSetting = new Setting(contentEl)
            .setName(t('timelineForkModalDivergenceEvent'))
            .setDesc(t('timelineForkModalTheEventWhereThisTimeline'));

        let divergenceEventTextInput: TextComponent | null = null;
        divergenceEventSetting.addText(text => text
            .setPlaceholder(t('timelineForkModalSelectOrEnterEventName'))
            .setValue(this.fork.divergenceEvent)
            .onChange(value => this.fork.divergenceEvent = value)
            .then(component => {
                divergenceEventTextInput = component;
            })
        );

        divergenceEventSetting.addButton(button => button
            .setButtonText(t('eventModalSelectEvent'))
            .onClick(async () => {
                new EventSuggestModal(
                    this.app,
                    this.plugin,
                    (selectedEvent: Event) => {
                        this.fork.divergenceEvent = selectedEvent.name;
                        // Update the text input to show selected event
                        divergenceEventTextInput?.setValue(selectedEvent.name);
                    }
                ).open();
            })
        );

        // Divergence Date
        new Setting(contentEl)
            .setName(t('timelineForkModalDivergenceDate'))
            .setDesc(t('timelineForkModalWhenThisTimelineDivergesYyyy'))
            .addText(text => text
                .setPlaceholder('E.g., 1985-02-15')
                .setValue(this.fork.divergenceDate)
                .onChange(value => this.fork.divergenceDate = value)
            );

        // Status
        new Setting(contentEl)
            .setName(t('status'))
            .setDesc(t('timelineForkModalCurrentStatusOfThisTimeline'))
            .addDropdown(dropdown => dropdown
                .addOptions({
                    'exploring': t('forkExploring'),
                    'canon': t('timelineForkModalCanonThisIsTheMain'),
                    'abandoned': t('forkAbandoned'),
                    'merged': t('timelineForkModalMergedBackToMainTimeline')
                })
                .setValue(this.fork.status || 'exploring')
                .onChange(value => this.fork.status = value as 'exploring' | 'canon' | 'abandoned' | 'merged')
            );

        // Color Picker
        const colorSetting = new Setting(contentEl)
            .setName(t('timelineForkModalTimelineColor'))
            .setDesc(t('timelineForkModalColorForVisualizingThisFork'));

        let colorTextInput: TextComponent | null = null;
        colorSetting.addText(text => {
            text.setValue(this.fork.color || '#FF6B6B')
                .onChange(value => this.fork.color = value);
            text.inputEl.setAttribute('type', 'color');
            text.inputEl.setCssStyles({ width: '100px' });
            text.inputEl.setCssStyles({ height: '40px' });
            colorTextInput = text;
        });

        colorSetting.addButton(button => button
            .setButtonText(t('eraModalRandom'))
            .onClick(() => {
                this.fork.color = this.plugin.generateRandomColor();
                colorTextInput?.setValue(this.fork.color);
            })
        );

        // Description
        new Setting(contentEl)
            .setName(t('description'))
            .setDesc(t('timelineForkModalHowDoesThisTimelineDiffer'))
            .setClass('storyteller-modal-setting-vertical')
            .addTextArea(text => {
                text.setValue(this.fork.description || '')
                    .onChange(value => this.fork.description = value);
                text.inputEl.rows = 4;
                text.inputEl.setCssStyles({ width: '100%' });
            });

        // Notes
        new Setting(contentEl)
            .setName(t('timelineForkModalNotes'))
            .setDesc(t('timelineForkModalAdditionalNotesAboutThisTimeline'))
            .setClass('storyteller-modal-setting-vertical')
            .addTextArea(text => {
                text.setValue(this.fork.notes || '')
                    .onChange(value => this.fork.notes = value);
                text.inputEl.rows = 4;
                text.inputEl.setCssStyles({ width: '100%' });
            });

        // Display altered entities if editing existing fork
        if (!this.isNew) {
            const alteredSection = contentEl.createDiv('storyteller-fork-altered-entities');
            alteredSection.createEl('h3', { text: t('timelineForkModalAlteredEntities') });

            if (this.fork.alteredCharacters && this.fork.alteredCharacters.length > 0) {
                alteredSection.createEl('h4', { text: t('timelineForkModalCharacters') });
                const charList = alteredSection.createEl('ul');
                this.fork.alteredCharacters.forEach(char => {
                    charList.createEl('li', { text: `${char.entityId}: ${char.changes}` });
                });
            }

            if (this.fork.alteredLocations && this.fork.alteredLocations.length > 0) {
                alteredSection.createEl('h4', { text: t('timelineForkModalLocations') });
                const locList = alteredSection.createEl('ul');
                this.fork.alteredLocations.forEach(loc => {
                    locList.createEl('li', { text: `${loc.entityId}: ${loc.changes}` });
                });
            }

            if (this.fork.linkedEvents && this.fork.linkedEvents.length > 0) {
                alteredSection.createEl('h4', { text: t('timelineForkModalForkSpecificEvents') });
                const eventList = alteredSection.createEl('ul');
                this.fork.linkedEvents.forEach(eventId => {
                    eventList.createEl('li', { text: eventId });
                });
            }
        }

        // Buttons
        const buttonsSetting = new Setting(contentEl);

        buttonsSetting.addButton(button => button
            .setButtonText(t('save'))
            .setCta()
            .onClick(async () => {
                if (!this.fork.name) {
                    new Notice(t('timelineForkModalForkNameIsRequired'));
                    return;
                }
                if (!this.fork.divergenceEvent) {
                    new Notice(t('timelineForkModalDivergenceEventIsRequired'));
                    return;
                }
                await this.onSubmit(this.fork);
                this.close();
            })
        );

        buttonsSetting.addButton(button => button
            .setButtonText(t('cancel'))
            .onClick(() => this.close())
        );

        if (!this.isNew && this.onDelete) {
            buttonsSetting.addButton(button => setButtonDestructive(button
                .setButtonText(t('delete')))
                .onClick(async () => {
                    if (this.onDelete) {
                        await this.onDelete(this.fork);
                        this.close();
                    }
                })
            );
        }
    }

    onClose(): void {
        const { contentEl } = this;
        contentEl.empty();
    }
}
