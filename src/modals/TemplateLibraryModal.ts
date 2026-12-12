/**
 * Template Library Modal
 * Browse, filter, and manage templates
 */

import { App, Notice, Setting, TFile, normalizePath, setIcon } from 'obsidian';
import { ResponsiveModal } from './ResponsiveModal';
import type StorytellerSuitePlugin from '../main';
import {
    Template,
    TemplateFilter,
    TemplateGenre,
    TemplateCategory,
    SharedTemplatePackage
} from '../templates/TemplateTypes';
import { TemplateEditorModal } from './TemplateEditorModal';
import { t, tPlural } from '../i18n/strings';

type NoteBackedTemplate = Template & {
    isNoteBased?: boolean;
    noteFilePath?: string;
};

export class TemplateLibraryModal extends ResponsiveModal {
    private plugin: StorytellerSuitePlugin;
    private onTemplateSelected?: (template: Template) => void;

    // Filter state
    private filter: TemplateFilter = {
        showBuiltIn: true,
        showCustom: true
    };

    private templates: Template[] = [];

    constructor(
        app: App,
        plugin: StorytellerSuitePlugin,
        onTemplateSelected?: (template: Template) => void
    ) {
        super(app);
        this.plugin = plugin;
        this.onTemplateSelected = onTemplateSelected;
    }

    onOpen(): void {
        super.onOpen();
        this.refreshTemplates();
        this.displayContent();
    }

    private refreshTemplates(): void {
        this.templates = this.plugin.templateManager.getFilteredTemplates(this.filter);
    }

    private displayContent(): void {
        const { contentEl } = this;
        contentEl.empty();

        contentEl.createEl('h2', { text: t('templateLibraryModalTemplateLibrary') });

        // Create filter section
        this.createFilterSection(contentEl);

        // Create template list
        this.createTemplateList(contentEl);

        // Create new template button
        const createButton = contentEl.createEl('button', {
            text: t('templateLibraryModalCreateNewTemplate'),
            cls: 'mod-cta'
        });
        createButton.setCssStyles({ marginTop: '1em' });
        createButton.addEventListener('click', () => this.handleCreateNew());

        const importButton = contentEl.createEl('button', {
            text: t('templateLibraryModalImportSharedTemplate')
        });
        importButton.setCssStyles({ marginTop: '1em' });
        importButton.setCssStyles({ marginLeft: '0.5em' });
        importButton.addEventListener('click', () => this.handleImportSharedTemplate());
    }

    private createFilterSection(container: HTMLElement): void {
        const filterContainer = container.createDiv({ cls: 'template-library-filters' });

        // Search text
        new Setting(filterContainer)
            .setName(t('search'))
            .setDesc(t('templateLibraryModalSearchTemplatesByNameDescription'))
            .addText(text => text
                .setPlaceholder(t('templateLibraryModalSearch'))
                .setValue(this.filter.searchText || '')
                .onChange(value => {
                    this.filter.searchText = value || undefined;
                    this.refreshAndDisplay();
                })
            );

        // Genre filter
        new Setting(filterContainer)
            .setName(t('genre'))
            .setDesc(t('templateLibraryModalFilterByGenre'))
            .addDropdown(dropdown => {
                dropdown.addOption('', t('templateLibraryModalAllGenres'));
                dropdown.addOption('fantasy', t('createTemplateFromEntityModalFantasy'));
                dropdown.addOption('scifi', t('createTemplateFromEntityModalSciFi'));
                dropdown.addOption('mystery', t('createTemplateFromEntityModalMystery'));
                dropdown.addOption('horror', t('createTemplateFromEntityModalHorror'));
                dropdown.addOption('romance', t('createTemplateFromEntityModalRomance'));
                dropdown.addOption('historical', t('createTemplateFromEntityModalHistorical'));
                dropdown.addOption('western', t('createTemplateFromEntityModalWestern'));
                dropdown.addOption('thriller', t('createTemplateFromEntityModalThriller'));
                dropdown.addOption('custom', t('custom'));
                dropdown.setValue('');
                dropdown.onChange(value => {
                    this.filter.genre = value ? [value as TemplateGenre] : undefined;
                    this.refreshAndDisplay();
                });
            });

        // Category filter
        new Setting(filterContainer)
            .setName(t('category'))
            .setDesc(t('templateLibraryModalFilterByCategory'))
            .addDropdown(dropdown => {
                dropdown.addOption('', t('templateLibraryModalAllCategories'));
                dropdown.addOption('single-entity', t('createTemplateFromEntityModalSingleEntity'));
                dropdown.addOption('entity-set', t('createTemplateFromEntityModalEntitySet'));
                dropdown.addOption('full-world', t('createTemplateFromEntityModalFullWorld'));
                dropdown.setValue('');
                dropdown.onChange(value => {
                    this.filter.category = value ? [value as TemplateCategory] : undefined;
                    this.refreshAndDisplay();
                });
            });

        // Show built-in / custom toggles
        new Setting(filterContainer)
            .setName(t('templateLibraryModalShowBuiltInTemplates'))
            .addToggle(toggle => toggle
                .setValue(this.filter.showBuiltIn !== false)
                .onChange(value => {
                    this.filter.showBuiltIn = value;
                    this.refreshAndDisplay();
                })
            );

        new Setting(filterContainer)
            .setName(t('templateLibraryModalShowCustomTemplates'))
            .addToggle(toggle => toggle
                .setValue(this.filter.showCustom !== false)
                .onChange(value => {
                    this.filter.showCustom = value;
                    this.refreshAndDisplay();
                })
            );

        // Sort options
        new Setting(filterContainer)
            .setName(t('templateLibraryModalSortBy'))
            .setDesc(t('templateLibraryModalSortTemplates'))
            .addDropdown(dropdown => {
                dropdown.addOption('name', t('name'));
                dropdown.addOption('usage', t('templateLibraryModalUsageCount'));
                dropdown.addOption('recent', t('templateLibraryModalRecentlyUsed'));
                dropdown.setValue('name');
                dropdown.onChange(value => {
                    this.filter.sortByUsage = value === 'usage';
                    this.filter.sortByRecent = value === 'recent';
                    this.refreshAndDisplay();
                });
            });
    }

    private createTemplateList(container: HTMLElement): void {
        const listContainer = container.createDiv({ cls: 'template-library-list' });

        if (this.templates.length === 0) {
            listContainer.createEl('p', {
                text: t('noTemplatesFound'),
                cls: 'template-library-empty'
            });
            return;
        }

        // Display template count
        listContainer.createEl('p', {
            text: tPlural('templateCountOne', 'templateCountOther', this.templates.length),
            cls: 'template-library-count'
        });

        // Create template cards
        this.templates.forEach(template => {
            this.createTemplateCard(listContainer, template);
        });
    }

    private getGenreIconName(genre?: string): string {
        const icons: Record<string, string> = {
            fantasy: 'wand',
            scifi: 'rocket',
            mystery: 'search',
            horror: 'skull',
            romance: 'heart',
            historical: 'scroll',
            western: 'sun',
            thriller: 'zap',
            adventure: 'sword',
            drama: 'theater',
        };
        return (genre && icons[genre]) || 'book-open';
    }

    private createTemplateCard(container: HTMLElement, template: Template): void {
        const card = container.createDiv({ cls: 'template-card' });
        const noteBackedTemplate = template as NoteBackedTemplate;
        const isNoteBased = noteBackedTemplate.isNoteBased === true;

        // Thumbnail / icon
        const thumbEl = card.createDiv({ cls: 'template-card-thumbnail' });
        if (template.thumbnail) {
            const img = thumbEl.createEl('img', { cls: 'template-card-thumbnail-img' });
            img.src = template.thumbnail;
            img.alt = template.name;
        } else {
            const iconEl = thumbEl.createEl('span', { cls: 'template-card-thumbnail-icon' });
            setIcon(iconEl, this.getGenreIconName(template.genre));
        }

        // Header
        const header = card.createDiv({ cls: 'template-card-header' });
        header.createEl('h3', { text: template.name });

        if (template.isBuiltIn) {
            header.createEl('span', { text: t('builtIn'), cls: 'template-badge template-badge-builtin' });
        }

        if (isNoteBased) {
            header.createEl('span', { text: t('templateLibraryModalNoteBased'), cls: 'template-badge template-badge-note' });
        }

        // Description
        card.createEl('p', { text: template.description, cls: 'template-card-description' });

        // Metadata
        const meta = card.createDiv({ cls: 'template-card-meta' });
        meta.createEl('span', { text: t('templateLibraryModalGenre0', template.genre) });
        meta.createEl('span', { text: t('templateLibraryModalCategory0', template.category) });

        if (template.usageCount && template.usageCount > 0) {
            meta.createEl('span', { text: t('templateLibraryModalUsed0Times', template.usageCount) });
        }

        // Entity types
        if (template.entityTypes && template.entityTypes.length > 0) {
            const entityTypesEl = card.createDiv({ cls: 'template-card-entity-types' });
            entityTypesEl.createEl('span', { text: t('contains') });
            template.entityTypes.forEach(type => {
                entityTypesEl.createEl('span', {
                    text: type,
                    cls: 'template-entity-type-badge'
                });
            });
        }

        // Tags
        if (template.tags && template.tags.length > 0) {
            const tagsEl = card.createDiv({ cls: 'template-card-tags' });
            template.tags.forEach(tag => {
                tagsEl.createEl('span', { text: tag, cls: 'template-tag' });
            });
        }

        // Actions
        const actions = card.createDiv({ cls: 'template-card-actions' });

        const applyButton = actions.createEl('button', { text: t('templateApplicationModalApplyTemplate'), cls: 'mod-cta' });
        applyButton.addEventListener('click', () => { void this.handleUseTemplate(template); });

        if (isNoteBased) {
            // Note-based template actions
            const editInObsidianButton = actions.createEl('button', { text: t('templateLibraryModalEditInObsidian') });
            editInObsidianButton.addEventListener('click', () => this.handleEditNoteTemplate(template));

            const convertButton = actions.createEl('button', { text: t('templateLibraryModalConvertToFullTemplate') });
            convertButton.addEventListener('click', () => this.handleConvertToFullTemplate(template));

            const deleteButton = actions.createEl('button', { text: t('delete'), cls: 'mod-warning' });
            deleteButton.addEventListener('click', () => { void this.handleDeleteNoteTemplate(template); });
        } else {
            // JSON template actions
            if (template.isEditable) {
                const editButton = actions.createEl('button', { text: t('edit') });
                editButton.addEventListener('click', () => this.handleEditTemplate(template));

                const deleteButton = actions.createEl('button', { text: t('delete'), cls: 'mod-warning' });
                deleteButton.addEventListener('click', () => { void this.handleDeleteTemplate(template); });
            }

            const duplicateButton = actions.createEl('button', { text: t('duplicate') });
            duplicateButton.addEventListener('click', () => { void this.handleDuplicateTemplate(template); });
        }

        const exportButton = actions.createEl('button', { text: t('export') });
        exportButton.addEventListener('click', () => { void this.handleExportTemplate(template); });
    }

    private refreshAndDisplay(): void {
        this.refreshTemplates();
        this.displayContent();
    }

    private async handleUseTemplate(template: Template): Promise<void> {
        

        // Check if there's an active story
        const activeStory = this.plugin.getActiveStory();
        

        if (!activeStory) {
            new Notice(t('templateLibraryModalPleaseSelectOrCreateA'));
            return;
        }

        // If onTemplateSelected callback is provided, use it (for entity creation modals)
        if (this.onTemplateSelected) {
            
            this.onTemplateSelected(template);
            this.close();
            return;
        }

        // Otherwise, apply the template directly to the story
        
        this.close(); // Close the library modal first

        // Apply template with variable collection prompt
        await this.plugin.applyTemplateWithPrompt(template);
        
    }

    private handleEditTemplate(template: Template): void {
        // The editor writes into the object it receives; give it a copy so Cancel leaves the cache untouched.
        new TemplateEditorModal(
            this.app,
            this.plugin,
            structuredClone(template),
            (updatedTemplate) => { void (async () => {
                this.refreshAndDisplay();
            })(); }
        ).open();
    }

    private async handleDeleteTemplate(template: Template): Promise<void> {
        const confirmed = await this.confirmDelete(template.name);
        if (confirmed) {
            try {
                await this.plugin.templateManager.deleteTemplate(template.id);
                this.refreshAndDisplay();
            } catch (error) {
                
                const message = error instanceof Error ? error.message : String(error);
                new Notice(t('failedToDeleteTemplate', message));
            }
        }
    }

    private async handleDuplicateTemplate(template: Template): Promise<void> {
        try {
            const newName = `${template.name} (Copy)`;
            await this.plugin.templateManager.copyTemplate(
                template.id,
                newName
            );
            new Notice(t('templateDuplicated', newName));
            this.refreshAndDisplay();
        } catch (error) {
            
            const message = error instanceof Error ? error.message : String(error);
            new Notice(t('failedToDuplicateTemplate', message));
        }
    }

    private handleCreateNew(): void {
        new TemplateEditorModal(
            this.app,
            this.plugin,
            null, // null = new template
            (newTemplate) => { void (async () => {
                this.refreshAndDisplay();
            })(); }
        ).open();
    }

    private async handleExportTemplate(template: Template): Promise<void> {
        try {
            const sharedPackage = this.plugin.templateManager.exportSharedTemplatePackage([template.id], template.name);
            const exportFolder = normalizePath(`${this.plugin.templateManager.getTemplateFolder()}/Exports`);
            await this.ensureFolder(exportFolder);

            const safeName = this.toSafeFileName(template.name || template.id);
            const filePath = normalizePath(`${exportFolder}/${safeName}.storyteller-template.json`);
            const content = JSON.stringify(sharedPackage, null, 2);
            const existingFile = this.app.vault.getAbstractFileByPath(filePath);
            if (existingFile instanceof TFile) {
                await this.app.vault.modify(existingFile, content);
            } else {
                await this.app.vault.create(filePath, content);
            }
            new Notice(t('templateLibraryModalTemplateExportedTo0', filePath));
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            new Notice(t('templateLibraryModalFailedToExportTemplate0', message));
        }
    }

    private handleImportSharedTemplate(): void {
        const input = activeDocument.createElement('input');
        input.type = 'file';
        input.accept = '.json,.storyteller-template.json,application/json';
        input.addEventListener('change', () => {
            const file = input.files?.[0];
            if (!file) {
                return;
            }

            const reader = new FileReader();
            reader.onload = () => {
                const result = reader.result;
                void this.importSharedTemplateContent(typeof result === 'string' ? result : '');
            };
            reader.onerror = () => {
                new Notice(t('templateLibraryModalFailedToReadTemplatePackage'));
            };
            reader.readAsText(file);
        });
        input.click();
    }

    private async importSharedTemplateContent(content: string): Promise<void> {
        try {
            const sharedPackage = JSON.parse(content) as SharedTemplatePackage;
            const imported = await this.plugin.templateManager.importSharedTemplatePackage(sharedPackage);
            new Notice(tPlural('templatesImportedOne', 'templatesImportedOther', imported.length));
            this.refreshAndDisplay();
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            new Notice(t('templateLibraryModalFailedToImportTemplatePackage', message));
        }
    }

    private async ensureFolder(folderPath: string): Promise<void> {
        const normalizedPath = normalizePath(folderPath);
        if (this.app.vault.getAbstractFileByPath(normalizedPath)) {
            return;
        }

        const parts = normalizedPath.split('/');
        let currentPath = '';
        for (const part of parts) {
            currentPath = currentPath ? `${currentPath}/${part}` : part;
            if (!this.app.vault.getAbstractFileByPath(currentPath)) {
                await this.app.vault.createFolder(currentPath);
            }
        }
    }

    private toSafeFileName(name: string): string {
        const safeName = name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .substring(0, 100);
        return safeName || 'template';
    }

    private handleEditNoteTemplate(template: Template): void {
        const noteFilePath = (template as NoteBackedTemplate).noteFilePath;
        if (noteFilePath) {
            // Open the note file in Obsidian
            const file = this.app.vault.getAbstractFileByPath(noteFilePath);
            if (file) {
                void this.app.workspace.openLinkText(noteFilePath, '', true);
                this.close();
            } else {
                new Notice(t('templateLibraryModalTemplateNoteFileNotFound'));
            }
        } else {
            new Notice(t('templateLibraryModalTemplateNoteFilePathNot'));
        }
    }

    private handleConvertToFullTemplate(template: Template): void {
        // Convert note-based template to full template editor format
        // This opens the template in the full editor, allowing conversion
        new TemplateEditorModal(
            this.app,
            this.plugin,
            structuredClone(template),
            (updatedTemplate) => { void (async () => {
                // After saving, the template will be in JSON format
                // Optionally delete the note-based version
                this.refreshAndDisplay();
            })(); }
        ).open();
    }

    private async handleDeleteNoteTemplate(template: Template): Promise<void> {
        const confirmed = await this.confirmDelete(template.name);
        if (confirmed) {
            try {
                if (this.plugin.templateNoteManager) {
                    await this.plugin.templateNoteManager.deleteNoteTemplate(template.id);
                } else {
                    await this.plugin.templateManager.deleteTemplate(template.id);
                }
                this.refreshAndDisplay();
            } catch (error) {
                
                const message = error instanceof Error ? error.message : String(error);
                new Notice(t('failedToDeleteTemplate', message));
            }
        }
    }

    private async confirmDelete(templateName: string): Promise<boolean> {
        return new Promise((resolve) => {
            const modal = new ConfirmDeleteModal(this.app, templateName, resolve);
            modal.open();
        });
    }
}

/**
 * Confirmation modal for template deletion
 */
class ConfirmDeleteModal extends ResponsiveModal {
    private templateName: string;
    private onConfirm: (confirmed: boolean) => void;

    constructor(app: App, templateName: string, onConfirm: (confirmed: boolean) => void) {
        super(app);
        this.templateName = templateName;
        this.onConfirm = onConfirm;
    }

    onOpen(): void {
        super.onOpen();
        const { contentEl } = this;

        contentEl.createEl('h2', { text: t('templateLibraryModalDeleteTemplate') });
        contentEl.createEl('p', {
            text: t('confirmDeleteTemplate', this.templateName)
        });

        const buttonContainer = contentEl.createDiv({ cls: 'modal-button-container' });

        const cancelButton = buttonContainer.createEl('button', { text: t('cancel') });
        cancelButton.addEventListener('click', () => {
            this.onConfirm(false);
            this.close();
        });

        const deleteButton = buttonContainer.createEl('button', {
            text: t('delete'),
            cls: 'mod-warning'
        });
        deleteButton.addEventListener('click', () => {
            this.onConfirm(true);
            this.close();
        });
    }
}
