/**
 * Template Storage Manager
 * Handles loading, saving, and managing templates
 */

import { App, Notice, TFolder, TFile } from 'obsidian';
import {
    Template,
    TemplateFilter,
    TemplateValidationResult,
    TemplateExportData,
    TemplateStats,
    TemplateEntityType,
    SharedTemplatePackage
} from './TemplateTypes';
import { TemplateValidator } from './TemplateValidator';
import {
    TEMPLATE_ENTITY_TYPES,
    getTemplateEntityCounts,
    getTemplateEntityFolder
} from './TemplateEntityRegistry';
import { t } from '../i18n/strings';

interface TemplateNoteManagerLike {
    getAllNoteTemplates(): Template[];
    getNoteTemplate(id: string): Template | undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class TemplateStorageManager {
    private app: App;
    private builtInTemplates: Map<string, Template> = new Map();
    private userTemplates: Map<string, Template> = new Map();
    private templateFolder: string;
    private templateNoteManager?: TemplateNoteManagerLike;
    private disableFolderCreation: boolean;

    constructor(app: App, templateFolder: string = 'StorytellerSuite/Templates', disableFolderCreation: boolean = false) {
        this.app = app;
        this.templateFolder = templateFolder;
        this.disableFolderCreation = disableFolderCreation;
    }

    /**
     * Set the template note manager instance
     */
    setTemplateNoteManager(noteManager: TemplateNoteManagerLike): void {
        this.templateNoteManager = noteManager;
    }

    /**
     * Initialize the template system
     */
    async initialize(): Promise<void> {
        // Load built-in templates
        await this.loadBuiltInTemplates();

        // Load user templates from vault
        await this.loadUserTemplates();

        // Note-based templates are loaded separately by TemplateNoteManager
    }

    /**
     * Load built-in templates from plugin resources
     */
    private async loadBuiltInTemplates(): Promise<void> {
        // Built-in templates will be imported from separate files
        // This allows us to ship them with the plugin

        // Full-world templates
        try {
            const { FANTASY_KINGDOM_TEMPLATE } = await import('./prebuilt/FantasyKingdom');
            this.builtInTemplates.set(FANTASY_KINGDOM_TEMPLATE.id, FANTASY_KINGDOM_TEMPLATE);
        } catch {
        	// intentional
            
        }

        try {
            const { CYBERPUNK_METROPOLIS_TEMPLATE } = await import('./prebuilt/CyberpunkMetropolis');
            this.builtInTemplates.set(CYBERPUNK_METROPOLIS_TEMPLATE.id, CYBERPUNK_METROPOLIS_TEMPLATE);
        } catch {
        	// intentional
            
        }

        try {
            const { MURDER_MYSTERY_TEMPLATE } = await import('./prebuilt/MurderMystery');
            this.builtInTemplates.set(MURDER_MYSTERY_TEMPLATE.id, MURDER_MYSTERY_TEMPLATE);
        } catch {
        	// intentional
            
        }

        // Load built-in character templates
        try {
            const { BUILTIN_CHARACTER_TEMPLATES } = await import('./prebuilt/CharacterTemplates');
            BUILTIN_CHARACTER_TEMPLATES.forEach(template => {
                this.builtInTemplates.set(template.id, template);
            });
        } catch {
        	// intentional
            
        }

        // Load built-in location templates
        try {
            const { BUILTIN_LOCATION_TEMPLATES } = await import('./prebuilt/LocationTemplates');
            BUILTIN_LOCATION_TEMPLATES.forEach(template => {
                this.builtInTemplates.set(template.id, template);
            });
        } catch {
        	// intentional
            
        }

        // Load built-in event templates
        try {
            const { BUILTIN_EVENT_TEMPLATES } = await import('./prebuilt/EventTemplates');
            BUILTIN_EVENT_TEMPLATES.forEach(template => {
                this.builtInTemplates.set(template.id, template);
            });
        } catch {
        	// intentional
            
        }

        // Load built-in item templates
        try {
            const { BUILTIN_ITEM_TEMPLATES } = await import('./prebuilt/ItemTemplates');
            BUILTIN_ITEM_TEMPLATES.forEach(template => {
                this.builtInTemplates.set(template.id, template);
            });
        } catch {
        	// intentional
            
        }

        // Load built-in group templates
        try {
            const { BUILTIN_GROUP_TEMPLATES } = await import('./prebuilt/GroupTemplates');
            BUILTIN_GROUP_TEMPLATES.forEach(template => {
                this.builtInTemplates.set(template.id, template);
            });
        } catch {
        	// intentional
            
        }

        // Load built-in worldbuilding templates (Culture, Economy, MagicSystem)
        try {
            const { BUILTIN_WORLDBUILDING_TEMPLATES } = await import('./prebuilt/WorldbuildingTemplates');
            BUILTIN_WORLDBUILDING_TEMPLATES.forEach(template => {
                this.builtInTemplates.set(template.id, template);
            });
        } catch {
        	// intentional
            
        }

        // Load built-in story structure templates (Chapter, Scene, Reference)
        try {
            const { BUILTIN_STORY_STRUCTURE_TEMPLATES } = await import('./prebuilt/StoryStructureTemplates');
            BUILTIN_STORY_STRUCTURE_TEMPLATES.forEach(template => {
                this.builtInTemplates.set(template.id, template);
            });
        } catch {
        	// intentional
            
        }

        // Load built-in map templates
        try {
            const { MAP_TEMPLATES } = await import('./prebuilt/MapTemplates');
            MAP_TEMPLATES.forEach(template => {
                this.builtInTemplates.set(template.id, template);
            });
        } catch {
        	// intentional
            
        }
    }

    /**
     * Load user templates from vault
     */
    async loadUserTemplates(): Promise<void> {
        this.userTemplates.clear();

        // Only create folders if not disabled
        if (!this.disableFolderCreation) {
            await this.ensureTemplateFolderExists();
            await this.ensureEntityTypeFoldersExist();
        }

        // Load templates from root template folder (for backward compatibility)
        await this.loadTemplatesFromFolder(this.templateFolder);

        // Load templates from entity-type subfolders
        for (const entityType of TEMPLATE_ENTITY_TYPES) {
            const entityTypeFolder = this.getEntityTypeFolder(entityType);
            const folderPath = `${this.templateFolder}/${entityTypeFolder}`;
            await this.loadTemplatesFromFolder(folderPath);
        }
    }

    /**
     * Load templates from a specific folder
     */
    private async loadTemplatesFromFolder(folderPath: string): Promise<void> {
        const folder = this.app.vault.getAbstractFileByPath(folderPath);
        if (!folder || !(folder instanceof TFolder)) {
            return;
        }

        const templateFiles = folder.children.filter(
            file => file instanceof TFile && file.extension === 'json'
        );

        for (const file of templateFiles) {
            if (file instanceof TFile) {
                try {
                    const content = await this.app.vault.read(file);
                    const template = JSON.parse(content) as Template;

                    // Validate template
                    const validation = this.validateTemplate(template);
                    if (validation.isValid) {
                        this.userTemplates.set(template.id, template);
                    } else {
                    	// intentional
                        
                    }
                } catch {
                	// intentional
                    
                }
            }
        }
    }

    /**
     * Ensure template folder exists
     */
    private async ensureTemplateFolderExists(): Promise<void> {
        const folder = this.app.vault.getAbstractFileByPath(this.templateFolder);
        if (!folder) {
            try {
                await this.app.vault.createFolder(this.templateFolder);
            } catch {
                // Folder might have been created by another process
                
            }
        }
    }

    /**
     * Get the folder name for a given entity type
     */
    private getEntityTypeFolder(entityType: TemplateEntityType): string {
        return getTemplateEntityFolder(entityType);
    }

    /**
     * Determine the primary entity type for a template
     */
    private determineTemplateEntityType(template: Template): TemplateEntityType {
        // Use the first entity type if available
        if (template.entityTypes && template.entityTypes.length > 0) {
            return template.entityTypes[0];
        }
        // Default to 'character' if not specified
        return 'character';
    }

    /**
     * Ensure all entity type subfolders exist
     */
    private async ensureEntityTypeFoldersExist(): Promise<void> {
        for (const entityType of TEMPLATE_ENTITY_TYPES) {
            const folderName = this.getEntityTypeFolder(entityType);
            const folderPath = `${this.templateFolder}/${folderName}`;
            const folder = this.app.vault.getAbstractFileByPath(folderPath);
            if (!folder) {
                try {
                    await this.app.vault.createFolder(folderPath);
                } catch {
                    // Folder might already exist, ignore error
                }
            }
        }
    }

    /**
     * Get all templates (built-in, user JSON, and note-based)
     */
    getAllTemplates(): Template[] {
        const templates = [
            ...Array.from(this.builtInTemplates.values()),
            ...Array.from(this.userTemplates.values())
        ];

        // Add note-based templates if note manager is available
        if (this.templateNoteManager) {
            const noteTemplates = this.templateNoteManager.getAllNoteTemplates();
            templates.push(...noteTemplates);
        }

        return templates;
    }

    /**
     * Get filtered templates
     */
    getFilteredTemplates(filter: TemplateFilter): Template[] {
        let templates = this.getAllTemplates();

        // Filter by built-in/custom
        if (filter.showBuiltIn === false) {
            templates = templates.filter(t => !t.isBuiltIn);
        }
        if (filter.showCustom === false) {
            templates = templates.filter(t => t.isBuiltIn);
        }

        // Filter by genre
        if (filter.genre && filter.genre.length > 0) {
            templates = templates.filter(t => filter.genre!.includes(t.genre));
        }

        // Filter by category
        if (filter.category && filter.category.length > 0) {
            templates = templates.filter(t => filter.category!.includes(t.category));
        }

        // Filter by entity types
        if (filter.entityTypes && filter.entityTypes.length > 0) {
            templates = templates.filter(t => {
                if (!t.entityTypes) return false;
                return filter.entityTypes!.some(type => t.entityTypes!.includes(type));
            });
        }

        // Filter by author
        if (filter.author && filter.author.length > 0) {
            templates = templates.filter(t => filter.author!.includes(t.author));
        }

        // Filter by search text
        if (filter.searchText) {
            const searchLower = filter.searchText.toLowerCase();
            templates = templates.filter(t =>
                t.name.toLowerCase().includes(searchLower) ||
                t.description.toLowerCase().includes(searchLower) ||
                t.tags.some(tag => tag.toLowerCase().includes(searchLower))
            );
        }

        // Filter by entity count
        const stats = templates.map(t => ({ template: t, stats: this.getTemplateStats(t) }));
        let filteredStats = stats;

        if (filter.minEntities !== undefined) {
            filteredStats = filteredStats.filter(s => s.stats.totalEntities >= filter.minEntities!);
        }
        if (filter.maxEntities !== undefined) {
            filteredStats = filteredStats.filter(s => s.stats.totalEntities <= filter.maxEntities!);
        }

        templates = filteredStats.map(s => s.template);

        // Sort templates
        if (filter.sortByUsage) {
            templates = templates.sort((a, b) => (b.usageCount || 0) - (a.usageCount || 0));
        } else if (filter.sortByRecent) {
            templates = templates.sort((a, b) => {
                const aTime = a.lastUsed ? new Date(a.lastUsed).getTime() : 0;
                const bTime = b.lastUsed ? new Date(b.lastUsed).getTime() : 0;
                return bTime - aTime;
            });
        }

        return templates;
    }

    /**
     * Get template by ID
     */
    getTemplate(id: string): Template | undefined {
        // Check built-in templates
        const builtIn = this.builtInTemplates.get(id);
        if (builtIn) return builtIn;

        // Check user JSON templates
        const user = this.userTemplates.get(id);
        if (user) return user;

        // Check note-based templates
        if (this.templateNoteManager) {
            const noteTemplate = this.templateNoteManager.getNoteTemplate(id);
            if (noteTemplate) return noteTemplate;
        }

        return undefined;
    }

    /**
     * Save user template
     */
    async saveTemplate(template: Template): Promise<void> {
        if (template.isBuiltIn) {
            throw new Error(t('templateStorageManagerCannotSaveBuiltInTemplates'));
        }

        this.autoPopulateEntityTypes(template);

        // Validate template
        const validation = this.validateTemplate(template);
        if (!validation.isValid) {
            throw new Error(t('templateStorageManagerInvalidTemplate', validation.errors.join(', ')));
        }

        // Update modified timestamp
        template.modified = new Date().toISOString();

        // Determine entity type and folder
        const entityType = this.determineTemplateEntityType(template);
        const entityTypeFolder = this.getEntityTypeFolder(entityType);
        const entityTypeFolderPath = `${this.templateFolder}/${entityTypeFolder}`;

        // Ensure entity type subfolder exists
        await this.ensureTemplateFolderExists();
        await this.ensureEntityTypeFoldersExist();

        // Save to vault in entity-type-specific folder
        const filePath = `${entityTypeFolderPath}/${template.id}.json`;
        const content = JSON.stringify(template, null, 2);

        // Check if template exists in old location (for migration)
        const oldFilePath = `${this.templateFolder}/${template.id}.json`;
        const oldFile = this.app.vault.getAbstractFileByPath(oldFilePath);
        if (oldFile instanceof TFile) {
            // Delete old file if it exists
            await this.deleteTemplateFile(oldFile);
        }

        // Remove stale copies in legacy/root or previous entity-type folders before writing.
        await this.removeStaleTemplateCopies(template.id, filePath);

        // Save to new location
        const existingFile = this.app.vault.getAbstractFileByPath(filePath);
        if (existingFile instanceof TFile) {
            await this.app.vault.modify(existingFile, content);
        } else {
            await this.app.vault.create(filePath, content);
        }

        // Read back from disk so the cache reflects the actual persisted file.
        await this.loadUserTemplates();
        const reloadedTemplate = this.userTemplates.get(template.id);
        if (!reloadedTemplate) {
            throw new Error(t('templateStorageManagerReloadFailed', template.name, filePath));
        }

        new Notice(t('templateStorageManagerTemplate0SavedSuccessfully', template.name));
    }

    /**
     * Delete user template
     */
    async deleteTemplate(id: string): Promise<void> {
        const template = this.userTemplates.get(id);
        if (!template) {
            throw new Error(t('templateStorageManagerTemplateNotFoundOrIs'));
        }

        for (const filePath of this.getTemplateCandidatePaths(id)) {
            const file = this.app.vault.getAbstractFileByPath(filePath);
            if (file instanceof TFile) {
                await this.deleteTemplateFile(file);
            }
        }

        this.userTemplates.delete(id);
        new Notice(t('templateStorageManagerTemplate0Deleted', template.name));
    }

    /**
     * Copy template (useful for creating editable version of built-in)
     * Automatically migrates old format templates to new format
     */
    async copyTemplate(sourceId: string, newName: string): Promise<Template> {
        const source = this.getTemplate(sourceId);
        if (!source) {
            throw new Error(t('templateStorageManagerSourceTemplateNotFound'));
        }

        // Deep clone
        let newTemplate = JSON.parse(JSON.stringify(source)) as Template;
        
        // Migrate to new format if needed
        const { TemplateMigrator } = await import('./TemplateMigrator');
        newTemplate = TemplateMigrator.migrateTemplateToNewFormat(newTemplate);
        
        // Update metadata
        newTemplate = {
            ...newTemplate,
            id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
            name: newName,
            author: 'User',
            isBuiltIn: false,
            isEditable: true,
            created: new Date().toISOString(),
            modified: new Date().toISOString()
        };

        await this.saveTemplate(newTemplate);
        return newTemplate;
    }

    /**
     * Validate template structure and references
     */
    validateTemplate(template: Template): TemplateValidationResult {
        // Use the enhanced TemplateValidator
        return TemplateValidator.validate(template);
    }

    /**
     * Get template statistics
     */
    getTemplateStats(template: Template): TemplateStats {
        const entities = template.entities;
        const entityCounts = getTemplateEntityCounts(entities);

        const totalEntities = Object.values(entityCounts).reduce((a, b) => a + b, 0);

        // Count total relationships
        let totalRelationships = 0;

        const countRelationships = (items: readonly unknown[] | undefined, fields: string[]) => {
            if (!items) return;
            items.forEach(item => {
                if (!isRecord(item)) {
                    return;
                }
                fields.forEach(field => {
                    const value = item[field];
                    if (Array.isArray(value)) {
                        totalRelationships += value.length;
                    } else if (value) {
                        totalRelationships += 1;
                    }
                });
            });
        };

        countRelationships(entities.characters, ['relationships', 'locations', 'events', 'groups', 'connections']);
        countRelationships(entities.locations, ['groups', 'connections']);
        countRelationships(entities.events, ['characters', 'groups', 'connections', 'dependencies']);
        countRelationships(entities.items, ['associatedEvents', 'groups']);
        countRelationships(entities.groups, ['members', 'territories', 'linkedEvents']);

        return {
            totalEntities,
            entityCounts,
            totalRelationships
        };
    }

    /**
     * Export template to JSON file
     */
    async exportTemplate(templateId: string, includeBundledImages: boolean = false): Promise<TemplateExportData> {
        const template = this.getTemplate(templateId);
        if (!template) {
            throw new Error(t('templateNoteManagerTemplateNotFound'));
        }

        const exportData: TemplateExportData = {
            template,
            exportVersion: '1.0.0',
            exportedAt: new Date().toISOString()
        };

        // TODO: Optionally bundle images as base64
        if (includeBundledImages) {
            exportData.bundledImages = [];
            // Collect all image paths and encode them
            // This would require iterating through all entities and their image fields
        }

        return exportData;
    }

    /**
     * Export one or more templates as a shareable package.
     */
    exportSharedTemplatePackage(templateIds: string[], packageName?: string): SharedTemplatePackage {
        const templates = templateIds.map(id => {
            const template = this.getTemplate(id);
            if (!template) {
                throw new Error(t('templateStorageManagerTemplateNotFound', id));
            }
            return this.prepareTemplateForSharing(template);
        });

        const entityTypes = Array.from(new Set(
            templates.flatMap(template => template.entityTypes ?? [])
        ));
        const tags = Array.from(new Set(
            templates.flatMap(template => template.tags ?? [])
        ));

        return {
            packageVersion: '1.0.0',
            exportedAt: new Date().toISOString(),
            manifest: {
                name: packageName || (templates.length === 1 ? templates[0].name : 'Storyteller Template Pack'),
                description: templates.length === 1 ? templates[0].description : `${templates.length} Storyteller Suite templates`,
                author: templates.length === 1 ? templates[0].author : 'User',
                tags,
                entityTypes
            },
            templates
        };
    }

    /**
     * Import a shareable template package. New IDs are generated by default to
     * prevent accidental overwrites of local templates.
     */
    async importSharedTemplatePackage(
        sharedPackage: SharedTemplatePackage,
        options: { generateNewIds?: boolean } = {}
    ): Promise<Template[]> {
        if (!sharedPackage || sharedPackage.packageVersion !== '1.0.0' || !Array.isArray(sharedPackage.templates)) {
            throw new Error(t('templateStorageManagerInvalidOrUnsupportedTemplatePackage'));
        }

        const generateNewIds = options.generateNewIds ?? true;
        const importedTemplates: Template[] = [];
        const { TemplateMigrator } = await import('./TemplateMigrator');

        for (const sourceTemplate of sharedPackage.templates) {
            let template = TemplateMigrator.migrateTemplateToNewFormat(
                JSON.parse(JSON.stringify(sourceTemplate)) as Template
            );

            if (generateNewIds) {
                template = {
                    ...template,
                    id: `imported-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
                    parentTemplateId: sourceTemplate.id
                };
            }

            template.isBuiltIn = false;
            template.isEditable = true;
            template.author = template.author || sharedPackage.manifest.author || 'Imported';
            template.created = new Date().toISOString();
            template.modified = new Date().toISOString();
            template.usageCount = 0;
            template.lastUsed = undefined;
            template.isNoteBased = false;
            template.noteFilePath = undefined;

            this.autoPopulateEntityTypes(template);
            await this.saveTemplate(template);
            const savedTemplate = this.getTemplate(template.id) ?? template;
            importedTemplates.push(savedTemplate);
        }

        return importedTemplates;
    }

    /**
     * Import template from export data
     */
    async importTemplate(exportData: TemplateExportData, generateNewId: boolean = true): Promise<Template> {
        let template = exportData.template;

        if (generateNewId) {
            // Importing the same file again would add another copy of the same template
            const existing = this.findExistingUserCopy(exportData.template);
            if (existing) {
                throw new Error(t('templateStorageManagerAlreadyInLibrary', existing.name));
            }

            // Generate new ID to avoid conflicts
            template = {
                ...template,
                id: `imported-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
                parentTemplateId: exportData.template.id,
                isBuiltIn: false,
                isEditable: true,
                created: new Date().toISOString(),
                modified: new Date().toISOString()
            };
        }

        // TODO: Handle bundled images if present
        if (exportData.bundledImages && exportData.bundledImages.length > 0) {
            // Extract and save bundled images to vault
        }

        await this.saveTemplate(template);
        return template;
    }

    /**
     * Update template folder path
     */
    setTemplateFolder(newPath: string): void {
        this.templateFolder = newPath;
    }

    /**
     * Get template folder path
     */
    getTemplateFolder(): string {
        return this.templateFolder;
    }

    /**
     * Find a user template that is the same template as the given one: the same id, a copy
     * made from it on import, or the same name and version.
     */
    findExistingUserCopy(source: Template): Template | undefined {
        return this.getAllTemplates().find(t =>
            !t.isBuiltIn &&
            (t.id === source.id ||
                t.parentTemplateId === source.id ||
                (t.name === source.name && (t.version ?? '') === (source.version ?? '')))
        );
    }

    /**
     * Increment template usage count
     */
    async incrementUsageCount(templateId: string): Promise<void> {
        const cached = this.getTemplate(templateId);
        if (!cached) return;

        if (cached.isBuiltIn) {
            // Built-in templates are never persisted; keep usage in memory only.
            cached.usageCount = (cached.usageCount || 0) + 1;
            cached.lastUsed = new Date().toISOString();
            return;
        }

        // The cached object may carry unsaved edits (for example, from an editor that was cancelled),
        // so usage is recorded on a fresh copy of the persisted template. Only usage fields change.
        const persisted = await this.readPersistedUserTemplate(templateId);
        if (!persisted) {
            cached.usageCount = (cached.usageCount || 0) + 1;
            cached.lastUsed = new Date().toISOString();
            return;
        }

        await this.saveTemplate({
            ...persisted,
            usageCount: (persisted.usageCount || 0) + 1,
            lastUsed: new Date().toISOString(),
        });
    }

    /**
     * Read the template as currently stored in the vault, bypassing the in-memory cache.
     */
    private async readPersistedUserTemplate(templateId: string): Promise<Template | null> {
        for (const candidatePath of this.getTemplateCandidatePaths(templateId)) {
            const file = this.app.vault.getAbstractFileByPath(candidatePath);
            if (file instanceof TFile) {
                try {
                    return JSON.parse(await this.app.vault.read(file)) as Template;
                } catch {
                    return null;
                }
            }
        }
        return null;
    }

    /**
     * Get templates by entity type
     */
    getTemplatesByEntityType(entityType: TemplateEntityType): Template[] {
        return this.getAllTemplates().filter(t =>
            t.entityTypes?.includes(entityType)
        );
    }

    /**
     * Get recently used templates
     */
    getRecentlyUsedTemplates(limit: number = 5): Template[] {
        return this.getAllTemplates()
            .filter(t => t.lastUsed)
            .sort((a, b) => {
                const aTime = new Date(a.lastUsed!).getTime();
                const bTime = new Date(b.lastUsed!).getTime();
                return bTime - aTime;
            })
            .slice(0, limit);
    }

    /**
     * Get most popular templates
     */
    getMostPopularTemplates(limit: number = 5): Template[] {
        return this.getAllTemplates()
            .filter(t => t.usageCount && t.usageCount > 0)
            .sort((a, b) => (b.usageCount || 0) - (a.usageCount || 0))
            .slice(0, limit);
    }

    /**
     * Auto-populate entityTypes field based on actual entities
     */
    autoPopulateEntityTypes(template: Template): void {
        const entityTypes: TemplateEntityType[] = [];
        const counts = getTemplateEntityCounts(template.entities);
        TEMPLATE_ENTITY_TYPES.forEach(entityType => {
            if (counts[entityType] > 0) {
                entityTypes.push(entityType);
            }
        });

        template.entityTypes = entityTypes;
    }

    private getTemplateCandidatePaths(templateId: string): string[] {
        const candidatePaths = new Set<string>();
        candidatePaths.add(`${this.templateFolder}/${templateId}.json`);

        TEMPLATE_ENTITY_TYPES.forEach(entityType => {
            candidatePaths.add(
                `${this.templateFolder}/${this.getEntityTypeFolder(entityType)}/${templateId}.json`
            );
        });

        return Array.from(candidatePaths);
    }

    private async removeStaleTemplateCopies(templateId: string, keepFilePath: string): Promise<void> {
        const normalizedKeepPath = keepFilePath.toLowerCase();
        for (const candidatePath of this.getTemplateCandidatePaths(templateId)) {
            if (candidatePath.toLowerCase() === normalizedKeepPath) {
                continue;
            }

            const file = this.app.vault.getAbstractFileByPath(candidatePath);
            if (file instanceof TFile) {
                await this.deleteTemplateFile(file);
            }
        }
    }

    private async deleteTemplateFile(file: TFile): Promise<void> {
        if (this.app.fileManager?.trashFile) {
            await this.app.fileManager.trashFile(file);
            return;
        }

        const vaultWithDelete = this.app.vault as typeof this.app.vault & {
            delete?: (file: TFile) => Promise<void>;
            trash?: (file: TFile, system?: boolean) => Promise<void>;
        };
        if (vaultWithDelete.trash) {
            await vaultWithDelete.trash(file, true);
            return;
        }
        if (vaultWithDelete.delete) {
            await vaultWithDelete.delete(file);
        }
    }

    private prepareTemplateForSharing(template: Template): Template {
        const shared = JSON.parse(JSON.stringify(template)) as Template;
        shared.isBuiltIn = false;
        shared.isEditable = true;
        shared.usageCount = 0;
        shared.lastUsed = undefined;
        shared.isNoteBased = false;
        shared.noteFilePath = undefined;
        return shared;
    }
}
