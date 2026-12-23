/**
 * Import Configuration Modal
 * Multi-step wizard for configuring story and chapter imports
 */

import { App, Modal, Notice, Setting, ButtonComponent } from 'obsidian';
import StorytellerSuitePlugin from '../main';
import { ImportManager } from '../import/ImportManager';
import { ImportConfiguration, ParsedDocument, ConflictResolution, ContentPlacement, EntityMappingAction, DraftStrategy } from '../import/ImportTypes';
import { EntityExtractor, ExtractedEntity } from '../import/EntityExtractor';
import { t } from '../i18n/strings';

/**
 * Import wizard step
 */
type ImportStep = 'upload' | 'review' | 'entities' | 'configure' | 'confirm';

/**
 * Import Configuration Modal
 */
export class ImportConfigModal extends Modal {
    private plugin: StorytellerSuitePlugin;
    private importManager: ImportManager;
    private entityExtractor: EntityExtractor;
    private currentStep: ImportStep = 'upload';
    private parsedDocument: ParsedDocument | null = null;
    private configuration: ImportConfiguration | null = null;
    private fileName: string = '';
    private extractedCharacters: ExtractedEntity[] = [];
    private extractedLocations: ExtractedEntity[] = [];

    constructor(app: App, plugin: StorytellerSuitePlugin) {
        super(app);
        this.plugin = plugin;
        this.importManager = new ImportManager(plugin);
        this.entityExtractor = new EntityExtractor();
        this.modalEl.addClass('storyteller-import-modal', 'storyteller-modal-scroll');
    }

    onOpen(): void {
        this.renderStep();
    }

    onClose(): void {
        this.contentEl.empty();
    }

    /**
     * Render current step
     */
    private renderStep(): void {
        this.contentEl.empty();

        switch (this.currentStep) {
            case 'upload':
                this.renderUploadStep();
                break;
            case 'review':
                this.renderReviewStep();
                break;
            case 'entities':
                void this.renderEntitiesStep();
                break;
            case 'configure':
                this.renderConfigureStep();
                break;
            case 'confirm':
                this.renderConfirmStep();
                break;
        }
    }

    /**
     * Step 1: Upload file
     */
    private renderUploadStep(): void {
        this.titleEl.setText(t('importConfigModalImportStoryUploadFile'));

        const desc = this.contentEl.createEl('p', {
            text: t('importConfigModalUploadAFileContainingYour')
        });
        desc.addClass('storyteller-import-description');

        // File input
        const fileInputContainer = this.contentEl.createDiv('storyteller-file-input-container');

        const fileInput = fileInputContainer.createEl('input', {
            type: 'file',
            attr: {
                accept: '.txt,.md,.markdown,.docx,.json,.epub,.html,.htm,.rtf,.odt,.fountain,.spmd,.pdf'
            }
        });
        fileInput.addClass('storyteller-file-input');
        fileInput.setCssStyles({ display: 'none' }); // Hide the default file input

        const uploadButton = fileInputContainer.createEl('button', {
            text: t('importConfigModalChooseFile')
        });
        uploadButton.addClass('mod-cta');

        const fileNameDisplay = fileInputContainer.createDiv({
            text: t('importConfigModalNoFileSelected')
        });
        fileNameDisplay.addClass('storyteller-file-name');

        uploadButton.addEventListener('click', () => {
            fileInput.click();
        });

        fileInput.addEventListener('change', (event) => { void (async () => {
            const target = event.target as HTMLInputElement;
            const file = target.files?.[0];

            if (!file) return;

            this.fileName = file.name;
            fileNameDisplay.setText(t('importConfigModalSelected0', this.fileName));

            new Notice(t('importConfigModalParsingDocument'));

            try {
                const lowerFileName = this.fileName.toLowerCase();
                
                // Handle binary formats that need ArrayBuffer
                if (lowerFileName.endsWith('.docx')) {
                    const arrayBuffer = await file.arrayBuffer();
                    const docxParser = this.importManager.getDocxParser();
                    
                    if (docxParser) {
                        this.parsedDocument = await docxParser.parseAsync(arrayBuffer, this.fileName);
                    } else {
                        new Notice(t('importConfigModalDocxParserNotAvailable'));
                        return;
                    }
                } else if (lowerFileName.endsWith('.epub')) {
                    const arrayBuffer = await file.arrayBuffer();
                    const epubParser = this.importManager.getEpubParser();
                    
                    if (epubParser) {
                        this.parsedDocument = await epubParser.parseAsync(arrayBuffer, this.fileName);
                    } else {
                        new Notice(t('importConfigModalEpubParserNotAvailable'));
                        return;
                    }
                } else if (lowerFileName.endsWith('.odt')) {
                    const arrayBuffer = await file.arrayBuffer();
                    const odtParser = this.importManager.getOdtParser();

                    if (odtParser) {
                        this.parsedDocument = await odtParser.parseAsync(arrayBuffer, this.fileName);
                    } else {
                        new Notice(t('importConfigModalOdtParserNotAvailable'));
                        return;
                    }
                } else if (lowerFileName.endsWith('.pdf')) {
                    const arrayBuffer = await file.arrayBuffer();
                    const pdfParser = this.importManager.getPdfParser();

                    if (pdfParser) {
                        this.parsedDocument = await pdfParser.parseAsync(arrayBuffer, this.fileName);
                    } else {
                        new Notice(t('importConfigModalPdfParserNotAvailable'));
                        return;
                    }
                } else {
                    // Read text-based files (txt, md, json, html, rtf, fountain)
                    const content = await file.text();
                    this.parsedDocument = this.importManager.parseDocument(content, this.fileName);
                }

                if (this.parsedDocument) {
                    new Notice(t('importConfigModalFound0Chapters', this.parsedDocument.chapters.length));
                    this.currentStep = 'review';
                    this.renderStep();
                }
            } catch (error) {
                
                new Notice(t('errorParsingFile', String(error)));
            }
        })(); });

        // Instructions
        const instructions = this.contentEl.createDiv();
        instructions.addClass('storyteller-import-instructions');
        instructions.createEl('h3', { text: t('importConfigModalSupportedFormats') });
        const ul = instructions.createEl('ul');
        ul.createEl('li', { text: t('importConfigModalPlainTextTxtWithChapter') });
        ul.createEl('li', { text: t('importConfigModalMarkdownMdWithHeadingHierarchy') });
        ul.createEl('li', { text: t('importConfigModalWordDocumentsDocxWithHeading') });
        ul.createEl('li', { text: t('importConfigModalEpubEBooksEpubStandard') });
        ul.createEl('li', { text: t('importConfigModalPdfDocumentsPdfWithChapter') });
        ul.createEl('li', { text: t('importConfigModalHtmlFilesHtmlHtmWith') });
        ul.createEl('li', { text: t('importConfigModalRichTextFormatRtfWith') });
        ul.createEl('li', { text: t('importConfigModalOpendocumentTextOdtLibreofficeOpenoffice') });
        ul.createEl('li', { text: t('importConfigModalFountainScreenplaysFountainWithAct') });
        ul.createEl('li', { text: t('importConfigModalJsonJsonWithStructuredChapter') });

        // Buttons
        const buttonContainer = this.contentEl.createDiv('storyteller-modal-buttons');
        new Setting(buttonContainer)
            .addButton(btn => btn
                .setButtonText(t('cancel'))
                .onClick(() => this.close())
            );
    }

    /**
     * Step 2: Review detected chapters
     */
    private renderReviewStep(): void {
        if (!this.parsedDocument) return;

        // Create configuration early if not exists so we can track enabled/disabled state
        if (!this.configuration) {
            this.configuration = this.importManager.createDefaultConfiguration(
                this.parsedDocument,
                this.fileName
            );
        }

        this.titleEl.setText(t('importConfigModalImportStoryReviewChapters'));

        // Metadata
        const metadata = this.contentEl.createDiv('storyteller-import-metadata');
        metadata.createEl('p', {
            text: t('importConfigModalDetected0ChaptersUsing1', this.parsedDocument.chapters.length, this.parsedDocument.metadata.detectionMethod)
        });
        metadata.createEl('p', {
            text: t('importConfigModalTotalWords0', this.parsedDocument.metadata.totalWords.toLocaleString())
        });
        metadata.createEl('p', {
            text: t('importConfigModalConfidence0', this.parsedDocument.metadata.confidence)
        });

        // Warnings
        if (this.parsedDocument.warnings.length > 0) {
            const warningsDiv = this.contentEl.createDiv('storyteller-import-warnings');
            warningsDiv.createEl('h3', { text: t('importConfigModalWarnings') });
            const warningsList = warningsDiv.createEl('ul');
            for (const warning of this.parsedDocument.warnings) {
                warningsList.createEl('li', { text: warning });
            }
        }

        // Chapter list header with select all/none
        const chaptersDiv = this.contentEl.createDiv('storyteller-import-chapters');
        const chaptersHeader = chaptersDiv.createDiv('storyteller-chapters-header');
        chaptersHeader.setCssStyles({ display: 'flex' });
        chaptersHeader.setCssStyles({ justifyContent: 'space-between' });
        chaptersHeader.setCssStyles({ alignItems: 'center' });
        chaptersHeader.setCssStyles({ marginBottom: '8px' });
        
        chaptersHeader.createEl('h3', { text: t('importConfigModalChapters') });
        
        // Selection summary and controls
        const selectionControls = chaptersHeader.createDiv('storyteller-selection-controls');
        selectionControls.setCssStyles({ display: 'flex' });
        selectionControls.setCssStyles({ gap: '8px' });
        selectionControls.setCssStyles({ alignItems: 'center' });
        
        const enabledCount = this.configuration.chapters.filter(c => c.enabled).length;
        const selectionSummary = selectionControls.createSpan('storyteller-selection-summary');
        selectionSummary.setText(t('importConfigModal01Selected', enabledCount, this.configuration.chapters.length));
        selectionSummary.setCssStyles({ fontSize: '0.9em' });
        selectionSummary.setCssStyles({ color: 'var(--text-muted)' });
        
        const selectAllBtn = selectionControls.createEl('button', { text: t('importConfigModalSelectAll') });
        selectAllBtn.setCssStyles({ fontSize: '0.85em' });
        selectAllBtn.setCssStyles({ padding: '2px 8px' });
        
        const selectNoneBtn = selectionControls.createEl('button', { text: t('importConfigModalSelectNone') });
        selectNoneBtn.setCssStyles({ fontSize: '0.85em' });
        selectNoneBtn.setCssStyles({ padding: '2px 8px' });

        const chapterList = chaptersDiv.createDiv('storyteller-chapter-list');
        chapterList.setCssStyles({ maxHeight: '300px' });
        chapterList.setCssStyles({ overflowY: 'auto' });
        chapterList.setCssStyles({ border: '1px solid var(--background-modifier-border)' });
        chapterList.setCssStyles({ padding: '10px' });
        chapterList.setCssStyles({ marginBottom: '10px' });

        const checkboxes: HTMLInputElement[] = [];

        const updateSelectionSummary = () => {
            const count = this.configuration!.chapters.filter(c => c.enabled).length;
            selectionSummary.setText(t('importConfigModal01Selected', count, this.configuration!.chapters.length));
        };

        for (let i = 0; i < this.configuration.chapters.length; i++) {
            const chapterConfig = this.configuration.chapters[i];
            const parsedChapter = this.parsedDocument.chapters[i];

            const chapterItem = chapterList.createDiv('storyteller-chapter-item');
            chapterItem.setCssStyles({ marginBottom: '10px' });
            chapterItem.setCssStyles({ padding: '8px' });
            chapterItem.setCssStyles({ border: '1px solid var(--background-modifier-border)' });
            chapterItem.setCssStyles({ borderRadius: '4px' });
            chapterItem.setCssStyles({ display: 'flex' });
            chapterItem.setCssStyles({ alignItems: 'flex-start' });
            chapterItem.setCssStyles({ gap: '10px' });

            // Checkbox for enabling/disabling
            const checkbox = chapterItem.createEl('input', { type: 'checkbox' });
            checkbox.checked = chapterConfig.enabled;
            checkbox.setCssStyles({ marginTop: '4px' });
            checkbox.addEventListener('change', () => {
                chapterConfig.enabled = checkbox.checked;
                updateSelectionSummary();
            });
            checkboxes.push(checkbox);

            // Chapter info container
            const infoContainer = chapterItem.createDiv('storyteller-chapter-info');
            infoContainer.setCssStyles({ flex: '1' });

            // Editable row with chapter number and name
            const editableRow = infoContainer.createDiv('storyteller-chapter-editable');
            editableRow.setCssStyles({ display: 'flex' });
            editableRow.setCssStyles({ gap: '8px' });
            editableRow.setCssStyles({ alignItems: 'center' });
            editableRow.setCssStyles({ marginBottom: '4px' });

            // Chapter number input
            const numberLabel = editableRow.createSpan();
            numberLabel.setText(t('importConfigModalCh'));
            numberLabel.setCssStyles({ fontSize: '0.9em' });
            numberLabel.setCssStyles({ color: 'var(--text-muted)' });

            const numberInput = editableRow.createEl('input', { type: 'number' });
            numberInput.value = String(chapterConfig.targetNumber ?? '');
            numberInput.setCssStyles({ width: '50px' });
            numberInput.setCssStyles({ padding: '2px 4px' });
            numberInput.setCssStyles({ fontSize: '0.9em' });
            numberInput.placeholder = '#';
            numberInput.addEventListener('change', () => {
                const num = parseInt(numberInput.value, 10);
                chapterConfig.targetNumber = isNaN(num) ? undefined : num;
            });

            // Chapter name input
            const nameInput = editableRow.createEl('input', { type: 'text' });
            nameInput.value = chapterConfig.targetName;
            nameInput.setCssStyles({ flex: '1' });
            nameInput.setCssStyles({ padding: '2px 6px' });
            nameInput.setCssStyles({ fontSize: '0.9em' });
            nameInput.placeholder = t('importConfigModalChapterName');
            nameInput.addEventListener('change', () => {
                chapterConfig.targetName = nameInput.value.trim() || chapterConfig.sourceTitle;
            });

            // Info line with word count and original title
            const infoLine = infoContainer.createDiv();
            infoLine.setCssStyles({ fontSize: '0.85em' });
            infoLine.setCssStyles({ color: 'var(--text-muted)' });
            const originalTitle = parsedChapter.title !== chapterConfig.targetName 
                ? ` (original: "${parsedChapter.title}")` 
                : '';
            infoLine.setText(t('importConfigModal0Words1', parsedChapter.wordCount.toLocaleString(), originalTitle));
        }

        // Wire up select all/none buttons
        selectAllBtn.addEventListener('click', () => {
            checkboxes.forEach((cb, i) => {
                cb.checked = true;
                this.configuration!.chapters[i].enabled = true;
            });
            updateSelectionSummary();
        });

        selectNoneBtn.addEventListener('click', () => {
            checkboxes.forEach((cb, i) => {
                cb.checked = false;
                this.configuration!.chapters[i].enabled = false;
            });
            updateSelectionSummary();
        });

        // Buttons
        const buttonContainer = this.contentEl.createDiv('storyteller-modal-buttons');
        new Setting(buttonContainer)
            .addButton(btn => btn
                .setButtonText(t('importConfigModalBack'))
                .onClick(() => {
                    this.currentStep = 'upload';
                    this.renderStep();
                })
            )
            .addButton(btn => btn
                .setButtonText(t('campaignNext'))
                .setCta()
                .onClick(() => {
                    // Validate at least one chapter is selected
                    const enabledCount = this.configuration!.chapters.filter(c => c.enabled).length;
                    if (enabledCount === 0) {
                        new Notice(t('importConfigModalPleaseSelectAtLeastOne'));
                        return;
                    }

                    // Extract entities from enabled chapters
                    new Notice(t('importConfigModalAnalyzingTextForCharactersAnd'));
                    const enabledContent = this.configuration!.chapters
                        .filter(c => c.enabled)
                        .map(c => c.content)
                        .join('\n\n');

                    const { characters, locations } = this.entityExtractor.extractEntities(enabledContent);
                    this.extractedCharacters = characters;
                    this.extractedLocations = locations;

                    // Initialize entity mappings if not already set
                    if (this.configuration!.entityMappings.length === 0) {
                        this.configuration!.entityMappings = [
                            ...characters.map(c => ({
                                extractedName: c.name,
                                type: 'character' as const,
                                action: 'ignore' as const,
                                occurrences: c.occurrences,
                                confidence: c.confidence
                            })),
                            ...locations.map(l => ({
                                extractedName: l.name,
                                type: 'location' as const,
                                action: 'ignore' as const,
                                occurrences: l.occurrences,
                                confidence: l.confidence
                            }))
                        ];
                    }

                    this.currentStep = 'entities';
                    this.renderStep();
                })
            );
    }

    /**
     * Step 3: Entity mapping
     */
    private async renderEntitiesStep(): Promise<void> {
        if (!this.configuration) return;

        this.titleEl.setText(t('importConfigModalImportStoryEntityMapping'));

        const totalEntities = this.extractedCharacters.length + this.extractedLocations.length;

        if (totalEntities === 0) {
            // No entities found, skip to configure
            const noEntitiesDiv = this.contentEl.createDiv('storyteller-no-entities');
            noEntitiesDiv.setCssStyles({ padding: '20px' });
            noEntitiesDiv.setCssStyles({ textAlign: 'center' });
            noEntitiesDiv.createEl('p', { text: t('importConfigModalNoCharacterOrLocationNames') });
            noEntitiesDiv.createEl('p', { 
                text: t('importConfigModalYouCanContinueWithoutEntity'),
                cls: 'setting-item-description'
            });
        } else {
            // Description
            const desc = this.contentEl.createEl('p', {
                text: t('importConfigModalFound0PotentialCharactersAnd', this.extractedCharacters.length, this.extractedLocations.length)
            });
            desc.setCssStyles({ marginBottom: '16px' });

            // Load existing entities for linking options
            const existingCharacters = await this.plugin.listCharacters();
            const existingLocations = await this.plugin.listLocations();

            // Characters section
            if (this.extractedCharacters.length > 0) {
                this.renderEntitySection(
                    t('importCharactersHeading'),
                    'character',
                    this.extractedCharacters,
                    existingCharacters.map(c => ({ id: c.id || '', name: c.name }))
                );
            }

            // Locations section
            if (this.extractedLocations.length > 0) {
                this.renderEntitySection(
                    t('importLocationsHeading'),
                    'location',
                    this.extractedLocations,
                    existingLocations.map(l => ({ id: l.id || '', name: l.name }))
                );
            }
        }

        // Buttons
        const buttonContainer = this.contentEl.createDiv('storyteller-modal-buttons');
        new Setting(buttonContainer)
            .addButton(btn => btn
                .setButtonText(t('importConfigModalBack'))
                .onClick(() => {
                    this.currentStep = 'review';
                    this.renderStep();
                })
            )
            .addButton(btn => btn
                .setButtonText(t('importConfigModalSkipEntityLinking'))
                .onClick(() => {
                    // Set all to ignore
                    for (const mapping of this.configuration!.entityMappings) {
                        mapping.action = 'ignore';
                    }
                    this.configuration!.entityExtractionEnabled = false;
                    this.currentStep = 'configure';
                    this.renderStep();
                })
            )
            .addButton(btn => btn
                .setButtonText(t('campaignNext'))
                .setCta()
                .onClick(() => {
                    // Enable entity extraction if any entities are set to create or link
                    const hasEntityActions = this.configuration!.entityMappings.some(
                        m => m.action === 'create' || m.action === 'link'
                    );
                    this.configuration!.entityExtractionEnabled = hasEntityActions;
                    this.currentStep = 'configure';
                    this.renderStep();
                })
            );
    }

    /**
     * Render a section of entities (characters or locations)
     */
    private renderEntitySection(
        title: string,
        type: 'character' | 'location',
        extracted: ExtractedEntity[],
        existingEntities: Array<{ id: string; name: string }>
    ): void {
        const section = this.contentEl.createDiv('storyteller-entity-section');
        section.setCssStyles({ marginBottom: '20px' });

        const header = section.createEl('h3', { text: title });
        header.setCssStyles({ marginBottom: '10px' });

        const entityList = section.createDiv('storyteller-entity-list');
        entityList.setCssStyles({ maxHeight: '200px' });
        entityList.setCssStyles({ overflowY: 'auto' });
        entityList.setCssStyles({ border: '1px solid var(--background-modifier-border)' });
        entityList.setCssStyles({ borderRadius: '4px' });
        entityList.setCssStyles({ padding: '8px' });

        for (const entity of extracted) {
            // Find the mapping for this entity
            const mapping = this.configuration!.entityMappings.find(
                m => m.extractedName === entity.name && m.type === type
            );
            if (!mapping) continue;

            const entityItem = entityList.createDiv('storyteller-entity-item');
            entityItem.setCssStyles({ padding: '8px' });
            entityItem.setCssStyles({ marginBottom: '8px' });
            entityItem.setCssStyles({ border: '1px solid var(--background-modifier-border)' });
            entityItem.setCssStyles({ borderRadius: '4px' });
            entityItem.setCssStyles({ backgroundColor: 'var(--background-secondary)' });

            // Entity name and info
            const nameRow = entityItem.createDiv();
            nameRow.setCssStyles({ display: 'flex' });
            nameRow.setCssStyles({ justifyContent: 'space-between' });
            nameRow.setCssStyles({ alignItems: 'center' });
            nameRow.setCssStyles({ marginBottom: '8px' });

            nameRow.createEl('strong', { text: entity.name });
            
            const infoSpan = nameRow.createSpan();
            infoSpan.setCssStyles({ fontSize: '0.85em' });
            infoSpan.setCssStyles({ color: 'var(--text-muted)' });
            const confidenceLabel = entity.confidence === 'high' ? t('confidenceHigh') : 
                                   entity.confidence === 'medium' ? t('confidenceMed') : t('confidenceLow');
            infoSpan.setText(t('importConfigModal0X1Confidence', entity.occurrences, confidenceLabel));

            // Action selection row
            const actionRow = entityItem.createDiv();
            actionRow.setCssStyles({ display: 'flex' });
            actionRow.setCssStyles({ gap: '8px' });
            actionRow.setCssStyles({ alignItems: 'center' });
            actionRow.setCssStyles({ flexWrap: 'wrap' });

            // Action dropdown
            const actionLabel = actionRow.createSpan({ text: t('importConfigModalAction') });
            actionLabel.setCssStyles({ fontSize: '0.9em' });

            const actionSelect = actionRow.createEl('select');
            actionSelect.setCssStyles({ padding: '2px 6px' });
            actionSelect.setCssStyles({ fontSize: '0.9em' });

            actionSelect.createEl('option', { value: 'ignore', text: t('importConfigModalIgnore') });
            actionSelect.createEl('option', { value: 'create', text: t('createNew') });
            
            if (existingEntities.length > 0) {
                actionSelect.createEl('option', { value: 'link', text: t('importConfigModalLinkToExisting') });
            }

            actionSelect.value = mapping.action;

            // Existing entity dropdown (shown only when action is 'link')
            const linkContainer = actionRow.createDiv();
            linkContainer.setCssStyles({ display: mapping.action === 'link' ? 'flex' : 'none' });
            linkContainer.setCssStyles({ gap: '4px' });
            linkContainer.setCssStyles({ alignItems: 'center' });

            const linkLabel = linkContainer.createSpan({ text: t('importConfigModalTo') });
            linkLabel.setCssStyles({ fontSize: '0.9em' });

            const linkSelect = linkContainer.createEl('select');
            linkSelect.setCssStyles({ padding: '2px 6px' });
            linkSelect.setCssStyles({ fontSize: '0.9em' });
            linkSelect.setCssStyles({ maxWidth: '150px' });

            for (const existing of existingEntities) {
                linkSelect.createEl('option', { 
                    value: existing.id, 
                    text: existing.name 
                });
            }

            if (mapping.linkedEntityId) {
                linkSelect.value = mapping.linkedEntityId;
            } else if (existingEntities.length > 0) {
                mapping.linkedEntityId = existingEntities[0].id;
            }

            // Event handlers
            actionSelect.addEventListener('change', () => {
                mapping.action = actionSelect.value as EntityMappingAction;
                linkContainer.setCssStyles({ display: mapping.action === 'link' ? 'flex' : 'none' });
                if (mapping.action === 'link' && existingEntities.length > 0 && !mapping.linkedEntityId) {
                    mapping.linkedEntityId = existingEntities[0].id;
                }
            });

            linkSelect.addEventListener('change', () => {
                mapping.linkedEntityId = linkSelect.value;
            });

            // Context preview (collapsed by default)
            if (entity.contexts.length > 0) {
                const contextToggle = entityItem.createEl('button', { text: t('importConfigModalShowContext') });
                contextToggle.setCssStyles({ fontSize: '0.8em' });
                contextToggle.setCssStyles({ padding: '2px 6px' });
                contextToggle.setCssStyles({ marginTop: '8px' });

                const contextDiv = entityItem.createDiv();
                contextDiv.setCssStyles({ display: 'none' });
                contextDiv.setCssStyles({ marginTop: '8px' });
                contextDiv.setCssStyles({ padding: '8px' });
                contextDiv.setCssStyles({ backgroundColor: 'var(--background-primary)' });
                contextDiv.setCssStyles({ borderRadius: '4px' });
                contextDiv.setCssStyles({ fontSize: '0.85em' });
                contextDiv.setCssStyles({ fontStyle: 'italic' });
                contextDiv.setCssStyles({ color: 'var(--text-muted)' });

                for (const ctx of entity.contexts.slice(0, 2)) {
                    contextDiv.createEl('p', { text: ctx });
                }

                contextToggle.addEventListener('click', () => {
                    const isHidden = contextDiv.style.display === 'none';
                    contextDiv.setCssStyles({ display: isHidden ? 'block' : 'none' });
                    contextToggle.setText(isHidden ? t('importConfigModalHideContext') : t('importConfigModalShowContext'));
                });
            }
        }
    }

    /**
     * Step 4: Configure import options
     */
    private renderConfigureStep(): void {
        if (!this.configuration) return;

        this.titleEl.setText(t('importConfigModalImportStoryConfigureOptions'));

        // Container for story target options
        const storyTargetContainer = this.contentEl.createDiv('storyteller-story-target-container');

        // Toggle: Create new story vs Add to existing
        const existingStories = this.plugin.settings.stories || [];
        const hasExistingStories = existingStories.length > 0;

        const updateStoryTargetUI = () => {
            // Clear the container
            storyTargetContainer.empty();

            // Create new story / Add to existing toggle
            new Setting(storyTargetContainer)
                .setName(t('importConfigModalImportTarget'))
                .setDesc(t('importConfigModalChooseWhereToImportThe'))
                .addDropdown(dropdown => {
                    dropdown
                        .addOption('new', t('createNewStory'))
                        .setValue(this.configuration!.createNewStory ? 'new' : 'existing');
                    
                    if (hasExistingStories) {
                        dropdown.addOption('existing', t('importConfigModalAddToExistingStory'));
                    }

                    dropdown.onChange(value => {
                        this.configuration!.createNewStory = (value === 'new');
                        if (value === 'new') {
                            this.configuration!.targetStoryId = undefined;
                        } else {
                            // Default to first story if switching to existing
                            if (!this.configuration!.targetStoryId && existingStories.length > 0) {
                                this.configuration!.targetStoryId = existingStories[0].id;
                            }
                        }
                        updateStoryTargetUI();
                    });
                });

            if (this.configuration!.createNewStory) {
                // Story name input for new story
                new Setting(storyTargetContainer)
                    .setName(t('importConfigModalStoryName'))
                    .setDesc(t('importConfigModalNameForTheNewStory'))
                    .addText(text => text
                        .setValue(this.configuration!.targetStoryName || '')
                        .onChange(value => {
                            this.configuration!.targetStoryName = value;
                        })
                    );
            } else {
                // Existing story dropdown
                new Setting(storyTargetContainer)
                    .setName(t('importConfigModalSelectStory'))
                    .setDesc(t('importConfigModalChooseAnExistingStoryTo'))
                    .addDropdown(dropdown => {
                        for (const story of existingStories) {
                            dropdown.addOption(story.id, story.name);
                        }
                        dropdown.setValue(this.configuration!.targetStoryId || existingStories[0]?.id || '');
                        dropdown.onChange(value => {
                            this.configuration!.targetStoryId = value;
                        });
                    });
            }
        };

        updateStoryTargetUI();

        // Draft version (for naming)
        new Setting(this.contentEl)
            .setName(t('importConfigModalDraftVersion'))
            .setDesc(t('importConfigModalOptionalVersionLabelEG'))
            .addText(text => text
                .setPlaceholder(t('importConfigModalEGRoughDraft'))
                .setValue(this.configuration!.draftVersion || '')
                .onChange(value => {
                    this.configuration!.draftVersion = value;
                    // Update story name if draft version is set and creating new story
                    if (value.trim() && this.configuration!.createNewStory) {
                        const baseName = this.fileName.replace(/\.(txt|md|docx|json|csv)$/i, '');
                        this.configuration!.targetStoryName = `${baseName} - ${value}`;
                    }
                })
            );

        // Draft strategy selector
        new Setting(this.contentEl)
            .setName(t('importConfigModalDraftStrategy'))
            .setDesc(t('importConfigModalHowToOrganizeMultipleDrafts'))
            .addDropdown(dropdown => dropdown
                .addOption('separate-stories', t('importConfigModalSeparateStoriesCreateNewStory'))
                .addOption('version-tags', t('importConfigModalVersionTagsTagChaptersWith'))
                .addOption('scene-status', t('importConfigModalSceneStatusUseStatusField'))
                .addOption('custom-metadata', t('importConfigModalCustomMetadataAddDraftversionField'))
                .setValue(this.configuration!.draftStrategy)
                .onChange(value => {
                    this.configuration!.draftStrategy = value as DraftStrategy;
                })
            );

        // Content placement choice
        new Setting(this.contentEl)
            .setName(t('importConfigModalContentPlacement'))
            .setDesc(t('importConfigModalWhereToStoreTheImported'))
            .addDropdown(dropdown => dropdown
                .addOption('chapter-summary', t('importConfigModalChapterSummaryContentInChapter'))
                .addOption('scene-files', t('importConfigModalSceneFilesCreateSceneFor'))
                .setValue(this.configuration!.contentPlacement || 'chapter-summary')
                .onChange(value => {
                    this.configuration!.contentPlacement = value as ContentPlacement;
                })
            );

        // Conflict resolution
        new Setting(this.contentEl)
            .setName(t('importConfigModalConflictResolution'))
            .setDesc(t('importConfigModalHowToHandleChaptersWith'))
            .addDropdown(dropdown => dropdown
                .addOption('rename', t('importConfigModalRenameAddNumberSuffix'))
                .addOption('skip', t('importConfigModalSkipConflictingChapters'))
                .addOption('overwrite', t('importConfigModalOverwriteExistingChapters'))
                .setValue(this.configuration!.conflictResolution)
                .onChange(value => {
                    this.configuration!.conflictResolution = value as ConflictResolution;
                })
            );

        // Chapter tags
        new Setting(this.contentEl)
            .setName(t('tags'))
            .setDesc(t('importConfigModalTagsToApplyToAll'))
            .addText(text => text
                .setPlaceholder(t('importConfigModalEGImportedDraft'))
                .onChange(value => {
                    const tags = value.split(',').map(t => t.trim()).filter(Boolean);
                    // Apply to all chapters
                    for (const chapter of this.configuration!.chapters) {
                        chapter.tags = tags;
                    }
                })
            );

        // Buttons
        const buttonContainer = this.contentEl.createDiv('storyteller-modal-buttons');
        new Setting(buttonContainer)
            .addButton(btn => btn
                .setButtonText(t('importConfigModalBack'))
                .onClick(() => {
                    this.currentStep = 'entities';
                    this.renderStep();
                })
            )
            .addButton(btn => btn
                .setButtonText(t('campaignNext'))
                .setCta()
                .onClick(() => {
                    this.currentStep = 'confirm';
                    this.renderStep();
                })
            );
    }

    /**
     * Step 5: Confirm and execute
     */
    private renderConfirmStep(): void {
        if (!this.configuration) return;

        this.titleEl.setText(t('importConfigModalImportStoryConfirm'));

        // Summary
        const summary = this.contentEl.createDiv('storyteller-import-summary');
        summary.createEl('h3', { text: t('importConfigModalImportSummary') });

        const summaryList = summary.createEl('ul');
        
        // Show story target info
        if (this.configuration.createNewStory) {
            summaryList.createEl('li', { text: t('importConfigModalStory0New', this.configuration.targetStoryName ?? '') });
        } else {
            const existingStory = this.plugin.settings.stories?.find(s => s.id === this.configuration!.targetStoryId);
            summaryList.createEl('li', { text: t('importConfigStoryExisting', existingStory?.name || t('unknownLabel')) });
        }
        
        if (this.configuration.draftVersion) {
            summaryList.createEl('li', { text: t('activeDraftLabel', this.configuration.draftVersion) });
        }
        
        // Show enabled chapters count
        const enabledChapters = this.configuration.chapters.filter(c => c.enabled);
        summaryList.createEl('li', { text: t('importConfigModalChapters0Of1', enabledChapters.length, this.configuration.chapters.length) });
        
        // Calculate words for enabled chapters only
        const enabledWords = enabledChapters.reduce((sum, ch) => sum + ch.content.split(/\s+/).length, 0);
        summaryList.createEl('li', { text: t('importConfigModalTotalWords0', enabledWords.toLocaleString()) });
        
        // Content placement info
        const placementText = this.configuration.contentPlacement === 'scene-files'
            ? t('importConfigModalSceneFilesWillCreateScenes')
            : t('importConfigModalChapterSummaries');
        summaryList.createEl('li', { text: t('importConfigModalContent0', placementText) });
        summaryList.createEl('li', { text: t('importConfigModalConflictResolution0', this.configuration.conflictResolution) });

        // Validation
        const validation = this.importManager.validateImport(this.configuration);

        if (!validation.isValid) {
            const errorsDiv = this.contentEl.createDiv('storyteller-import-errors');
            errorsDiv.setCssStyles({ color: 'var(--text-error)' });
            errorsDiv.createEl('h3', { text: t('importConfigModalErrors') });
            const errorsList = errorsDiv.createEl('ul');
            for (const error of validation.errors) {
                errorsList.createEl('li', { text: error });
            }
        }

        if (validation.warnings.length > 0) {
            const warningsDiv = this.contentEl.createDiv('storyteller-import-warnings');
            warningsDiv.createEl('h3', { text: t('importConfigModalWarnings2') });
            const warningsList = warningsDiv.createEl('ul');
            for (const warning of validation.warnings) {
                warningsList.createEl('li', { text: warning });
            }
        }

        // Progress container (hidden initially)
        const progressContainer = this.contentEl.createDiv('storyteller-import-progress');
        progressContainer.setCssStyles({ display: 'none' });
        progressContainer.setCssStyles({ marginTop: '16px' });
        progressContainer.setCssStyles({ marginBottom: '16px' });

        const progressLabel = progressContainer.createDiv('storyteller-progress-label');
        progressLabel.setCssStyles({ marginBottom: '8px' });
        progressLabel.setCssStyles({ fontSize: '0.9em' });

        const progressBarOuter = progressContainer.createDiv('storyteller-progress-bar-outer');
        progressBarOuter.setCssStyles({ height: '8px' });
        progressBarOuter.setCssStyles({ backgroundColor: 'var(--background-modifier-border)' });
        progressBarOuter.setCssStyles({ borderRadius: '4px' });
        progressBarOuter.setCssStyles({ overflow: 'hidden' });

        const progressBarInner = progressBarOuter.createDiv('storyteller-progress-bar-inner');
        progressBarInner.setCssStyles({ height: '100%' });
        progressBarInner.setCssStyles({ width: '0%' });
        progressBarInner.setCssStyles({ backgroundColor: 'var(--interactive-accent)' });
        progressBarInner.setCssStyles({ transition: 'width 0.2s ease' });

        const progressDetail = progressContainer.createDiv('storyteller-progress-detail');
        progressDetail.setCssStyles({ marginTop: '4px' });
        progressDetail.setCssStyles({ fontSize: '0.85em' });
        progressDetail.setCssStyles({ color: 'var(--text-muted)' });

        // Buttons
        const buttonContainer = this.contentEl.createDiv('storyteller-modal-buttons');
        let backButton: ButtonComponent;
        
        new Setting(buttonContainer)
            .addButton(btn => {
                backButton = btn
                    .setButtonText(t('importConfigModalBack'))
                    .onClick(() => {
                        this.currentStep = 'configure';
                        this.renderStep();
                    });
                return btn;
            })
            .addButton(btn => {
                const button = btn
                    .setButtonText(t('importBtn'))
                    .setCta()
                    .onClick(async () => {
                        button.setDisabled(true);
                        backButton.setDisabled(true);
                        button.setButtonText(t('importConfigModalImporting'));
                        progressContainer.setCssStyles({ display: 'block' });

                        const result = await this.importManager.executeImport(
                            this.configuration!,
                            (progress) => {
                                progressLabel.setText(progress.currentStep);
                                progressBarInner.setCssStyles({ width: `${progress.percentage}%` });
                                if (progress.currentItem) {
                                    progressDetail.setText(`${progress.currentItem} (${progress.processed}/${progress.total})`);
                                } else {
                                    progressDetail.setText(`${progress.processed}/${progress.total}`);
                                }
                            }
                        );

                        if (result.success) {
                            const scenesMsg = result.stats.totalScenes > 0 
                                ? t('importConfigAndScenes', result.stats.totalScenes) 
                                : '';
                            new Notice(t('importConfigModalSuccessfullyImported0Chapters1', result.stats.totalChapters, scenesMsg));
                            this.close();
                        } else {
                            new Notice(t('settingsImportFailed', result.error ?? ''));
                            progressContainer.setCssStyles({ display: 'none' });
                            button.setDisabled(false);
                            backButton.setDisabled(false);
                            button.setButtonText(t('importBtn'));
                        }
                    });

                if (!validation.isValid) {
                    button.setDisabled(true);
                }

                return button;
            });
    }
}
