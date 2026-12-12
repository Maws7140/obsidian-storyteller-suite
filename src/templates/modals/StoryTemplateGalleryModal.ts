/**
 * Story Template Gallery Modal
 * Browse and select story templates (Fantasy Kingdom, Cyberpunk Metropolis, etc.)
 */

import { enumLabel } from '../../i18n/enumLabels';
import { App, Modal, ButtonComponent, setIcon, Notice } from 'obsidian';
import type StorytellerSuitePlugin from '../../main';
import { Template, TemplateFilter, TemplateGenre, TemplateCategory } from '../TemplateTypes';
import { TemplateStorageManager } from '../TemplateStorageManager';
import { StoryTemplateDetailModal } from './StoryTemplateDetailModal';
import { TemplateEditorModal } from '../../modals/TemplateEditorModal';
import { parseTemplateImportContent } from '../TemplateImportParser';
import { t, tPlural } from '../../i18n/strings';

export class StoryTemplateGalleryModal extends Modal {
    plugin: StorytellerSuitePlugin;
    templateManager: TemplateStorageManager;
    private selectedGenre: TemplateGenre | 'all' = 'all';
    private selectedCategory: TemplateCategory | 'all' = 'all';
    private searchText: string = '';

    constructor(app: App, plugin: StorytellerSuitePlugin, templateManager: TemplateStorageManager) {
        super(app);
        this.plugin = plugin;
        this.templateManager = templateManager;
        this.modalEl.addClass('storyteller-story-template-gallery-modal', 'storyteller-modal-scroll');
    }

    onOpen(): void {
        const { contentEl } = this;
        contentEl.empty();

        // Header
        this.renderHeader(contentEl);

        // Filters
        this.renderFilters(contentEl);

        // Template grid
        this.renderTemplateGrid(contentEl);

        // Footer
        this.renderFooter(contentEl);
    }

    private renderHeader(container: HTMLElement): void {
        const header = container.createDiv('storyteller-template-header');
        header.createEl('h2', { text: t('storyTemplateGalleryModalStoryTemplateGallery') });
        header.createEl('p', {
            text: t('storyTemplateGalleryModalChooseAPreBuiltTemplate'),
            cls: 'storyteller-template-subtitle'
        });
    }

    private renderFilters(container: HTMLElement): void {
        const filterSection = container.createDiv('storyteller-template-filters');

        // Genre filter
        const genreFilter = filterSection.createDiv('storyteller-filter-row');
        genreFilter.createEl('label', { text: t('storyTemplateGalleryModalGenre') });
        const genreButtons = genreFilter.createDiv('storyteller-filter-buttons');

        const genres: Array<{ id: TemplateGenre | 'all', label: string, icon: string }> = [
            { id: 'all', label: t('all'), icon: 'layout-grid' },
            { id: 'fantasy', label: t('createTemplateFromEntityModalFantasy'), icon: 'wand' },
            { id: 'scifi', label: t('storyTemplateGalleryModalSciFi'), icon: 'rocket' },
            { id: 'mystery', label: t('createTemplateFromEntityModalMystery'), icon: 'search' },
            { id: 'horror', label: t('createTemplateFromEntityModalHorror'), icon: 'skull' },
            { id: 'romance', label: t('createTemplateFromEntityModalRomance'), icon: 'heart' },
            { id: 'historical', label: t('createTemplateFromEntityModalHistorical'), icon: 'landmark' },
            { id: 'custom', label: t('custom'), icon: 'star' }
        ];

        genres.forEach(genre => {
            const btn = genreButtons.createEl('button', {
                cls: 'storyteller-filter-btn'
            });

            if (this.selectedGenre === genre.id) {
                btn.addClass('active');
            }

            const iconEl = btn.createSpan('storyteller-filter-icon');
            setIcon(iconEl, genre.icon);
            btn.createSpan().setText(genre.label);

            btn.onclick = () => {
                this.selectedGenre = genre.id;
                this.onOpen();
            };
        });

        // Category filter
        const categoryFilter = filterSection.createDiv('storyteller-filter-row');
        categoryFilter.createEl('label', { text: t('storyTemplateGalleryModalCategory') });
        const categoryButtons = categoryFilter.createDiv('storyteller-filter-buttons');

        const categories: Array<{ id: TemplateCategory | 'all', label: string }> = [
            { id: 'all', label: t('all') },
            { id: 'full-world', label: t('fullWorld') },
            { id: 'entity-set', label: t('entitySet') },
            { id: 'single-entity', label: t('singleEntity') }
        ];

        categories.forEach(category => {
            const btn = categoryButtons.createEl('button', {
                cls: 'storyteller-filter-btn'
            });

            if (this.selectedCategory === category.id) {
                btn.addClass('active');
            }

            btn.setText(category.label);
            btn.onclick = () => {
                this.selectedCategory = category.id;
                this.onOpen();
            };
        });

        // Search box
        const searchRow = filterSection.createDiv('storyteller-filter-row');
        searchRow.createEl('label', { text: t('storyTemplateGalleryModalSearch') });
        const searchInput = searchRow.createEl('input', {
            type: 'text',
            placeholder: t('templatePickerModalSearchTemplates'),
            value: this.searchText
        });
        searchInput.addClass('storyteller-search-input');
        searchInput.addEventListener('input', (e) => {
            this.searchText = (e.target as HTMLInputElement).value;
            this.onOpen();
        });
    }

    private renderTemplateGrid(container: HTMLElement): void {
        const gridContainer = container.createDiv('storyteller-template-grid');

        // Build filter
        const filter: TemplateFilter = {
            searchText: this.searchText || undefined,
            showBuiltIn: true,
            showCustom: true
        };

        if (this.selectedGenre !== 'all') {
            filter.genre = [this.selectedGenre];
        }

        if (this.selectedCategory !== 'all') {
            filter.category = [this.selectedCategory];
        }

        // Get filtered templates
        const templates = this.templateManager.getFilteredTemplates(filter);

        if (templates.length === 0) {
            const emptyState = gridContainer.createDiv('storyteller-empty-state');
            const emptyIcon = emptyState.createEl('div', { cls: 'storyteller-empty-icon' });
            setIcon(emptyIcon, 'inbox');
            emptyState.createEl('p', { text: t('storyTemplateGalleryModalNoTemplatesMatchYourFilters') });
            return;
        }

        templates.forEach(template => {
            this.renderTemplateCard(gridContainer, template);
        });
    }

    private renderTemplateCard(container: HTMLElement, template: Template): void {
        const card = container.createDiv('storyteller-template-card');

        // Thumbnail/Preview
        const preview = card.createDiv('storyteller-template-preview');
        const iconEl = preview.createDiv('storyteller-template-icon-large');
        setIcon(iconEl, this.getGenreIconName(template.genre));

        // Badges
        const badges = preview.createDiv('storyteller-template-badges');

        // Genre badge
        const genreBadge = badges.createEl('span', {
            text: enumLabel('genre', template.genre),
            cls: 'storyteller-template-badge'
        });
        genreBadge.setAttribute('data-genre', template.genre);

        // Built-in badge
        if (template.isBuiltIn) {
            badges.createEl('span', {
                text: t('builtIn'),
                cls: 'storyteller-template-badge storyteller-badge-builtin'
            });
        }

        // Content
        const content = card.createDiv('storyteller-template-content');
        content.createEl('h3', { text: template.name });
        content.createEl('p', {
            text: template.description,
            cls: 'storyteller-template-description'
        });

        // Stats
        const stats = this.templateManager.getTemplateStats(template);
        const details = content.createDiv('storyteller-template-details');

        const entityInfo = details.createEl('span', { cls: 'storyteller-template-stat' });
        entityInfo.createEl('span', { text: '📦 ' });
        entityInfo.createEl('span', { text: t('storyTemplateGalleryModal0Entities', stats.totalEntities) });

        const relationshipInfo = details.createEl('span', { cls: 'storyteller-template-stat' });
        relationshipInfo.createEl('span', { text: '🔗 ' });
        relationshipInfo.createEl('span', { text: t('storyTemplateGalleryModal0Connections', stats.totalRelationships) });

        // Entity breakdown (top types)
        const topEntities = Object.entries(stats.entityCounts)
            .filter(([_, count]) => count > 0)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3);

        if (topEntities.length > 0) {
            const breakdownText = topEntities
                .map(([type, count]) => `${count} ${this.pluralizeEntityType(type)}`)
                .join(', ');
            details.createEl('div', {
                text: breakdownText,
                cls: 'storyteller-template-breakdown'
            });
        }

        // Actions
        const actions = card.createDiv('storyteller-template-actions');

        new ButtonComponent(actions)
            .setButtonText(t('previewBtn'))
            .onClick(() => {
                this.previewTemplate(template);
            });

        new ButtonComponent(actions)
            .setButtonText(t('templateGalleryModalUseTemplate'))
            .setCta()
            .onClick(() => {
                this.previewTemplate(template);
            });

        // Make card clickable
        card.onclick = (e) => {
            // Don't trigger if clicking a button
            if ((e.target as HTMLElement).tagName !== 'BUTTON') {
                this.previewTemplate(template);
            }
        };
    }

    private previewTemplate(template: Template): void {
        this.close();
        new StoryTemplateDetailModal(
            this.app,
            this.plugin,
            this.templateManager,
            template
        ).open();
    }

    private renderFooter(container: HTMLElement): void {
        const footer = container.createDiv('storyteller-template-footer');

        new ButtonComponent(footer)
            .setButtonText(t('cancel'))
            .onClick(() => {
                this.close();
            });

        new ButtonComponent(footer)
            .setButtonText(t('storyTemplateGalleryModalImportTemplate'))
            .onClick(() => {
                this.handleImportTemplate();
            });

        new ButtonComponent(footer)
            .setButtonText(t('storyTemplateGalleryModalCreateCustomTemplate'))
            .setCta()
            .onClick(() => {
                this.close();
                new TemplateEditorModal(
                    this.app,
                    this.plugin,
                    null, // null = create new template
                    (template) => { void (async () => {
                        new Notice(t('storyTemplateGalleryModalTemplate0CreatedYouCan', template.name));
                        // Reopen gallery to show new template
                        new StoryTemplateGalleryModal(this.app, this.plugin, this.templateManager).open();
                    })(); }
                ).open();
            });
    }

    private handleImportTemplate(): void {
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
                void this.importTemplateContent(typeof result === 'string' ? result : '');
            };
            reader.onerror = () => {
                new Notice(t('storyTemplateGalleryModalFailedToReadTemplateFile'));
            };
            reader.readAsText(file);
        });
        input.click();
    }

    private async importTemplateContent(content: string): Promise<void> {
        const parsed = parseTemplateImportContent(content);
        if (!parsed.ok) {
            new Notice(t('storyTemplateGalleryModalCouldNotImportTemplate0', parsed.error), 8000);
            return;
        }

        try {
            if (parsed.kind === 'package') {
                const imported = await this.templateManager.importSharedTemplatePackage(parsed.sharedPackage);
                new Notice(tPlural('templatesImportedOne', 'templatesImportedOther', imported.length));
            } else {
                const imported = await this.templateManager.importTemplate(parsed.data, true);
                new Notice(t('storyTemplateGalleryModalTemplate0Imported', imported.name));
            }
            this.onOpen();
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            new Notice(t('storyTemplateGalleryModalFailedToImportTemplate0', message), 8000);
        }
    }

    private getGenreIconName(genre: TemplateGenre): string {
        const icons: Record<TemplateGenre, string> = {
            fantasy: 'wand',
            scifi: 'rocket',
            mystery: 'search',
            horror: 'skull',
            romance: 'heart',
            historical: 'scroll',
            western: 'sun',
            thriller: 'zap',
            custom: 'sparkles',
        };
        return icons[genre] || 'book-open';
    }

    private pluralizeEntityType(type: string): string {
        const plurals: Record<string, string> = {
            character: 'characters',
            location: 'locations',
            event: 'events',
            item: 'items',
            group: 'groups',
            culture: 'cultures',
            economy: 'economies',
            magicSystem: 'magic systems',
            chapter: 'chapters',
            scene: 'scenes',
            reference: 'references'
        };
        return plurals[type] || type + 's';
    }

    onClose(): void {
        this.contentEl.empty();
    }
}
