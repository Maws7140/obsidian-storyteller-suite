 
import { enumLabel } from '../i18n/enumLabels';
import { App, Setting, Notice, parseYaml, setIcon } from 'obsidian';
import {
    CampaignEffectTarget,
    CampaignItemEffect,
    CampaignItemEffectType,
    Character,
    CompendiumEntry,
    Group,
    Location,
    PlotItem,
    Scene,
} from '../types';
import StorytellerSuitePlugin from '../main';
import { addImageSelectionButtons } from '../utils/ImageSelectionHelper';
import { parseSectionsFromMarkdown } from '../yaml/EntitySections';
import { t, tPlural } from '../i18n/strings';
import { CharacterSuggestModal } from './CharacterSuggestModal';
import { LocationSuggestModal } from './LocationSuggestModal';
import { EventSuggestModal } from './EventSuggestModal';
import { TemplatePickerModal } from './TemplatePickerModal';
import type { Template, TemplateEntity, TemplateVariableValue } from '../templates/TemplateTypes';
import { EntityCustomFieldsEditor, customFieldEditorOptions } from './entity/EntityCustomFieldsEditor';
import { EntityGroupSelector } from './entity/EntityGroupSelector';
import { ResponsiveModal } from './ResponsiveModal';
import { confirmWithModal } from './ui/ConfirmModal';
import { isModalFieldVisible, seedDefaultCustomFields } from './entity/ModalFieldVisibility';
import { createCollapsibleModalSection } from './entity/CollapsibleModalSection';

export type PlotItemModalSubmitCallback = (item: PlotItem) => Promise<void>;
export type PlotItemModalDeleteCallback = (item: PlotItem) => Promise<void>;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class PlotItemModal extends ResponsiveModal {
    item: PlotItem;
    plugin: StorytellerSuitePlugin;
    onSubmit: PlotItemModalSubmitCallback;
    onDelete?: PlotItemModalDeleteCallback;
    isNew: boolean;
    private readonly customFieldsEditor: EntityCustomFieldsEditor;
    private readonly groupSelector: EntityGroupSelector;

    constructor(app: App, plugin: StorytellerSuitePlugin, item: PlotItem | null, onSubmit: PlotItemModalSubmitCallback, onDelete?: PlotItemModalDeleteCallback) {
        super(app);
        this.plugin = plugin;
        this.isNew = item === null;
        
        const initialItem: PlotItem = item ? { ...item } : {
            id: '',
            filePath: '',
            name: '',
            isPlotCritical: false,
            pastOwners: [],
            associatedEvents: [],
            customFields: {}
        };

        if (!Array.isArray(initialItem.pastOwners)) initialItem.pastOwners = [];
        if (!Array.isArray(initialItem.associatedEvents)) initialItem.associatedEvents = [];
        if (!initialItem.customFields) initialItem.customFields = {};
        // Recurring fields the user configured are laid out ready to fill in.
        // Only on creation — seeding an existing item would resurrect a field
        // they had deliberately removed from it.
        if (this.isNew) {
            initialItem.customFields = seedDefaultCustomFields(
                initialItem.customFields,
                plugin.getSeedableDefaultCustomFields('item')
            );
        }
        if (!Array.isArray(initialItem.groups)) initialItem.groups = []; // Ensure groups array is initialized
        if (!Array.isArray(initialItem.magicSystems)) initialItem.magicSystems = [];
        if (!Array.isArray(initialItem.linkedCharacters)) initialItem.linkedCharacters = [];
        if (!Array.isArray(initialItem.linkedEconomies)) initialItem.linkedEconomies = [];
        if (!Array.isArray(initialItem.linkedCultures)) initialItem.linkedCultures = [];
        if (!Array.isArray(initialItem.campaignItemEffects)) initialItem.campaignItemEffects = [];
        initialItem.campaignItemEffects = initialItem.campaignItemEffects.map(effect => ({
            ...effect,
            id: effect.id || this.createCampaignEffectId(),
        }));

        this.item = initialItem;
        this.customFieldsEditor = new EntityCustomFieldsEditor(this.app, 'item', this.item.customFields,
            customFieldEditorOptions(this.plugin, 'item', () => this.item));
        this.groupSelector = new EntityGroupSelector({
            plugin: this.plugin,
            description: t('assignItemToGroupsDesc'),
            getSelectedGroupIds: () => this.item.groups,
            setSelectedGroupIds: groupIds => {
                this.item.groups = groupIds;
            },
            loadSelectedGroupIds: async () => {
                const identifier = this.item.id || this.item.name;
                const items = await this.plugin.listPlotItems();
                return (items.find(item => (item.id || item.name) === identifier)?.groups || this.item.groups || []);
            },
            persistAdd: async groupId => {
                const itemId = this.item.id || this.item.name;
                await this.plugin.addMemberToGroup(groupId, 'item', itemId);
            },
            persistRemove: async groupId => {
                const itemId = this.item.id || this.item.name;
                await this.plugin.removeMemberFromGroup(groupId, 'item', itemId);
            }
        });
        this.onSubmit = onSubmit;
        this.onDelete = onDelete;
        this.modalEl.addClass('storyteller-item-modal');
    }

    onOpen() { void (async () => {
        super.onOpen();
        const { contentEl, footerEl } = this.createStructuredModalLayout();
        contentEl.createEl('h2', { text: this.isNew ? t('createItem') : `${t('edit')} ${this.item.name}` });

        // Fields the user switched off in settings are skipped entirely.
        // Values already saved on the item are left untouched.
        const shows = (fieldKey: string): boolean =>
            isModalFieldVisible(this.plugin.settings.hiddenModalFields, 'item', fieldKey);

        // Auto-apply default template for new items
        if (this.isNew && !this.item.name) {
            const defaultTemplateId = this.plugin.settings.defaultTemplates?.['item'];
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
                                            await this.applyTemplateToItemWithVariables(defaultTemplate, variableValues);
                                            new Notice(t('sceneDefaultTemplateApplied'));
                                            this.refresh();
                                        } catch {
                                            
                                            new Notice(t('sceneDefaultTemplateError'));
                                        }
                                        resolve();
                                    })(); },
                                    resolve
                                ).open();
                            });
                        });
                    } else {
                        // No variables, apply directly
                        try {
                            await this.applyTemplateToItem(defaultTemplate);
                            new Notice(t('sceneDefaultTemplateApplied'));
                        } catch {
                            
                            new Notice(t('sceneDefaultTemplateError'));
                        }
                    }
                }
            }
        }

        // --- Template Selector (for new items) ---
        if (this.isNew) {
            new Setting(contentEl)
                .setName(t('sceneStartFromTemplate'))
                .setDesc(t('plotItemModalOptionallyStartWithAPre'))
                .addButton(button => button
                    .setButtonText(t('sceneChooseTemplate'))
                    .setTooltip(t('plotItemModalSelectAnItemTemplate'))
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
                                                        await this.applyTemplateToItemWithVariables(template, variableValues);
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
                                    await this.applyTemplateToItem(template);
                                    this.refresh();
                                    new Notice(t('templateApplied', template.name));
                                }
                            })(); },
                            'item'
                        ).open();
                    })
                );
        }

        new Setting(contentEl)
            .setName(t('name'))
            .setDesc(t('name'))
            .addText(text => text
                .setPlaceholder(t('enterItemName'))
                .setValue(this.item.name)
                .onChange(value => this.item.name = value)
                .inputEl.addClass('storyteller-modal-input-large')
            );

        new Setting(contentEl)
            .setName(t('plotCritical'))
            .setDesc(t('plotCritical'))
            .addToggle(toggle => toggle
                .setValue(this.item.isPlotCritical)
                .onChange(value => this.item.isPlotCritical = value)
            );
        
        if (shows('profileImage')) {
        const profileImageSetting = new Setting(contentEl)
            .setName(t('itemImage'))
            .setDesc('')
            .then(setting => {
                setting.descEl.addClass('storyteller-modal-setting-vertical');
            });
        
        const imagePathDesc = profileImageSetting.descEl.createEl('small', { 
            text: t('currentValue', this.item.profileImagePath || t('none')) 
        });
        
        // Add image selection buttons (Gallery, Upload, Vault, Clear)
        addImageSelectionButtons(
            profileImageSetting,
            this.app,
            this.plugin,
            {
                currentPath: this.item.profileImagePath,
                onSelect: (path) => {
                    this.item.profileImagePath = path;
                },
                descriptionEl: imagePathDesc
            }
        );
        }

        if (shows('description')) new Setting(contentEl)
            .setName(t('description'))
            .setClass('storyteller-modal-setting-vertical')
            .addTextArea(text => {
                text.setPlaceholder(t('itemDescriptionPh'))
                    .setValue(this.item.description || '')
                    .onChange(value => this.item.description = value || undefined);
                text.inputEl.rows = 4;
            });
        
        // Typed fields come straight after the core fields.
        this.customFieldsEditor.setFields(this.item.customFields);
        this.renderDefinedFieldsSection(contentEl);

        const historyBody = shows('history')
            ? createCollapsibleModalSection(contentEl, {
                title: t('history'),
                description: t('plotItemModalWhereThisItemCameFrom'),
                icon: 'book-open',
                open: Boolean(this.item.history),
            })
            : null;
        if (historyBody && shows('history')) new Setting(historyBody)
            .setName(t('history'))
            .setClass('storyteller-modal-setting-vertical')
            .addTextArea(text => {
                text.setPlaceholder(t('itemHistoryPh'))
                    .setValue(this.item.history || '')
                    .onChange(value => this.item.history = value || undefined);
                text.inputEl.rows = 6;
            });

        const ownVisible = ['owners', 'creator', 'quantity', 'pastOwners', 'location', 'whereToFind'].some(k => shows(k));
        const ownBody = ownVisible
            ? createCollapsibleModalSection(contentEl, {
                title: t('plotItemModalOwnershipAndLocation'),
                description: t('plotItemModalWhoHoldsThisItemHow'),
                icon: 'hand-coins',
                open: Boolean(
                    this.item.owners?.length || this.item.creator || this.item.quantity !== undefined
                    || this.item.pastOwners?.length || this.item.currentLocation || this.item.whereToFind
                ),
            })
            : null;
        if (!Array.isArray(this.item.owners)) this.item.owners = [];
        if (ownBody && shows('owners') && this.item.owners.length > 0 && this.item.currentLocation) {
            ownBody.createEl('p', {
                cls: 'storyteller-modal-hint storyteller-item-owner-location-warning',
                text: tPlural('itemOwnerLocationHintOne', 'itemOwnerLocationHintOther', this.item.owners.length, this.item.owners.join(', '), this.item.currentLocation),
            });
        }

        // --- Current owners ---
        if (ownBody && shows('owners')) {
        ownBody.createEl('p', {
            cls: 'storyteller-modal-hint',
            text: t('plotItemModalAnItemThatExistsIn')
        });
        const ownersContainer = ownBody.createDiv('storyteller-current-owners-container');
        const renderOwners = () => {
            ownersContainer.empty();
            if (this.item.owners && this.item.owners.length > 0) {
                const listDiv = ownersContainer.createDiv('storyteller-tags-list');
                this.item.owners.forEach((owner, idx) => {
                    const tag = listDiv.createSpan({ text: owner, cls: 'storyteller-tag' });
                    const removeBtn = tag.createSpan({ text: ' ×', cls: 'remove-tag-btn' });
                    removeBtn.onclick = () => {
                        this.item.owners!.splice(idx, 1);
                        renderOwners();
                    };
                });
            } else {
                ownersContainer.createEl('p', { text: t('none'), cls: 'storyteller-modal-hint' });
            }
            new Setting(ownersContainer)
                .addButton(btn => btn
                    .setButtonText(t('addOwner'))
                    .setIcon('user-plus')
                    .onClick(() => {
                        new CharacterSuggestModal(this.app, this.plugin, (char) => {
                            if (!Array.isArray(this.item.owners)) this.item.owners = [];
                            if (this.item.owners.includes(char.name)) {
                                new Notice(t('plotItemModal0AlreadyOwnsThisItem', char.name));
                                return;
                            }
                            if (this.item.currentLocation && this.item.owners.length === 0) {
                                new Notice(
                                    t('itemAtLocationAssignOwner', this.item.name || t('thisItem'), this.item.currentLocation),
                                    7000
                                );
                            }
                            this.item.owners.push(char.name);
                            renderOwners();
                        }).open();
                    })
                );
        };
        renderOwners();
        }

        // --- Creator ---
        if (ownBody && shows('creator')) new Setting(ownBody)
            .setName(t('creator'))
            .setDesc(this.item.creator ? `${t('creator')}: ${this.item.creator}` : t('creatorDesc'))
            .addButton(btn => btn
                .setButtonText(t('selectCreator'))
                .setIcon('hammer')
                .onClick(() => {
                    new CharacterSuggestModal(this.app, this.plugin, (char) => {
                        this.item.creator = char.name;
                        void this.onOpen();
                    }).open();
                })
            )
            .addExtraButton(btn => btn
                .setIcon('cross')
                .setTooltip(t('clearCreator'))
                .onClick(() => {
                    this.item.creator = undefined;
                    void this.onOpen();
                })
            );

        // --- Quantity ---
        if (ownBody && shows('quantity')) new Setting(ownBody)
            .setName(t('quantity'))
            .setDesc(t('quantityDesc'))
            .addText(text => {
                text.inputEl.type = 'number';
                text.inputEl.min = '1';
                text.setPlaceholder('1')
                    .setValue(this.item.quantity !== undefined ? String(this.item.quantity) : '')
                    .onChange(value => {
                        const trimmed = value.trim();
                        if (trimmed === '') {
                            this.item.quantity = undefined;
                            return;
                        }
                        const parsed = Number(trimmed);
                        this.item.quantity = Number.isFinite(parsed) && parsed > 0
                            ? Math.floor(parsed)
                            : undefined;
                    });
            });
        // --- Past Owners ---
        if (ownBody && shows('pastOwners')) {
        const pastOwnersContainer = ownBody.createDiv('storyteller-past-owners-container');
        const renderPastOwners = () => {
            pastOwnersContainer.empty();
            if (this.item.pastOwners && this.item.pastOwners.length > 0) {
                const listDiv = pastOwnersContainer.createDiv('storyteller-tags-list');
                this.item.pastOwners.forEach((owner, idx) => {
                    const tag = listDiv.createSpan({ text: owner, cls: 'storyteller-tag' });
                    const removeBtn = tag.createSpan({ text: ' ×', cls: 'remove-tag-btn' });
                    removeBtn.onclick = () => {
                        this.item.pastOwners!.splice(idx, 1);
                        renderPastOwners();
                    };
                });
            }
            new Setting(pastOwnersContainer)
                .addButton(btn => btn
                    .setButtonText(t('addPastOwner'))
                    .setIcon('user-plus')
                    .onClick(() => {
                        new CharacterSuggestModal(this.app, this.plugin, (char) => {
                            if (!Array.isArray(this.item.pastOwners)) this.item.pastOwners = [];
                            if (!this.item.pastOwners.includes(char.name)) {
                                this.item.pastOwners.push(char.name);
                            }
                            renderPastOwners();
                        }).open();
                    })
                );
        };
        renderPastOwners();
        }

        if (ownBody && shows('location')) new Setting(ownBody)
            .setName(t('currentLocation'))
            .setDesc(`${t('currentLocation')}: ${this.item.currentLocation || t('none')}`)
            .addButton(btn => btn
                .setButtonText(t('selectLocation'))
                .onClick(() => {
                    new LocationSuggestModal(this.app, this.plugin, (loc) => {
                        const owners = this.item.owners ?? [];
                        if (owners.length > 0 && loc) {
                            new Notice(
                                t('itemOwnedAssignLocation', this.item.name || t('thisItem'), owners.join(', ')),
                                7000
                            );
                        }
                        this.item.currentLocation = loc ? loc.name : undefined;
                        void this.onOpen(); // Re-render to update the description
                    }).open();
                })
            );
            

        if (ownBody && shows('whereToFind')) new Setting(ownBody)
            .setName(t('whereToFind'))
            .setClass('storyteller-modal-setting-vertical')
            .addTextArea(text => {
                text.setPlaceholder(t('plotItemModalWhereCopiesOfThisItem'))
                    .setValue(this.item.whereToFind || '')
                    .onChange(value => this.item.whereToFind = value || undefined);
                text.inputEl.rows = 4;
            });

        const storyVisible = shows('associatedEvents') || shows('associatedCharacters');
        const storyBody = storyVisible
            ? createCollapsibleModalSection(contentEl, {
                title: t('plotItemModalStoryLinks'),
                description: t('plotItemModalEventsAndCharactersTiedTo'),
                icon: 'link',
                open: Boolean(this.item.associatedEvents?.length || this.item.linkedCharacters?.length),
            })
            : null;

        // --- Associated Events ---
        if (storyBody && shows('associatedEvents')) {
        const assocEventsContainer = storyBody.createDiv('storyteller-assoc-events-container');
        const renderAssocEvents = () => {
            assocEventsContainer.empty();
            if (this.item.associatedEvents && this.item.associatedEvents.length > 0) {
                const listDiv = assocEventsContainer.createDiv('storyteller-tags-list');
                this.item.associatedEvents.forEach((eventName, idx) => {
                    const tag = listDiv.createSpan({ text: eventName, cls: 'storyteller-tag' });
                    const removeBtn = tag.createSpan({ text: ' ×', cls: 'remove-tag-btn' });
                    removeBtn.onclick = () => {
                        this.item.associatedEvents!.splice(idx, 1);
                        renderAssocEvents();
                    };
                });
            }
            new Setting(assocEventsContainer)
                .addButton(btn => btn
                    .setButtonText(t('addAssociatedEvent'))
                    .setIcon('calendar-plus')
                    .onClick(() => {
                        new EventSuggestModal(this.app, this.plugin, (evt) => {
                            if (!Array.isArray(this.item.associatedEvents)) this.item.associatedEvents = [];
                            if (!this.item.associatedEvents.includes(evt.name)) {
                                this.item.associatedEvents.push(evt.name);
                            }
                            renderAssocEvents();
                        }).open();
                    })
                );
        };
        renderAssocEvents();
        }

        // --- Associated Characters (multiple owners/associations) ---
        if (storyBody && shows('associatedCharacters')) {
        storyBody.createEl('p', {
            cls: 'storyteller-modal-hint',
            text: t('plotItemModalCharactersWithAClaimOr')
        });
        if (!Array.isArray(this.item.linkedCharacters)) this.item.linkedCharacters = [];
        const charChips = storyBody.createDiv('storyteller-linked-chips');
        const renderCharChips = () => {
            charChips.empty();
            for (const name of (this.item.linkedCharacters ?? [])) {
                const chip = charChips.createSpan({ cls: 'storyteller-linked-chip' });
                chip.createSpan({ text: name });
                const rm = chip.createEl('button', { cls: 'storyteller-chip-remove', attr: { 'aria-label': t('campaignRemove') } });
                setIcon(rm, 'x');
                rm.addEventListener('click', () => {
                    this.item.linkedCharacters = this.item.linkedCharacters!.filter(n => n !== name);
                    renderCharChips();
                });
            }
        };
        renderCharChips();
        const allCharsForItem = await this.plugin.listCharacters();
        new Setting(storyBody)
            .setName(t('plotItemModalAddAssociatedCharacter'))
            .addDropdown(dd => {
                dd.addOption('', t('compendiumEntryModalSelectCharacter'));
                allCharsForItem.forEach(c => { dd.addOption(c.name, c.name); });
                dd.onChange(val => {
                    if (val && !(this.item.linkedCharacters ?? []).includes(val)) {
                        if (!Array.isArray(this.item.linkedCharacters)) this.item.linkedCharacters = [];
                        this.item.linkedCharacters.push(val);
                        renderCharChips();
                    }
                    dd.setValue('');
                });
            });

        }

        const magicBody = createCollapsibleModalSection(contentEl, {
            title: t('plotItemModalMagicAndValue'),
            description: t('plotItemModalMagicSystemsMagicalPropertiesAnd'),
            icon: 'sparkles',
            open: Boolean(
                this.item.magicSystems?.length || this.item.magicProperties || this.item.economicValue
                || this.item.linkedEconomies?.length
            ),
        });
        // --- Magic Systems ---
        magicBody.createEl('h4', { text: t('compendiumEntryModalMagicSystems') });
        if (!Array.isArray(this.item.magicSystems)) this.item.magicSystems = [];
        const magicChips = magicBody.createDiv('storyteller-linked-chips');
        const renderMagicChips = () => {
            magicChips.empty();
            for (const name of (this.item.magicSystems ?? [])) {
                const chip = magicChips.createSpan({ cls: 'storyteller-linked-chip' });
                chip.createSpan({ text: name });
                const rm = chip.createEl('button', { cls: 'storyteller-chip-remove', attr: { 'aria-label': t('campaignRemove') } });
                setIcon(rm, 'x');
                rm.addEventListener('click', () => {
                    this.item.magicSystems = this.item.magicSystems!.filter(n => n !== name);
                    renderMagicChips();
                });
            }
        };
        renderMagicChips();
        const allMagicSystems = await this.plugin.listMagicSystems();
        new Setting(magicBody)
            .setName(t('compendiumEntryModalAddMagicSystem'))
            .addDropdown(dd => {
                dd.addOption('', t('compendiumEntryModalSelectMagicSystem'));
                allMagicSystems.forEach(m => { dd.addOption(m.name, m.name); });
                dd.onChange(val => {
                    if (val && !(this.item.magicSystems ?? []).includes(val)) {
                        if (!Array.isArray(this.item.magicSystems)) this.item.magicSystems = [];
                        this.item.magicSystems.push(val);
                        renderMagicChips();
                    }
                    dd.setValue('');
                });
            });

        // --- Magic Properties ---
        new Setting(magicBody)
            .setName(t('plotItemModalMagicProperties'))
            .setDesc(t('plotItemModalMagicalEffectsAbilitiesAndLore'))
            .setClass('storyteller-modal-setting-vertical')
            .addTextArea(text => {
                text.setValue(this.item.magicProperties || '')
                    .onChange(value => { this.item.magicProperties = value || undefined; });
                text.inputEl.rows = 4;
                text.inputEl.setCssStyles({ width: '100%' });
            });

        // --- Economic Value ---
        new Setting(magicBody)
            .setName(t('plotItemModalValue'))
            .setDesc(t('plotItemModalMonetaryOrTradeValueE'))
            .addText(text => {
                text.setValue(this.item.economicValue || '')
                    .onChange(value => { this.item.economicValue = value || undefined; });
                text.inputEl.placeholder = t('plotItemModal500gp');
            });
        if (!Array.isArray(this.item.linkedEconomies)) this.item.linkedEconomies = [];
        const econChips = magicBody.createDiv('storyteller-linked-chips');
        const renderEconChips = () => {
            econChips.empty();
            for (const name of (this.item.linkedEconomies ?? [])) {
                const chip = econChips.createSpan({ cls: 'storyteller-linked-chip' });
                chip.createSpan({ text: name });
                const rm = chip.createEl('button', { cls: 'storyteller-chip-remove', attr: { 'aria-label': t('campaignRemove') } });
                setIcon(rm, 'x');
                rm.addEventListener('click', () => {
                    this.item.linkedEconomies = this.item.linkedEconomies!.filter(n => n !== name);
                    renderEconChips();
                });
            }
        };
        renderEconChips();
        const allEconomies = await this.plugin.listEconomies();
        new Setting(magicBody)
            .setName(t('plotItemModalTradedInEconomy'))
            .addDropdown(dd => {
                dd.addOption('', t('characterModalSelectEconomy'));
                allEconomies.forEach(e => { dd.addOption(e.name, e.name); });
                dd.onChange(val => {
                    if (val && !(this.item.linkedEconomies ?? []).includes(val)) {
                        if (!Array.isArray(this.item.linkedEconomies)) this.item.linkedEconomies = [];
                        this.item.linkedEconomies.push(val);
                        renderEconChips();
                    }
                    dd.setValue('');
                });
            });

        const worldBody = createCollapsibleModalSection(contentEl, {
            title: t('characterModalWorldBuilding'),
            description: t('plotItemModalCulturalMeaningAndTheGroups'),
            icon: 'globe',
            open: Boolean(this.item.culturalSignificance || this.item.linkedCultures?.length || this.item.groups?.length),
        });
        // --- Cultural Significance ---
        new Setting(worldBody)
            .setName(t('plotItemModalSignificance'))
            .setDesc(t('plotItemModalCulturalImportanceSymbolismAndMeaning'))
            .setClass('storyteller-modal-setting-vertical')
            .addTextArea(text => {
                text.setValue(this.item.culturalSignificance || '')
                    .onChange(value => { this.item.culturalSignificance = value || undefined; });
                text.inputEl.rows = 3;
                text.inputEl.setCssStyles({ width: '100%' });
            });
        if (!Array.isArray(this.item.linkedCultures)) this.item.linkedCultures = [];
        const cultChips = worldBody.createDiv('storyteller-linked-chips');
        const renderCultChips = () => {
            cultChips.empty();
            for (const name of (this.item.linkedCultures ?? [])) {
                const chip = cultChips.createSpan({ cls: 'storyteller-linked-chip' });
                chip.createSpan({ text: name });
                const rm = chip.createEl('button', { cls: 'storyteller-chip-remove', attr: { 'aria-label': t('campaignRemove') } });
                setIcon(rm, 'x');
                rm.addEventListener('click', () => {
                    this.item.linkedCultures = this.item.linkedCultures!.filter(n => n !== name);
                    renderCultChips();
                });
            }
        };
        renderCultChips();
        const allCultures = await this.plugin.listCultures();
        new Setting(worldBody)
            .setName(t('plotItemModalSignificantToCulture'))
            .addDropdown(dd => {
                dd.addOption('', t('characterModalSelectCulture'));
                allCultures.forEach(c => { dd.addOption(c.name, c.name); });
                dd.onChange(val => {
                    if (val && !(this.item.linkedCultures ?? []).includes(val)) {
                        if (!Array.isArray(this.item.linkedCultures)) this.item.linkedCultures = [];
                        this.item.linkedCultures.push(val);
                        renderCultChips();
                    }
                    dd.setValue('');
                });
            });

        // --- Groups ---
        if (shows('groups')) {
            worldBody.createEl('h4', { text: t('groups') });
            const groupSelectorContainer = worldBody.createDiv('storyteller-group-selector-container');
            this.groupSelector.attach(groupSelectorContainer);
        }


        // --- Campaign Use ---
        if (shows('campaignUse')) {
        const isCampaignExpanded = !!(
            this.item.itemType || this.item.itemRarity || this.item.consumedOnUse ||
            this.item.campaignEffect || this.item.grantsFlag ||
            this.item.navigatesToScene || this.item.useRequiresLocation || this.item.useRequiresFlag ||
            (this.item.campaignItemEffects?.length ?? 0) > 0
        );
        const campaignSection = createCollapsibleModalSection(contentEl, {
            title: t('plotItemModalCampaignUse'),
            description: t('plotItemModalWhatHappensWhenThisItem'),
            icon: 'swords',
            open: isCampaignExpanded,
        });
        const campaignHdr = campaignSection.createDiv('storyteller-campaign-use-header');
        const campaignToggle = campaignHdr.createEl('button', { cls: 'storyteller-campaign-use-toggle' });
        const campaignBody = campaignSection.createDiv('storyteller-campaign-use-body');
        if (!isCampaignExpanded) campaignBody.hide();
        campaignToggle.textContent = isCampaignExpanded ? t('eraListModalHide') : t('campaignShow');
        campaignToggle.addEventListener('click', () => {
            if (campaignBody.isShown()) { campaignBody.hide(); campaignToggle.textContent = t('campaignShow'); }
            else { campaignBody.show(); campaignToggle.textContent = t('eraListModalHide'); }
        });

        campaignSection.createEl('p', {
            cls: 'storyteller-modal-hint',
            text: t('plotItemModalDefineWhatHappensWhenThis'),
        });

        new Setting(campaignBody)
            .setName(t('plotItemModalItemType'))
            .setDesc(t('plotItemModalDDItemCategory'))
            .addDropdown(dd => {
                dd.addOption('', t('campaignNoneOption'));
                for (const t of ['weapon', 'armor', 'consumable', 'tool', 'key', 'treasure', 'other']) {
                    dd.addOption(t, enumLabel('itemType', t));
                }
                dd.setValue(this.item.itemType ?? '');
                dd.onChange(v => { this.item.itemType = (v || undefined) as PlotItem['itemType']; });
            });

        new Setting(campaignBody)
            .setName(t('rarity'))
            .setDesc(t('plotItemModalDDRarityTier'))
            .addDropdown(dd => {
                dd.addOption('', t('campaignNoneOption'));
                for (const r of ['common', 'uncommon', 'rare', 'very rare', 'legendary', 'artifact']) {
                    dd.addOption(r, enumLabel('rarity', r));
                }
                dd.setValue(this.item.itemRarity ?? '');
                dd.onChange(v => { this.item.itemRarity = (v || undefined) as PlotItem['itemRarity']; });
            });

        new Setting(campaignBody)
            .setName(t('plotItemModalConsumedOnUse'))
            .setDesc(t('plotItemModalRemoveFromPartyInventoryWhen'))
            .addToggle(t => t.setValue(this.item.consumedOnUse ?? false).onChange(v => { this.item.consumedOnUse = v; }));

        new Setting(campaignBody)
            .setName(t('plotItemModalUseEffect'))
            .setDesc(t('plotItemModalDmDescriptionShownWhenThis'))
            .addTextArea(ta => {
                ta.setValue(this.item.campaignEffect ?? '')
                    .onChange(v => { this.item.campaignEffect = v || undefined; });
                ta.inputEl.rows = 3;
                ta.inputEl.setCssStyles({ width: '100%' });
            });

        new Setting(campaignBody)
            .setName(t('plotItemModalSetsFlagOnUse'))
            .setDesc(t('plotItemModalSessionFlagToSetWhen'))
            .addText(t => {
                t.setPlaceholder('Flag-name')
                    .setValue(this.item.grantsFlag ?? '')
                    .onChange(v => { this.item.grantsFlag = v.trim() || undefined; });
            });

        const [allScenesForItem, allLocsForItem, allCampaignChars, allItemsForEffects, allCompendiumEntries] = await Promise.all([
            this.plugin.listScenes().catch(() => [] as Scene[]),
            this.plugin.listLocations().catch(() => [] as Location[]),
            this.plugin.listCharacters().catch(() => [] as Character[]),
            this.plugin.listPlotItems().catch(() => [] as PlotItem[]),
            this.plugin.listCompendiumEntries().catch(() => [] as CompendiumEntry[]),
        ]);
        const allGroupsForEffects = this.plugin.getGroups().slice();
        allScenesForItem.sort((a, b) => a.name.localeCompare(b.name));
        allLocsForItem.sort((a, b) => a.name.localeCompare(b.name));
        allCampaignChars.sort((a, b) => a.name.localeCompare(b.name));
        allItemsForEffects.sort((a, b) => a.name.localeCompare(b.name));
        allCompendiumEntries.sort((a, b) => a.name.localeCompare(b.name));
        allGroupsForEffects.sort((a, b) => a.name.localeCompare(b.name));

        const sceneWrap = campaignBody.createDiv();
        new Setting(sceneWrap)
            .setName(t('plotItemModalNavigatesToScene'))
            .setDesc(t('plotItemModalOpenThisSceneWhenItem'))
            .addDropdown(dd => {
                dd.addOption('', t('campaignNoneOption'));
                for (const s of allScenesForItem) {
                    dd.addOption(s.name, s.name);
                }
                dd.setValue(this.item.navigatesToScene ?? '');
                dd.onChange(v => { this.item.navigatesToScene = v || undefined; });
            });

        const locWrap = campaignBody.createDiv();
        new Setting(locWrap)
            .setName(t('plotItemModalCanOnlyBeUsedAt'))
            .setDesc(t('plotItemModalLocationNameWhereThisItem'))
            .addDropdown(dd => {
                dd.addOption('', t('plotItemModalAnywhere'));
                for (const l of allLocsForItem) {
                    dd.addOption(l.name, l.name);
                }
                dd.setValue(this.item.useRequiresLocation ?? '');
                dd.onChange(v => { this.item.useRequiresLocation = v || undefined; });
            });

        new Setting(campaignBody)
            .setName(t('plotItemModalRequiresFlagToUse'))
            .setDesc(t('plotItemModalSessionFlagThatMustBe'))
            .addText(t => {
                t.setPlaceholder('Flag-name')
                    .setValue(this.item.useRequiresFlag ?? '')
                    .onChange(v => { this.item.useRequiresFlag = v.trim() || undefined; });
            });

        campaignBody.createEl('h4', { text: t('plotItemModalAdvancedEffects') });
        campaignBody.createEl('p', {
            cls: 'storyteller-modal-hint',
            text: t('plotItemModalChainItemEffectsIntoParty'),
        });
        this.renderCampaignItemEffectsEditor(campaignBody, {
            scenes: allScenesForItem,
            characters: allCampaignChars,
            items: allItemsForEffects,
            groups: allGroupsForEffects,
            compendiumEntries: allCompendiumEntries,
        });
        }

        // --- Custom Fields ---
        // The editor is always loaded, hidden or not: getFields() supplies the
        // value written back on save, and skipping it would drop the item's
        // existing custom fields.
        if (shows('customFields')) {
            const customFieldsBody = createCollapsibleModalSection(contentEl, {
                title: t('customFields'),
                description: t('bookModalAdditionalPropertiesSpecificToThis'),
                icon: 'list-plus',
                open: Boolean(Object.keys(this.item.customFields || {}).length),
            });
            this.customFieldsEditor.renderFreeFormSection(customFieldsBody, { heading: false });
        }

        // --- Action Buttons at bottom ---
        if (!this.isNew && this.onDelete) {
            this.createFooterButton(footerEl, t('deleteItem'), async () => {
                if (await confirmWithModal(this.app, {
                    title: t('confirm'),
                    body: t('confirmDeleteItem', this.item.name),
                    confirmText: t('delete'),
                })) {
                    await this.onDelete!(this.item);
                    this.close();
                }
            }, { warning: true });
        }
        footerEl.createDiv({ cls: 'storyteller-modal-button-spacer' });
        this.createFooterButton(footerEl, t('cancel'), () => this.close());
        this.createFooterButton(footerEl, this.isNew ? t('createItem') : t('saveChanges'), async () => {
            if (!this.item.name.trim()) {
                new Notice(t('itemNameRequired'));
                return;
            }
            this.item.description = this.item.description || '';
            this.item.history = this.item.history || '';
            const customFields = this.customFieldsEditor.getFields();
            if (!customFields) {
                return;
            }
            this.item.customFields = customFields;
            await this.onSubmit(this.item);
            this.close();
        }, { cta: true });
    })(); }
    /**
     * The "Your fields" section. Only exists when the vault defines typed fields
     * for items: the editor renders nothing otherwise, and the empty section is
     * then removed.
     */
    private renderDefinedFieldsSection(contentEl: HTMLElement): void {
        const body = createCollapsibleModalSection(contentEl, {
            title: t('bookModalYourFields'),
            description: t('plotItemModalTypedFieldsYouDefinedIn'),
            icon: 'list-checks',
            open: true,
        });
        this.customFieldsEditor.renderDefinedFields(body, { heading: false });
        if (!body.hasChildNodes()) body.parentElement?.remove();
    }

    private createCampaignEffectId(): string {
        return `itemfx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }

    private ensureCampaignItemEffects(): CampaignItemEffect[] {
        if (!Array.isArray(this.item.campaignItemEffects)) {
            this.item.campaignItemEffects = [];
        }
        return this.item.campaignItemEffects;
    }

    private applyCampaignEffectDefaults(effect: CampaignItemEffect): void {
        if (!effect.id) effect.id = this.createCampaignEffectId();
        switch (effect.type) {
            case 'changeHp':
                effect.target ??= 'activeActor';
                effect.hpMode ??= 'heal';
                effect.amount ??= 1;
                break;
            case 'applyCondition':
                effect.target ??= 'activeActor';
                effect.conditionMode ??= 'add';
                break;
            case 'changeGroupStanding':
                effect.standingMode ??= 'adjust';
                effect.standingAmount ??= 1;
                break;
        }
    }

    private renderCampaignItemEffectsEditor(
        container: HTMLElement,
        options: {
            scenes: Scene[];
            characters: Character[];
            items: PlotItem[];
            groups: Group[];
            compendiumEntries: CompendiumEntry[];
        }
    ): void {
        const effects = this.ensureCampaignItemEffects();
        const list = container.createDiv('storyteller-campaign-effect-list');
        const footer = container.createDiv('storyteller-campaign-effect-footer');
        const addBtn = footer.createEl('button', { cls: 'mod-cta', text: t('plotItemModalAddEffect') });
        addBtn.addEventListener('click', () => {
            effects.push({ id: this.createCampaignEffectId(), type: 'setFlag', flag: '' });
            render();
        });

        const render = () => {
            list.empty();
            if (effects.length === 0) {
                list.createDiv({
                    cls: 'storyteller-modal-hint storyteller-campaign-effect-empty',
                    text: t('plotItemModalNoAdvancedEffectsYetThese'),
                });
                return;
            }

            effects.forEach((effect, index) => {
                this.applyCampaignEffectDefaults(effect);
                this.renderCampaignItemEffectRow(list, effect, index, effects, options, render);
            });
        };

        render();
    }

    private renderCampaignItemEffectRow(
        container: HTMLElement,
        effect: CampaignItemEffect,
        index: number,
        effects: CampaignItemEffect[],
        options: {
            scenes: Scene[];
            characters: Character[];
            items: PlotItem[];
            groups: Group[];
            compendiumEntries: CompendiumEntry[];
        },
        rerender: () => void
    ): void {
        const row = container.createDiv('storyteller-campaign-effect-row');
        const header = row.createDiv('storyteller-campaign-effect-header');
        header.createSpan({ cls: 'storyteller-campaign-effect-title', text: t('plotItemModalEffect0', index + 1) });

        const headerActions = header.createDiv('storyteller-campaign-effect-header-actions');
        const upBtn = headerActions.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': t('plotItemModalMoveEffectUp') } });
        setIcon(upBtn, 'arrow-up');
        upBtn.disabled = index === 0;
        upBtn.addEventListener('click', () => {
            if (index === 0) return;
            [effects[index - 1], effects[index]] = [effects[index], effects[index - 1]];
            rerender();
        });

        const downBtn = headerActions.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': t('plotItemModalMoveEffectDown') } });
        setIcon(downBtn, 'arrow-down');
        downBtn.disabled = index >= (effects.length - 1);
        downBtn.addEventListener('click', () => {
            if (index >= (effects.length - 1)) return;
            [effects[index], effects[index + 1]] = [effects[index + 1], effects[index]];
            rerender();
        });

        const deleteBtn = headerActions.createEl('button', { cls: 'clickable-icon mod-warning', attr: { 'aria-label': t('plotItemModalDeleteEffect') } });
        setIcon(deleteBtn, 'trash');
        deleteBtn.addEventListener('click', () => {
            effects.splice(index, 1);
            rerender();
        });

        new Setting(row)
            .setName(t('plotItemModalEffectType'))
            .addDropdown(dd => {
                const effectTypes: Array<{ value: CampaignItemEffectType; label: string }> = [
                    { value: 'setFlag', label: t('plotItemModalSetFlag') },
                    { value: 'clearFlag', label: t('plotItemModalClearFlag') },
                    { value: 'addItem', label: t('compendiumEntryModalAddItem') },
                    { value: 'removeItem', label: t('plotItemModalRemoveItem') },
                    { value: 'navigateScene', label: t('plotItemModalNavigateToScene') },
                    { value: 'changeHp', label: t('plotItemModalChangeHp') },
                    { value: 'applyCondition', label: t('plotItemModalApplyCondition') },
                    { value: 'revealCompendium', label: t('plotItemModalRevealCompendium') },
                    { value: 'changeGroupStanding', label: t('branchChangeStanding') }
                ];
                effectTypes.forEach(item => { dd.addOption(item.value, item.label); });
                dd.setValue(effect.type);
                dd.onChange(value => {
                    effect.type = value as CampaignItemEffectType;
                    this.applyCampaignEffectDefaults(effect);
                    rerender();
                });
            });

        switch (effect.type) {
            case 'setFlag':
            case 'clearFlag':
                new Setting(row)
                    .setName(t('branchFlagPh'))
                    .setDesc(t('plotItemModalSessionFlagName'))
                    .addText(text => {
                        text.setPlaceholder(t('plotItemModalFlagName'))
                            .setValue(effect.flag ?? '')
                            .onChange(value => {
                                effect.flag = value.trim() || undefined;
                            });
                    });
                break;
            case 'addItem':
            case 'removeItem':
                new Setting(row)
                    .setName(t('item'))
                    .setDesc(t('plotItemModalInventoryItemToAddOr'))
                    .addDropdown(dd => {
                        dd.addOption('', t('compendiumEntryModalSelectItem'));
                        options.items.forEach(item => { dd.addOption(item.id || item.name, item.name); });
                        dd.setValue(effect.itemId ?? effect.itemName ?? '');
                        dd.onChange(value => {
                            const selected = options.items.find(item => (item.id || item.name) === value);
                            effect.itemId = selected?.id || undefined;
                            effect.itemName = selected?.name || undefined;
                        });
                    });
                break;
            case 'navigateScene':
                new Setting(row)
                    .setName(t('scene'))
                    .setDesc(t('plotItemModalSceneToOpenWhenThis'))
                    .addDropdown(dd => {
                        dd.addOption('', t('campaignSelectSceneOption'));
                        options.scenes.forEach(scene => { dd.addOption(scene.id || scene.name, scene.name); });
                        dd.setValue(effect.sceneId ?? effect.sceneName ?? '');
                        dd.onChange(value => {
                            const selected = options.scenes.find(scene => (scene.id || scene.name) === value);
                            effect.sceneId = selected?.id || undefined;
                            effect.sceneName = selected?.name || undefined;
                        });
                    });
                break;
            case 'changeHp':
                new Setting(row)
                    .setName(t('plotItemModalTarget'))
                    .setDesc(t('plotItemModalWhoThisHpChangeApplies'))
                    .addDropdown(dd => {
                        const targets: Array<{ value: CampaignEffectTarget; label: string }> = [
                            { value: 'activeActor', label: t('plotItemModalActiveActor') },
                            { value: 'itemOwner', label: t('plotItemModalItemOwner') },
                            { value: 'allParty', label: t('plotItemModalAllPartyMembers') },
                            { value: 'specificCharacter', label: t('plotItemModalSpecificCharacter') }
                        ];
                        targets.forEach(target => { dd.addOption(target.value, target.label); });
                        dd.setValue(effect.target ?? 'activeActor');
                        dd.onChange(value => {
                            effect.target = value as CampaignEffectTarget;
                            rerender();
                        });
                    })
                    .addDropdown(dd => {
                        dd.addOption('heal', t('plotItemModalHeal'));
                        dd.addOption('damage', t('plotItemModalDamage'));
                        dd.addOption('set', t('campaignSetHpButton'));
                        dd.setValue(effect.hpMode ?? 'heal');
                        dd.onChange(value => {
                            effect.hpMode = value as CampaignItemEffect['hpMode'];
                        });
                    })
                    .addText(text => {
                        text.inputEl.type = 'number';
                        text.setPlaceholder('1')
                            .setValue(String(effect.amount ?? 1))
                            .onChange(value => {
                                const parsed = Number(value);
                                effect.amount = Number.isFinite(parsed) ? parsed : undefined;
                            });
                    });
                if (effect.target === 'specificCharacter') {
                    new Setting(row)
                        .setName(t('character'))
                        .addDropdown(dd => {
                            dd.addOption('', t('compendiumEntryModalSelectCharacter'));
                            options.characters.forEach(character => { dd.addOption(character.id || character.name, character.name); });
                            dd.setValue(effect.characterId ?? effect.characterName ?? '');
                            dd.onChange(value => {
                                const selected = options.characters.find(character => (character.id || character.name) === value);
                                effect.characterId = selected?.id || undefined;
                                effect.characterName = selected?.name || undefined;
                            });
                        });
                }
                break;
            case 'applyCondition':
                new Setting(row)
                    .setName(t('plotItemModalTarget'))
                    .setDesc(t('plotItemModalWhoThisConditionChangeApplies'))
                    .addDropdown(dd => {
                        const targets: Array<{ value: CampaignEffectTarget; label: string }> = [
                            { value: 'activeActor', label: t('plotItemModalActiveActor') },
                            { value: 'itemOwner', label: t('plotItemModalItemOwner') },
                            { value: 'allParty', label: t('plotItemModalAllPartyMembers') },
                            { value: 'specificCharacter', label: t('plotItemModalSpecificCharacter') }
                        ];
                        targets.forEach(target => { dd.addOption(target.value, target.label); });
                        dd.setValue(effect.target ?? 'activeActor');
                        dd.onChange(value => {
                            effect.target = value as CampaignEffectTarget;
                            rerender();
                        });
                    })
                    .addDropdown(dd => {
                        dd.addOption('add', t('add'));
                        dd.addOption('remove', t('campaignRemove'));
                        dd.setValue(effect.conditionMode ?? 'add');
                        dd.onChange(value => {
                            effect.conditionMode = value as CampaignItemEffect['conditionMode'];
                        });
                    })
                    .addText(text => {
                        text.setPlaceholder(t('campaignCondition'))
                            .setValue(effect.condition ?? '')
                            .onChange(value => {
                                effect.condition = value.trim() || undefined;
                            });
                    });
                if (effect.target === 'specificCharacter') {
                    new Setting(row)
                        .setName(t('character'))
                        .addDropdown(dd => {
                            dd.addOption('', t('compendiumEntryModalSelectCharacter'));
                            options.characters.forEach(character => { dd.addOption(character.id || character.name, character.name); });
                            dd.setValue(effect.characterId ?? effect.characterName ?? '');
                            dd.onChange(value => {
                                const selected = options.characters.find(character => (character.id || character.name) === value);
                                effect.characterId = selected?.id || undefined;
                                effect.characterName = selected?.name || undefined;
                            });
                        });
                }
                break;
            case 'revealCompendium':
                new Setting(row)
                    .setName(t('entry'))
                    .setDesc(t('plotItemModalCompendiumEntryToRevealIn'))
                    .addDropdown(dd => {
                        dd.addOption('', t('plotItemModalSelectEntry'));
                        options.compendiumEntries.forEach(entry => { dd.addOption(entry.id || entry.name, entry.name); });
                        dd.setValue(effect.compendiumEntryId ?? effect.compendiumEntryName ?? '');
                        dd.onChange(value => {
                            const selected = options.compendiumEntries.find(entry => (entry.id || entry.name) === value);
                            effect.compendiumEntryId = selected?.id || undefined;
                            effect.compendiumEntryName = selected?.name || undefined;
                        });
                    });
                break;
            case 'changeGroupStanding':
                new Setting(row)
                    .setName(t('group'))
                    .setDesc(t('plotItemModalFactionOrGroupAffectedBy'))
                    .addDropdown(dd => {
                        dd.addOption('', t('plotItemModalSelectGroup'));
                        options.groups.forEach(group => { dd.addOption(group.id || group.name, group.name); });
                        dd.setValue(effect.groupId ?? effect.groupName ?? '');
                        dd.onChange(value => {
                            const selected = options.groups.find(group => (group.id || group.name) === value);
                            effect.groupId = selected?.id || undefined;
                            effect.groupName = selected?.name || undefined;
                        });
                    });
                new Setting(row)
                    .setName(t('plotItemModalStandingChange'))
                    .setDesc(t('plotItemModalAdjustRelativeToTheCurrent'))
                    .addDropdown(dd => {
                        dd.addOption('adjust', t('plotItemModalAdjust'));
                        dd.addOption('set', t('plotItemModalSetExactValue'));
                        dd.setValue(effect.standingMode ?? 'adjust');
                        dd.onChange(value => {
                            effect.standingMode = value as CampaignItemEffect['standingMode'];
                        });
                    })
                    .addText(text => {
                        text.inputEl.type = 'number';
                        text.setPlaceholder('1')
                            .setValue(String(effect.standingAmount ?? 1))
                            .onChange(value => {
                                const parsed = Number(value);
                                effect.standingAmount = Number.isFinite(parsed) ? parsed : undefined;
                            });
                    });
                break;
        }
    }
    private hasMultipleEntities(template: Template): boolean {
        let entityCount = 0;
        if (template.entities.items?.length) entityCount += template.entities.items.length;
        if (template.entities.characters?.length) entityCount += template.entities.characters.length;
        if (template.entities.locations?.length) entityCount += template.entities.locations.length;
        if (template.entities.events?.length) entityCount += template.entities.events.length;
        if (template.entities.groups?.length) entityCount += template.entities.groups.length;
        return entityCount > 1;
    }

    private async applyTemplateToItem(template: Template): Promise<void> {
        if (!template.entities.items || template.entities.items.length === 0) {
            new Notice(t('plotItemModalThisTemplateDoesNotContain'));
            return;
        }

        const templateItem = template.entities.items[0];
        await this.applyProcessedTemplateToItem(templateItem);
    }

    private async applyTemplateToItemWithVariables(template: Template, variableValues: Record<string, TemplateVariableValue>): Promise<void> {
        if (!template.entities.items || template.entities.items.length === 0) {
            new Notice(t('plotItemModalThisTemplateDoesNotContain'));
            return;
        }

        // Get the first item from the template
        let templateItem = template.entities.items[0];

        // Substitute variables with user-provided values
        const { VariableSubstitution } = await import('../templates/VariableSubstitution');
        const substitutionResult = VariableSubstitution.substituteEntity(
            templateItem,
            variableValues,
            false // non-strict mode
        );
        templateItem = substitutionResult.value;

        if (substitutionResult.warnings.length > 0) {
        	// intentional
            
        }

        // Apply the substituted template
        await this.applyProcessedTemplateToItem(templateItem);
    }

    private async applyProcessedTemplateToItem(templateItem: TemplateEntity<PlotItem>): Promise<void> {
        const { yamlContent, markdownContent, sectionContent, customYamlFields } = templateItem;

        let fields: Record<string, unknown> = { ...templateItem };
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
                if ('History' in parsedSections) {
                    fields.history = parsedSections['History'];
                }
                if ('Cultural Significance' in parsedSections) {
                    fields.culturalSignificance = parsedSections['Cultural Significance'];
                }
                if ('Magic Properties' in parsedSections) {
                    fields.magicProperties = parsedSections['Magic Properties'];
                }
                if ('Where to Find' in parsedSections) {
                    fields.whereToFind = parsedSections['Where to Find'];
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

        // Apply all fields to the item
        Object.assign(this.item, fields);
        if (Object.keys(allTemplateSections).length > 0) {
            Object.defineProperty(this.item, '_templateSections', {
                value: allTemplateSections,
                enumerable: false,
                writable: true,
                configurable: true
            });
        }
        

        // Clear relationships as they reference template entities
        this.item.owners = [];
        this.item.creator = undefined;
        this.item.pastOwners = [];
        this.item.currentLocation = undefined;
        this.item.associatedEvents = [];
        this.item.groups = [];
        this.item.connections = [];
        this.item.magicSystems = [];
        this.item.linkedCharacters = [];
        this.item.linkedEconomies = [];
        this.item.linkedCultures = [];
    }

    private refresh(): void {
        void this.onOpen();
    }

    onClose() {
        this.groupSelector.dispose();
        this.contentEl.empty();
    }
}





