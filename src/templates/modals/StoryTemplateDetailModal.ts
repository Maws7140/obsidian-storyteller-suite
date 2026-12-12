/**
 * Story Template Detail Modal
 * Shows detailed preview of a template and allows applying it to current story
 */

import { enumLabel } from '../../i18n/enumLabels';
import { App, Modal, ButtonComponent, Notice } from 'obsidian';
import type StorytellerSuitePlugin from '../../main';
import {
    ExistingEntityLinkSelections,
    Template,
    TemplateApplicationOptions,
    TemplateEntitySelection,
    TemplateVariableValue
} from '../TemplateTypes';
import { TemplateStorageManager } from '../TemplateStorageManager';
import { TemplateApplicator } from '../TemplateApplicator';
import {
    buildFieldOverridesFromEntityFileNames,
    createCustomizedTemplateCopy
} from '../TemplateCustomization';
import { TemplateEditorModal } from '../../modals/TemplateEditorModal';
import { EntityFileName, TemplateApplicationModal } from '../../modals/TemplateApplicationModal';
import { t } from '../../i18n/strings';

export class StoryTemplateDetailModal extends Modal {
    plugin: StorytellerSuitePlugin;
    templateManager: TemplateStorageManager;
    template: Template;

    constructor(
        app: App,
        plugin: StorytellerSuitePlugin,
        templateManager: TemplateStorageManager,
        template: Template
    ) {
        super(app);
        this.plugin = plugin;
        this.templateManager = templateManager;
        this.template = template;
        this.modalEl.addClass('storyteller-template-detail-modal', 'storyteller-modal-scroll');
    }

    onOpen(): void {
        const { contentEl } = this;
        contentEl.empty();

        // Header with back button
        this.renderHeader(contentEl);

        // Template info
        this.renderTemplateInfo(contentEl);

        // Entity breakdown
        this.renderEntityBreakdown(contentEl);

        // Preview content
        this.renderPreview(contentEl);

        // Footer actions
        this.renderFooter(contentEl);
    }

    private renderHeader(container: HTMLElement): void {
        const header = container.createDiv('storyteller-template-detail-header');

        // Back button
        const backBtn = header.createEl('button', {
            cls: 'storyteller-back-btn'
        });
        backBtn.setText(t('storyTemplateDetailModalBackToGallery'));
        backBtn.onclick = () => {
            this.close();
            // Optionally reopen gallery
        };

        // Title
        header.createEl('h2', { text: this.template.name });
    }

    private renderTemplateInfo(container: HTMLElement): void {
        const infoSection = container.createDiv('storyteller-template-info');

        // Metadata row
        const metaRow = infoSection.createDiv('storyteller-template-meta');

        const genreBadge = metaRow.createEl('span', {
            text: enumLabel('genre', this.template.genre),
            cls: 'storyteller-badge'
        });
        genreBadge.setAttribute('data-genre', this.template.genre);

        metaRow.createEl('span', {
            text: this.template.category.replace('-', ' ').replace(/\b\w/g, l => l.toUpperCase()),
            cls: 'storyteller-badge'
        });

        if (this.template.isBuiltIn) {
            metaRow.createEl('span', {
                text: t('storyTemplateDetailModalBuiltIn'),
                cls: 'storyteller-badge storyteller-badge-builtin'
            });
        }

        metaRow.createEl('span', {
            text: `v${this.template.version}`,
            cls: 'storyteller-version'
        });

        metaRow.createEl('span', {
            text: t('storyTemplateDetailModalBy0', this.template.author),
            cls: 'storyteller-author'
        });

        // Description
        infoSection.createEl('p', {
            text: this.template.description,
            cls: 'storyteller-template-description'
        });

        // Tags
        if (this.template.tags && this.template.tags.length > 0) {
            const tagsContainer = infoSection.createDiv('storyteller-template-tags');
            this.template.tags.forEach(tag => {
                tagsContainer.createEl('span', {
                    text: `#${tag}`,
                    cls: 'storyteller-tag'
                });
            });
        }

        // Setup instructions (if any)
        if (this.template.metadata?.setupInstructions) {
            const instructions = infoSection.createDiv('storyteller-template-instructions');
            instructions.createEl('h4', { text: t('storyTemplateDetailModalSetupInstructions') });
            instructions.createEl('p', { text: this.template.metadata.setupInstructions });
        }
    }

    private renderEntityBreakdown(container: HTMLElement): void {
        const breakdownSection = container.createDiv('storyteller-entity-breakdown');
        breakdownSection.createEl('h3', { text: t('storyTemplateDetailModalIncludedEntities') });

        const stats = this.templateManager.getTemplateStats(this.template);
        const grid = breakdownSection.createDiv('storyteller-entity-grid');

        // Define entity type display info
        const entityTypes: Array<{
            key: keyof typeof stats.entityCounts;
            label: string;
            icon: string;
        }> = [
            { key: 'character', label: t('characters'), icon: '👤' },
            { key: 'location', label: t('locations'), icon: '📍' },
            { key: 'event', label: t('events'), icon: '📅' },
            { key: 'item', label: t('items'), icon: '📦' },
            { key: 'group', label: t('groups'), icon: '👥' },
            { key: 'culture', label: t('cultures'), icon: '🏛️' },
            { key: 'economy', label: t('economies'), icon: '💰' },
            { key: 'magicSystem', label: t('magicSystems'), icon: '✨' },
            { key: 'chapter', label: t('chapters'), icon: '📖' },
            { key: 'scene', label: t('scenes'), icon: '🎬' },
            { key: 'reference', label: t('references'), icon: '📝' }
        ];

        entityTypes.forEach(({ key, label, icon }) => {
            const count = stats.entityCounts[key];
            if (count > 0) {
                const card = grid.createDiv('storyteller-entity-count-card');
                card.createEl('div', { text: icon, cls: 'entity-icon' });
                card.createEl('div', { text: count.toString(), cls: 'entity-count' });
                card.createEl('div', { text: label, cls: 'entity-label' });
            }
        });

        // Total stats
        const totals = breakdownSection.createDiv('storyteller-entity-totals');
        totals.createEl('strong', { text: t('storyTemplateDetailModalTotal0Entities', stats.totalEntities) });
        totals.createEl('span', { text: t('storyTemplateDetailModal0Relationships', stats.totalRelationships) });
    }

    private renderPreview(container: HTMLElement): void {
        const previewSection = container.createDiv('storyteller-template-preview-section');
        previewSection.createEl('h3', { text: t('previewBtn') });

        // Entity lists (collapsed by default)
        this.renderEntityList(previewSection, 'Characters', this.template.entities.characters || [], '👤');
        this.renderEntityList(previewSection, 'Locations', this.template.entities.locations || [], '📍');
        this.renderEntityList(previewSection, 'Events', this.template.entities.events || [], '📅');
        this.renderEntityList(previewSection, 'Groups', this.template.entities.groups || [], '👥');
        this.renderEntityList(previewSection, 'Items', this.template.entities.items || [], '📦');
        this.renderEntityList(previewSection, 'Cultures', this.template.entities.cultures || [], '🏛️');
        this.renderEntityList(previewSection, 'Economies', this.template.entities.economies || [], '💰');
        this.renderEntityList(previewSection, t('magicSystems'), this.template.entities.magicSystems || [], '✨');
    }

    private renderEntityList(container: HTMLElement, title: string, entities: Array<{ name?: string; description?: string }>, icon: string): void {
        if (entities.length === 0) return;

        const section = container.createDiv('storyteller-entity-list-section');
        const header = section.createDiv('storyteller-entity-list-header');
        header.createEl('span', { text: `${icon} ${title} (${entities.length})` });

        const toggleBtn = header.createEl('button', {
            text: '▼',
            cls: 'storyteller-toggle-btn'
        });

        const list = section.createDiv('storyteller-entity-list');
        list.setCssStyles({ display: 'none' }); // Start collapsed

        entities.slice(0, 10).forEach(entity => {
            const item = list.createDiv('storyteller-entity-list-item');
            item.createEl('strong', { text: entity.name ?? t('storyTemplateDetailModalUnnamedEntity') });
            if (entity.description) {
                item.createEl('p', { text: entity.description });
            }
        });

        if (entities.length > 10) {
            list.createEl('p', {
                text: t('mapEntityRendererAnd0More', entities.length - 10),
                cls: 'storyteller-more-items'
            });
        }

        // Toggle functionality
        let isExpanded = false;
        toggleBtn.onclick = () => {
            isExpanded = !isExpanded;
            list.setCssStyles({ display: isExpanded ? 'block' : 'none' });
            toggleBtn.setText(isExpanded ? '▲' : '▼');
        };
    }

    private renderFooter(container: HTMLElement): void {
        const footer = container.createDiv('storyteller-template-footer');

        // Templates are always merged into the active story. Replacing a story is not supported.
        // Actions
        const actions = footer.createDiv('storyteller-template-actions');

        new ButtonComponent(actions)
            .setButtonText(t('cancel'))
            .onClick(() => {
                this.close();
            });

        if (!this.template.isBuiltIn && this.template.isEditable) {
            new ButtonComponent(actions)
                .setButtonText(t('storyTemplateDetailModalEditTemplate'))
                .onClick(() => {
                    this.openEditor();
                });
        }

        if (this.template.isBuiltIn) {
            new ButtonComponent(actions)
                .setButtonText(t('storyTemplateDetailModalCopyCustomize'))
                .onClick(async () => {
                    try {
                        const copy = await this.templateManager.copyTemplate(
                            this.template.id,
                            `${this.template.name} (Custom)`
                        );
                        new Notice(t('storyTemplateDetailModalCreatedCustomCopy0', copy.name));
                    } catch (error) {
                        const message = error instanceof Error ? error.message : String(error);
                        new Notice(t('storyTemplateDetailModalFailedToCopyTemplate0', message));
                    }
                });
        }

        new ButtonComponent(actions)
            .setButtonText(t('storyTemplateDetailModalCustomizeBeforeApplying'))
            .onClick(() => {
                this.openCustomizeModal();
            });

        new ButtonComponent(actions)
            .setButtonText(t('templateApplicationModalApplyTemplate'))
            .setCta()
            .onClick(async () => {
                await this.applyTemplate();
            });
    }

    private async applyTemplate(): Promise<void> {
        await this.runApplication(this.template);
    }

    /**
     * Open the template editor on a copy of this template. The copy keeps the
     * stored template untouched if the editor is dismissed without saving.
     */
    private openEditor(): void {
        const draft = structuredClone(this.template);
        this.close();
        new TemplateEditorModal(
            this.app,
            this.plugin,
            draft,
            (saved) => {
                // The editor persists the template itself before calling back
                const latest = this.templateManager.getTemplate(saved.id) ?? saved;
                new StoryTemplateDetailModal(
                    this.app,
                    this.plugin,
                    this.templateManager,
                    latest
                ).open();
            }
        ).open();
    }

    /**
     * Open the application modal so the user can review variable values and
     * entity links, then apply a customized copy of the template.
     */
    private openCustomizeModal(): void {
        if (!this.plugin.settings.activeStoryId) {
            new Notice(t('storyTemplateDetailModalPleaseSelectOrCreateA'));
            return;
        }

        this.close();

        new TemplateApplicationModal(
            this.app,
            this.plugin,
            this.template,
            (variableValues, entityFileNames, linkSelections, includeEntities) => {
                void this.applyCustomized(variableValues, entityFileNames, linkSelections, includeEntities);
            },
            () => {
                // Cancelled: return to the detail view
                new StoryTemplateDetailModal(
                    this.app,
                    this.plugin,
                    this.templateManager,
                    this.template
                ).open();
            },
            { allowEntityToggles: true }
        ).open();
    }

    private async applyCustomized(
        variableValues: Record<string, TemplateVariableValue>,
        entityFileNames: EntityFileName[],
        linkSelections?: ExistingEntityLinkSelections,
        includeEntities?: TemplateEntitySelection
    ): Promise<void> {
        const customized = createCustomizedTemplateCopy(this.template, variableValues);
        await this.runApplication(customized, {
            variableValues,
            existingEntityLinkSelections: linkSelections,
            includeEntities,
            fieldOverrides: buildFieldOverridesFromEntityFileNames(entityFileNames)
        });
    }

    private async runApplication(
        template: Template,
        extraOptions: Pick<
            TemplateApplicationOptions,
            'variableValues' | 'existingEntityLinkSelections' | 'includeEntities' | 'fieldOverrides'
        > = {}
    ): Promise<void> {
        // Get active story
        const activeStoryId = this.plugin.settings.activeStoryId;
        if (!activeStoryId) {
            new Notice(t('storyTemplateDetailModalPleaseSelectOrCreateA'));
            return;
        }

        this.close();

        // Show progress notice
        const notice = new Notice(t('storyTemplateDetailModalApplyingTemplateThisMayTake'), 0);

        try {
            // Create applicator and apply template
            const applicator = new TemplateApplicator(this.plugin);
            const options: TemplateApplicationOptions = {
                storyId: activeStoryId,
                mode: 'merge',
                mergeRelationships: true,
                ...extraOptions
            };

            const result = await applicator.applyTemplate(template, options);

            notice.hide();

            if (result.success) {
                new Notice(
                    t('storyTemplateApplied', template.name, result.created.characters.length, result.created.locations.length),
                    8000
                );

                // Refresh dashboard if open
                // The plugin's vault event listeners will handle the refresh
            } else {
                new Notice(t('templateApplyFailedReason', result.error ?? ''), 8000);
            }
        } catch (error) {
            notice.hide();
            const message = error instanceof Error ? error.message : String(error);
            new Notice(t('templateApplyError', message), 8000);
        }
    }

    onClose(): void {
        this.contentEl.empty();
    }
}
