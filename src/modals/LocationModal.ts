 
import { App, Setting, Notice, ButtonComponent, parseYaml, setIcon } from 'obsidian';
import { Location } from '../types'; // Assumes Location type no longer has charactersPresent, eventsHere, subLocations
import { parseSectionsFromMarkdown } from '../yaml/EntitySections';
import StorytellerSuitePlugin from '../main';
import { t } from '../i18n/strings';
import { addImageSelectionButtons } from '../utils/ImageSelectionHelper';
import { LocationPicker } from '../components/LocationPicker';
import { LocationService } from '../services/LocationService';
import { AddEntityToLocationModal } from './AddEntityToLocationModal';
import { GalleryImageSuggestModal } from './GalleryImageSuggestModal';
// TODO: Maps feature - MapSuggestModal to be reimplemented
// import { MapSuggestModal } from './MapSuggestModal';
import { ResponsiveModal } from './ResponsiveModal';
import { TemplatePickerModal } from './TemplatePickerModal';
import type { Template, TemplateEntity, TemplateVariableValue } from '../templates/TemplateTypes';
import { EntityCustomFieldsEditor, customFieldEditorOptions } from './entity/EntityCustomFieldsEditor';
import { EntityGroupSelector } from './entity/EntityGroupSelector';
import { confirmWithModal } from './ui/ConfirmModal';
import { isModalFieldVisible } from './entity/ModalFieldVisibility';
import { createCollapsibleModalSection } from './entity/CollapsibleModalSection';
// Placeholder imports for suggesters -
// import { CharacterSuggestModal } from './CharacterSuggestModal';
// import { EventSuggestModal } from './EventSuggestModal';

export type LocationModalSubmitCallback = (location: Location) => Promise<void>;
export type LocationModalDeleteCallback = (location: Location) => Promise<void>;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class LocationModal extends ResponsiveModal {
    location: Location;
    plugin: StorytellerSuitePlugin;
    onSubmit: LocationModalSubmitCallback;
    onDelete?: LocationModalDeleteCallback;
    isNew: boolean;
    private imagesListEl!: HTMLElement;
    private readonly customFieldsEditor: EntityCustomFieldsEditor;
    private readonly groupSelector: EntityGroupSelector;

    constructor(app: App, plugin: StorytellerSuitePlugin, location: Location | null, onSubmit: LocationModalSubmitCallback, onDelete?: LocationModalDeleteCallback) {
        super(app);
        this.plugin = plugin;
        this.isNew = location === null;
        // Remove charactersPresent, eventsHere, subLocations from initialization
        const initialLocation = location ? { ...location } : {
            name: '', description: '', history: '', locationType: undefined, region: undefined, status: undefined, profileImagePath: undefined,
            parentLocationId: undefined,
            customFields: {},
            filePath: undefined,
            mapId: undefined,
            relatedMapIds: [],
            markerIds: []
        };
        if (!initialLocation.customFields) initialLocation.customFields = {};
        if (!initialLocation.relatedMapIds) initialLocation.relatedMapIds = [];
        if (!initialLocation.markerIds) initialLocation.markerIds = [];
        // Preserve filePath if editing
        if (location && location.filePath) initialLocation.filePath = location.filePath;
        // REMOVED: Check for subLocations removed
        // if (!initialLocation.subLocations) initialLocation.subLocations = [];

        this.location = initialLocation;
        this.customFieldsEditor = new EntityCustomFieldsEditor(this.app, 'location', this.location.customFields,
            customFieldEditorOptions(this.plugin, 'location', () => this.location));
        this.groupSelector = new EntityGroupSelector({
            plugin: this.plugin,
            description: t('assignToGroupsDesc'),
            getSelectedGroupIds: () => this.location.groups,
            setSelectedGroupIds: groupIds => {
                this.location.groups = groupIds;
            },
            loadSelectedGroupIds: async () => {
                const identifier = this.location.id || this.location.name;
                const locations = await this.plugin.listLocations();
                return (locations.find(current => (current.id || current.name) === identifier)?.groups || this.location.groups || []);
            },
            persistAdd: async groupId => {
                await this.plugin.addMemberToGroup(groupId, 'location', this.location.id || this.location.name);
            },
            persistRemove: async groupId => {
                await this.plugin.removeMemberFromGroup(groupId, 'location', this.location.id || this.location.name);
            }
        });
        this.onSubmit = onSubmit;
        this.onDelete = onDelete;
        this.modalEl.addClass('storyteller-location-modal');
    }

    /**
     * Whether a field is turned on for this vault. A hidden field is simply not
     * rendered; its stored value rides along untouched on the object that gets
     * submitted, so turning one off never discards data.
     */
    private shows(fieldKey: string): boolean {
        return isModalFieldVisible(this.plugin.settings.hiddenModalFields, 'location', fieldKey);
    }

    /**
     * The "Your fields" section. Only exists when the vault defines typed fields
     * for locations: the editor renders nothing otherwise, and the empty
     * section is then removed.
     */
    private renderDefinedFieldsSection(contentEl: HTMLElement): void {
        const body = createCollapsibleModalSection(contentEl, {
            title: t('bookModalYourFields'),
            description: t('locationModalTypedFieldsYouDefinedIn'),
            icon: 'list-checks',
            open: true,
        });
        this.customFieldsEditor.renderDefinedFields(body, { heading: false });
        if (!body.hasChildNodes()) body.parentElement?.remove();
    }

    onOpen() { void (async () => {
        super.onOpen(); // Call ResponsiveModal's mobile optimizations

        const { contentEl, footerEl } = this.createStructuredModalLayout();
        contentEl.createEl('h2', { text: this.isNew ? t('createNewLocation') : `${t('edit')} ${this.location.name}` });

        // Auto-apply default template for new locations
        if (this.isNew && !this.location.name) {
            const defaultTemplateId = this.plugin.settings.defaultTemplates?.['location'];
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
                                            await this.applyTemplateToLocationWithVariables(defaultTemplate, variableValues);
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
                            await this.applyTemplateToLocation(defaultTemplate);
                            new Notice(t('sceneDefaultTemplateApplied'));
                        } catch {
                            
                            new Notice(t('sceneDefaultTemplateError'));
                        }
                    }
                }
            }
        }

        // Load entity lists for name resolution
        const [maps, characters, events, plotItems] = await Promise.all([
            this.plugin.listMaps(),
            this.plugin.listCharacters(),
            this.plugin.listEvents(),
            this.plugin.listPlotItems()
        ]);

        // Helper to resolve map ID to name
        const getMapName = (mapId: string): string => {
            const map = maps.find(m => m.id === mapId || m.name === mapId);
            return map?.name || mapId;
        };

        // Helper to resolve entity ID to name based on type
        const getEntityName = (entityId: string, entityType: string): string => {
            switch (entityType) {
                case 'character': {
                    const char = characters.find(c => c.id === entityId || c.name === entityId);
                    return char?.name || entityId;
                }
                case 'event': {
                    const event = events.find(e => e.id === entityId || e.name === entityId);
                    return event?.name || entityId;
                }
                case 'item': {
                    const item = plotItems.find(i => i.id === entityId || i.name === entityId);
                    return item?.name || entityId;
                }
                default:
                    return entityId;
            }
        };

        // --- Template Selector (for new locations) ---
        if (this.isNew) {
            new Setting(contentEl)
                .setName(t('sceneStartFromTemplate'))
                .setDesc(t('locationModalOptionallyStartWithAPre'))
                .addButton(button => button
                    .setButtonText(t('sceneChooseTemplate'))
                    .setTooltip(t('locationModalSelectALocationTemplate'))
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
                                                        await this.applyTemplateToLocationWithVariables(template, variableValues);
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
                                    await this.applyTemplateToLocation(template);
                                    this.refresh();
                                    new Notice(t('templateApplied', template.name));
                                }
                            })(); },
                            'location' // Filter to location templates only
                        ).open();
                    })
                );
        }

        // --- Basic Fields ---
        new Setting(contentEl)
            .setName(t('name'))
            .setDesc(t('locationNameDesc'))
            .addText(text => text
                .setPlaceholder(t('enterLocationName'))
                .setValue(this.location.name)
                .onChange(value => {
                    this.location.name = value;
                })
                .inputEl.addClass('storyteller-modal-input-large')
            );

        // --- Profile Image ---
        if (this.shows('profileImage')) {
            const profileImageSetting = new Setting(contentEl)
                .setName(t('image'))
                .setDesc('')
                .then(setting => {
                    setting.descEl.addClass('storyteller-modal-setting-vertical');
                });
        
            const imagePathDesc = profileImageSetting.descEl.createEl('small', { 
                text: t('currentValue', this.location.profileImagePath || t('none')) 
            });
        
            // Add image selection buttons (Gallery, Upload, Vault, Clear)
            addImageSelectionButtons(
                profileImageSetting,
                this.app,
                this.plugin,
                {
                    currentPath: this.location.profileImagePath,
                    onSelect: (path) => {
                        this.location.profileImagePath = path;
                    },
                    descriptionEl: imagePathDesc
                }
            );
        }

        if (this.shows('description')) {
            new Setting(contentEl)
                .setName(t('description'))
                .setClass('storyteller-modal-setting-vertical')
                .addTextArea(text => {
                    text
                        .setPlaceholder(t('locationDescriptionPh'))
                        .setValue(this.location.description || '')
                        .onChange(value => {
                            this.location.description = value || undefined;
                        });
                    text.inputEl.rows = 4;
                    text.inputEl.addClass('storyteller-modal-textarea');
                });
        }

        // --- Hierarchical Location Type ---
        if (this.shows('type')) {
            new Setting(contentEl)
                .setName(t('locationModalHierarchyType'))
                .setDesc(t('locationModalTypeInTheLocationHierarchy'))
                .addDropdown(dropdown => {
                    dropdown
                        .addOption('', t('noneOption'))
                        .addOption('world', t('campaignRailWorld'))
                        .addOption('continent', t('locationModalContinent'))
                        .addOption('region', t('region'))
                        .addOption('city', t('locationModalCity'))
                        .addOption('district', t('locationModalDistrict'))
                        .addOption('building', t('locationModalBuilding'))
                        .addOption('room', t('locationModalRoom'))
                        .addOption('custom', t('custom'))
                        .setValue(this.location.type || '')
                        .onChange(value => {
                            this.location.type = (value || undefined) as Location['type'];
                        });
                });
        }

        // Typed fields come straight after the core fields.
        this.customFieldsEditor.setFields(this.location.customFields);
        this.renderDefinedFieldsSection(contentEl);

        const placeVisible = this.shows('locationType') || this.shows('region') || this.shows('status');
        const placeBody = placeVisible
            ? createCollapsibleModalSection(contentEl, {
                title: t('locationModalPlaceDetails'),
                description: t('locationModalWhatKindOfPlaceThis'),
                icon: 'map-pin',
                open: Boolean(this.location.locationType || this.location.region || this.location.status),
            })
            : null;

        if (placeBody && this.shows('locationType')) {
            new Setting(placeBody)
                .setName(t('type'))
                .setDesc(t('locationTypeDesc'))
                .addText(text => text
                    .setValue(this.location.locationType || '')
                    .onChange(value => { this.location.locationType = value || undefined; }));
        }

        if (placeBody && this.shows('region')) {
            new Setting(placeBody)
                .setName(t('region'))
                .setDesc(t('locationRegionDesc'))
                .addText(text => text
                    .setValue(this.location.region || '')
                    .onChange(value => { this.location.region = value || undefined; }));
        }

        if (placeBody && this.shows('status')) {
            new Setting(placeBody)
                .setName(t('status'))
                .setDesc(t('locationStatusDesc'))
                .addText(text => text
                    .setValue(this.location.status || '')
                    .onChange(value => { this.location.status = value || undefined; }));
        }

        if (this.shows('history')) {
            const historyBody = createCollapsibleModalSection(contentEl, {
                title: t('history'),
                description: t('locationModalOriginAndEventsThatShaped'),
                icon: 'book-open',
                open: Boolean(this.location.history),
            });
            new Setting(historyBody)
                .setName(t('history'))
                .setClass('storyteller-modal-setting-vertical')
                .addTextArea(text => {
                    text
                        .setPlaceholder(t('locationHistoryPh'))
                        .setValue(this.location.history || '')
                        .onChange(value => {
                            this.location.history = value || undefined;
                        });
                    text.inputEl.rows = 4;
                    text.inputEl.addClass('storyteller-modal-textarea');
                });
        }

        const hierVisible = this.shows('parentLocationId') || this.shows('childLocationIds') || this.shows('mapBindings');
        const hierBody = hierVisible
            ? createCollapsibleModalSection(contentEl, {
                title: t('locationModalHierarchyAndMaps'),
                description: t('locationModalParentAndChildPlacesAnd'),
                icon: 'network',
                open: Boolean(this.location.parentLocationId || this.location.childLocationIds?.length || this.location.mapBindings?.length),
            })
            : null;

        // --- Parent Location (Hierarchical) ---
        const locationService = new LocationService(this.plugin);
        if (hierBody && this.shows('parentLocationId')) {
            hierBody.createEl('h4', { text: t('locationModalParentLocation') });
            const parentLocationContainer = hierBody.createDiv('storyteller-location-picker-container');
            new LocationPicker(
                this.plugin,
                parentLocationContainer,
                this.location.parentLocationId,
                (locationId: string) => { void (async () => {
                    if (locationId) {
                        // Check for circular reference
                        if (await this.wouldCreateCircularReferenceById(locationId)) {
                            new Notice(t('locationModalCannotSetParentToA'));
                            return;
                        }
                    }
                    this.location.parentLocationId = locationId || undefined;
                    // Also update legacy parentLocation for backward compatibility
                    if (locationId) {
                        const parent = await locationService.getLocation(locationId);
                        this.location.parentLocationId = parent?.name;
                    } else {
                        this.location.parentLocationId = undefined;
                    }
                })(); }
            );
        }

        if (hierBody && this.shows('childLocationIds')) {
            // --- Child Locations ---
            hierBody.createEl('h4', { text: t('locationModalChildLocations') });
            const childLocationsContainer = hierBody.createDiv('storyteller-child-locations');
        
            if (this.location.childLocationIds && this.location.childLocationIds.length > 0) {
                const childrenList = childLocationsContainer.createEl('ul', { cls: 'storyteller-children-list' });
                // Load all child locations in parallel
                const childPromises = this.location.childLocationIds.map(childId => 
                    locationService.getLocation(childId)
                );
                const children = await Promise.all(childPromises);
            
                for (const child of children) {
                    if (child) {
                        const li = childrenList.createEl('li');
                        li.createSpan({ cls: 'child-name', text: child.name });
                        li.addEventListener('click', () => {
                            // Open child location modal
                            new LocationModal(
                                this.app,
                                this.plugin,
                                child,
                                async (updated) => await this.plugin.saveLocation(updated)
                            ).open();
                        });
                    }
                }
            } else {
                childLocationsContainer.createDiv({ text: t('locationModalNoChildLocations'), cls: 'no-children' });
            }
        }

        // --- Map Bindings ---
        if (hierBody && this.shows('mapBindings')) {
            hierBody.createEl('h4', { text: t('locationModalMapBindings') });
            const mapBindingsContainer = hierBody.createDiv('storyteller-map-bindings');
        
            if (this.location.mapBindings && this.location.mapBindings.length > 0) {
                const bindingsList = mapBindingsContainer.createEl('ul', { cls: 'storyteller-map-bindings-list' });
                for (const binding of this.location.mapBindings) {
                    const li = bindingsList.createEl('li');
                    const mapName = getMapName(binding.mapId);
                    li.createSpan({ cls: 'map-id', text: mapName });
                    li.createSpan({ cls: 'map-coords', text: `[${binding.coordinates[0]}, ${binding.coordinates[1]}]` });
                    const removeButton = li.createEl('button', { cls: 'remove-binding-btn', text: t('campaignRemove') });
                    removeButton.addEventListener('click', () => { void (async () => {
                        await locationService.removeMapBinding(this.location.id || this.location.name, binding.mapId);
                        this.location.mapBindings = this.location.mapBindings?.filter(b => b.mapId !== binding.mapId);
                        this.refresh();
                    })(); });
                }
            } else {
                mapBindingsContainer.createDiv({ text: t('locationModalNoMapBindings'), cls: 'no-bindings' });
            }
        
            for (const map of maps.filter(m => m.placementGrid?.areas.some(a => a.locationId === this.location.id) && !this.location.mapBindings?.some(b => b.mapId === (m.id || m.name)))) {
                const row = mapBindingsContainer.createDiv();
                row.createSpan({ text: t('locationModal0GridArea', map.name) });
                const remove = row.createEl('button', { text: t('locationModalRemoveFromMap') });
                remove.onclick = () => { void (async () => {
                    try { await locationService.removeMapBinding(this.location.id || this.location.name, map.id || map.name); this.refresh(); }
                    catch (error) { new Notice(t('gridControllerRemovalFailed0', String(error))); }
                })(); };
            }
            new Setting(hierBody)
                .addButton(button => button
                    .setButtonText(t('locationModalAddMapBinding'))
                    .setIcon('plus')
                    .onClick(() => {
                        new Notice(t('locationModalAddMapBindingFunctionalitySelect'));
                        // TODO: Implement map binding modal
                    }));
        }

        // --- Associated Images ---
        if (this.shows('images')) {
            const imagesBody = createCollapsibleModalSection(contentEl, {
                title: t('associatedImages'),
                description: t('locationModalGalleryPicturesOfThisPlace'),
                icon: 'images',
                open: Boolean(this.location.images?.length),
            });
            const imagesSetting = new Setting(imagesBody)
                .setName(t('associatedImages'))
                .setDesc(t('imageGallery'));
            // Store the list container element
            this.imagesListEl = imagesSetting.controlEl.createDiv('storyteller-modal-list');
            this.renderImagesList(this.imagesListEl, this.location.images || []); // Initial render

            // Gallery selection button
            imagesSetting.addButton(button => button
                .setButtonText(t('select'))
                .setTooltip(t('selectFromGallery'))
                .setCta()
                .onClick(() => {
                    new GalleryImageSuggestModal(this.app, this.plugin, (selectedImage) => {
                        if (selectedImage && selectedImage.filePath) {
                            const imagePath = selectedImage.filePath;
                            if (!this.location.images) {
                                this.location.images = [];
                            }
                            if (!this.location.images.includes(imagePath)) {
                                this.location.images.push(imagePath);
                                this.renderImagesList(this.imagesListEl, this.location.images);
                            }
                        }
                    }).open();
                }));

            // Upload button
            imagesSetting.addButton(button => button
                .setButtonText(t('upload'))
                .setTooltip(t('uploadImage'))
                .onClick(async () => {
                    const fileInput = createEl('input');
                    fileInput.type = 'file';
                    fileInput.accept = 'image/*';
                    fileInput.onchange = async () => {
                        const file = fileInput.files?.[0];
                        if (file) {
                            try {
                                await this.plugin.ensureFolder(this.plugin.settings.galleryUploadFolder);
                                const timestamp = Date.now();
                                const sanitizedName = file.name.replace(/[^\w\s.-]/g, '').replace(/\s+/g, '_');
                                const fileName = `${timestamp}_${sanitizedName}`;
                                const filePath = `${this.plugin.settings.galleryUploadFolder}/${fileName}`;
                                const arrayBuffer = await file.arrayBuffer();
                                await this.app.vault.createBinary(filePath, arrayBuffer);
                                if (!this.location.images) {
                                    this.location.images = [];
                                }
                                if (!this.location.images.includes(filePath)) {
                                    this.location.images.push(filePath);
                                    this.renderImagesList(this.imagesListEl, this.location.images);
                                }
                                new Notice(t('imageUploaded', fileName));
                            } catch {
                            
                                new Notice(t('errorUploadingImage'));
                            }
                        }
                    };
                    fileInput.click();
                }));
        }

        if (this.shows('entityRefs')) {
            // --- Entities at Location ---
            const whoBody = createCollapsibleModalSection(contentEl, {
                title: t('locationModalWhoIsHere'),
                description: t('locationModalCharactersEventsAndItemsPlaced'),
                icon: 'users',
                open: Boolean(this.location.entityRefs?.length),
            });
            const entitiesContainer = whoBody.createDiv('storyteller-location-entities');
        
            if (this.location.entityRefs && this.location.entityRefs.length > 0) {
                const entitiesList = entitiesContainer.createEl('ul', { cls: 'storyteller-entities-list' });
                for (const entityRef of this.location.entityRefs) {
                    const li = entitiesList.createEl('li');
                    const entityName = getEntityName(entityRef.entityId, entityRef.entityType);
                    const supportedTypes = ['character', 'event', 'item'];
                    const isSupportedType = true;
                
                    li.createSpan({ cls: 'entity-type', text: entityRef.entityType });
                    li.createSpan({ cls: 'entity-name', text: entityName });
                    if (entityRef.relationship) {
                        li.createSpan({ cls: 'entity-rel', text: `(${entityRef.relationship})` });
                    }
                
                    if (isSupportedType) {
                        const removeButton = li.createEl('button', { cls: 'remove-entity-btn', text: t('campaignRemove') });
                        removeButton.addEventListener('click', () => { void (async () => {
                            // Use comprehensive removal that also clears entity's location reference
                            if (supportedTypes.includes(entityRef.entityType)) {
                            await this.plugin.removeEntityFromMap(
                                entityRef.entityId,
                                entityRef.entityType as 'character' | 'event' | 'item',
                                this.location.id || this.location.name
                            );
                            } else {
                                await locationService.removeEntityFromLocation(this.location.id || this.location.name, entityRef.entityId);
                                const { detachFromMaps } = await import('../services/MapMembershipService');
                                for (const map of maps) if (this.location.mapBindings?.some(b => b.mapId === (map.id || map.name)) || map.placementGrid?.areas.some(a => a.locationId === this.location.id)) {
                                    await detachFromMaps(this.plugin, entityRef.entityType, entityRef.entityId, entityRef.entityName, map.id || map.name);
                                }
                            }
                            // Reload location from plugin to get updated entityRefs
                            const updatedLocation = await locationService.getLocation(
                                this.location.id || this.location.name
                            );
                            if (updatedLocation) {
                                this.location = updatedLocation;
                            }
                            this.refresh();
                        })(); });
                    }
                }
            } else {
                entitiesContainer.createDiv({ text: t('locationModalNoEntitiesAtThisLocation'), cls: 'no-entities' });
            }
        
            new Setting(whoBody)
                .addButton(button => button
                    .setButtonText(t('addCharacter'))
                    .setIcon('user')
                    .onClick(() => {
                        new AddEntityToLocationModal(
                            this.app,
                            this.plugin,
                            this.location,
                            'character',
                            (entityId, relationship) => { void (async () => {
                                await locationService.addEntityToLocation(
                                    this.location.id || this.location.name,
                                    { entityId, entityType: 'character', relationship }
                                );
                                // Reload location from plugin to get updated entityRefs
                                const updatedLocation = await locationService.getLocation(
                                    this.location.id || this.location.name
                                );
                                if (updatedLocation) {
                                    this.location = updatedLocation;
                                }
                                this.refresh();
                            })(); }
                        ).open();
                    }))
                .addButton(button => button
                    .setButtonText(t('compendiumEntryModalAddEvent'))
                    .setIcon('calendar')
                    .onClick(() => {
                        new AddEntityToLocationModal(
                            this.app,
                            this.plugin,
                            this.location,
                            'event',
                            (entityId, relationship) => { void (async () => {
                                await locationService.addEntityToLocation(
                                    this.location.id || this.location.name,
                                    { entityId, entityType: 'event', relationship }
                                );
                                // Reload location from plugin to get updated entityRefs
                                const updatedLocation = await locationService.getLocation(
                                    this.location.id || this.location.name
                                );
                                if (updatedLocation) {
                                    this.location = updatedLocation;
                                }
                                this.refresh();
                            })(); }
                        ).open();
                    }))
                .addButton(button => button
                    .setButtonText(t('compendiumEntryModalAddItem'))
                    .setIcon('box')
                    .onClick(() => {
                        new AddEntityToLocationModal(
                            this.app,
                            this.plugin,
                            this.location,
                            'item',
                            (entityId, relationship) => { void (async () => {
                                await locationService.addEntityToLocation(
                                    this.location.id || this.location.name,
                                    { entityId, entityType: 'item', relationship }
                                );
                                // Reload location from plugin to get updated entityRefs
                                const updatedLocation = await locationService.getLocation(
                                    this.location.id || this.location.name
                                );
                                if (updatedLocation) {
                                    this.location = updatedLocation;
                                }
                                this.refresh();
                            })(); }
                        ).open();
                    }));
        }

        const worldVisible = this.shows('cultures') || this.shows('balance') || this.shows('linkedEconomies') || this.shows('groups');
        const worldBody = worldVisible
            ? createCollapsibleModalSection(contentEl, {
                title: t('characterModalWorldBuilding'),
                description: t('locationModalCulturesFinancesEconomiesAndGroups'),
                icon: 'globe',
                open: Boolean(
                    this.location.cultures?.length || this.location.balance || this.location.ledger?.length
                    || this.location.linkedEconomies?.length || this.location.groups?.length
                ),
            })
            : null;

        if (worldBody && this.shows('cultures')) {
            // --- Cultures ---
            worldBody.createEl('h4', { text: t('cultures') });
            if (!Array.isArray(this.location.cultures)) this.location.cultures = [];
            const locCultureChips = worldBody.createDiv('storyteller-linked-chips');
            const renderLocCultureChips = () => {
                locCultureChips.empty();
                for (const name of this.location.cultures!) {
                    const chip = locCultureChips.createSpan({ cls: 'storyteller-linked-chip' });
                    chip.createSpan({ text: name });
                    const rm = chip.createEl('button', { cls: 'storyteller-chip-remove', attr: { 'aria-label': t('campaignRemove') } });
                    setIcon(rm, 'x');
                    rm.addEventListener('click', () => {
                        this.location.cultures = this.location.cultures!.filter(n => n !== name);
                        renderLocCultureChips();
                    });
                }
            };
            renderLocCultureChips();
            const allCulturesForLoc = await this.plugin.listCultures();
            new Setting(worldBody)
                .setName(t('characterModalAddCulture'))
                .addDropdown(dd => {
                    dd.addOption('', t('characterModalSelectCulture'));
                    allCulturesForLoc.forEach(c => { dd.addOption(c.name, c.name); });
                    dd.onChange(val => {
                        if (val && !this.location.cultures!.includes(val)) {
                            this.location.cultures!.push(val);
                            renderLocCultureChips();
                        }
                        dd.setValue('');
                    });
                });
        }

        if (worldBody && this.shows('balance')) {
            // --- Finances ---
            worldBody.createEl('h4', { text: t('characterModalFinances') });
            new Setting(worldBody)
                .setName(t('locationModalTreasuryBalance'))
                .setDesc(t('locationModalEconomicWealthOfThisLocation'))
                .addText(text => text
                    .setValue(this.location.balance || '')
                    .onChange(val => { this.location.balance = val.trim() || undefined; this.location.balanceAuto = false; })
                );
            if (this.location.ledger && this.location.ledger.length > 0) {
                worldBody.createDiv('storyteller-ledger-preview').createEl('p', {
                    cls: 'storyteller-ledger-note',
                    text: t('characterModal0TransactionSInNote', this.location.ledger.length)
                });
            }
        }

        if (worldBody && this.shows('linkedEconomies')) {
            // --- Linked Economies ---
            worldBody.createEl('h4', { text: t('economies') });
            if (!Array.isArray(this.location.linkedEconomies)) this.location.linkedEconomies = [];
            const locEconChips = worldBody.createDiv('storyteller-linked-chips');
            const renderLocEconChips = () => {
                locEconChips.empty();
                for (const name of (this.location.linkedEconomies ?? [])) {
                    const chip = locEconChips.createSpan({ cls: 'storyteller-linked-chip' });
                    chip.createSpan({ text: name });
                    const rm = chip.createEl('button', { cls: 'storyteller-chip-remove', attr: { 'aria-label': t('campaignRemove') } });
                    setIcon(rm, 'x');
                    rm.addEventListener('click', () => {
                        this.location.linkedEconomies = this.location.linkedEconomies!.filter(n => n !== name);
                        renderLocEconChips();
                    });
                }
            };
            renderLocEconChips();
            const allEconomiesForLoc = await this.plugin.listEconomies();
            new Setting(worldBody)
                .setName(t('characterModalAddEconomy'))
                .addDropdown(dd => {
                    dd.addOption('', t('characterModalSelectEconomy'));
                    allEconomiesForLoc.forEach(e => { dd.addOption(e.name, e.name); });
                    dd.onChange(val => {
                        if (val && !(this.location.linkedEconomies ?? []).includes(val)) {
                            if (!Array.isArray(this.location.linkedEconomies)) this.location.linkedEconomies = [];
                            this.location.linkedEconomies.push(val);
                            renderLocEconChips();
                        }
                        dd.setValue('');
                    });
                });
        }

        // --- Groups ---
        if (worldBody && this.shows('groups')) {
            const groupSelectorContainer = worldBody.createDiv('storyteller-group-selector-container');
            this.groupSelector.attach(groupSelectorContainer);
        }

        // --- Maps Section (Legacy) ---
        // TODO: Maps feature - to be reimplemented
        // contentEl.createEl('h3', { text: 'Maps' });

        // // Primary Map Selector
        // let primaryMapDesc: HTMLElement;
        // new Setting(contentEl)
        //     .setName('Primary Map')
        //     .setDesc('')
        //     .then(setting => {
        //         primaryMapDesc = setting.descEl.createEl('small', {
        //             text: `Current: ${this.location.mapId || 'None'}`
        //         });
        //         setting.descEl.addClass('storyteller-modal-setting-vertical');
        //     })
        //     .addButton(button => button
        //         .setButtonText('Select Map')
        //         .setTooltip('Choose the main map where this location appears')
        //         .onClick(() => {
        //             // Maps feature to be implemented
        //         }))
        //     .addButton(button => button
        //         .setIcon('cross')
        //         .setTooltip('Clear primary map')
        //         .setClass('mod-warning')
        //         .onClick(() => {
        //             this.location.mapId = undefined;
        //             // primaryMapDesc.setText(`Current: None`);
        //         }));

        // // Related Maps List
        // const relatedMapsContainer = contentEl.createDiv('storyteller-modal-linked-entities');
        // this.renderRelatedMapsList(relatedMapsContainer);

        // new Setting(contentEl)
        //     .addButton(button => button
        //         .setButtonText('Add Related Map')
        //         .setIcon('plus')
        //         .onClick(() => {
        //             // Maps feature to be implemented
        //         }));

        // --- Custom Fields ---
        if (this.shows('customFields')) {
            const customFieldsBody = createCollapsibleModalSection(contentEl, {
                title: t('customFields'),
                description: t('bookModalAdditionalPropertiesSpecificToThis'),
                icon: 'list-plus',
                open: Boolean(Object.keys(this.location.customFields || {}).length),
            });
            this.customFieldsEditor.renderFreeFormSection(customFieldsBody, { heading: false });
        }

        if (!this.isNew && this.onDelete) {
            this.createFooterButton(footerEl, t('deleteLocation'), async () => {
                if (await confirmWithModal(this.app, {
                    title: t('confirm'),
                    body: t('confirmDeleteLocation', this.location.name),
                    confirmText: t('delete'),
                })) {
                    if (this.onDelete) {
                        try {
                            await this.onDelete(this.location);
                            new Notice(t('locationDeleted', this.location.name));
                            this.close();
                        } catch {
                            
                            new Notice(t('failedToDelete', t('location')));
                        }
                    }
                }
            }, { warning: true });
        }

        footerEl.createDiv({ cls: 'storyteller-modal-button-spacer', attr: { 'aria-hidden': 'true' } });

        this.createFooterButton(footerEl, t('cancel'), () => {
            this.close();
        });

        this.createFooterButton(footerEl, this.isNew ? t('createLocation') : t('saveChanges'), async () => {
            if (!this.location.name?.trim()) {
                new Notice(t('locationNameRequired'));
                return;
            }
            this.location.description = this.location.description || '';
            this.location.history = this.location.history || '';
            try {
                const customFields = this.customFieldsEditor.getFields();
                if (!customFields) {
                    return;
                }
                this.location.customFields = customFields;
                await this.onSubmit(this.location);
                this.close();
            } catch {
                
                new Notice(t('failedToSave', t('location')));
            }
        }, { cta: true });
    })(); }

    



  /**
     * Check if setting a parent location by ID would create a circular reference
     */
    private async wouldCreateCircularReferenceById(locationId: string): Promise<boolean> {
        const locationService = new LocationService(this.plugin);
        const currentId = this.location.id || this.location.name;
        if (locationId === currentId) {
            return true;
        }
        const descendants = await locationService.getLocationDescendants(currentId);
        return descendants.some(d => (d.id || d.name) === locationId);
    }

    /**
     * Check if setting the given location as parent would create a circular reference
     */
    private async wouldCreateCircularReference(parentLocationName: string): Promise<boolean> {
        // If trying to set self as parent, that's circular
        if (parentLocationName === this.location.name) {
            return true;
        }

        // Get all locations to check the hierarchy
        const allLocations = await this.plugin.listLocations();
        const locationMap = new Map<string, Location>();
        
        // Create a map for quick lookup
        allLocations.forEach(loc => {
            locationMap.set(loc.name, loc);
        });

        // Check if the proposed parent has this location as an ancestor
        let currentLocation = locationMap.get(parentLocationName);
        const visited = new Set<string>();
        
        while (currentLocation && currentLocation.parentLocationId) {
            // If we've seen this location before, there's already a cycle
            if (visited.has(currentLocation.name)) {
                return true;
            }
            visited.add(currentLocation.name);
            
            // If the parent's ancestor is this location, it would create a cycle
            if (currentLocation.parentLocationId === this.location.name) {
                return true;
            }
            
            // Move up the hierarchy
            currentLocation = locationMap.get(currentLocation.parentLocationId);
        }

        return false;
    }

    private hasMultipleEntities(template: Template): boolean {
        if (!template.entities) return false;
        
        let entityCount = 0;
        if (template.entities.locations?.length) entityCount += template.entities.locations.length;
        if (template.entities.characters?.length) entityCount += template.entities.characters.length;
        if (template.entities.events?.length) entityCount += template.entities.events.length;
        if (template.entities.items?.length) entityCount += template.entities.items.length;
        if (template.entities.groups?.length) entityCount += template.entities.groups.length;
        return entityCount > 1;
    }

    private async applyTemplateToLocation(template: Template): Promise<void> {
        if (!template.entities.locations || template.entities.locations.length === 0) {
            new Notice(t('locationModalThisTemplateDoesNotContain'));
            return;
        }

        const templateLoc = template.entities.locations[0];
        await this.applyProcessedTemplateToLocation(templateLoc);
    }

    private async applyTemplateToLocationWithVariables(template: Template, variableValues: Record<string, TemplateVariableValue>): Promise<void> {
        if (!template.entities.locations || template.entities.locations.length === 0) {
            new Notice(t('locationModalThisTemplateDoesNotContain'));
            return;
        }

        // Get the first location from the template
        let templateLoc = template.entities.locations[0];

        // Substitute variables with user-provided values
        const { VariableSubstitution } = await import('../templates/VariableSubstitution');
        const substitutionResult = VariableSubstitution.substituteEntity(
            templateLoc,
            variableValues,
            false // non-strict mode
        );
        templateLoc = substitutionResult.value;

        if (substitutionResult.warnings.length > 0) {
        	// intentional
            
        }

        // Apply the substituted template
        await this.applyProcessedTemplateToLocation(templateLoc);
    }

    private async applyProcessedTemplateToLocation(templateLoc: TemplateEntity<Location>): Promise<void> {
        const { yamlContent, markdownContent, sectionContent, customYamlFields } = templateLoc;

        let fields: Record<string, unknown> = { ...templateLoc };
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
                if ('History' in parsedSections) {
                    fields.history = parsedSections['History'];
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

        // Apply all fields to the location
        Object.assign(this.location, fields);
        if (Object.keys(allTemplateSections).length > 0) {
            Object.defineProperty(this.location, '_templateSections', {
                value: allTemplateSections,
                enumerable: false,
                writable: true,
                configurable: true
            });
        }
        

        // Clear relationships as they reference template entities
        this.location.connections = [];
        this.location.groups = [];
    }

    private refresh(): void {
        // Refresh the modal by reopening it
        void this.onOpen();
    }

    /**
     * Render the list of associated images
     */
    private renderImagesList(container: HTMLElement, images: string[]): void {
        container.empty();
        if (!images || images.length === 0) {
            container.createEl('span', { text: t('none'), cls: 'storyteller-modal-list-empty' });
            return;
        }
        images.forEach((imagePath, index) => {
            const itemEl = container.createDiv('storyteller-modal-list-item');
            itemEl.createSpan({ text: imagePath });
            new ButtonComponent(itemEl)
                .setClass('storyteller-modal-list-remove')
                .setTooltip(t('removeX', imagePath))
                .setIcon('cross')
                .onClick(() => {
                    if (this.location.images) {
                        this.location.images.splice(index, 1);
                        this.renderImagesList(container, this.location.images);
                    }
                });
        });
    }

    onClose() {
        this.groupSelector.dispose();
        this.contentEl.empty();
    }
}

