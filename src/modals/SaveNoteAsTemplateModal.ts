/**
 * Save Note as Template Modal
 * Simple modal to collect template metadata when saving a note as template
 */

import { App, Notice, Setting } from 'obsidian';
import { ResponsiveModal } from './ResponsiveModal';
import type StorytellerSuitePlugin from '../main';
import {
    TemplateGenre,
    TemplateCategory,
    TemplateEntityType
} from '../templates/TemplateTypes';
import { TEMPLATE_ENTITY_TYPES, getTemplateEntityLabel } from '../templates/TemplateEntityRegistry';
import { t } from '../i18n/strings';

export interface SaveNoteAsTemplateResult {
    name: string;
    description: string;
    genre: TemplateGenre;
    category: TemplateCategory;
    tags: string[];
    entityType: TemplateEntityType;
}

export class SaveNoteAsTemplateModal extends ResponsiveModal {
    private plugin: StorytellerSuitePlugin;
    private onSubmit: (result: SaveNoteAsTemplateResult) => void;
    private onCancel: () => void;

    // Form values
    private templateName: string = '';
    private description: string = '';
    private genre: TemplateGenre = 'custom';
    private category: TemplateCategory = 'single-entity';
    private tags: string = '';
    private entityType: TemplateEntityType = 'character';

    constructor(
        app: App,
        plugin: StorytellerSuitePlugin,
        defaultEntityType: TemplateEntityType | null,
        defaultName: string = '',
        onSubmit: (result: SaveNoteAsTemplateResult) => void,
        onCancel?: () => void
    ) {
        super(app);
        this.plugin = plugin;
        this.onSubmit = onSubmit;
        this.onCancel = onCancel || (() => {});

        // Set defaults
        this.templateName = defaultName || 'New Template';
        if (defaultEntityType) {
            this.entityType = defaultEntityType;
        }
    }

    onOpen(): void {
        super.onOpen();
        const { contentEl } = this;

        contentEl.empty();
        contentEl.createEl('h2', { text: t('saveNoteAsTemplateModalSaveNoteAsTemplate') });

        // Template Name
        new Setting(contentEl)
            .setName(t('createTemplateFromEntityModalTemplateName'))
            .setDesc(t('saveNoteAsTemplateModalADescriptiveNameForThis'))
            .addText(text => text
                .setPlaceholder(t('createTemplateFromEntityModalEnterTemplateName'))
                .setValue(this.templateName)
                .onChange(value => this.templateName = value)
            );

        // Description
        new Setting(contentEl)
            .setName(t('description'))
            .setDesc(t('saveNoteAsTemplateModalDescribeWhatThisTemplateProvides'))
            .addTextArea(text => {
                text
                    .setPlaceholder(t('createTemplateFromEntityModalEnterDescription'))
                    .setValue(this.description)
                    .onChange(value => this.description = value);
                text.inputEl.rows = 3;
            });

        // Entity Type
        new Setting(contentEl)
            .setName(t('settingsEntityType'))
            .setDesc(t('saveNoteAsTemplateModalWhatTypeOfEntityIs'))
            .addDropdown(dropdown => {
                TEMPLATE_ENTITY_TYPES.forEach(entityType => {
                    dropdown.addOption(entityType, getTemplateEntityLabel(entityType));
                });
                dropdown
                    .setValue(this.entityType)
                    .onChange(value => this.entityType = value as TemplateEntityType);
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
            .setDesc(t('saveNoteAsTemplateModalCommaSeparatedTagsForSearching'))
            .addText(text => text
                .setPlaceholder(t('createTemplateFromEntityModalTag1Tag2Tag3'))
                .setValue(this.tags)
                .onChange(value => this.tags = value)
            );

        // Info text
        contentEl.createEl('p', {
            text: t('saveNoteAsTemplateModalTipUseVariablenameInYour'),
            cls: 'setting-item-description',
            attr: { style: 'margin-top: 1em; font-style: italic;' }
        });

        // Buttons
        const buttonContainer = contentEl.createDiv({ cls: 'modal-button-container' });
        buttonContainer.setCssStyles({ marginTop: '1em' });
        buttonContainer.setCssStyles({ display: 'flex' });
        buttonContainer.setCssStyles({ gap: '0.5em' });
        buttonContainer.setCssStyles({ justifyContent: 'flex-end' });

        const cancelButton = buttonContainer.createEl('button', { text: t('cancel') });
        cancelButton.addEventListener('click', () => {
            this.onCancel();
            this.close();
        });

        const saveButton = buttonContainer.createEl('button', {
            text: t('saveNoteAsTemplateModalSaveTemplate'),
            cls: 'mod-cta'
        });
        saveButton.addEventListener('click', () => this.handleSave());
    }

    private handleSave(): void {
        // Validate
        if (!this.templateName || this.templateName.trim() === '') {
            new Notice(t('createTemplateFromEntityModalPleaseEnterATemplateName'));
            return;
        }

        if (!this.description || this.description.trim() === '') {
            new Notice(t('createTemplateFromEntityModalPleaseEnterADescription'));
            return;
        }

        // Parse tags
        const tagArray = this.tags
            .split(',')
            .map(tag => tag.trim())
            .filter(tag => tag.length > 0);

        // Submit
        this.onSubmit({
            name: this.templateName.trim(),
            description: this.description.trim(),
            genre: this.genre,
            category: this.category,
            tags: tagArray,
            entityType: this.entityType
        });

        this.close();
    }

    onClose(): void {
        this.contentEl.empty();
    }
}

