import { App, Setting, Notice, parseYaml, setIcon } from 'obsidian';
import type { Economy } from '../types';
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

export type EconomyModalSubmitCallback = (economy: Economy) => Promise<void>;
export type EconomyModalDeleteCallback = (economy: Economy) => Promise<void>;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Modal for creating and editing economic systems
 */
export class EconomyModal extends ResponsiveModal {
    economy: Economy;
    plugin: StorytellerSuitePlugin;
    onSubmit: EconomyModalSubmitCallback;
    onDelete?: EconomyModalDeleteCallback;
    isNew: boolean;
    private readonly customFieldsEditor: EntityCustomFieldsEditor;

    constructor(
        app: App,
        plugin: StorytellerSuitePlugin,
        economy: Economy | null,
        onSubmit: EconomyModalSubmitCallback,
        onDelete?: EconomyModalDeleteCallback
    ) {
        super(app);
        this.plugin = plugin;
        this.isNew = economy === null;

        this.economy = economy || {
            name: '',
            economicSystem: 'market',
            status: 'stable',
            currencies: [],
            resources: [],
            tradeRoutes: [],
            linkedLocations: [],
            linkedFactions: [],
            linkedCultures: [],
            linkedEvents: [],
            customFields: {},
            groups: [],
            connections: []
        };

        if (!this.economy.customFields) this.economy.customFields = {};
        if (!Array.isArray(this.economy.currencies)) this.economy.currencies = [];
        if (!Array.isArray(this.economy.resources)) this.economy.resources = [];
        if (!Array.isArray(this.economy.tradeRoutes)) this.economy.tradeRoutes = [];
        if (!Array.isArray(this.economy.linkedCharacters)) this.economy.linkedCharacters = [];
        if (!Array.isArray(this.economy.linkedLocations)) this.economy.linkedLocations = [];
        if (!Array.isArray(this.economy.linkedFactions)) this.economy.linkedFactions = [];
        if (!Array.isArray(this.economy.linkedCultures)) this.economy.linkedCultures = [];
        if (!Array.isArray(this.economy.linkedEvents)) this.economy.linkedEvents = [];
        if (!Array.isArray(this.economy.groups)) this.economy.groups = [];
        if (!Array.isArray(this.economy.connections)) this.economy.connections = [];
        this.customFieldsEditor = new EntityCustomFieldsEditor(this.app, 'economy', this.economy.customFields,
            customFieldEditorOptions(this.plugin, 'economy', () => this.economy));

        this.onSubmit = onSubmit;
        this.onDelete = onDelete;
        this.modalEl.addClass('storyteller-economy-modal');
    }

    /**
     * Whether a field is turned on for this vault. A hidden field is simply not
     * rendered; its stored value rides along untouched on the object that gets
     * submitted, so turning one off never discards data.
     */
    private shows(fieldKey: string): boolean {
        return isModalFieldVisible(this.plugin.settings.hiddenModalFields, 'economy', fieldKey);
    }

    onOpen(): void { void (async () => {
        super.onOpen();

        const { contentEl, footerEl } = this.createStructuredModalLayout();

        contentEl.createEl('h2', {
            text: this.isNew ? t('createNewEconomy') : `${t('editEconomy')}: ${this.economy.name}`
        });

        // Auto-apply default template for new economies
        if (this.isNew && !this.economy.name) {
            const defaultTemplateId = this.plugin.settings.defaultTemplates?.['economy'];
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
                                            await this.applyTemplateToEconomyWithVariables(defaultTemplate, variableValues);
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
                            await this.applyTemplateToEconomy(defaultTemplate);
                            new Notice(t('sceneDefaultTemplateApplied'));
                        } catch {
                            
                            new Notice(t('sceneDefaultTemplateError'));
                        }
                    }
                }
            }
        }

        // --- Template Selector (for new economies) ---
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
                                                        await this.applyTemplateToEconomyWithVariables(template, variableValues);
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
                                    await this.applyTemplateToEconomy(template);
                                    this.refresh();
                                    new Notice(t('templateApplied', template.name));
                                }
                            })(); },
                            'economy'
                        ).open();
                    })
                );
        }

        // Name (Required)
        new Setting(contentEl)
            .setName(t('name'))
            .setDesc(t('economyNameDesc'))
            .addText(text => {
                text.setValue(this.economy.name)
                    .onChange(value => this.economy.name = value);
                text.inputEl.addClass('storyteller-modal-input-large');
            });

        // Profile Image
        if (this.shows('profileImage')) {
            const profileImageSetting = new Setting(contentEl)
                .setName(t('representativeImage'))
                .setDesc('');
            const imagePathDesc = profileImageSetting.descEl.createEl('small', {
                text: t('currentValue', this.economy.profileImagePath || t('none'))
            });
            addImageSelectionButtons(
                profileImageSetting,
                this.app,
                this.plugin,
                {
                    currentPath: this.economy.profileImagePath,
                    onSelect: (path) => {
                        this.economy.profileImagePath = path;
                        imagePathDesc.setText(t('currentValue', this.economy.profileImagePath || t('none')));
                    },
                    descriptionEl: imagePathDesc
                }
            );
        }

        // Economic System
        if (this.shows('economicSystem')) {
            new Setting(contentEl)
                .setName(t('economicSystem'))
                .setDesc(t('economicSystemDesc'))
                .addDropdown(dropdown => dropdown
                    .addOptions({
                        'barter': t('barterEconomy'),
                        'market': t('marketEconomy'),
                        'command': t('commandEconomy'),
                        'mixed': t('mixedEconomy'),
                        'feudal': t('feudalEconomy'),
                        'gift': t('giftEconomy'),
                        'custom': t('custom')
                    })
                    .setValue(this.economy.economicSystem || 'market')
                    .onChange(value => this.economy.economicSystem = value)
                );
        }

        // Status
        if (this.shows('status')) {
            new Setting(contentEl)
                .setName(t('status'))
                .setDesc(t('economyStatusDesc'))
                .addDropdown(dropdown => dropdown
                    .addOptions({
                        'booming': t('booming'),
                        'growing': t('growing'),
                        'stable': t('stable'),
                        'recession': t('recession'),
                        'depression': t('depression'),
                        'recovering': t('recovering'),
                        'custom': t('custom')
                    })
                    .setValue(this.economy.status || 'stable')
                    .onChange(value => this.economy.status = value)
                );
        }

        // Description (Markdown Section)
        if (this.shows('description')) {
            new Setting(contentEl)
                .setName(t('description'))
                .setDesc(t('economyDescriptionDesc'))
                .setClass('storyteller-modal-setting-vertical')
                .addTextArea(text => {
                    text.setValue(this.economy.description || '')
                        .onChange(value => this.economy.description = value);
                    text.inputEl.rows = 4;
                    text.inputEl.setCssStyles({ width: '100%' });
                });
        }

        this.customFieldsEditor.setFields(this.economy.customFields);
        const definedFieldCount = sanitizeCustomFieldDefinitions('economy', this.plugin.getCustomFieldDefinitions('economy')).length;
        const yourFields = definedFieldCount > 0
            ? createCollapsibleModalSection(contentEl, {
                title: t('bookModalYourFields'),
                description: t('economyModalFieldsYouDefinedForEconomies'),
                icon: 'list-checks',
                open: true,
            })
            : null;
        if (yourFields) {
            this.customFieldsEditor.renderDefinedFields(yourFields, { heading: false });
        }

        const production = this.shows('industries')
            ? createCollapsibleModalSection(contentEl, {
                title: t('economyModalProduction'),
                description: t('economyModalWhatThisEconomyMakesAnd'),
                icon: 'hammer',
                open: Boolean(this.economy.industries),
            })
            : null;
        if (production) {
            // Industries (Markdown Section)
            if (this.shows('industries')) {
                new Setting(production)
                    .setName(t('industries'))
                    .setDesc(t('industriesDesc'))
                    .setClass('storyteller-modal-setting-vertical')
                    .addTextArea(text => {
                        text.setValue(this.economy.industries || '')
                            .onChange(value => this.economy.industries = value);
                        text.inputEl.rows = 4;
                        text.inputEl.setCssStyles({ width: '100%' });
                    });
            }
        }

        const taxation = this.shows('taxation')
            ? createCollapsibleModalSection(contentEl, {
                title: t('economyDetailModalTaxation'),
                description: t('economyModalHowThisEconomyRaisesRevenue'),
                icon: 'receipt',
                open: Boolean(this.economy.taxation),
            })
            : null;
        if (taxation) {
            // Taxation (Markdown Section)
            if (this.shows('taxation')) {
                new Setting(taxation)
                    .setName(t('taxation'))
                    .setDesc(t('taxationDesc'))
                    .setClass('storyteller-modal-setting-vertical')
                    .addTextArea(text => {
                        text.setValue(this.economy.taxation || '')
                            .onChange(value => this.economy.taxation = value);
                        text.inputEl.rows = 3;
                        text.inputEl.setCssStyles({ width: '100%' });
                    });
            }
        }

        const connections = (this.shows('linkedCharacters') || this.shows('linkedLocations') || this.shows('linkedCultures'))
            ? createCollapsibleModalSection(contentEl, {
                title: t('connections'),
                description: t('economyModalLinkedCharactersLocationsAndCultures'),
                icon: 'link',
                open: Boolean(this.economy.linkedCharacters?.length || this.economy.linkedLocations?.length || this.economy.linkedCultures?.length),
            })
            : null;
        if (connections) {
            if (this.shows('linkedCharacters')) {
                // --- Linked Characters ---
                connections.createEl('h3', { text: t('characters') });
                if (!Array.isArray(this.economy.linkedCharacters)) this.economy.linkedCharacters = [];
                const econCharChips = connections.createDiv('storyteller-linked-chips');
                const renderEconCharChips = () => {
                    econCharChips.empty();
                    for (const name of (this.economy.linkedCharacters ?? [])) {
                        const chip = econCharChips.createSpan({ cls: 'storyteller-linked-chip' });
                        chip.createSpan({ text: name });
                        const rm = chip.createEl('button', { cls: 'storyteller-chip-remove', attr: { 'aria-label': t('campaignRemove') } });
                        setIcon(rm, 'x');
                        rm.addEventListener('click', () => {
                            this.economy.linkedCharacters = this.economy.linkedCharacters!.filter(n => n !== name);
                            renderEconCharChips();
                        });
                    }
                };
                renderEconCharChips();
                const allCharacters = await this.plugin.listCharacters();
                new Setting(connections)
                    .setName(t('addCharacter'))
                    .addDropdown(dd => {
                        dd.addOption('', t('compendiumEntryModalSelectCharacter'));
                        allCharacters.forEach(c => { dd.addOption(c.name, c.name); });
                        dd.onChange(val => {
                            if (val && !(this.economy.linkedCharacters ?? []).includes(val)) {
                                if (!Array.isArray(this.economy.linkedCharacters)) this.economy.linkedCharacters = [];
                                this.economy.linkedCharacters.push(val);
                                renderEconCharChips();
                            }
                            dd.setValue('');
                        });
                    });
            }

            if (this.shows('linkedLocations')) {
                // --- Linked Locations ---
                connections.createEl('h3', { text: t('locations') });
                if (!Array.isArray(this.economy.linkedLocations)) this.economy.linkedLocations = [];
                const econLocChips = connections.createDiv('storyteller-linked-chips');
                const renderEconLocChips = () => {
                    econLocChips.empty();
                    for (const name of (this.economy.linkedLocations ?? [])) {
                        const chip = econLocChips.createSpan({ cls: 'storyteller-linked-chip' });
                        chip.createSpan({ text: name });
                        const rm = chip.createEl('button', { cls: 'storyteller-chip-remove', attr: { 'aria-label': t('campaignRemove') } });
                        setIcon(rm, 'x');
                        rm.addEventListener('click', () => {
                            this.economy.linkedLocations = this.economy.linkedLocations!.filter(n => n !== name);
                            renderEconLocChips();
                        });
                    }
                };
                renderEconLocChips();
                const allLocations = await this.plugin.listLocations();
                new Setting(connections)
                    .setName(t('compendiumEntryModalAddLocation'))
                    .addDropdown(dd => {
                        dd.addOption('', t('compendiumEntryModalSelectLocation'));
                        allLocations.forEach(l => { dd.addOption(l.name, l.name); });
                        dd.onChange(val => {
                            if (val && !(this.economy.linkedLocations ?? []).includes(val)) {
                                if (!Array.isArray(this.economy.linkedLocations)) this.economy.linkedLocations = [];
                                this.economy.linkedLocations.push(val);
                                renderEconLocChips();
                            }
                            dd.setValue('');
                        });
                    });
            }

            if (this.shows('linkedCultures')) {
                // --- Linked Cultures ---
                connections.createEl('h3', { text: t('cultures') });
                if (!Array.isArray(this.economy.linkedCultures)) this.economy.linkedCultures = [];
                const econCultChips = connections.createDiv('storyteller-linked-chips');
                const renderEconCultChips = () => {
                    econCultChips.empty();
                    for (const name of (this.economy.linkedCultures ?? [])) {
                        const chip = econCultChips.createSpan({ cls: 'storyteller-linked-chip' });
                        chip.createSpan({ text: name });
                        const rm = chip.createEl('button', { cls: 'storyteller-chip-remove', attr: { 'aria-label': t('campaignRemove') } });
                        setIcon(rm, 'x');
                        rm.addEventListener('click', () => {
                            this.economy.linkedCultures = this.economy.linkedCultures!.filter(n => n !== name);
                            renderEconCultChips();
                        });
                    }
                };
                renderEconCultChips();
                const allCultures = await this.plugin.listCultures();
                new Setting(connections)
                    .setName(t('characterModalAddCulture'))
                    .addDropdown(dd => {
                        dd.addOption('', t('characterModalSelectCulture'));
                        allCultures.forEach(c => { dd.addOption(c.name, c.name); });
                        dd.onChange(val => {
                            if (val && !(this.economy.linkedCultures ?? []).includes(val)) {
                                if (!Array.isArray(this.economy.linkedCultures)) this.economy.linkedCultures = [];
                                this.economy.linkedCultures.push(val);
                                renderEconCultChips();
                            }
                            dd.setValue('');
                        });
                    });
            }
        }

        if (this.shows('customFields')) {
            const customFieldsSection = createCollapsibleModalSection(contentEl, {
                title: t('customFields'),
                description: t('compendiumEntryModalFreeFormNameAndValue'),
                icon: 'list-plus',
                open: Boolean(Object.keys(this.economy.customFields || {}).length),
            });
            this.customFieldsEditor.renderFreeFormSection(customFieldsSection, { heading: false });
        }

        if (!this.isNew && this.onDelete) {
            this.createFooterButton(footerEl, t('delete'), async () => {
                if (this.onDelete) {
                    await this.onDelete(this.economy);
                    this.close();
                }
            }, { warning: true });
        }
        footerEl.createDiv({ cls: 'storyteller-modal-button-spacer' });
        this.createFooterButton(footerEl, t('cancel'), () => this.close());
        this.createFooterButton(footerEl, t('save'), async () => {
            if (!this.economy.name) {
                new Notice(t('economyNameRequired'));
                return;
            }
            const customFields = this.customFieldsEditor.getFields();
            if (!customFields) {
                return;
            }
            this.economy.customFields = customFields;
            await this.onSubmit(this.economy);
            this.close();
        }, { cta: true });
    })(); }

    private hasMultipleEntities(template: Template): boolean {
        let entityCount = 0;
        if (template.entities.economies?.length) entityCount += template.entities.economies.length;
        if (template.entities.characters?.length) entityCount += template.entities.characters.length;
        if (template.entities.locations?.length) entityCount += template.entities.locations.length;
        if (template.entities.events?.length) entityCount += template.entities.events.length;
        if (template.entities.items?.length) entityCount += template.entities.items.length;
        if (template.entities.groups?.length) entityCount += template.entities.groups.length;
        return entityCount > 1;
    }

    private async applyTemplateToEconomy(template: Template): Promise<void> {
        if (!template.entities.economies || template.entities.economies.length === 0) {
            new Notice(t('economyModalThisTemplateDoesNotContain'));
            return;
        }

        const templateEconomy = template.entities.economies[0];
        await this.applyProcessedTemplateToEconomy(templateEconomy);
    }

    private async applyTemplateToEconomyWithVariables(template: Template, variableValues: Record<string, TemplateVariableValue>): Promise<void> {
        if (!template.entities.economies || template.entities.economies.length === 0) {
            new Notice(t('economyModalThisTemplateDoesNotContain'));
            return;
        }

        // Get the first economy from the template
        let templateEconomy = template.entities.economies[0];

        // Substitute variables with user-provided values
        const { VariableSubstitution } = await import('../templates/VariableSubstitution');
        const substitutionResult = VariableSubstitution.substituteEntity(
            templateEconomy,
            variableValues,
            false // non-strict mode
        );
        templateEconomy = substitutionResult.value;

        if (substitutionResult.warnings.length > 0) {
        	// intentional
            
        }

        // Apply the substituted template
        await this.applyProcessedTemplateToEconomy(templateEconomy);
    }

    private async applyProcessedTemplateToEconomy(templateEconomy: TemplateEntity<Economy>): Promise<void> {
        const { yamlContent, markdownContent, sectionContent, customYamlFields } = templateEconomy;

        let fields: Record<string, unknown> = { ...templateEconomy };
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
                const parsedSections = parseSectionsFromMarkdown(`---\n---\n\n${markdownContent}`);
                allTemplateSections = parsedSections;

                // Map well-known sections to entity properties
                if ('Description' in parsedSections) {
                    fields.description = parsedSections['Description'];
                }
                if ('Industries' in parsedSections) {
                    fields.industries = parsedSections['Industries'];
                }
                if ('Taxation' in parsedSections) {
                    fields.taxation = parsedSections['Taxation'];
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

        // Apply all fields to the economy
        Object.assign(this.economy, fields);
        if (Object.keys(allTemplateSections).length > 0) {
            Object.defineProperty(this.economy, '_templateSections', {
                value: allTemplateSections,
                enumerable: false,
                writable: true,
                configurable: true
            });
        }
        

        // Clear relationships as they reference template entities
        this.economy.linkedCharacters = [];
        this.economy.linkedLocations = [];
        this.economy.linkedFactions = [];
        this.economy.linkedCultures = [];
        this.economy.linkedEvents = [];
        this.economy.groups = [];
        this.economy.connections = [];
    }

    private refresh(): void {
        void this.onOpen();
    }

    onClose(): void {
        const { contentEl } = this;
        contentEl.empty();
    }
}
