import { App, Setting, Notice } from 'obsidian';
import { Event } from '../types';
import StorytellerSuitePlugin from '../main';
import { TagEventGenerator, TagGenerationOptions, TaggedEntity } from '../utils/TagEventGenerator';
import { ResponsiveModal } from './ResponsiveModal';
import { t, tPlural } from '../i18n/strings';

export class TagBasedEventModal extends ResponsiveModal {
    plugin: StorytellerSuitePlugin;
    private selectedTags: Set<string> = new Set();
    private selectedEntityTypes: Set<'scene' | 'chapter' | 'reference'> = new Set(['scene', 'chapter', 'reference']);
    private nameTemplate = '[{type}] {name}';
    private previewContainer: HTMLElement;
    private previewEvents: Array<{ event: Event; source: TaggedEntity; warnings: string[] }> = [];

    constructor(app: App, plugin: StorytellerSuitePlugin) {
        super(app);
        this.plugin = plugin;
        this.modalEl.addClass('storyteller-tag-event-modal');
    }

    onOpen() { void (async () => {
        super.onOpen();
        const { contentEl, footerEl } = this.createStructuredModalLayout();

        contentEl.createEl('h2', { text: t('tagBasedEventModalGenerateTimelineEventsFromTags') });

        contentEl.createEl('p', {
            text: t('tagBasedEventModalThisWillScanYourScenes'),
            cls: 'storyteller-modal-description'
        });

        // Get all available tags
        const scenes = await this.plugin.listScenes();
        const chapters = await this.plugin.listChapters();
        const references = await this.plugin.listReferences();
        const allTags = TagEventGenerator.getAllTags(scenes, chapters, references);

        if (allTags.length === 0) {
            contentEl.createEl('p', {
                text: t('tagBasedEventModalNoTagsFoundInYour'),
                cls: 'storyteller-warning'
            });

            contentEl.createEl('button', { text: t('close') }, btn => {
                btn.addEventListener('click', () => this.close());
            });
            return;
        }

        // Tag Selection
        const tagSection = contentEl.createDiv('storyteller-tag-selection-section');
        tagSection.createEl('h3', { text: t('tagBasedEventModalSelectTagsToScan') });
        tagSection.createEl('p', {
            text: t('tagBasedEventModalEventsWillBeCreatedFrom')
        });

        const tagContainer = tagSection.createDiv('storyteller-tag-checkboxes');
        for (const tag of allTags.sort()) {
            const tagRow = tagContainer.createDiv('storyteller-tag-checkbox-row');
            tagRow.createEl('input', {
                type: 'checkbox',
                value: tag
            }, checkbox => {
                checkbox.addEventListener('change', (e) => {
                    const target = e.target as HTMLInputElement;
                    if (target.checked) {
                        this.selectedTags.add(tag);
                    } else {
                        this.selectedTags.delete(tag);
                    }
                });
                if (this.selectedTags.has(tag)) {
                    checkbox.checked = true;
                }
            });
            tagRow.createEl('label', { text: tag });
        }

        // Select All / Deselect All
        const tagActions = tagSection.createDiv('storyteller-tag-actions');
        tagActions.createEl('button', { text: t('importConfigModalSelectAll') }, btn => {
            btn.addEventListener('click', () => {
                allTags.forEach(tag => this.selectedTags.add(tag));
                tagContainer.querySelectorAll('input[type="checkbox"]').forEach(cb => {
                    (cb as HTMLInputElement).checked = true;
                });
            });
        });
        tagActions.createEl('button', { text: t('tagBasedEventModalDeselectAll') }, btn => {
            btn.addEventListener('click', () => {
                this.selectedTags.clear();
                tagContainer.querySelectorAll('input[type="checkbox"]').forEach(cb => {
                    (cb as HTMLInputElement).checked = false;
                });
            });
        });

        // Entity Type Selection
        const entitySection = contentEl.createDiv('storyteller-entity-type-section');
        entitySection.createEl('h3', { text: t('tagBasedEventModalEntityTypesToScan') });

        const entityContainer = entitySection.createDiv('storyteller-entity-checkboxes');

        const entityTypes: Array<{ type: 'scene' | 'chapter' | 'reference'; label: string }> = [
            { type: 'scene', label: t('scenes') },
            { type: 'chapter', label: t('chapters') },
            { type: 'reference', label: t('references') }
        ];

        for (const { type, label } of entityTypes) {
            const row = entityContainer.createDiv('storyteller-entity-checkbox-row');
            row.createEl('input', {
                type: 'checkbox',
                value: type
            }, checkbox => {
                checkbox.checked = this.selectedEntityTypes.has(type);
                checkbox.addEventListener('change', (e) => {
                    const target = e.target as HTMLInputElement;
                    if (target.checked) {
                        this.selectedEntityTypes.add(type);
                    } else {
                        this.selectedEntityTypes.delete(type);
                    }
                });
            });
            row.createEl('label', { text: label });
        }

        // Name Template
        new Setting(contentEl)
            .setName(t('tagBasedEventModalEventNameTemplate'))
            .setDesc(t('tagBasedEventModalTemplateForGeneratedEventNames'))
            .addText(text => text
                .setPlaceholder(t('tagBasedEventModalTypeName'))
                .setValue(this.nameTemplate)
                .onChange(value => {
                    this.nameTemplate = value || '[{type}] {name}';
                }));

        // Preview Button
        const previewSection = contentEl.createDiv('storyteller-preview-section');
        previewSection.createEl('button', {
            text: t('tagBasedEventModalPreviewEvents'),
            cls: 'mod-cta'
        }, btn => {
            btn.addEventListener('click', () => { void (async () => {
                await this.generatePreview();
            })(); });
        });

        // Preview Container
        this.previewContainer = contentEl.createDiv('storyteller-event-preview-container');

        // Action Buttons
        footerEl.createDiv({ cls: 'storyteller-modal-button-spacer', attr: { 'aria-hidden': 'true' } });
        this.createFooterButton(footerEl, 'Cancel', () => {
            this.close();
        });
        this.createFooterButton(footerEl, t('tagBasedEventModalGenerateEvents'), async () => {
            await this.generateAndSaveEvents();
        }, { cta: true });
    })(); }

    private async generatePreview() {
        if (this.selectedTags.size === 0) {
            new Notice(t('tagBasedEventModalPleaseSelectAtLeastOne'));
            return;
        }

        if (this.selectedEntityTypes.size === 0) {
            new Notice(t('tagBasedEventModalPleaseSelectAtLeastOne2'));
            return;
        }

        const scenes = await this.plugin.listScenes();
        const chapters = await this.plugin.listChapters();
        const references = await this.plugin.listReferences();

        const options: TagGenerationOptions = {
            tags: Array.from(this.selectedTags),
            entityTypes: Array.from(this.selectedEntityTypes),
            nameTemplate: this.nameTemplate,
            extractDatesFromContent: true,
            idPrefix: 'tag-generated'
        };

        this.previewEvents = TagEventGenerator.previewEvents(scenes, chapters, references, options);

        this.renderPreview();
    }

    private renderPreview() {
        this.previewContainer.empty();

        if (this.previewEvents.length === 0) {
            this.previewContainer.createEl('p', {
                text: t('tagBasedEventModalNoEntitiesFoundWithThe'),
                cls: 'storyteller-empty-state'
            });
            return;
        }

        this.previewContainer.createEl('h3', {
            text: tPlural('tagEventsPreviewOne', 'tagEventsPreviewOther', this.previewEvents.length)
        });

        const previewTable = this.previewContainer.createEl('div', {
            cls: 'storyteller-event-preview-table'
        });

        for (const { event, source, warnings } of this.previewEvents) {
            const row = previewTable.createDiv('storyteller-preview-row');

            const mainInfo = row.createDiv('storyteller-preview-main');
            mainInfo.createEl('strong', { text: event.name });

            if (event.dateTime) {
                mainInfo.createDiv('storyteller-preview-date', div => {
                    div.createSpan({ text: `📅 ${event.dateTime}` });
                });
            }

            if (event.description) {
                const desc = event.description.length > 100
                    ? event.description.slice(0, 100) + '...'
                    : event.description;
                mainInfo.createDiv('storyteller-preview-desc', div => {
                    div.createSpan({ text: desc });
                });
            }

            if (warnings.length > 0) {
                const warningDiv = row.createDiv('storyteller-preview-warnings');
                for (const warning of warnings) {
                    warningDiv.createDiv('storyteller-preview-warning', div => {
                        div.createSpan({ text: `⚠️ ${warning}` });
                    });
                }
            }

            row.createDiv('storyteller-preview-source', div => {
                div.createSpan({
                    text: t('tagBasedEventModalSource01', source.type, source.entity.name)
                });
            });
        }
    }

    private async generateAndSaveEvents() {
        if (this.previewEvents.length === 0) {
            new Notice(t('tagBasedEventModalPleasePreviewEventsFirst'));
            return;
        }

        try {
            let successCount = 0;
            let errorCount = 0;

            for (const { event } of this.previewEvents) {
                try {
                    await this.plugin.saveEvent(event);
                    successCount++;
                } catch {
                    
                    errorCount++;
                }
            }

            if (successCount > 0) {
                new Notice(tPlural('tagEventsCreatedOne', 'tagEventsCreatedOther', successCount));
            }

            if (errorCount > 0) {
                new Notice(tPlural('tagEventsFailedOne', 'tagEventsFailedOther', errorCount));
            }

            if (successCount > 0) {
                this.close();
            }
        } catch {
            
            new Notice(t('tagBasedEventModalErrorGeneratingEventsCheckConsole'));
        }
    }

    onClose() {
        const { contentEl } = this;
        contentEl.empty();
    }
}
