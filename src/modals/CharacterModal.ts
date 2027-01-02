 
import { App, Setting, Notice, ButtonComponent, parseYaml, setIcon } from 'obsidian';
import { Character, PlotItem } from '../types'; // Assumes Character type has relationships?: string[], associatedLocations?: string[], associatedEvents?: string[]
import { LocationPicker } from '../components/LocationPicker';
import { LocationService } from '../services/LocationService';
import { parseSectionsFromMarkdown } from '../yaml/EntitySections';
import StorytellerSuitePlugin from '../main';
import { t } from '../i18n/strings';
import { dndTermLabel } from '../i18n/storedLabels';
import { addImageSelectionButtons } from '../utils/ImageSelectionHelper';
import { ResponsiveModal } from './ResponsiveModal';
import { TemplatePickerModal } from './TemplatePickerModal';
import type { Template, TemplateEntity, TemplateVariableValue } from '../templates/TemplateTypes';
import { CharacterSheetPreviewModal } from './CharacterSheetPreviewModal';
import { getTrackedItemOwner, isSameName } from '../utils/ItemOwnership';
import { EntityCustomFieldsEditor, customFieldEditorOptions } from './entity/EntityCustomFieldsEditor';
import { EntityGroupSelector } from './entity/EntityGroupSelector';
import { buildEntityNameIndex, getRelationshipTargetRef, resolveEntityRefName } from '../utils/EntityRefUtils';
import { resolveDirection } from '../utils/RelationshipKinds';
import { connectionForEditing, replaceConnectionAt } from '../utils/ConnectionEdits';
import { isModalFieldVisible, seedDefaultCustomFields } from './entity/ModalFieldVisibility';
import { createCollapsibleModalSection } from './entity/CollapsibleModalSection';
import { confirmWithModal } from './ui/ConfirmModal';
import { singleFlight } from '../utils/SingleFlight';
// Placeholder imports for suggesters - these would need to be created
// import { CharacterSuggestModal } from './CharacterSuggestModal';
// import { LocationSuggestModal } from './LocationSuggestModal';
// import { EventSuggestModal } from './EventSuggestModal';

export type CharacterModalSubmitCallback = (character: Character) => Promise<void>;
export type CharacterModalDeleteCallback = (character: Character) => Promise<void>;

type TemplateSectionCarrier = {
    _templateSections?: Record<string, string>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class CharacterModal extends ResponsiveModal {
    character: Character;
    plugin: StorytellerSuitePlugin;
    onSubmit: CharacterModalSubmitCallback;
    onDelete?: CharacterModalDeleteCallback;
    isNew: boolean;
    private readonly customFieldsEditor: EntityCustomFieldsEditor;
    private readonly groupSelector: EntityGroupSelector;
    private entityNameIndex: Map<string, string> | null = null;
    /** Bumped by every onOpen; a render that finds it moved on stops after its await. */
    private renderSeq = 0;
    /** The default template is applied once per modal, not again on each re-render. */
    private defaultTemplateHandled = false;

    /**
     * Whether a field is turned on for this vault. A hidden field is simply not
     * rendered; its stored value rides along untouched on the character object
     * that gets submitted, so turning one off never discards data.
     */
    private shows(fieldKey: string): boolean {
        return isModalFieldVisible(this.plugin.settings.hiddenModalFields, 'character', fieldKey);
    }

    /**
     * The "Your fields" section. Only exists when the vault defines typed fields
     * for characters: the editor renders nothing otherwise, and the empty
     * section is then removed.
     */
    private renderDefinedFieldsSection(contentEl: HTMLElement): void {
        const body = createCollapsibleModalSection(contentEl, {
            title: t('bookModalYourFields'),
            description: t('characterModalTypedFieldsYouDefinedIn'),
            icon: 'list-checks',
            open: true,
        });
        this.customFieldsEditor.renderDefinedFields(body, { heading: false });
        if (!body.hasChildNodes()) body.parentElement?.remove();
    }

    constructor(app: App, plugin: StorytellerSuitePlugin, character: Character | null, onSubmit: CharacterModalSubmitCallback, onDelete?: CharacterModalDeleteCallback) {
        super(app);
        this.plugin = plugin;
        this.isNew = character === null;
        // Ensure link arrays and customFields are initialized
        const initialCharacter = character ? { ...character } : {
            name: '', description: '', backstory: '', profileImagePath: undefined,
            relationships: [], associatedLocations: [], associatedEvents: [], // Initialize link arrays
            ownedItems: [],
            customFields: {},
            filePath: undefined
        };
        if (!initialCharacter.customFields) initialCharacter.customFields = {};
        // Recurring fields the user configured are laid out ready to fill in.
        // Only on creation: seeding an existing character would resurrect a
        // field they had deliberately removed from it.
        if (this.isNew) {
            initialCharacter.customFields = seedDefaultCustomFields(
                initialCharacter.customFields,
                plugin.getSeedableDefaultCustomFields('character')
            );
        }
        if (!initialCharacter.relationships) initialCharacter.relationships = [];
        if (!Array.isArray(initialCharacter.ownedItems)) initialCharacter.ownedItems = [];
        // Preserve filePath if editing
        if (character && character.filePath) initialCharacter.filePath = character.filePath;
        // Preserve _templateSections if set on the source character (non-enumerable, not copied by spread)
        const templateSections = (character as unknown as TemplateSectionCarrier | null)?._templateSections;
        if (templateSections) {
            Object.defineProperty(initialCharacter, '_templateSections', {
                value: templateSections,
                enumerable: false,
                writable: true,
                configurable: true
            });
        }
        this.character = initialCharacter;
        this.customFieldsEditor = new EntityCustomFieldsEditor(this.app, 'character', this.character.customFields,
            customFieldEditorOptions(this.plugin, 'character', () => this.character));
        this.groupSelector = new EntityGroupSelector({
            plugin: this.plugin,
            description: t('groupsHelpCharacter'),
            getSelectedGroupIds: () => this.character.groups,
            setSelectedGroupIds: groupIds => {
                this.character.groups = groupIds;
            },
            loadSelectedGroupIds: async () => {
                const identifier = this.character.id || this.character.name;
                const characters = await this.plugin.listCharacters();
                return (characters.find(character => (character.id || character.name) === identifier)?.groups || this.character.groups || []);
            },
            persistAdd: async groupId => {
                await this.plugin.addMemberToGroup(groupId, 'character', this.ensureCharacterId());
            },
            persistRemove: async groupId => {
                await this.plugin.removeMemberFromGroup(groupId, 'character', this.ensureCharacterId());
            }
        });
        this.onSubmit = onSubmit;
        this.onDelete = onDelete;
        this.modalEl.addClass('storyteller-character-modal');
    }

    onOpen() { void (async () => {
        super.onOpen(); // Call the parent's mobile optimizations
        // Applying a template re-renders while this render may still be awaiting.
        // Only the newest render draws, so a stale one cannot add a second footer.
        const renderSeq = ++this.renderSeq;
        const isCurrent = () => renderSeq === this.renderSeq;

        const rootEl = this.contentEl;
        rootEl.empty();
        rootEl.addClass('storyteller-character-modal-content');
        rootEl.setCssStyles({ display: 'flex' });
        rootEl.setCssStyles({ flexDirection: 'column' });
        rootEl.setCssStyles({ overflow: 'hidden' });
        rootEl.setCssStyles({ paddingBottom: '0' });
        rootEl.setCssStyles({ maxHeight: this.isFullScreen ? '100%' : '80vh' });

        const contentEl = rootEl.createDiv('storyteller-character-modal-scroll');
        contentEl.setCssStyles({ flex: '1 1 auto' });
        contentEl.setCssStyles({ minHeight: '0' });
        if (!this.isFullScreen) contentEl.setCssStyles({ maxHeight: '75vh' });
        contentEl.setCssStyles({ overflowY: 'auto' });
        contentEl.setCssStyles({ overflowX: 'hidden' });
        contentEl.createEl('h2', { text: this.isNew ? t('createNewCharacter') : `${t('edit')} ${this.character.name}` });

        // Auto-apply default template for new characters
        if (this.isNew && !this.character.name) {
            const defaultTemplateId = this.plugin.settings.defaultTemplates?.['character'];
            if (defaultTemplateId && !this.defaultTemplateHandled) {
                this.defaultTemplateHandled = true;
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
                                            await this.applyTemplateToCharacterWithVariables(defaultTemplate, variableValues);
                                            new Notice(t('sceneDefaultTemplateApplied'));
                                            this.refresh();
                                        } catch {
                                            
                                            new Notice(t('sceneDefaultTemplateError'));
                                        }
                                        resolve();
                                    })(); },
                                    () => {
                                        // User cancelled the template application modal
                                        resolve();
                                    }
                                ).open();
                            });
                        });
                    } else {
                        // No variables, apply directly
                        try {
                            await this.applyTemplateToCharacter(defaultTemplate);
                            new Notice(t('sceneDefaultTemplateApplied'));
                        } catch {
                            
                            new Notice(t('sceneDefaultTemplateError'));
                        }
                    }
                }
            }
        }

        if (!isCurrent()) return;

        // --- Template Selector (for new characters) ---
        if (this.isNew) {
            new Setting(contentEl)
                .setName(t('sceneStartFromTemplate'))
                .setDesc(t('characterModalOptionallyStartWithAPre'))
                .addButton(button => button
                    .setButtonText(t('sceneChooseTemplate'))
                    .setTooltip(t('characterModalSelectACharacterTemplate'))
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
                                                        await this.applyTemplateToCharacterWithVariables(template, variableValues);
                                                        new Notice(t('templateApplied', template.name));
                                                        this.refresh();
                                                    } catch {
                                                        
                                                        new Notice(t('sceneTemplateError'));
                                                    }
                                                    resolve();
                                                })(); },
                                                resolve
                                            ).open();
                                        });
                                    });
                                } else {
                                    // No variables, apply directly
                                    await this.applyTemplateToCharacter(template);
                                    this.refresh();
                                    new Notice(t('templateApplied', template.name));
                                }
                            })(); },
                            'character' // Filter to character templates only
                        ).open();
                    })
                );
        }

        // --- Name ---
        new Setting(contentEl)
            .setName(t('name'))
            .setDesc(t('name'))
            .addText(text => text
                .setPlaceholder(t('enterCharacterName'))
                .setValue(this.character.name)
                .onChange(value => {
                    this.character.name = value;
                })
                .inputEl.addClass('storyteller-modal-input-large')
            );

        // --- Profile Image ---
        if (this.shows('profileImage')) {
        const profileImageSetting = new Setting(contentEl)
            .setName(t('profileImage'))
            .setDesc('')
            .then(setting => {
                setting.descEl.addClass('storyteller-modal-setting-vertical');
            });

        const imagePathDesc = profileImageSetting.descEl.createEl('small', {
            text: t('currentValue', this.character.profileImagePath || t('none'))
        });

        // Add image selection buttons (Gallery, Upload, Vault, Clear)
        addImageSelectionButtons(
            profileImageSetting,
            this.app,
            this.plugin,
            {
                currentPath: this.character.profileImagePath,
                onSelect: (path) => {
                    this.character.profileImagePath = path;
                },
                descriptionEl: imagePathDesc
            }
        );
        }

        // --- Description ---
        if (this.shows('description')) {
        new Setting(contentEl)
            .setName(t('description'))
            .setClass('storyteller-modal-setting-vertical')
            .addTextArea(text => {
                text
                    .setPlaceholder(t('characterDescriptionPh'))
                    .setValue(this.character.description || '')
                .onChange(value => {
                    this.character.description = value;
                });
                text.inputEl.rows = 4;
                text.inputEl.addClass('storyteller-modal-textarea');
            });
        }

        // --- Status ---
        if (this.shows('status')) {
        new Setting(contentEl)
            .setName(t('status'))
            .setDesc(t('statusPlaceholderCharacter'))
            .addText(text => text
                .setValue(this.character.status || '')
                .onChange(value => { this.character.status = value || undefined; }));
        }

        // --- Affiliation ---
        if (this.shows('affiliation')) {
        new Setting(contentEl)
            .setName(t('affiliation'))
            .setDesc(t('affiliation'))
            .addText(text => text
                .setValue(this.character.affiliation || '')
                .onChange(value => { this.character.affiliation = value || undefined; }));
        }

        // Typed fields come straight after the core fields.
        this.customFieldsEditor.setFields(this.character.customFields);
        this.renderDefinedFieldsSection(contentEl);

        // --- Appearance and traits ---
        const appearanceVisible = this.shows('traits') || this.shows('physicalAttributes') || this.shows('quirks');
        const appearance = appearanceVisible
            ? createCollapsibleModalSection(contentEl, {
                title: t('characterModalAppearanceAndTraits'),
                description: t('characterModalPersonalityTraitsPhysicalAttributesAnd'),
                icon: 'user',
                open: Boolean(
                    this.character.traits?.length || this.character.gender || this.character.race
                    || this.character.age || this.character.height || this.character.quirks
                ),
            })
            : null;

        if (appearance && this.shows('traits')) {
        new Setting(appearance)
            .setName(t('traits'))
            .setDesc(t('traitsPlaceholder'))
            .addText(text => text
                .setPlaceholder(t('traitsPlaceholder'))
                .setValue((this.character.traits || []).join(', '))
                .onChange(value => {
                    this.character.traits = value.split(',').map(t => t.trim()).filter(t => t.length > 0);
                }));
        }

        // --- Physical Attributes ---
        if (appearance && this.shows('physicalAttributes')) {
        appearance.createEl('h4', { text: t('physicalAttributes') });

        const attrRow = appearance.createDiv('storyteller-char-attr-row');

        const genderCol = attrRow.createDiv('storyteller-char-attr-col');
        new Setting(genderCol)
            .setName(t('gender'))
            .addText(text => text
                .setPlaceholder(t('characterModalEGFemaleMaleNon'))
                .setValue(this.character.gender || '')
                .onChange(value => { this.character.gender = value || undefined; }));

        const raceCol = attrRow.createDiv('storyteller-char-attr-col');
        new Setting(raceCol)
            .setName(t('race'))
            .addText(text => text
                .setPlaceholder(t('characterModalEGHumanElfDwarf'))
                .setValue(this.character.race || '')
                .onChange(value => { this.character.race = value || undefined; }));

        const ageCol = attrRow.createDiv('storyteller-char-attr-col');
        new Setting(ageCol)
            .setName(t('age'))
            .addText(text => text
                .setPlaceholder(t('characterModalEG34AncientUnknown'))
                .setValue(this.character.age || '')
                .onChange(value => { this.character.age = value || undefined; }));

        const heightCol = attrRow.createDiv('storyteller-char-attr-col');
        new Setting(heightCol)
            .setName(t('height'))
            .addText(text => text
                .setPlaceholder(t('characterModalEG510Tall'))
                .setValue(this.character.height || '')
                .onChange(value => { this.character.height = value || undefined; }));
        }

        if (appearance && this.shows('quirks')) {
        new Setting(appearance)
            .setName(t('quirks'))
            .setClass('storyteller-modal-setting-vertical')
            .addTextArea(text => {
                text
                    .setPlaceholder(t('quirksPh'))
                    .setValue(this.character.quirks || '')
                    .onChange(value => { this.character.quirks = value || undefined; });
                text.inputEl.rows = 3;
                text.inputEl.addClass('storyteller-modal-textarea');
            });
        }

        // --- Backstory ---
        if (this.shows('backstory')) {
        const backstorySection = createCollapsibleModalSection(contentEl, {
            title: t('backstory'),
            description: t('characterModalWhereThisCharacterCameFrom'),
            icon: 'book-open',
            open: Boolean(this.character.backstory),
        });
        new Setting(backstorySection)
            .setName(t('backstory'))
            .setClass('storyteller-modal-setting-vertical')
            .addTextArea(text => {
                text
                    .setPlaceholder(t('characterHistoryPh'))
                    .setValue(this.character.backstory || '')
                .onChange(value => {
                    this.character.backstory = value;
                });
                text.inputEl.rows = 6;
                text.inputEl.addClass('storyteller-modal-textarea');
            });
        }

        // --- Whereabouts (current location and history) ---
        if (this.shows('location')) {
        const whereaboutsBody = createCollapsibleModalSection(contentEl, {
            title: t('characterModalWhereabouts'),
            description: t('characterModalWhereThisCharacterIsNow'),
            icon: 'map-pin',
            open: Boolean(this.character.currentLocationId || this.character.locationHistory?.length),
        });
        const locationContainer = whereaboutsBody.createDiv('storyteller-location-picker-container');
        const locationService = new LocationService(this.plugin);
        new LocationPicker(
            this.plugin,
            locationContainer,
            this.character.currentLocationId,
            (locationId: string) => { void (async () => {
                this.character.currentLocationId = locationId || undefined;
                // Location sync will be handled automatically by EntitySyncService when character is saved
                if (locationId) {
                    // Add to location history if moving to a new location
                    if (!this.character.locationHistory) {
                        this.character.locationHistory = [];
                    }
                    const existingEntry = this.character.locationHistory.find(
                        h => h.locationId === locationId
                    );
                    if (!existingEntry) {
                        this.character.locationHistory.push({
                            locationId,
                            relationship: 'moved to'
                        });
                    }
                }
            })(); }
        );

        // --- Location History ---
        if (this.character.locationHistory && this.character.locationHistory.length > 0) {
            const historyContainer = whereaboutsBody.createDiv('storyteller-location-history');
            historyContainer.createEl('h4', { text: t('characterModalLocationHistory') });
            const historyList = historyContainer.createEl('ul', { cls: 'storyteller-location-history-list' });
            
            // Load all locations in parallel
            const locationPromises = this.character.locationHistory.map(entry => 
                locationService.getLocation(entry.locationId)
            );
            const locations = await Promise.all(locationPromises);
            if (!isCurrent()) return;
            
            for (let i = 0; i < this.character.locationHistory.length; i++) {
                const entry = this.character.locationHistory[i];
                const location = locations[i];
                const li = historyList.createEl('li');
                if (location) {
                    li.createSpan({ cls: 'location-name', text: location.name });
                    li.createSpan({ cls: 'location-relationship', text: entry.relationship });
                } else {
                    li.textContent = entry.locationId;
                }
            }
        }
        }

        // --- World-building: cultures, finances and inventory, economies ---
        const worldVisible = this.shows('cultures') || this.shows('inventory') || this.shows('economies');
        const worldBody = worldVisible
            ? createCollapsibleModalSection(contentEl, {
                title: t('characterModalWorldBuilding'),
                description: t('characterModalCulturesWealthAndItemsAnd'),
                icon: 'globe',
                open: Boolean(
                    this.character.cultures?.length || this.character.balance || this.character.ledger?.length
                    || this.character.ownedItems?.length || this.character.linkedEconomies?.length
                ),
            })
            : null;

        // --- Cultures ---
        if (worldBody && this.shows('cultures')) {
        worldBody.createEl('h4', { text: t('cultures') });
        if (!Array.isArray(this.character.cultures)) this.character.cultures = [];
        const cultureChips = worldBody.createDiv('storyteller-linked-chips');
        const renderCultureChips = () => {
            cultureChips.empty();
            for (const name of this.character.cultures!) {
                const chip = cultureChips.createSpan({ cls: 'storyteller-linked-chip' });
                chip.createSpan({ text: name });
                const rm = chip.createEl('button', { cls: 'storyteller-chip-remove', attr: { 'aria-label': t('campaignRemove') } });
                setIcon(rm, 'x');
                rm.addEventListener('click', () => {
                    this.character.cultures = this.character.cultures!.filter(n => n !== name);
                    renderCultureChips();
                });
            }
        };
        renderCultureChips();
        const allCulturesForChar = await this.plugin.listCultures();
        if (!isCurrent()) return;
        new Setting(worldBody)
            .setName(t('characterModalAddCulture'))
            .addDropdown(dd => {
                dd.addOption('', t('characterModalSelectCulture'));
                allCulturesForChar.forEach(c => { dd.addOption(c.name, c.name); });
                dd.onChange(val => {
                    if (val && !this.character.cultures!.includes(val)) {
                        this.character.cultures!.push(val);
                        renderCultureChips();
                    }
                    dd.setValue('');
                });
            });
        }

        // --- Finances ---
        if (worldBody && this.shows('inventory')) {
        worldBody.createEl('h4', { text: t('characterModalFinances') });
        new Setting(worldBody)
            .setName(t('characterModalBalance'))
            .setDesc(t('characterModalCurrentWealthEG50gp'))
            .addText(text => text
                .setValue(this.character.balance || '')
                .onChange(val => { this.character.balance = val.trim() || undefined; this.character.balanceAuto = false; })
            );
        if (this.character.ledger && this.character.ledger.length > 0) {
            const ledgerEl = worldBody.createDiv('storyteller-ledger-preview');
            ledgerEl.createEl('p', { cls: 'storyteller-ledger-note', text: t('characterModal0TransactionSInNote', this.character.ledger.length) });
        }

        // --- Inventory ---
        worldBody.createEl('h4', { text: t('characterModalInventory') });
        if (!Array.isArray(this.character.ownedItems)) this.character.ownedItems = [];
        const normalizeInventoryName = (value: string): string => value.trim().toLowerCase();

        const allCharactersForInventory = await this.plugin.listCharacters().catch(() => [] as Character[]);
        if (!isCurrent()) return;
        const allPlotItems = await this.plugin.listPlotItems().catch(() => [] as PlotItem[]);
        if (!isCurrent()) return;
        const sortedPlotItems = [...allPlotItems].sort((a, b) => a.name.localeCompare(b.name));
        const itemByName = new Map(sortedPlotItems.map(item => [normalizeInventoryName(item.name), item] as const));

        const inventoryChips = worldBody.createDiv('storyteller-linked-chips');
        const renderInventoryChips = () => {
            inventoryChips.empty();
            for (const ownedName of (this.character.ownedItems ?? [])) {
                const chip = inventoryChips.createSpan({ cls: 'storyteller-linked-chip' });
                chip.createSpan({ text: ownedName });
                const rm = chip.createEl('button', { cls: 'storyteller-chip-remove', attr: { 'aria-label': t('campaignRemove') } });
                setIcon(rm, 'x');
                rm.addEventListener('click', () => {
                    this.character.ownedItems = (this.character.ownedItems ?? []).filter(n => !isSameName(n, ownedName));
                    renderInventoryChips();
                });
            }
        };
        renderInventoryChips();

        new Setting(worldBody)
            .setName(t('characterModalAddItemToInventory'))
            .addDropdown(dd => {
                dd.addOption('', t('characterModalSelectItem'));
                for (const item of sortedPlotItems) {
                    const alreadyOwned = (this.character.ownedItems ?? []).some(owned => isSameName(owned, item.name));
                    if (!alreadyOwned) dd.addOption(item.name, item.name);
                }
                dd.onChange(itemName => {
                    if (!itemName) return;
                    const alreadyOwned = (this.character.ownedItems ?? []).some(owned => isSameName(owned, itemName));
                    if (alreadyOwned) {
                        dd.setValue('');
                        return;
                    }

                    this.character.ownedItems = [...(this.character.ownedItems ?? []), itemName];
                    const selectedItem = itemByName.get(normalizeInventoryName(itemName));
                    const trackedOwner = selectedItem ? getTrackedItemOwner(selectedItem, allCharactersForInventory) : undefined;
                    if (trackedOwner && !isSameName(trackedOwner, this.character.name)) {
                        new Notice(
                            t('characterItemReassignNotice', itemName, trackedOwner, this.character.name || t('thisCharacter')),
                            7000
                        );
                    }

                    renderInventoryChips();
                    dd.setValue('');
                });
            });
        worldBody.createEl('p', {
            cls: 'storyteller-modal-hint',
            text: t('characterModalInventoryIsStoredAsCharacter')
        });
        }

        // --- Linked Economies ---
        if (worldBody && this.shows('economies')) {
        worldBody.createEl('h4', { text: t('economies') });
        if (!Array.isArray(this.character.linkedEconomies)) this.character.linkedEconomies = [];
        const charEconChips = worldBody.createDiv('storyteller-linked-chips');
        const renderCharEconChips = () => {
            charEconChips.empty();
            for (const name of (this.character.linkedEconomies ?? [])) {
                const chip = charEconChips.createSpan({ cls: 'storyteller-linked-chip' });
                chip.createSpan({ text: name });
                const rm = chip.createEl('button', { cls: 'storyteller-chip-remove', attr: { 'aria-label': t('campaignRemove') } });
                setIcon(rm, 'x');
                rm.addEventListener('click', () => {
                    this.character.linkedEconomies = this.character.linkedEconomies!.filter(n => n !== name);
                    renderCharEconChips();
                });
            }
        };
        renderCharEconChips();
        const allEconomies = await this.plugin.listEconomies();
        if (!isCurrent()) return;
        new Setting(worldBody)
            .setName(t('characterModalAddEconomy'))
            .addDropdown(dd => {
                dd.addOption('', t('characterModalSelectEconomy'));
                allEconomies.forEach(e => { dd.addOption(e.name, e.name); });
                dd.onChange(val => {
                    if (val && !(this.character.linkedEconomies ?? []).includes(val)) {
                        if (!Array.isArray(this.character.linkedEconomies)) this.character.linkedEconomies = [];
                        this.character.linkedEconomies.push(val);
                        renderCharEconChips();
                    }
                    dd.setValue('');
                });
            });
        }

        // --- Relationships: groups and typed connections ---
        const relationshipsVisible = this.shows('groups') || this.shows('connections');
        const relationshipsBody = relationshipsVisible
            ? createCollapsibleModalSection(contentEl, {
                title: t('characterModalRelationships'),
                description: t('characterModalGroupsAndTypedConnectionsTo'),
                icon: 'users',
                open: Boolean(this.character.groups?.length || this.character.connections?.length),
            })
            : null;

        // --- Groups ---
        if (relationshipsBody && this.shows('groups')) {
        const groupSelectorContainer = relationshipsBody.createDiv('storyteller-group-selector-container');
        this.groupSelector.attach(groupSelectorContainer);
        }

        // --- Connections (Typed Relationships) ---
        if (relationshipsBody && this.shows('connections')) {
        
        // Initialize connections if not present
        if (!this.character.connections) {
            this.character.connections = [];
        }

        const connectionsListContainer = relationshipsBody.createDiv('storyteller-modal-linked-entities');
        // Older notes store connection targets as ids (targetId) — build an
        // id → name index so the list shows display names instead of raw ids.
        try {
            this.entityNameIndex = await buildEntityNameIndex(this.plugin);
            if (!isCurrent()) return;
        } catch {
            this.entityNameIndex = null;
        }
        this.renderConnectionsList(connectionsListContainer);

        new Setting(relationshipsBody)
            .addButton(button => button
                .setButtonText(t('addConnection'))
                .setIcon('plus')
                .onClick(async () => {
                    const { RelationshipEditorModal } = await import('./RelationshipEditorModal');
                    new RelationshipEditorModal(
                        this.app,
                        this.plugin,
                        null,
                        'any',
                        (relationship) => {
                            if (!this.character.connections) {
                                this.character.connections = [];
                            }
                            this.character.connections.push(relationship);
                            this.renderConnectionsList(connectionsListContainer);
                        }
                    ).open();
                }));
        }

        // --- Custom Fields ---
        // The editor is always loaded, hidden or not: getFields() supplies the
        // value written back on save, and skipping it would drop the entity's
        // existing custom fields.
        if (this.shows('customFields')) {
            const customFieldsBody = createCollapsibleModalSection(contentEl, {
                title: t('customFields'),
                description: t('bookModalAdditionalPropertiesSpecificToThis'),
                icon: 'list-plus',
                open: Boolean(Object.keys(this.character.customFields || {}).length),
            });
            this.customFieldsEditor.renderFreeFormSection(customFieldsBody, { heading: false });
        }

        // --- D&D Stats ---
        if (this.shows('dndStats')) {
            const dndBody = createCollapsibleModalSection(contentEl, {
                title: t('characterModalDDStats'),
                description: t('characterModalClassAbilityScoresHitPoints'),
                icon: 'swords',
                open: Boolean(this.character.dndClass || this.character.dndStr || this.character.dndMaxHp),
            });
            this.renderDndStatsSection(dndBody);
        }

        // --- Action Buttons ---
        const footer = rootEl.createDiv('storyteller-modal-footer');
        footer.setCssStyles({ flex: '0 0 auto' });

        if (!this.isNew && this.onDelete) {
            const deleteBtn = footer.createEl('button', {
                text: t('deleteCharacter'),
                cls: 'storyteller-modal-btn mod-warning',
                attr: { type: 'button' }
            });
            deleteBtn.addEventListener('click', () => { void (async () => {
                if (await confirmWithModal(this.app, {
                    title: t('confirm'),
                    body: t('confirmDeleteCharacter', this.character.name),
                    confirmText: t('delete'),
                })) {
                    if (this.onDelete) {
                        try {
                            await this.onDelete(this.character);
                            new Notice(t('characterDeleted', this.character.name));
                            this.close();
                        } catch {
                            
                            new Notice(t('failedToDelete', t('character')));
                        }
                    }
                }
            })(); });
        }

        const spacer = footer.createDiv('storyteller-modal-button-spacer');
        spacer.setAttr('aria-hidden', 'true');

        if (!this.isNew) {
            const sheetBtn = footer.createEl('button', {
                text: t('characterModalCharacterSheet'),
                cls: 'storyteller-modal-btn',
                attr: { type: 'button', title: t('characterModalPreviewAndExportAStyled') }
            });
            sheetBtn.addEventListener('click', () => {
                if (!this.character.name?.trim()) {
                    new Notice(t('characterModalPleaseEnterACharacterName'));
                    return;
                }
                new CharacterSheetPreviewModal(this.app, this.plugin, this.character).open();
            });
        }

        const cancelBtn = footer.createEl('button', {
            text: t('cancel'),
            cls: 'storyteller-modal-btn',
            attr: { type: 'button' }
        });
        cancelBtn.addEventListener('click', () => {
            this.close();
        });

        const saveBtn = footer.createEl('button', {
            text: this.isNew ? t('createCharacter') : t('saveChanges'),
            cls: 'storyteller-modal-btn mod-cta',
            attr: { type: 'button' }
        });
        // A busy button ignores repeat clicks, so Create cannot run twice.
        const submitCharacter = singleFlight(async () => {
                if (!this.character.name?.trim()) {
                    new Notice(t('characterNameRequired'));
                    return;
                }
                // Note: Allow empty strings to be saved - don't force to empty string if undefined
                // The save logic will handle proper template rendering
                try {
                    const customFields = this.customFieldsEditor.getFields();
                    if (!customFields) {
                        return;
                    }
                    this.character.customFields = customFields;
                    await this.onSubmit(this.character);
                    this.close();
                } catch {
                    
                    new Notice(t('failedToSave', t('character')));
                }
            }, busy => { saveBtn.disabled = busy; });
        saveBtn.addEventListener('click', submitCharacter);
    })(); }

    // Helper to render connections list
    renderConnectionsList(container: HTMLElement) {
        container.empty();
        const connections = this.character.connections || [];

        if (connections.length === 0) {
            container.createEl('p', { text: t('noConnectionsYet'), cls: 'storyteller-modal-list-empty' });
            return;
        }

        connections.forEach((conn, index) => {
            const item = container.createDiv('storyteller-modal-list-item');

            // Accept target/targetId/name shapes and resolve ids to display names
            const targetRef = getRelationshipTargetRef(conn);
            const targetName = resolveEntityRefName(targetRef, this.entityNameIndex);
            const infoSpan = item.createSpan();
            const arrow = resolveDirection(conn) === 'mutual' ? ' ↔ ' : ' → ';
            const endedNote = conn.ended ? `, ${t('relationshipEndedMarker')}` : '';
            infoSpan.setText(`${targetName}${arrow}(${t(conn.type || 'custom')}${endedNote})`);
            if (conn.label) {
                infoSpan.appendText(` - ${conn.label}`);
            }

            new ButtonComponent(item)
                .setClass('storyteller-modal-list-edit')
                .setTooltip(t('editRelationship'))
                .setIcon('pencil')
                .onClick(async () => {
                    const current = this.character.connections?.[index];
                    if (!current) return;
                    const { RelationshipEditorModal } = await import('./RelationshipEditorModal');
                    new RelationshipEditorModal(
                        this.app,
                        this.plugin,
                        connectionForEditing(current, ref => resolveEntityRefName(ref, this.entityNameIndex)),
                        'any',
                        (relationship) => {
                            this.character.connections = replaceConnectionAt(this.character.connections ?? [], index, relationship);
                            this.renderConnectionsList(container);
                        }
                    ).open();
                });

            new ButtonComponent(item)
                .setClass('storyteller-modal-list-remove')
                .setTooltip(t('removeX', targetName))
                .setIcon('cross')
                .onClick(() => {
                    this.character.connections?.splice(index, 1);
                    this.renderConnectionsList(container);
                });
        });
    }

    // Helper to render lists
    renderList(container: HTMLElement, items: string[], type: 'relationship' | 'location' | 'event' | 'character' | 'image' | 'sublocation') {
        container.empty();
        if (!items || items.length === 0) {
            container.createSpan({ text: t('none'), cls: 'storyteller-modal-list-empty' });
            return;
        }
        items.forEach((item, index) => {
            const displayItem = item;
            const itemEl = container.createDiv('storyteller-modal-list-item');
            itemEl.createSpan({ text: displayItem });
            new ButtonComponent(itemEl)
                .setClass('storyteller-modal-list-remove')
                .setTooltip(t('removeX', displayItem))
                .setIcon('cross')
                .onClick(() => {
                    if (type === 'relationship') {
                        this.character.relationships?.splice(index, 1);
                    }
                    this.renderList(container, items, type);
                });
        });
    }
    private hasMultipleEntities(template: Template): boolean {
        let entityCount = 0;
        if (template.entities.characters?.length) entityCount += template.entities.characters.length;
        if (template.entities.locations?.length) entityCount += template.entities.locations.length;
        if (template.entities.events?.length) entityCount += template.entities.events.length;
        if (template.entities.items?.length) entityCount += template.entities.items.length;
        if (template.entities.groups?.length) entityCount += template.entities.groups.length;
        return entityCount > 1;
    }

    private async applyTemplateToCharacter(template: Template): Promise<void> {
        if (!template.entities.characters || template.entities.characters.length === 0) {
            new Notice(t('characterModalThisTemplateDoesNotContain'));
            return;
        }

        const templateChar = template.entities.characters[0];
        await this.applyProcessedTemplateToCharacter(templateChar);
    }

    private async applyTemplateToCharacterWithVariables(template: Template, variableValues: Record<string, TemplateVariableValue>): Promise<void> {
        if (!template.entities.characters || template.entities.characters.length === 0) {
            new Notice(t('characterModalThisTemplateDoesNotContain'));
            return;
        }

        // Get the first character from the template
        let templateChar = template.entities.characters[0];

        // Substitute variables with user-provided values
        const { VariableSubstitution } = await import('../templates/VariableSubstitution');
        const substitutionResult = VariableSubstitution.substituteEntity(
            templateChar,
            variableValues,
            false // non-strict mode
        );
        templateChar = substitutionResult.value;

        if (substitutionResult.warnings.length > 0) {
        	// intentional
            
        }

        // Apply the substituted template
        await this.applyProcessedTemplateToCharacter(templateChar);
    }

    private async applyProcessedTemplateToCharacter(templateChar: TemplateEntity<Character>): Promise<void> {
        const { yamlContent, markdownContent, sectionContent, customYamlFields } = templateChar;

        let fields: Record<string, unknown> = { ...templateChar };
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
                if ('Backstory' in parsedSections) {
                    fields.backstory = parsedSections['Backstory'];
                }
                if ('Traits' in parsedSections) {
                    const rawTraits = parsedSections['Traits'];
                    if (Array.isArray(rawTraits)) {
                        fields.traits = rawTraits;
                    } else if (typeof rawTraits === 'string' && rawTraits.trim()) {
                        fields.traits = rawTraits.split(/[\s,]+/).map(t => t.trim()).filter(t => t.length > 0);
                    } else {
                        fields.traits = [];
                    }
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

        // Apply all fields to the character
        Object.assign(this.character, fields);
        if (Object.keys(allTemplateSections).length > 0) {
            Object.defineProperty(this.character, '_templateSections', {
                value: allTemplateSections,
                enumerable: false,
                writable: true,
                configurable: true
            });
        }
        

        // Clear relationships as they reference template entities
        this.character.relationships = [];
        this.character.connections = [];
        this.character.groups = [];
    }

    /** Renders the D&D stat blocks into a section body. The section supplies the title and collapse. */
    private renderDndStatsSection(sectionBody: HTMLElement): void {
        const ch = this.character;

        const body = sectionBody.createDiv({ cls: 'storyteller-dnd-section-body' });

        // Class / Subclass / Race / Level / Hit Dice row
        const row1 = body.createDiv('storyteller-dnd-row');
        const mkText = (parent: HTMLElement, label: string, get: () => string | undefined, set: (v: string) => void) => {
            const wrap = parent.createDiv('storyteller-dnd-field');
            wrap.createEl('label', { text: label, cls: 'storyteller-dnd-label' });
            const inp = wrap.createEl('input', { attr: { type: 'text', placeholder: label } });
            inp.value = get() ?? '';
            inp.addEventListener('input', () => set(inp.value));
        };
        const mkNum = (parent: HTMLElement, label: string, get: () => number | undefined, set: (v: number | undefined) => void, placeholder?: string) => {
            const wrap = parent.createDiv('storyteller-dnd-field');
            wrap.createEl('label', { text: label, cls: 'storyteller-dnd-label' });
            const inp = wrap.createEl('input', { attr: { type: 'number', placeholder: placeholder ?? label } });
            const v = get();
            inp.value = v != null ? String(v) : '';
            inp.addEventListener('input', () => {
                const n = parseFloat(inp.value);
                set(isNaN(n) ? undefined : n);
            });
            return inp;
        };

        mkText(row1, t('dndClass'), () => ch.dndClass, v => { ch.dndClass = v || undefined; });
        mkText(row1, t('dndSubclass'), () => ch.dndSubclass, v => { ch.dndSubclass = v || undefined; });
        mkText(row1, t('dndRace'), () => ch.dndRace, v => { ch.dndRace = v || undefined; });
        mkNum(row1, t('dndLevel'), () => ch.dndLevel, v => { ch.dndLevel = v; });
        mkText(row1, t('dndHitDice'), () => ch.dndHitDice, v => { ch.dndHitDice = v || undefined; });

        // Ability score grid (STR DEX CON INT WIS CHA)
        body.createEl('label', { text: t('characterModalAbilityScores'), cls: 'storyteller-dnd-label' });
        const statGrid = body.createDiv('storyteller-dnd-stat-grid');

        const STATS: Array<[string, keyof typeof ch & `dnd${'Str'|'Dex'|'Con'|'Int'|'Wis'|'Cha'}`]> = [
            ['STR', 'dndStr'], ['DEX', 'dndDex'], ['CON', 'dndCon'],
            ['INT', 'dndInt'], ['WIS', 'dndWis'], ['CHA', 'dndCha']
        ];

        for (const [label, field] of STATS) {
            const cell = statGrid.createDiv('storyteller-dnd-stat-cell');
            cell.createDiv({ cls: 'storyteller-dnd-stat-name', text: dndTermLabel(label) });
            const inp = cell.createEl('input', { attr: { type: 'number', min: '1', max: '30', placeholder: '10' } });
            const score = ch[field];
            inp.value = score != null ? String(score) : '';

            const modEl = cell.createDiv({ cls: 'storyteller-dnd-stat-modifier' });
            const updateMod = (val: number | undefined) => {
                if (val != null) {
                    const mod = Math.floor((val - 10) / 2);
                    modEl.textContent = mod >= 0 ? `+${mod}` : String(mod);
                } else {
                    modEl.textContent = '';
                }
            };
            updateMod(score);

            inp.addEventListener('input', () => {
                const n = parseFloat(inp.value);
                const v = isNaN(n) ? undefined : n;
                ch[field] = v;
                updateMod(v);
            });
        }

        // HP / AC / Speed / Prof Bonus row
        const row2 = body.createDiv('storyteller-dnd-row');
        mkNum(row2, t('dndMaxHp'), () => ch.dndMaxHp, v => { ch.dndMaxHp = v; });
        mkNum(row2, t('characterModalCurrentHp'), () => ch.dndCurrentHp, v => { ch.dndCurrentHp = v; });
        mkNum(row2, t('dndTempHp'), () => ch.dndTempHp, v => { ch.dndTempHp = v; });
        mkNum(row2, t('dndAc'), () => ch.dndAc, v => { ch.dndAc = v; });
        mkNum(row2, t('dndSpeed'), () => ch.dndSpeed, v => { ch.dndSpeed = v; });
        mkNum(row2, t('dndProfBonus'), () => ch.dndProficiencyBonus, v => { ch.dndProficiencyBonus = v; });

        // Conditions chip input
        const mkChips = (parent: HTMLElement, label: string, get: () => string[] | undefined, set: (v: string[]) => void, suggestions: string[]) => {
            parent.createEl('label', { text: label, cls: 'storyteller-dnd-label' });
            const chipWrap = parent.createDiv('storyteller-dnd-chips');
            let current = [...(get() ?? [])];
            const render = () => {
                chipWrap.empty();
                for (const val of current) {
                    const chip = chipWrap.createSpan({ cls: 'storyteller-dnd-condition', text: dndTermLabel(val) });
                    chip.setCssStyles({ cursor: 'pointer' });
                    chip.setAttribute('title', t('campaignClickToRemove'));
                    chip.addEventListener('click', () => { current = current.filter(v => v !== val); set(current); render(); });
                }
                // Quick-add select
                const sel = chipWrap.createEl('select', { cls: 'storyteller-dnd-chip-add' });
                sel.createEl('option', { value: '', text: t('characterModalAdd') });
                for (const s of suggestions) if (!current.includes(s)) sel.createEl('option', { value: s, text: dndTermLabel(s) });
                sel.addEventListener('change', () => { if (sel.value) { current = [...current, sel.value]; set(current); render(); } });
            };
            render();
        };

        const CONDITIONS = ['Blinded', 'Charmed', 'Deafened', 'Exhaustion', 'Frightened', 'Grappled',
            'Incapacitated', 'Invisible', 'Paralyzed', 'Petrified', 'Poisoned', 'Prone',
            'Restrained', 'Stunned', 'Unconscious'];
        const SKILLS = ['Acrobatics', 'Animal Handling', 'Arcana', 'Athletics', 'Deception', 'History',
            'Insight', 'Intimidation', 'Investigation', 'Medicine', 'Nature', 'Perception',
            'Performance', 'Persuasion', 'Religion', 'Sleight of Hand', 'Stealth', 'Survival'];
        const SAVES = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];

        mkChips(body, t('dndConditions'), () => ch.dndConditions, v => { ch.dndConditions = v.length ? v : undefined; }, CONDITIONS);
        mkChips(body, t('characterModalSkillProficiencies'), () => ch.dndSkillProficiencies, v => { ch.dndSkillProficiencies = v.length ? v : undefined; }, SKILLS);
        mkChips(body, t('characterModalSavingThrowProficiencies'), () => ch.dndSavingThrowProficiencies, v => { ch.dndSavingThrowProficiencies = v.length ? v : undefined; }, SAVES);
    }

    /**
     * Group membership is keyed by the character's id. A new character gets its
     * id here, before the first group write, so the membership recorded now is
     * the one a later removal (after the note is saved) looks for.
     */
    private ensureCharacterId(): string {
        if (!this.character.id) {
            this.character.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        }
        return this.character.id;
    }

    private refresh(): void {
        // Refresh the modal by reopening it
        void this.onOpen();
    }

    onClose() {
        this.groupSelector.dispose();
        this.contentEl.empty();
    }
}

