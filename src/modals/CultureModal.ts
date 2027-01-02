import { App, Setting, Notice, parseYaml, setIcon } from 'obsidian';
import type { Culture } from '../types';
import type StorytellerSuitePlugin from '../main';
import { ResponsiveModal } from './ResponsiveModal';
import { addImageSelectionButtons } from '../utils/ImageSelectionHelper';
import { TemplatePickerModal } from './TemplatePickerModal';
import type { Template, TemplateEntity, TemplateVariableValue } from '../templates/TemplateTypes';
import { t } from '../i18n/strings';
import { parseSectionsFromMarkdown } from '../yaml/EntitySections';
import { EntityCustomFieldsEditor, customFieldEditorOptions } from './entity/EntityCustomFieldsEditor';
import { isModalFieldVisible } from './entity/ModalFieldVisibility';
import { createCollapsibleModalSection } from './entity/CollapsibleModalSection';
import { sanitizeCustomFieldDefinitions } from './entity/CustomFieldDefinitions';

export type CultureModalSubmitCallback = (culture: Culture) => Promise<void>;
export type CultureModalDeleteCallback = (culture: Culture) => Promise<void>;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Modal for creating and editing cultures/societies
 */
export class CultureModal extends ResponsiveModal {
    culture: Culture;
    plugin: StorytellerSuitePlugin;
    onSubmit: CultureModalSubmitCallback;
    onDelete?: CultureModalDeleteCallback;
    isNew: boolean;
    private readonly customFieldsEditor: EntityCustomFieldsEditor;

    constructor(
        app: App,
        plugin: StorytellerSuitePlugin,
        culture: Culture | null,
        onSubmit: CultureModalSubmitCallback,
        onDelete?: CultureModalDeleteCallback
    ) {
        super(app);
        this.plugin = plugin;
        this.isNew = culture === null;

        this.culture = culture || {
            name: '',
            languages: [],
            techLevel: 'medieval',
            governmentType: 'monarchy',
            status: 'thriving',
            linkedLocations: [],
            linkedCharacters: [],
            linkedEvents: [],
            relatedCultures: [],
            customFields: {},
            groups: [],
            connections: []
        };

        if (!this.culture.customFields) this.culture.customFields = {};
        if (!this.culture.languages) this.culture.languages = [];
        // Normalize: bad sync data may have stored scalar strings instead of arrays —
        // reset any non-array value so the chip renderer doesn't iterate over characters
        if (!Array.isArray(this.culture.linkedLocations)) this.culture.linkedLocations = [];
        if (!Array.isArray(this.culture.linkedCharacters)) this.culture.linkedCharacters = [];
        if (!Array.isArray(this.culture.linkedEvents)) this.culture.linkedEvents = [];
        if (!Array.isArray(this.culture.linkedEconomies)) this.culture.linkedEconomies = [];
        if (!Array.isArray(this.culture.relatedCultures)) this.culture.relatedCultures = [];
        if (!Array.isArray(this.culture.linkedMagicSystems)) this.culture.linkedMagicSystems = [];
        if (!Array.isArray(this.culture.linkedItems)) this.culture.linkedItems = [];
        if (!this.culture.groups) this.culture.groups = [];
        if (!this.culture.connections) this.culture.connections = [];
        this.customFieldsEditor = new EntityCustomFieldsEditor(this.app, 'culture', this.culture.customFields,
            customFieldEditorOptions(this.plugin, 'culture', () => this.culture));

        this.onSubmit = onSubmit;
        this.onDelete = onDelete;
        this.modalEl.addClass('storyteller-culture-modal');
    }

    /**
     * Whether a field is turned on for this vault. A hidden field is simply not
     * rendered; its stored value rides along untouched on the object that gets
     * submitted, so turning one off never discards data.
     */
    private shows(fieldKey: string): boolean {
        return isModalFieldVisible(this.plugin.settings.hiddenModalFields, 'culture', fieldKey);
    }

    onOpen(): void { void (async () => {
        // Auto-apply default template for new cultures
        if (this.isNew && !this.culture.name) {
            const defaultTemplateId = this.plugin.settings.defaultTemplates?.['culture'];
            if (defaultTemplateId) {
                const defaultTemplate = this.plugin.templateManager?.getTemplate(defaultTemplateId);
                if (defaultTemplate) {
                    // If template has variables or multiple entities, use TemplateApplicationModal
                    if ((defaultTemplate.variables && defaultTemplate.variables.length > 0) ||
                        this.hasMultipleEntities(defaultTemplate)) {
                        await new Promise<void>((resolve) => {
                            void import('./TemplateApplicationModal').then(({ TemplateApplicationModal }) => {
                                new TemplateApplicationModal(
                                    this.app,
                                    this.plugin,
                                    defaultTemplate,
                                    (variableValues, entityFileNames) => { void (async () => {
                                        try {
                                            await this.applyTemplateToCultureWithVariables(defaultTemplate, variableValues);
                                            new Notice(t('sceneDefaultTemplateApplied'));
                                            this.refresh();
                                        } catch {
                                            
                                            new Notice(t('sceneDefaultTemplateError'));
                                        }
                                        resolve();
                                    })(); }
                                ).open();
                            });
                        });
                    } else {
                        // No variables, apply directly
                        try {
                            await this.applyTemplateToCulture(defaultTemplate);
                            new Notice(t('sceneDefaultTemplateApplied'));
                        } catch {
                            
                            new Notice(t('sceneDefaultTemplateError'));
                        }
                    }
                }
            }
        }

        super.onOpen();

        const { contentEl, footerEl } = this.createStructuredModalLayout();

        contentEl.createEl('h2', {
            text: this.isNew ? t('createNewCulture') : `${t('editCulture')}: ${this.culture.name}`
        });

        // --- Template Selector (for new cultures) ---
        if (this.isNew) {
            new Setting(contentEl)
                .setName(t('startFromTemplate'))
                .setDesc(t('startFromTemplateDesc'))
                .addButton(button => button
                    .setButtonText(t('chooseTemplate'))
                    .setTooltip(t('selectTemplate'))
                    .onClick(() => {
                        new TemplatePickerModal(
                            this.app,
                            this.plugin,
                            (template: Template) => { void (async () => {
                                // Check if template has variables or multiple entities
                                if ((template.variables && template.variables.length > 0) ||
                                    this.hasMultipleEntities(template)) {
                                    // Use TemplateApplicationModal for variable collection
                                    await new Promise<void>((resolve) => {
                                        void import('./TemplateApplicationModal').then(({ TemplateApplicationModal }) => {
                                            new TemplateApplicationModal(
                                                this.app,
                                                this.plugin,
                                                template,
                                                (variableValues, entityFileNames) => { void (async () => {
                                                    try {
                                                        await this.applyTemplateToCultureWithVariables(template, variableValues);
                                                        new Notice(t('templateApplied', template.name));
                                                        this.refresh();
                                                    } catch {
                                                        
                                                        new Notice(t('sceneTemplateError'));
                                                    }
                                                    resolve();
                                                })(); }
                                            ).open();
                                        });
                                    });
                                } else {
                                    // No variables, apply directly
                                    try {
                                        await this.applyTemplateToCulture(template);
                                        this.refresh();
                                        new Notice(t('templateApplied', template.name));
                                    } catch {
                                        
                                        new Notice(t('templateApplyFailed', template.name));
                                    }
                                }
                            })(); },
                            'culture'
                        ).open();
                    })
                );
        }

        // Name (Required)
        new Setting(contentEl)
            .setName(t('name'))
            .setDesc(t('cultureNameDesc'))
            .addText(text => {
                text.setValue(this.culture.name)
                    .onChange(value => this.culture.name = value);
                text.inputEl.addClass('storyteller-modal-input-large');
            });

        // Profile Image
        if (this.shows('profileImage')) {
            const profileImageSetting = new Setting(contentEl)
                .setName(t('profileImage'))
                .setDesc('');
            const imagePathDesc = profileImageSetting.descEl.createEl('small', {
                text: t('currentValue', this.culture.profileImagePath || t('none'))
            });
            addImageSelectionButtons(
                profileImageSetting,
                this.app,
                this.plugin,
                {
                    currentPath: this.culture.profileImagePath,
                    onSelect: (path) => {
                        this.culture.profileImagePath = path;
                        imagePathDesc.setText(t('currentValue', this.culture.profileImagePath || t('none')));
                    },
                    descriptionEl: imagePathDesc
                }
            );
        }

        // Status
        if (this.shows('status')) {
            new Setting(contentEl)
                .setName(t('status'))
                .setDesc(t('cultureStatusDesc'))
                .addDropdown(dropdown => dropdown
                    .addOptions({
                        'thriving': t('thriving'),
                        'stable': t('stable'),
                        'declining': t('declining'),
                        'extinct': t('extinct'),
                        'emerging': t('emerging'),
                        'custom': t('custom')
                    })
                    .setValue(this.culture.status || 'thriving')
                    .onChange(value => this.culture.status = value)
                );
        }

        // Description (Markdown Section)
        if (this.shows('description')) {
            new Setting(contentEl)
                .setName(t('description'))
                .setDesc(t('cultureDescriptionDesc'))
                .setClass('storyteller-modal-setting-vertical')
                .addTextArea(text => {
                    text.setValue(this.culture.description || '')
                        .onChange(value => this.culture.description = value);
                    text.inputEl.rows = 4;
                    text.inputEl.setCssStyles({ width: '100%' });
                });
        }

        this.customFieldsEditor.setFields(this.culture.customFields);
        const definedFieldCount = sanitizeCustomFieldDefinitions('culture', this.plugin.getCustomFieldDefinitions('culture')).length;
        const yourFields = definedFieldCount > 0
            ? createCollapsibleModalSection(contentEl, {
                title: t('bookModalYourFields'),
                description: t('cultureModalFieldsYouDefinedForCultures'),
                icon: 'list-checks',
                open: true,
            })
            : null;
        if (yourFields) {
            this.customFieldsEditor.renderDefinedFields(yourFields, { heading: false });
        }

        const society = (this.shows('governmentType') || this.shows('socialStructure') || this.shows('values') || this.shows('population') || this.shows('techLevel'))
            ? createCollapsibleModalSection(contentEl, {
                title: t('cultureModalSociety'),
                description: t('cultureModalGovernmentSocialStructureValuesPopulatio'),
                icon: 'landmark',
                open: Boolean((this.culture.governmentType && this.culture.governmentType !== 'monarchy') || this.culture.socialStructure || this.culture.values || this.culture.population || (this.culture.techLevel && this.culture.techLevel !== 'medieval')),
            })
            : null;
        if (society) {
            // Government Type
            if (this.shows('governmentType')) {
                new Setting(society)
                    .setName(t('governmentType'))
                    .setDesc(t('governmentTypeDesc'))
                    .addDropdown(dropdown => dropdown
                        .addOptions({
                            'monarchy': t('monarchy'),
                            'democracy': t('democracy'),
                            'republic': t('republic'),
                            'theocracy': t('theocracy'),
                            'tribal': t('tribal'),
                            'empire': t('empire'),
                            'feudal': t('feudal'),
                            'oligarchy': t('oligarchy'),
                            'anarchy': t('anarchy'),
                            'custom': t('custom')
                        })
                        .setValue(this.culture.governmentType || 'monarchy')
                        .onChange(value => this.culture.governmentType = value)
                    );
            }

            // Social Structure (Markdown Section)
            if (this.shows('socialStructure')) {
                new Setting(society)
                    .setName(t('socialStructure'))
                    .setDesc(t('socialStructureDesc'))
                    .setClass('storyteller-modal-setting-vertical')
                    .addTextArea(text => {
                        text.setValue(this.culture.socialStructure || '')
                            .onChange(value => this.culture.socialStructure = value);
                        text.inputEl.rows = 4;
                        text.inputEl.setCssStyles({ width: '100%' });
                    });
            }

            // Values & Beliefs (Markdown Section)
            if (this.shows('values')) {
                new Setting(society)
                    .setName(t('valuesBeliefs'))
                    .setDesc(t('valuesBeliefsDesc'))
                    .setClass('storyteller-modal-setting-vertical')
                    .addTextArea(text => {
                        text.setValue(this.culture.values || '')
                            .onChange(value => this.culture.values = value);
                        text.inputEl.rows = 4;
                        text.inputEl.setCssStyles({ width: '100%' });
                    });
            }

            // Population
            if (this.shows('population')) {
                new Setting(society)
                    .setName(t('population'))
                    .setDesc(t('populationDesc'))
                    .addText(text => text
                        .setValue(this.culture.population || '')
                        .onChange(value => this.culture.population = value)
                    );
            }

            // Technology Level
            if (this.shows('techLevel')) {
                new Setting(society)
                    .setName(t('techLevel'))
                    .setDesc(t('techLevelDesc'))
                    .addDropdown(dropdown => dropdown
                        .addOptions({
                            'stone-age': t('stoneAge'),
                            'bronze-age': t('bronzeAge'),
                            'iron-age': t('ironAge'),
                            'medieval': t('medieval'),
                            'renaissance': t('renaissance'),
                            'industrial': t('industrial'),
                            'modern': t('modern'),
                            'futuristic': t('futuristic'),
                            'custom': t('custom')
                        })
                        .setValue(this.culture.techLevel || 'medieval')
                        .onChange(value => this.culture.techLevel = value)
                    );
            }
        }

        const belief = (this.shows('languages') || this.shows('religion') || this.shows('namingConventions') || this.shows('customs'))
            ? createCollapsibleModalSection(contentEl, {
                title: t('cultureModalBeliefAndLanguage'),
                description: t('cultureModalLanguagesReligionNamingAndCustoms'),
                icon: 'book-open',
                open: Boolean(this.culture.languages?.length || this.culture.religion || this.culture.namingConventions || this.culture.customs),
            })
            : null;
        if (belief) {
            // Languages (comma-separated)
            if (this.shows('languages')) {
                new Setting(belief)
                    .setName(t('languages'))
                    .setDesc(t('languagesDesc'))
                    .addText(text => text
                        .setValue(this.culture.languages?.join(', ') || '')
                        .onChange(value => {
                            this.culture.languages = value
                                .split(',')
                                .map(s => s.trim())
                                .filter(s => s);
                        })
                    );
            }

            // Religion (Markdown Section)
            if (this.shows('religion')) {
                new Setting(belief)
                    .setName(t('religion'))
                    .setDesc(t('religionDesc'))
                    .setClass('storyteller-modal-setting-vertical')
                    .addTextArea(text => {
                        text.setValue(this.culture.religion || '')
                            .onChange(value => this.culture.religion = value);
                        text.inputEl.rows = 4;
                        text.inputEl.setCssStyles({ width: '100%' });
                    });
            }

            // Naming Conventions (Markdown Section)
            if (this.shows('namingConventions')) {
                new Setting(belief)
                    .setName(t('namingConventions'))
                    .setDesc(t('namingConventionsDesc'))
                    .setClass('storyteller-modal-setting-vertical')
                    .addTextArea(text => {
                        text.setValue(this.culture.namingConventions || '')
                            .onChange(value => this.culture.namingConventions = value);
                        text.inputEl.rows = 3;
                        text.inputEl.setCssStyles({ width: '100%' });
                    });
            }

            // Customs (Markdown Section)
            if (this.shows('customs')) {
                new Setting(belief)
                    .setName(t('customsTraditions'))
                    .setDesc(t('customsTraditionsDesc'))
                    .setClass('storyteller-modal-setting-vertical')
                    .addTextArea(text => {
                        text.setValue(this.culture.customs || '')
                            .onChange(value => this.culture.customs = value);
                        text.inputEl.rows = 4;
                        text.inputEl.setCssStyles({ width: '100%' });
                    });
            }
        }

        const history = this.shows('history')
            ? createCollapsibleModalSection(contentEl, {
                title: t('history'),
                description: t('cultureModalHowThisCultureCameTo'),
                icon: 'scroll-text',
                open: Boolean(this.culture.history),
            })
            : null;
        if (history) {
            // History (Markdown Section)
            if (this.shows('history')) {
                new Setting(history)
                    .setName(t('history'))
                    .setDesc(t('cultureHistoryDesc'))
                    .setClass('storyteller-modal-setting-vertical')
                    .addTextArea(text => {
                        text.setValue(this.culture.history || '')
                            .onChange(value => this.culture.history = value);
                        text.inputEl.rows = 4;
                        text.inputEl.setCssStyles({ width: '100%' });
                    });
            }
        }

        const connections = (this.shows('linkedCharacters') || this.shows('linkedLocations') || this.shows('linkedEconomies'))
            ? createCollapsibleModalSection(contentEl, {
                title: t('connections'),
                description: t('cultureModalLinkedCharactersLocationsAndEconomies'),
                icon: 'link',
                open: Boolean(this.culture.linkedCharacters?.length || this.culture.linkedLocations?.length || this.culture.linkedEconomies?.length),
            })
            : null;
        if (connections) {
            if (this.shows('linkedCharacters')) {
                // --- Linked Characters ---
                connections.createEl('h3', { text: t('characters') });
                const charChips = connections.createDiv('storyteller-linked-chips');
                const renderCharChips = () => {
                    charChips.empty();
                    for (const name of (this.culture.linkedCharacters ?? [])) {
                        const chip = charChips.createSpan({ cls: 'storyteller-linked-chip' });
                        chip.createSpan({ text: name });
                        const rm = chip.createEl('button', { cls: 'storyteller-chip-remove', attr: { 'aria-label': t('campaignRemove') } });
                        setIcon(rm, 'x');
                        rm.addEventListener('click', () => {
                            this.culture.linkedCharacters = this.culture.linkedCharacters!.filter(n => n !== name);
                            renderCharChips();
                        });
                    }
                };
                renderCharChips();
                const allCharacters = await this.plugin.listCharacters();
                new Setting(connections)
                    .setName(t('addCharacter'))
                    .addDropdown(dd => {
                        dd.addOption('', t('compendiumEntryModalSelectCharacter'));
                        allCharacters.forEach(c => { dd.addOption(c.name, c.name); });
                        dd.onChange(val => {
                            if (val && !(this.culture.linkedCharacters ?? []).includes(val)) {
                                if (!this.culture.linkedCharacters) this.culture.linkedCharacters = [];
                                this.culture.linkedCharacters.push(val);
                                renderCharChips();
                            }
                            dd.setValue('');
                        });
                    });
            }

            if (this.shows('linkedLocations')) {
                // --- Linked Locations ---
                connections.createEl('h3', { text: t('locations') });
                const locChips = connections.createDiv('storyteller-linked-chips');
                const renderLocChips = () => {
                    locChips.empty();
                    for (const name of (this.culture.linkedLocations ?? [])) {
                        const chip = locChips.createSpan({ cls: 'storyteller-linked-chip' });
                        chip.createSpan({ text: name });
                        const rm = chip.createEl('button', { cls: 'storyteller-chip-remove', attr: { 'aria-label': t('campaignRemove') } });
                        setIcon(rm, 'x');
                        rm.addEventListener('click', () => {
                            this.culture.linkedLocations = this.culture.linkedLocations!.filter(n => n !== name);
                            renderLocChips();
                        });
                    }
                };
                renderLocChips();
                const allLocations = await this.plugin.listLocations();
                new Setting(connections)
                    .setName(t('compendiumEntryModalAddLocation'))
                    .addDropdown(dd => {
                        dd.addOption('', t('compendiumEntryModalSelectLocation'));
                        allLocations.forEach(l => { dd.addOption(l.name, l.name); });
                        dd.onChange(val => {
                            if (val && !(this.culture.linkedLocations ?? []).includes(val)) {
                                if (!this.culture.linkedLocations) this.culture.linkedLocations = [];
                                this.culture.linkedLocations.push(val);
                                renderLocChips();
                            }
                            dd.setValue('');
                        });
                    });
            }

            if (this.shows('linkedEconomies')) {
                // --- Linked Economies ---
                connections.createEl('h3', { text: t('economies') });
                if (!this.culture.linkedEconomies) this.culture.linkedEconomies = [];
                const cultEconChips = connections.createDiv('storyteller-linked-chips');
                const renderCultEconChips = () => {
                    cultEconChips.empty();
                    for (const name of (this.culture.linkedEconomies ?? [])) {
                        const chip = cultEconChips.createSpan({ cls: 'storyteller-linked-chip' });
                        chip.createSpan({ text: name });
                        const rm = chip.createEl('button', { cls: 'storyteller-chip-remove', attr: { 'aria-label': t('campaignRemove') } });
                        setIcon(rm, 'x');
                        rm.addEventListener('click', () => {
                            this.culture.linkedEconomies = this.culture.linkedEconomies!.filter(n => n !== name);
                            renderCultEconChips();
                        });
                    }
                };
                renderCultEconChips();
                const allEconomiesForCult = await this.plugin.listEconomies();
                new Setting(connections)
                    .setName(t('characterModalAddEconomy'))
                    .addDropdown(dd => {
                        dd.addOption('', t('characterModalSelectEconomy'));
                        allEconomiesForCult.forEach(e => { dd.addOption(e.name, e.name); });
                        dd.onChange(val => {
                            if (val && !(this.culture.linkedEconomies ?? []).includes(val)) {
                                if (!this.culture.linkedEconomies) this.culture.linkedEconomies = [];
                                this.culture.linkedEconomies.push(val);
                                renderCultEconChips();
                            }
                            dd.setValue('');
                        });
                    });
            }
        }

        const finances = this.shows('balance')
            ? createCollapsibleModalSection(contentEl, {
                title: t('characterModalFinances'),
                description: t('cultureModalCollectiveWealthAndLedgerNotes'),
                icon: 'coins',
                open: Boolean(this.culture.balance || this.culture.ledger?.length),
            })
            : null;
        if (finances) {
            if (this.shows('balance')) {
                // --- Finances ---
                new Setting(finances)
                    .setName(t('cultureModalCollectiveWealth'))
                    .setDesc(t('cultureModalEconomicWealthOfThisCulture'))
                    .addText(text => text
                        .setValue(this.culture.balance || '')
                        .onChange(val => { this.culture.balance = val.trim() || undefined; this.culture.balanceAuto = false; })
                    );
                if (this.culture.ledger && this.culture.ledger.length > 0) {
                    finances.createDiv('storyteller-ledger-preview').createEl('p', {
                        cls: 'storyteller-ledger-note',
                        text: t('characterModal0TransactionSInNote', this.culture.ledger.length)
                    });
                }
            }
        }

        if (this.shows('customFields')) {
            const customFieldsSection = createCollapsibleModalSection(contentEl, {
                title: t('customFields'),
                description: t('compendiumEntryModalFreeFormNameAndValue'),
                icon: 'list-plus',
                open: Boolean(Object.keys(this.culture.customFields || {}).length),
            });
            this.customFieldsEditor.renderFreeFormSection(customFieldsSection, { heading: false });
        }

        if (!this.isNew && this.onDelete) {
            this.createFooterButton(footerEl, t('delete'), async () => {
                if (this.onDelete) {
                    await this.onDelete(this.culture);
                    this.close();
                }
            }, { warning: true });
        }
        footerEl.createDiv({ cls: 'storyteller-modal-button-spacer' });
        this.createFooterButton(footerEl, t('cancel'), () => this.close());
        this.createFooterButton(footerEl, t('save'), async () => {
            if (!this.culture.name) {
                new Notice(t('cultureNameRequired'));
                return;
            }
            const customFields = this.customFieldsEditor.getFields();
            if (!customFields) {
                return;
            }
            this.culture.customFields = customFields;
            await this.onSubmit(this.culture);
            this.close();
        }, { cta: true });
    })(); }

    private hasMultipleEntities(template: Template): boolean {
        let entityCount = 0;
        if (template.entities.cultures?.length) entityCount += template.entities.cultures.length;
        if (template.entities.characters?.length) entityCount += template.entities.characters.length;
        if (template.entities.locations?.length) entityCount += template.entities.locations.length;
        if (template.entities.events?.length) entityCount += template.entities.events.length;
        if (template.entities.items?.length) entityCount += template.entities.items.length;
        if (template.entities.groups?.length) entityCount += template.entities.groups.length;
        return entityCount > 1;
    }

    private async applyTemplateToCulture(template: Template): Promise<void> {
        if (!template.entities.cultures || template.entities.cultures.length === 0) {
            new Notice(t('cultureModalThisTemplateDoesNotContain'));
            return;
        }

        const templateCulture = template.entities.cultures[0];
        await this.applyProcessedTemplateToCulture(templateCulture);
    }

    private async applyTemplateToCultureWithVariables(template: Template, variableValues: Record<string, TemplateVariableValue>): Promise<void> {
        if (!template.entities.cultures || template.entities.cultures.length === 0) {
            new Notice(t('cultureModalThisTemplateDoesNotContain'));
            return;
        }

        // Get the first culture from the template
        let templateCulture = template.entities.cultures[0];

        // Substitute variables with user-provided values
        const { VariableSubstitution } = await import('../templates/VariableSubstitution');
        const substitutionResult = VariableSubstitution.substituteEntity(
            templateCulture,
            variableValues,
            false // non-strict mode
        );
        templateCulture = substitutionResult.value;

        if (substitutionResult.warnings.length > 0) {
        	// intentional
            
        }

        // Apply the substituted template
        await this.applyProcessedTemplateToCulture(templateCulture);
    }

    private async applyProcessedTemplateToCulture(templateCulture: TemplateEntity<Culture>): Promise<void> {
        const { yamlContent, markdownContent, sectionContent, customYamlFields } = templateCulture;

        let fields: Record<string, unknown> = { ...templateCulture };
        delete fields.templateId;
        delete fields.yamlContent;
        delete fields.markdownContent;
        delete fields.sectionContent;
        delete fields.customYamlFields;
        delete fields.id;
        delete fields.filePath;
        let allTemplateSections: Record<string, string> = {};

        // Handle new format: yamlContent (parse YAML string)
        if (yamlContent && typeof yamlContent === 'string') {
            try {
                const parsed = parseYaml(yamlContent) as unknown;
                if (isRecord(parsed)) {
                    fields = { ...fields, ...parsed };
                }
                
            } catch {
            	// intentional
                
            }
        } else if (customYamlFields) {
            // Old format: merge custom YAML fields
            fields = { ...fields, ...customYamlFields };
        }

        // Handle new format: markdownContent (parse sections)
        if (markdownContent && typeof markdownContent === 'string') {
            try {
                const parsedSections = parseSectionsFromMarkdown(markdownContent);
                allTemplateSections = parsedSections;

                // Map well-known sections to entity properties
                if ('Description' in parsedSections) {
                    fields.description = parsedSections['Description'];
                }
                if ('Values & Beliefs' in parsedSections) {
                    fields.values = parsedSections['Values & Beliefs'];
                }
                if ('Religion' in parsedSections) {
                    fields.religion = parsedSections['Religion'];
                }
                if ('Social Structure' in parsedSections) {
                    fields.socialStructure = parsedSections['Social Structure'];
                }
                if ('History' in parsedSections) {
                    fields.history = parsedSections['History'];
                }
                if ('Customs' in parsedSections) {
                    fields.customs = parsedSections['Customs'];
                }

                
            } catch {
            	// intentional
                
            }
        } else if (sectionContent) {
            // Old format: apply section content
            for (const [k, v] of Object.entries(sectionContent)) { allTemplateSections[k] = v; }
            for (const [sectionName, content] of Object.entries(sectionContent)) {
                const propName = sectionName.toLowerCase().replace(/\s+/g, '');
                fields[propName] = content;
            }
        }

        // Apply all fields to the culture
        Object.assign(this.culture, fields);
        if (Object.keys(allTemplateSections).length > 0) {
            Object.defineProperty(this.culture, '_templateSections', {
                value: allTemplateSections,
                enumerable: false,
                writable: true,
                configurable: true
            });
        }
        

        // Clear relationships as they reference template entities
        this.culture.linkedLocations = [];
        this.culture.linkedCharacters = [];
        this.culture.linkedEvents = [];
        this.culture.linkedEconomies = [];
        this.culture.relatedCultures = [];
        this.culture.parentCulture = undefined;
        this.culture.groups = [];
        this.culture.connections = [];
    }

    private refresh(): void {
        void this.onOpen();
    }

    onClose(): void {
        const { contentEl } = this;
        contentEl.empty();
    }
}
