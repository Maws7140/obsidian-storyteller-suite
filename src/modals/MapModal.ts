 
import { App, Setting, Notice, DropdownComponent, Modal, parseYaml } from 'obsidian';
import { StoryMap as Map } from '../types';
import { parseSectionsFromMarkdown } from '../yaml/EntitySections';
import StorytellerSuitePlugin from '../main';
import { t } from '../i18n/strings';
import { ResponsiveModal } from './ResponsiveModal';
import { TemplatePickerModal } from './TemplatePickerModal';
import type { Template, TemplateEntity, TemplateVariableValue } from '../templates/TemplateTypes';
import { LocationSuggestModal } from './LocationSuggestModal';
import { MapHierarchyManager } from '../utils/MapHierarchyManager';
import { addImageSelectionButtons } from '../utils/ImageSelectionHelper';
import { EntityCustomFieldsEditor, customFieldEditorOptions } from './entity/EntityCustomFieldsEditor';
import { EntityGroupSelector } from './entity/EntityGroupSelector';
import { isModalFieldVisible } from './entity/ModalFieldVisibility';
import { createCollapsibleModalSection } from './entity/CollapsibleModalSection';
import { sanitizeCustomFieldDefinitions } from './entity/CustomFieldDefinitions';

export type MapModalSubmitCallback = (map: Map) => Promise<void>;
export type MapModalDeleteCallback = (map: Map) => Promise<void>;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class MapModal extends ResponsiveModal {
    map: Map;
    plugin: StorytellerSuitePlugin;
    onSubmit: MapModalSubmitCallback;
    onDelete?: MapModalDeleteCallback;
    isNew: boolean;
    private hierarchyManager: MapHierarchyManager;
    private hasAutoAppliedTemplate = false;
    private readonly customFieldsEditor: EntityCustomFieldsEditor;
    private readonly groupSelector: EntityGroupSelector;

    constructor(app: App, plugin: StorytellerSuitePlugin, map: Map | null, onSubmit: MapModalSubmitCallback, onDelete?: MapModalDeleteCallback) {
        super(app);
        this.plugin = plugin;
        this.hierarchyManager = new MapHierarchyManager(app, plugin);
        this.isNew = map === null;
        const initialMap = map ? { ...map } : {
            name: '',
            description: '',
            scale: 'custom' as const,
            type: 'image' as const,
            markers: [],
            customFields: {},
            filePath: undefined,
            linkedLocations: [],
            linkedCharacters: [],
            linkedEvents: [],
            linkedItems: [],
            linkedGroups: []
        };
        if (!initialMap.customFields) initialMap.customFields = {};
        if (!initialMap.markers) initialMap.markers = [];
        if (!initialMap.linkedLocations) initialMap.linkedLocations = [];
        if (!initialMap.linkedCharacters) initialMap.linkedCharacters = [];
        if (!initialMap.linkedEvents) initialMap.linkedEvents = [];
        if (!initialMap.linkedItems) initialMap.linkedItems = [];
        if (!initialMap.linkedGroups) initialMap.linkedGroups = [];
        if (map && map.filePath) initialMap.filePath = map.filePath;

        this.map = initialMap;
        this.customFieldsEditor = new EntityCustomFieldsEditor(this.app, 'map', this.map.customFields,
            customFieldEditorOptions(this.plugin, 'map', () => this.map));
        this.groupSelector = new EntityGroupSelector({
            plugin: this.plugin,
            description: t('mapModalOrganizeThisMapWithGroups'),
            getSelectedGroupIds: () => this.map.groups,
            setSelectedGroupIds: groupIds => {
                this.map.groups = groupIds;
            }
        });
        this.onSubmit = onSubmit;
        this.onDelete = onDelete;
        this.modalEl.addClass('storyteller-map-modal');
    }

    /**
     * Whether a field is turned on for this vault. A hidden field is simply not
     * rendered; its stored value rides along untouched on the object that gets
     * submitted, so turning one off never discards data.
     */
    private shows(fieldKey: string): boolean {
        return isModalFieldVisible(this.plugin.settings.hiddenModalFields, 'map', fieldKey);
    }

    /** Whether the vault defines any typed fields for maps. */
    private hasDefinedFields(): boolean {
        return sanitizeCustomFieldDefinitions('map', this.plugin.getCustomFieldDefinitions('map')).length > 0;
    }

    onOpen() { void (async () => {
        super.onOpen();

        const { contentEl, footerEl } = this.createStructuredModalLayout();
        contentEl.createEl('h2', { text: this.isNew ? t('mapModalCreateNewMap') : t('mapEntityRendererEdit0', this.map.name) });

        // Auto-apply default template for new maps (guarded to prevent infinite loops)
        if (this.isNew && !this.map.name && !this.hasAutoAppliedTemplate) {
            const defaultTemplateId = this.plugin.settings.defaultTemplates?.['map'];
            if (defaultTemplateId) {
                const defaultTemplate = this.plugin.templateManager?.getTemplate(defaultTemplateId);
                if (defaultTemplate) {
                    this.hasAutoAppliedTemplate = true;
                    // If template has variables, use TemplateApplicationModal for user input
                    if (defaultTemplate.variables && defaultTemplate.variables.length > 0) {
                        await new Promise<void>((resolve) => {
                            let resolved = false;
                            const safeResolve = () => {
                                if (!resolved) {
                                    resolved = true;
                                    resolve();
                                }
                            };
                            import('./TemplateApplicationModal').then(({ TemplateApplicationModal }) => {
                                const modal = new TemplateApplicationModal(
                                    this.app,
                                    this.plugin,
                                    defaultTemplate,
                                    (variableValues, entityFileNames) => { void (async () => {
                                        try {
                                            await this.applyTemplateToMapWithVariables(defaultTemplate, variableValues);
                                            new Notice(t('sceneDefaultTemplateApplied'));
                                            // Ensure map has a name before refresh to prevent re-triggering
                                            if (!this.map.name) {
                                                this.map.name = 'Untitled Map';
                                            }
                                            this.refresh();
                                        } catch {
                                            
                                            new Notice(t('sceneDefaultTemplateError'));
                                        }
                                        safeResolve();
                                    })(); }
                                ) as { onClose: () => void; open: () => void };
                                // Attach onClose handler to resolve when modal is dismissed/cancelled
                                const originalOnClose = modal.onClose;
                                modal.onClose = () => {
                                    originalOnClose.call(modal);
                                    safeResolve();
                                };
                                modal.open();
                            }).catch((error) => {
                                
                                safeResolve();
                            });
                        });
                    } else {
                        // No variables, apply directly
                        try {
                            await this.applyTemplateToMap(defaultTemplate);
                            new Notice(t('sceneDefaultTemplateApplied'));
                            // Ensure map has a name to prevent re-triggering
                            if (!this.map.name) {
                                this.map.name = 'Untitled Map';
                            }
                        } catch {
                            
                            new Notice(t('sceneDefaultTemplateError'));
                        }
                    }
                }
            }
        }

        // Template Selector (for new maps)
        if (this.isNew) {
            new Setting(contentEl)
                .setName(t('sceneStartFromTemplate'))
                .setDesc(t('mapModalOptionallyStartWithAPre'))
                .addButton(button => button
                    .setButtonText(t('sceneChooseTemplate'))
                    .setTooltip(t('mapModalSelectAMapTemplate'))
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
                                                        await this.applyTemplateToMapWithVariables(template, variableValues);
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
                                    await this.applyTemplateToMap(template);
                                    this.refresh();
                                    new Notice(t('templateApplied', template.name));
                                }
                            })(); },
                            'map'
                        ).open();
                    })
                );
        }

        // --- Core fields: flat at the top, always shown unless hidden in settings ---
        new Setting(contentEl)
            .setName(t('name'))
            .setDesc(t('mapModalMapName'))
            .addText(text => text
                .setPlaceholder(t('mapModalEnterMapName'))
                .setValue(this.map.name)
                .onChange(value => {
                    this.map.name = value;
                })
                .inputEl.addClass('storyteller-modal-input-large')
            );

        // Map Type (never hideable: it decides which configuration sections exist)
        new Setting(contentEl)
            .setName(t('mapModalMapType'))
            .setDesc(t('mapModalImageBasedMapsUseCustom'))
            .addDropdown((dropdown: DropdownComponent) => {
                dropdown
                    .addOption('image', t('mapModalImageMap'))
                    .addOption('real', t('mapModalRealWorldMap'))
                    .setValue(this.map.type || 'image')
                    .onChange((value: 'image' | 'real') => {
                        this.map.type = value;
                        this.refresh();
                    });
            });

        // Map Scale
        if (this.shows('scale')) {
            new Setting(contentEl)
                .setName(t('mapModalScale'))
                .setDesc(t('mapModalMapScaleHierarchyLevel'))
                .addDropdown((dropdown: DropdownComponent) => {
                    dropdown
                        .addOption('world', t('campaignRailWorld'))
                        .addOption('region', t('region'))
                        .addOption('city', t('locationModalCity'))
                        .addOption('building', t('locationModalBuilding'))
                        .addOption('custom', t('custom'))
                        .setValue(this.map.scale || 'custom')
                        .onChange((value) => {
                            this.map.scale = value as Map['scale'];
                        });
                });
        }

        if (this.shows('description')) {
            new Setting(contentEl)
                .setName(t('description'))
                .setClass('storyteller-modal-setting-vertical')
                .addTextArea(text => {
                    text
                        .setPlaceholder(t('mapModalMapDescription'))
                        .setValue(this.map.description || '')
                        .onChange(value => {
                            this.map.description = value || undefined;
                        });
                    text.inputEl.rows = 4;
                    text.inputEl.addClass('storyteller-modal-textarea');
                });
        }

        // Profile Image
        if (this.shows('profileImage')) {
            const profileImageSetting = new Setting(contentEl)
                .setName(t('mapModalThumbnailImage'))
                .setDesc('')
                .then(setting => {
                    setting.descEl.addClass('storyteller-modal-setting-vertical');
                });

            const profileImageDesc = profileImageSetting.descEl.createEl('small', {
                text: t('currentValue', this.map.profileImagePath || t('none'))
            });

            // Add image selection buttons (Gallery, Upload, Vault, Clear)
            addImageSelectionButtons(
                profileImageSetting,
                this.app,
                this.plugin,
                {
                    currentPath: this.map.profileImagePath,
                    onSelect: (path) => {
                        this.map.profileImagePath = path;
                    },
                    descriptionEl: profileImageDesc
                }
            );
        }

        // --- Your fields: typed definitions, open whenever any exist ---
        this.customFieldsEditor.setFields(this.map.customFields);
        const definedSection = this.hasDefinedFields()
            ? createCollapsibleModalSection(contentEl, {
                title: t('bookModalYourFields'),
                description: t('mapModalTypedFieldsDefinedForMaps'),
                icon: 'list-checks',
                open: true,
            })
            : null;
        if (definedSection) this.customFieldsEditor.renderDefinedFields(definedSection, { heading: false });

        // --- Image map settings (image maps only) ---
        const imageMapSection = this.shows('imageMapSettings') && this.map.type === 'image'
            ? createCollapsibleModalSection(contentEl, {
                title: t('mapModalImageMapSettings'),
                description: t('mapModalBackgroundImageAndTheMap'),
                icon: 'image',
                open: Boolean(this.map.backgroundImagePath || this.map.image || this.map.width != null || this.map.height != null),
            })
            : null;

        if (imageMapSection) {
            const backgroundImageSetting = new Setting(imageMapSection)
                .setName(t('mapModalBackgroundImage'))
                .setDesc('')
                .then(setting => {
                    setting.descEl.addClass('storyteller-modal-setting-vertical');
                });

            const imagePathDesc = backgroundImageSetting.descEl.createEl('small', {
                text: t('currentValue', this.map.backgroundImagePath || this.map.image || t('none'))
            });

            // Add image selection buttons (Gallery, Upload, Vault, Clear)
            addImageSelectionButtons(
                backgroundImageSetting,
                this.app,
                this.plugin,
                {
                    currentPath: this.map.backgroundImagePath || this.map.image,
                    onSelect: (path) => {
                        this.map.backgroundImagePath = path;
                        this.map.image = path;
                    },
                    descriptionEl: imagePathDesc,
                    enableTileGeneration: true
                }
            );

            new Setting(imageMapSection)
                .setName(t('mapModalWidth'))
                .setDesc(t('mapModalMapWidthInPixelsOr'))
                .addText(text => text
                    .setValue(this.map.width?.toString() || '')
                    .onChange(value => {
                        const num = parseInt(value);
                        this.map.width = isNaN(num) ? undefined : num;
                    }));

            new Setting(imageMapSection)
                .setName(t('height'))
                .setDesc(t('mapModalMapHeightInPixelsOr'))
                .addText(text => text
                    .setValue(this.map.height?.toString() || '')
                    .onChange(value => {
                        const num = parseInt(value);
                        this.map.height = isNaN(num) ? undefined : num;
                    }));
        }

        // --- Real-world settings (real-world maps only) ---
        const realWorldSection = this.shows('realWorldSettings') && this.map.type === 'real'
            ? createCollapsibleModalSection(contentEl, {
                title: t('mapModalRealWorldSettings'),
                description: t('mapModalCoordinatesZoomTilesAndDisplay'),
                icon: 'globe',
                open: Boolean(this.map.lat != null || this.map.long != null || this.map.tileServer || this.map.darkMode),
            })
            : null;

        if (realWorldSection) {
            new Setting(realWorldSection)
                .setName(t('mapModalLatitude'))
                .setDesc(t('mapModalInitialLatitudeCenterPoint'))
                .addText(text => text
                    .setValue(this.map.lat?.toString() || '')
                    .onChange(value => {
                        const num = parseFloat(value);
                        this.map.lat = isNaN(num) ? undefined : num;
                    }));

            new Setting(realWorldSection)
                .setName(t('mapModalLongitude'))
                .setDesc(t('mapModalInitialLongitudeCenterPoint'))
                .addText(text => text
                    .setValue(this.map.long?.toString() || '')
                    .onChange(value => {
                        const num = parseFloat(value);
                        this.map.long = isNaN(num) ? undefined : num;
                    }));

            new Setting(realWorldSection)
                .setName(t('mapModalDefaultZoom'))
                .setDesc(t('mapModalInitialZoomLevel'))
                .addText(text => text
                    .setValue(this.map.defaultZoom?.toString() || '13')
                    .onChange(value => {
                        const num = parseInt(value);
                        this.map.defaultZoom = isNaN(num) ? 13 : num;
                    }));

            new Setting(realWorldSection)
                .setName(t('mapModalTileServer'))
                .setDesc(t('mapModalCustomTileServerUrlOptional'))
                .addText(text => text
                    .setValue(this.map.tileServer || '')
                    .onChange(value => {
                        this.map.tileServer = value || undefined;
                    }));

            new Setting(realWorldSection)
                .setName(t('mapModalDarkMode'))
                .setDesc(t('mapModalUseDarkModeTiles'))
                .addToggle(toggle => toggle
                    .setValue(this.map.darkMode || false)
                    .onChange(value => {
                        this.map.darkMode = value;
                    }));
        }

        // --- Zoom limits ---
        const zoomSection = this.shows('zoomLimits')
            ? createCollapsibleModalSection(contentEl, {
                title: t('mapModalZoomLimits'),
                description: t('mapModalClosestAndFurthestZoomLevels'),
                icon: 'zoom-in',
                open: Boolean(this.map.minZoom != null || this.map.maxZoom != null),
            })
            : null;

        if (zoomSection) {
            new Setting(zoomSection)
                .setName(t('mapModalMinZoom'))
                .setDesc(t('mapModalMinimumZoomLevel'))
                .addText(text => text
                    .setValue(this.map.minZoom?.toString() || '')
                    .onChange(value => {
                        const num = parseInt(value);
                        this.map.minZoom = isNaN(num) ? undefined : num;
                    }));

            new Setting(zoomSection)
                .setName(t('mapModalMaxZoom'))
                .setDesc(t('mapModalMaximumZoomLevel'))
                .addText(text => text
                    .setValue(this.map.maxZoom?.toString() || '')
                    .onChange(value => {
                        const num = parseInt(value);
                        this.map.maxZoom = isNaN(num) ? undefined : num;
                    }));
        }

        // --- Hierarchy: the location this map depicts ---
        const hierarchySection = this.shows('correspondingLocationId')
            ? createCollapsibleModalSection(contentEl, {
                title: t('mapModalHierarchy'),
                description: t('mapModalTheLocationThisMapDepicts'),
                icon: 'layers',
                open: Boolean(this.map.correspondingLocationId),
            })
            : null;

        if (hierarchySection) {
            const locationService = new (await import('../services/LocationService')).LocationService(this.plugin);

            // Get current location name for display
            let currentLocationName = t('none');
            if (this.map.correspondingLocationId) {
                const currentLocation = await locationService.getLocation(this.map.correspondingLocationId);
                if (currentLocation) {
                    currentLocationName = currentLocation.name;
                }
            }

            const locationSetting = new Setting(hierarchySection)
                .setName(t('location'))
                .setDesc(t('mapModalEveryMapHasACorresponding', currentLocationName))
                .addButton(button => {
                    button
                        .setButtonText(t('eventModalSelectLocation'))
                        .setIcon('map-pin')
                        .onClick(() => {
                            new LocationSuggestModal(this.app, this.plugin, (selectedLocation) => { void (async () => {
                                if (selectedLocation) {
                                    this.map.correspondingLocationId = selectedLocation.id || selectedLocation.name;
                                    locationSetting.setDesc(t('mapModalEveryMapHasACorresponding', selectedLocation.name));
                                    new Notice(t('mapModalSelected0AsCorrespondingLocation', selectedLocation.name));
                                } else {
                                    // Clear selection if null (Shift+Enter)
                                    this.map.correspondingLocationId = undefined;
                                    locationSetting.setDesc(t('mapModalEveryMapHasACorresponding2'));
                                    new Notice(t('mapModalCorrespondingLocationCleared'));
                                }
                            })(); }).open();
                        });
                });
        }

        // --- Groups ---
        const groupsSection = this.shows('groups')
            ? createCollapsibleModalSection(contentEl, {
                title: t('groups'),
                description: t('mapModalGroupsThisMapIsOrganised'),
                icon: 'layout-grid',
                open: Boolean(this.map.groups?.length),
            })
            : null;

        if (groupsSection) {
            const groupSelectorContainer = groupsSection.createDiv('storyteller-group-selector-container');
            this.groupSelector.attach(groupSelectorContainer);
        }

        // --- Free-form custom fields ---
        if (this.shows('customFields')) {
            const customFieldsSection = createCollapsibleModalSection(contentEl, {
                title: t('customFields'),
                description: t('bookModalAdditionalPropertiesSpecificToThis'),
                icon: 'list-plus',
                open: Boolean(Object.keys(this.map.customFields || {}).length),
            });
            this.customFieldsEditor.renderFreeFormSection(customFieldsSection, { heading: false });
        }

        if (!this.isNew && this.onDelete) {
            this.createFooterButton(footerEl, t('delete'), async () => {
                if (await this.confirmDelete()) {
                    await this.onDelete!(this.map);
                    this.close();
                }
            }, { warning: true });
        }

        footerEl.createDiv({ cls: 'storyteller-modal-button-spacer', attr: { 'aria-hidden': 'true' } });

        this.createFooterButton(footerEl, t('cancel'), () => this.close());

        this.createFooterButton(footerEl, this.isNew ? t('create') : t('save'), async () => {
            try {
                if (!this.map.name.trim()) {
                    new Notice(t('mapModalMapNameIsRequired'));
                    return;
                }

                
                try {
                    await this.autoLinkMapAndLocation();
                    
                } catch {
                	// intentional
                    
                }

                
                const customFields = this.customFieldsEditor.getFields();
                if (!customFields) {
                    return;
                }
                this.map.customFields = customFields;
                await this.onSubmit(this.map);
                
                this.close();
            } catch (error) {
                
                const message = error instanceof Error ? error.message : t('unknownError');
                new Notice(t('mapModalErrorSavingMap0', message));
            }
        }, { cta: true });
    })(); }

    onClose() {
        this.groupSelector.dispose();
        super.onClose();
    }

    /**
     * Auto-link map and location hierarchies
     * Syncs map hierarchy with location hierarchy for seamless nested navigation
     */
    private async autoLinkMapAndLocation(): Promise<void> {
        if (!this.map.correspondingLocationId) {
            return; // No location to link to
        }

        try {
            const { LocationService } = await import('../services/LocationService');
            const locationService = new LocationService(this.plugin);

            // Get the corresponding location
            const location = await locationService.getLocation(this.map.correspondingLocationId);
            if (!location) {
                
                return;
            }

            // Update location's correspondingMapId to point back to this map
            const mapId = this.map.id || this.map.name;
            let locationUpdated = false;

            if (location.correspondingMapId !== mapId) {
                location.correspondingMapId = mapId;
                locationUpdated = true;
            }

            // Sync parent map based on parent location's map
            if (location.parentLocationId) {
                const parentLocation = await locationService.getLocation(location.parentLocationId);
                if (parentLocation && parentLocation.correspondingMapId) {
                    // Set this map's parent to the parent location's map
                    if (this.map.parentMapId !== parentLocation.correspondingMapId) {
                        this.map.parentMapId = parentLocation.correspondingMapId;
                        
                    }
                }
            } else {
                // If location has no parent, this map should have no parent either
                if (this.map.parentMapId) {
                    this.map.parentMapId = undefined;
                    
                }
            }

            // Sync child maps based on child locations' maps
            if (location.childLocationIds && location.childLocationIds.length > 0) {
                const childMapIds: string[] = [];

                for (const childLocId of location.childLocationIds) {
                    const childLoc = await locationService.getLocation(childLocId);
                    if (childLoc && childLoc.correspondingMapId) {
                        childMapIds.push(childLoc.correspondingMapId);
                    }
                }

                // Update childMapIds if changed
                const currentChildIds = this.map.childMapIds || [];
                const childIdsChanged = JSON.stringify(currentChildIds.sort()) !== JSON.stringify(childMapIds.sort());

                if (childIdsChanged) {
                    this.map.childMapIds = childMapIds;
                    
                }
            } else {
                // No child locations, so no child maps
                if (this.map.childMapIds && this.map.childMapIds.length > 0) {
                    this.map.childMapIds = [];
                    
                }
            }

            // Save the location if it was updated
            if (locationUpdated) {
                await this.plugin.saveLocation(location);
                
            }

            // Validate the hierarchy
            const validation = await this.hierarchyManager.validateHierarchy(mapId);
            if (!validation.valid) {
                
                // Show warnings to user but don't block save
                new Notice(t('mapModalWarning0MapWillStill', validation.errors[0]), 5000);
            }

        } catch {
            
            // Don't block save on auto-link errors
            new Notice(t('mapModalNoteCouldNotAutoLink'), 4000);
        }
    }

    private hasMultipleEntities(template: Template): boolean {
        let entityCount = 0;
        if (template.entities.maps?.length) entityCount += template.entities.maps.length;
        if (template.entities.characters?.length) entityCount += template.entities.characters.length;
        if (template.entities.locations?.length) entityCount += template.entities.locations.length;
        if (template.entities.events?.length) entityCount += template.entities.events.length;
        if (template.entities.items?.length) entityCount += template.entities.items.length;
        if (template.entities.groups?.length) entityCount += template.entities.groups.length;
        return entityCount > 1;
    }

    private async applyTemplateToMap(template: Template): Promise<void> {
        if (!template.entities.maps || template.entities.maps.length === 0) {
            new Notice(t('mapModalThisTemplateDoesNotContain'));
            return;
        }

        const templateMap = template.entities.maps[0];
        await this.applyProcessedTemplateToMap(templateMap);
    }

    private async applyTemplateToMapWithVariables(template: Template, variableValues: Record<string, TemplateVariableValue>): Promise<void> {
        if (!template.entities.maps || template.entities.maps.length === 0) {
            new Notice(t('mapModalThisTemplateDoesNotContain'));
            return;
        }

        // Get the first map from the template
        let templateMap = template.entities.maps[0];

        // Substitute variables with user-provided values
        const { VariableSubstitution } = await import('../templates/VariableSubstitution');
        const substitutionResult = VariableSubstitution.substituteEntity(
            templateMap,
            variableValues,
            false // non-strict mode
        );
        templateMap = substitutionResult.value;

        if (substitutionResult.warnings.length > 0) {
        	// intentional
            
        }

        // Apply the substituted template
        await this.applyProcessedTemplateToMap(templateMap);
    }

    private async applyProcessedTemplateToMap(templateMap: TemplateEntity<Map>): Promise<void> {
        const { yamlContent, markdownContent, sectionContent, customYamlFields } = templateMap;

        let fields: Record<string, unknown> = { ...templateMap };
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

        // Apply all fields to the map
        Object.assign(this.map, fields);
        if (Object.keys(allTemplateSections).length > 0) {
            Object.defineProperty(this.map, '_templateSections', {
                value: allTemplateSections,
                enumerable: false,
                writable: true,
                configurable: true
            });
        }
        

        // Clear entity links as they reference template entities
        this.map.linkedLocations = [];
        this.map.linkedCharacters = [];
        this.map.linkedEvents = [];
        this.map.linkedItems = [];
        this.map.linkedGroups = [];

        // Ensure markers array exists
        if (!this.map.markers) {
            this.map.markers = [];
        }
    }


   private async confirmDelete(): Promise<boolean> {
        return new Promise((resolve) => {
            const modal = new Modal(this.app);
            modal.setTitle(t('mapModalConfirmDelete'));
            modal.contentEl.createEl('p', {
                text: t('eraListModalAreYouSureYouWant', this.map.name)
            });
            modal.contentEl.createEl('br');
            const buttons = new Setting(modal.contentEl);
            buttons.addButton(button => button
                .setButtonText(t('cancel'))
                .onClick(() => {
                    modal.close();
                    resolve(false);
                }));
            buttons.addButton(button => button
                .setButtonText(t('delete'))
                .setCta()
                .setClass('mod-warning')
                .onClick(() => {
                    modal.close();
                    resolve(true);
                }));
            modal.open();
        });
    }

    refresh(): void {
        this.onClose();
        void this.onOpen();
    }
}


