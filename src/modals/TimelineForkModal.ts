import { App, Modal, Setting, Notice, TextComponent } from 'obsidian';
import type StorytellerSuitePlugin from '../main';
import type { TimelineFork, Event } from '../types';
import { EventSuggestModal } from './EventSuggestModal';
import { setButtonDestructive } from '../utils/ButtonStyles';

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
            text: this.isNew ? 'Create Timeline Fork' : `Edit Timeline Fork: ${this.fork.name}`
        });

        // Name
        new Setting(contentEl)
            .setName('Fork name')
            .setDesc('Descriptive name for this alternate timeline')
            .addText(text => text
                .setPlaceholder('E.g., "what if the hero died?"')
                .setValue(this.fork.name)
                .onChange(value => this.fork.name = value)
            );

        // Divergence Event (with suggester)
        const divergenceEventSetting = new Setting(contentEl)
            .setName('Divergence event')
            .setDesc('The event where this timeline branches from the main timeline');

        let divergenceEventTextInput: TextComponent | null = null;
        divergenceEventSetting.addText(text => text
            .setPlaceholder('Select or enter event name...')
            .setValue(this.fork.divergenceEvent)
            .onChange(value => this.fork.divergenceEvent = value)
            .then(component => {
                divergenceEventTextInput = component;
            })
        );

        divergenceEventSetting.addButton(button => button
            .setButtonText('Select event')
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
            .setName('Divergence date')
            .setDesc('When this timeline diverges (yyyy-mm-dd format)')
            .addText(text => text
                .setPlaceholder('E.g., 1985-02-15')
                .setValue(this.fork.divergenceDate)
                .onChange(value => this.fork.divergenceDate = value)
            );

        // Status
        new Setting(contentEl)
            .setName('Status')
            .setDesc('Current status of this timeline fork')
            .addDropdown(dropdown => dropdown
                .addOptions({
                    'exploring': 'Exploring',
                    'canon': 'Canon (This is the main timeline)',
                    'abandoned': 'Abandoned',
                    'merged': 'Merged back to main timeline'
                })
                .setValue(this.fork.status || 'exploring')
                .onChange(value => this.fork.status = value as 'exploring' | 'canon' | 'abandoned' | 'merged')
            );

        // Color Picker
        const colorSetting = new Setting(contentEl)
            .setName('Timeline color')
            .setDesc('Color for visualizing this fork in the timeline view');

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
            .setButtonText('Random')
            .onClick(() => {
                this.fork.color = this.plugin.generateRandomColor();
                colorTextInput?.setValue(this.fork.color);
            })
        );

        // Description
        new Setting(contentEl)
            .setName('Description')
            .setDesc('How does this timeline differ from the main timeline?')
            .setClass('storyteller-modal-setting-vertical')
            .addTextArea(text => {
                text.setValue(this.fork.description || '')
                    .onChange(value => this.fork.description = value);
                text.inputEl.rows = 4;
                text.inputEl.setCssStyles({ width: '100%' });
            });

        // Notes
        new Setting(contentEl)
            .setName('Notes')
            .setDesc('Additional notes about this timeline fork')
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
            alteredSection.createEl('h3', { text: 'Altered entities' });

            if (this.fork.alteredCharacters && this.fork.alteredCharacters.length > 0) {
                alteredSection.createEl('h4', { text: 'Characters:' });
                const charList = alteredSection.createEl('ul');
                this.fork.alteredCharacters.forEach(char => {
                    charList.createEl('li', { text: `${char.entityId}: ${char.changes}` });
                });
            }

            if (this.fork.alteredLocations && this.fork.alteredLocations.length > 0) {
                alteredSection.createEl('h4', { text: 'Locations:' });
                const locList = alteredSection.createEl('ul');
                this.fork.alteredLocations.forEach(loc => {
                    locList.createEl('li', { text: `${loc.entityId}: ${loc.changes}` });
                });
            }

            if (this.fork.linkedEvents && this.fork.linkedEvents.length > 0) {
                alteredSection.createEl('h4', { text: 'Fork-specific events:' });
                const eventList = alteredSection.createEl('ul');
                this.fork.linkedEvents.forEach(eventId => {
                    eventList.createEl('li', { text: eventId });
                });
            }
        }

        // Buttons
        const buttonsSetting = new Setting(contentEl);

        buttonsSetting.addButton(button => button
            .setButtonText('Save')
            .setCta()
            .onClick(async () => {
                if (!this.fork.name) {
                    new Notice('Fork name is required');
                    return;
                }
                if (!this.fork.divergenceEvent) {
                    new Notice('Divergence event is required');
                    return;
                }
                await this.onSubmit(this.fork);
                this.close();
            })
        );

        buttonsSetting.addButton(button => button
            .setButtonText('Cancel')
            .onClick(() => this.close())
        );

        if (!this.isNew && this.onDelete) {
            buttonsSetting.addButton(button => setButtonDestructive(button
                .setButtonText('Delete'))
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
