/**
 * Create Template From Entity Modal
 * Allows users to save an existing entity as a reusable template
 */

import { App, Notice, Setting } from 'obsidian';
import { ResponsiveModal } from './ResponsiveModal';
import type StorytellerSuitePlugin from '../main';
import {
    Template,
    TemplateGenre,
    TemplateCategory,
    TemplateEntityType
} from '../templates/TemplateTypes';
import { EntityToTemplateConverter, ConversionOptions } from '../templates/EntityToTemplateConverter';
import { t } from '../i18n/strings';

type TemplateSourceEntity = { name?: string } & Record<string, unknown>;

export class CreateTemplateFromEntityModal extends ResponsiveModal {
    private plugin: StorytellerSuitePlugin;
    private entity: TemplateSourceEntity;
    private entityType: TemplateEntityType;
    private onSubmit: (template: Template) => void;

    // Form values
    private templateName: string = '';
    private description: string = '';
    private genre: TemplateGenre = 'fantasy';
    private category: TemplateCategory = 'single-entity';
    private tags: string = '';
    private includeRelationships: boolean = false;
    private genericizeRelationships: boolean = false;
    private includeCustomFields: boolean = true;
    private includeProfileImages: boolean = false;
    private relationshipOptionsContainer: HTMLElement | null = null;

    constructor(
        app: App,
        plugin: StorytellerSuitePlugin,
        entity: TemplateSourceEntity,
        entityType: TemplateEntityType,
        onSubmit: (template: Template) => void
    ) {
        super(app);
        this.plugin = plugin;
        this.entity = entity;
        this.entityType = entityType;
        this.onSubmit = onSubmit;

        // Set default template name from entity name
        this.templateName = entity.name ? `${entity.name} Template` : 'New Template';
    }

    onOpen(): void {
        super.onOpen();
        const { contentEl } = this;

        contentEl.empty();
        contentEl.createEl('h2', { text: t('createTemplateFromEntityTitle', this.entity.name || t('entityFallbackName')) });

        // Template name
        new Setting(contentEl)
            .setName(t('createTemplateFromEntityModalTemplateName'))
            .setDesc(t('createTemplateFromEntityModalNameForThisTemplate'))
            .addText(text => text
                .setPlaceholder(t('createTemplateFromEntityModalEnterTemplateName'))
                .setValue(this.templateName)
                .onChange(value => this.templateName = value)
            );

        // Description
        new Setting(contentEl)
            .setName(t('description'))
            .setDesc(t('createTemplateFromEntityModalDescribeWhatThisTemplateIs'))
            .addTextArea(text => {
                text
                    .setPlaceholder(t('createTemplateFromEntityModalEnterDescription'))
                    .setValue(this.description)
                    .onChange(value => this.description = value);
                text.inputEl.rows = 4;
                text.inputEl.cols = 50;
            });

        // Genre
        new Setting(contentEl)
            .setName(t('genre'))
            .setDesc(t('createTemplateFromEntityModalGenreClassificationForThisTemplate'))
            .addDropdown(dropdown => dropdown
                .addOption('fantasy', t('createTemplateFromEntityModalFantasy'))
                .addOption('scifi', t('createTemplateFromEntityModalSciFi'))
                .addOption('mystery', t('createTemplateFromEntityModalMystery'))
                .addOption('horror', t('createTemplateFromEntityModalHorror'))
                .addOption('romance', t('createTemplateFromEntityModalRomance'))
                .addOption('historical', t('createTemplateFromEntityModalHistorical'))
                .addOption('western', t('createTemplateFromEntityModalWestern'))
                .addOption('thriller', t('createTemplateFromEntityModalThriller'))
                .addOption('custom', t('custom'))
                .setValue(this.genre)
                .onChange(value => this.genre = value as TemplateGenre)
            );

        // Category
        new Setting(contentEl)
            .setName(t('category'))
            .setDesc(t('createTemplateFromEntityModalTemplateScope'))
            .addDropdown(dropdown => dropdown
                .addOption('single-entity', t('createTemplateFromEntityModalSingleEntity'))
                .addOption('entity-set', t('createTemplateFromEntityModalEntitySet'))
                .addOption('full-world', t('createTemplateFromEntityModalFullWorld'))
                .setValue(this.category)
                .onChange(value => this.category = value as TemplateCategory)
            );

        // Tags
        new Setting(contentEl)
            .setName(t('tags'))
            .setDesc(t('createTemplateFromEntityModalCommaSeparatedTagsForSearching'))
            .addText(text => text
                .setPlaceholder(t('createTemplateFromEntityModalTag1Tag2Tag3'))
                .setValue(this.tags)
                .onChange(value => this.tags = value)
            );

        // Section header
        contentEl.createEl('h3', { text: t('createTemplateFromEntityModalIncludeOptions') });

        // Include relationships
        new Setting(contentEl)
            .setName(t('createTemplateFromEntityModalIncludeRelationships'))
            .setDesc(t('createTemplateFromEntityModalIncludeEntityRelationshipsInThe'))
            .addToggle(toggle => toggle
                .setValue(this.includeRelationships)
                .onChange(value => {
                    this.includeRelationships = value;
                    this.renderRelationshipOptions();
                })
            );

        this.relationshipOptionsContainer = contentEl.createDiv('storyteller-template-relationship-options');
        this.renderRelationshipOptions();

        // Include custom fields
        new Setting(contentEl)
            .setName(t('createTemplateFromEntityModalIncludeCustomFields'))
            .setDesc(t('createTemplateFromEntityModalIncludeCustomFieldsDefinedOn'))
            .addToggle(toggle => toggle
                .setValue(this.includeCustomFields)
                .onChange(value => this.includeCustomFields = value)
            );

        // Include profile images
        new Setting(contentEl)
            .setName(t('createTemplateFromEntityModalIncludeProfileImage'))
            .setDesc(t('createTemplateFromEntityModalIncludeTheEntitySProfile'))
            .addToggle(toggle => toggle
                .setValue(this.includeProfileImages)
                .onChange(value => this.includeProfileImages = value)
            );

        // Buttons
        const buttonContainer = contentEl.createDiv({ cls: 'modal-button-container' });

        const cancelButton = buttonContainer.createEl('button', { text: t('cancel') });
        cancelButton.addEventListener('click', () => this.close());

        const createButton = buttonContainer.createEl('button', {
            text: t('createTemplateFromEntityModalCreateTemplate'),
            cls: 'mod-cta'
        });
        createButton.addEventListener('click', () => { void this.handleCreate(); });
    }

    /**
     * Refresh the content display
     */
    private renderRelationshipOptions(): void {
        if (!this.relationshipOptionsContainer) {
            return;
        }

        this.relationshipOptionsContainer.empty();
        if (!this.includeRelationships) {
            return;
        }

        new Setting(this.relationshipOptionsContainer)
            .setName(t('createTemplateFromEntityModalMakeRelationshipsGeneric'))
            .setDesc(t('createTemplateFromEntityModalMakeRelationshipsOptionalGenericRecommen'))
            .addToggle(toggle => toggle
                .setValue(this.genericizeRelationships)
                .onChange(value => this.genericizeRelationships = value)
            );
    }

    /**
     * Handle template creation
     */
    private async handleCreate(): Promise<void> {
        // Validate inputs
        if (!this.templateName || this.templateName.trim() === '') {
            new Notice(t('createTemplateFromEntityModalPleaseEnterATemplateName'));
            return;
        }

        if (!this.description || this.description.trim() === '') {
            new Notice(t('createTemplateFromEntityModalPleaseEnterADescription'));
            return;
        }

        try {
            // Parse tags
            const tagArray = this.tags
                .split(',')
                .map(tag => tag.trim())
                .filter(tag => tag.length > 0);

            // Add entity type as a tag
            tagArray.push(this.entityType);

            // Create conversion options
            const options: ConversionOptions = {
                name: this.templateName.trim(),
                description: this.description.trim(),
                genre: this.genre,
                category: this.category,
                tags: tagArray,
                includeRelationships: this.includeRelationships,
                genericizeRelationships: this.genericizeRelationships,
                includeCustomFields: this.includeCustomFields,
                includeProfileImages: this.includeProfileImages
            };

            // Convert entity to template
            const template = EntityToTemplateConverter.convertEntityToTemplate(
                this.entity,
                this.entityType,
                options
            );

            // Auto-populate entity types
            this.plugin.templateManager.autoPopulateEntityTypes(template);

            // Save template
            await this.plugin.templateManager.saveTemplate(template);

            // Call onSubmit callback
            this.onSubmit(template);

            new Notice(t('createTemplateFromEntityModalTemplate0CreatedSuccessfully', template.name));
            this.close();
        } catch (error) {
            
            const message = error instanceof Error ? error.message : String(error);
            new Notice(t('createTemplateFromEntityModalFailedToCreateTemplate0', message));
        }
    }
}
