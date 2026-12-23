/**
 * CompileEngine - Core compilation orchestrator for manuscript generation
 * Inspired by Obsidian Longform plugin's compile system
 */

import { App, TFile, Notice } from 'obsidian';
import type StorytellerSuitePlugin from '../main';
import type {
    StoryDraft,
    CompileWorkflow,
    CompileStepConfig,
    CompileContext,
    CompileResult,
    SceneCompileInput,
    ManuscriptCompileInput,
    CompileStepKind,
    CompileStepDefinition,
    Scene
} from '../types';
import { builtInSteps } from './steps';
import { t } from '../i18n/strings';
import { LEGACY_PRESET_NAMES } from './presetText';

/**
 * Status callback for compile progress updates
 */
export interface CompileStatus {
    kind: 'started' | 'step' | 'completed' | 'error';
    stepIndex?: number;
    totalSteps?: number;
    stepName?: string;
    message?: string;
}

/**
 * Main compile engine that orchestrates the compilation pipeline
 */
export class CompileEngine {
    private app: App;
    private plugin: StorytellerSuitePlugin;
    private stepRegistry: Map<string, CompileStepDefinition>;

    constructor(app: App, plugin: StorytellerSuitePlugin) {
        this.app = app;
        this.plugin = plugin;
        this.stepRegistry = new Map();
        
        // Register built-in steps
        this.registerBuiltInSteps();
    }

    /**
     * Register all built-in compile steps
     */
    private registerBuiltInSteps(): void {
        for (const step of builtInSteps) {
            this.stepRegistry.set(step.id, step);
        }
    }

    /**
     * Register a custom/user compile step
     */
    public registerStep(step: CompileStepDefinition): void {
        this.stepRegistry.set(step.id, step);
    }

    /**
     * Load user-defined JavaScript compile steps from plugin settings.
     * Called at the start of every compile so changes take effect without reload.
     */
    public loadCustomSteps(): void {
        for (const key of Array.from(this.stepRegistry.keys())) {
            if (key.startsWith('custom:')) {
                this.stepRegistry.delete(key);
            }
        }

        const jsEnabled = this.plugin.settings.enableCustomCompileJs === true;
        const defs = this.plugin.settings.customCompileSteps ?? [];
        for (const def of defs) {
            const id = `custom:${def.id}`;
            const stepDef: CompileStepDefinition = {
                id,
                name: def.name,
                description: jsEnabled
                    ? (def.description || t('compileEngineCustomCompileStep'))
                    : t('compileEngineStepDisabled', def.description || t('compileEngineCustomCompileStep')),
                availableKinds: [def.context],
                options: [],
                compile: jsEnabled
                    ? async (input, context) => {
                        try {
                            const AsyncFunction = (Object.getPrototypeOf(async () => undefined) as { constructor: unknown }).constructor as new (...args: string[]) => (
                                input: SceneCompileInput[] | ManuscriptCompileInput,
                                context: CompileContext
                            ) => Promise<SceneCompileInput[] | ManuscriptCompileInput | undefined>;
                            const fn = new AsyncFunction('input', 'context', def.code || '');
                            const out = await fn(input, context);
                            // Tolerate step code that mutates input in place without returning it
                            return out === undefined ? input : out;
                        } catch (err) {
                            const message = err instanceof Error ? err.message : String(err);
                            new Notice(t('compileEngineStepFailed', def.name, message));
                            console.error(`[Storyteller] Custom compile step "${def.name}" failed`, err);
                            return input;
                        }
                    }
                    : async (input) => {
                        new Notice(t('compileEngineStepSkipped', def.name));
                        return input;
                    }
            };
            this.stepRegistry.set(id, stepDef);
        }
    }

    /**
     * Get all registered step definitions
     */
    public getAvailableSteps(): CompileStepDefinition[] {
        this.loadCustomSteps();
        return Array.from(this.stepRegistry.values());
    }

    /**
     * Get a step definition by ID
     */
    public getStepDefinition(stepType: string): CompileStepDefinition | undefined {
        return this.stepRegistry.get(stepType);
    }

    /**
     * Compile a draft using the specified workflow
     */
    public async compile(
        draft: StoryDraft,
        workflow: CompileWorkflow,
        statusCallback?: (status: CompileStatus) => void
    ): Promise<CompileResult> {
        const startTime = Date.now();
        
        // Reload custom steps each compile so edits take effect immediately
        this.loadCustomSteps();

        try {
            statusCallback?.({ kind: 'started', message: t('compileEngineStartingCompilation') });

            // Get the story
            const story = this.plugin.getActiveStory();
            if (!story) {
                throw new Error(t('noActiveStorySelected'));
            }

            // Load all scenes in order
            const scenes = await this.loadScenesInOrder(draft);
            if (scenes.length === 0) {
                throw new Error(t('compileEngineNoScenesFoundInDraft'));
            }

            // Build initial scene inputs
            let sceneInputs: SceneCompileInput[] = await this.buildSceneInputs(scenes, draft);
            let manuscriptInput: ManuscriptCompileInput | null = null;

            // Determine step kinds based on workflow order
            const stepKinds = this.calculateStepKinds(workflow.steps);

            // Process each enabled step
            const enabledSteps = workflow.steps.filter(s => s.enabled);
            for (let i = 0; i < enabledSteps.length; i++) {
                const stepConfig = enabledSteps[i];
                const stepDef = this.stepRegistry.get(stepConfig.stepType);
                
                if (!stepDef) {
                    
                    continue;
                }

                const kind = stepKinds.get(stepConfig.id) || 'scene';
                
                statusCallback?.({
                    kind: 'step',
                    stepIndex: i,
                    totalSteps: enabledSteps.length,
                    stepName: stepDef.name,
                    message: t('compileEngineRunning0', stepDef.name)
                });

                // Build context for this step
                const context: CompileContext = {
                    kind,
                    optionValues: stepConfig.options,
                    projectPath: this.plugin.getStoryRootFolder(),
                    draft,
                    story,
                    app: this.app
                };

                // Execute step based on kind
                if (kind === 'scene' && sceneInputs.length > 0) {
                    sceneInputs = await stepDef.compile(sceneInputs, context) as SceneCompileInput[];
                } else if (kind === 'join' && sceneInputs.length > 0) {
                    manuscriptInput = await stepDef.compile(sceneInputs, context) as ManuscriptCompileInput;
                    sceneInputs = []; // Clear scenes after join
                } else if (kind === 'manuscript' && manuscriptInput) {
                    manuscriptInput = await stepDef.compile(manuscriptInput, context) as ManuscriptCompileInput;
                }
            }

            // Calculate final statistics
            const finalContent = manuscriptInput?.contents || sceneInputs.map(s => s.contents).join('\n\n');
            const wordCount = this.countWords(finalContent);
            const charCount = finalContent.length;

            const result: CompileResult = {
                success: true,
                manuscript: finalContent,
                stats: {
                    sceneCount: scenes.length,
                    wordCount,
                    characterCount: charCount,
                    compileDuration: Date.now() - startTime
                }
            };

            statusCallback?.({
                kind: 'completed',
                message: t('compileEngineCompilationComplete0Words', wordCount)
            });

            return result;

        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            statusCallback?.({
                kind: 'error',
                message: errorMessage
            });

            return {
                success: false,
                error: errorMessage
            };
        }
    }

    /**
     * Load scenes in the order specified by the draft
     */
    private async loadScenesInOrder(draft: StoryDraft): Promise<Scene[]> {
        const allScenes = await this.plugin.listScenes();
        const sceneMap = new Map<string, Scene>();
        
        // Build lookup map by ID and name
        for (const scene of allScenes) {
            if (scene.id) sceneMap.set(scene.id, scene);
            sceneMap.set(scene.name, scene);
        }

        // Return scenes in draft order, filtered by includeInCompile
        const orderedScenes: Scene[] = [];
        for (const ref of draft.sceneOrder) {
            if (!ref.includeInCompile) continue;
            
            const scene = sceneMap.get(ref.sceneId);
            if (scene) {
                orderedScenes.push(scene);
            }
        }

        return orderedScenes;
    }

    /**
     * Build scene inputs from loaded scenes
     */
    private async buildSceneInputs(scenes: Scene[], draft: StoryDraft): Promise<SceneCompileInput[]> {
        const inputs: SceneCompileInput[] = [];
        
        for (let i = 0; i < scenes.length; i++) {
            const scene = scenes[i];
            let contents = '';

            // Read scene content from file if available
            if (scene.filePath) {
                try {
                    const file = this.app.vault.getAbstractFileByPath(scene.filePath);
                    if (file instanceof TFile) {
                        contents = await this.app.vault.read(file);
                    } else {
                        
                        contents = ''; // Empty content if file missing
                    }
                } catch {
                    
                    contents = ''; // Empty content on read error
                }
            } else if (scene.content) {
                contents = scene.content || '';
            }

            // Ensure contents is always a string
            if (typeof contents !== 'string') {
                contents = String(contents || '');
            }

            // Find the scene reference for indent info
            const sceneRef = draft.sceneOrder.find(r => 
                r.sceneId === scene.id || r.sceneId === scene.name
            );
            const indentLevel = sceneRef?.indent || 0;

            inputs.push({
                path: scene.filePath || '',
                name: scene.name || `Scene ${i + 1}`,
                contents,
                indentLevel,
                index: i,
                chapterName: scene.chapterName || undefined,
                sceneNumber: this.calculateSceneNumber(i, indentLevel, draft)
            });
        }

        return inputs;
    }

    /**
     * Calculate scene numbers based on position and indentation
     */
    private calculateSceneNumber(index: number, indent: number, draft: StoryDraft): string {
        // Simple implementation - can be enhanced for nested numbering
        let currentLevel = 0;
        let counters: number[] = [0];

        for (let i = 0; i <= index; i++) {
            const ref = draft.sceneOrder[i];
            if (!ref || !ref.includeInCompile) continue;

            const refIndent = ref.indent;
            
            if (refIndent > currentLevel) {
                // Going deeper
                counters.push(1);
            } else if (refIndent < currentLevel) {
                // Going up
                while (counters.length > refIndent + 1) {
                    counters.pop();
                }
                counters[counters.length - 1]++;
            } else {
                // Same level
                counters[counters.length - 1]++;
            }
            
            currentLevel = refIndent;
            
            if (i === index) {
                return counters.join('.');
            }
        }

        return String(index + 1);
    }

    /**
     * Calculate the kind (scene/join/manuscript) for each step
     */
    private calculateStepKinds(steps: CompileStepConfig[]): Map<string, CompileStepKind> {
        const kinds = new Map<string, CompileStepKind>();
        let hasJoined = false;

        for (const step of steps) {
            if (!step.enabled) continue;

            const def = this.stepRegistry.get(step.stepType);
            if (!def) continue;

            if (def.availableKinds.includes('join')) {
                kinds.set(step.id, 'join');
                hasJoined = true;
            } else if (hasJoined && def.availableKinds.includes('manuscript')) {
                kinds.set(step.id, 'manuscript');
            } else if (!hasJoined && def.availableKinds.includes('scene')) {
                kinds.set(step.id, 'scene');
            } else if (def.availableKinds.includes('manuscript')) {
                // Fallback for manuscript-only steps before join
                kinds.set(step.id, 'manuscript');
            } else {
                kinds.set(step.id, def.availableKinds[0]);
            }
        }

        return kinds;
    }

    /**
     * Count words in text
     */
    private countWords(text: string): number {
        if (!text) return 0;
        // Remove markdown syntax and count words
        const cleaned = text
            .replace(/```[\s\S]*?```/g, '') // Remove code blocks
            .replace(/`[^`]+`/g, '') // Remove inline code
            .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // Convert links to text
            .replace(/\[\[([^\]|]+)(\|[^\]]+)?\]\]/g, '$1') // Convert wikilinks to text
            .replace(/[#*_~`]/g, '') // Remove markdown symbols
            .replace(/---+/g, '') // Remove horizontal rules
            .trim();
        
        if (!cleaned) return 0;
        return cleaned.split(/\s+/).filter(w => w.length > 0).length;
    }

    /**
     * Create Reader Draft workflow - Clean story text for beta readers
     * Use when: Sending to beta readers or friends
     * Strips all framework headers, notes, and tool-specific sections
     */
    public createReaderDraftWorkflow(): CompileWorkflow {
        return {
            id: 'reader-draft-workflow',
            get name() { return t('compileWorkflowReaderDraftName'); },
            get description() { return t('compileWorkflowReaderDraftDescription'); },
            steps: [
                {
                    id: 'step-1',
                    stepType: 'strip-frontmatter',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-2',
                    stepType: 'extract-content-section',
                    enabled: true,
                    options: {
                        contentHeaders: 'Content',
                        excludeHeaders: 'Beats,Beat Sheet,Notes,Outline,Summary,Synopsis,Research,Character Bible,Worldbuilding,Meta',
                        headerLevel: 2,
                        fallbackToAll: true
                    }
                },
                {
                    id: 'step-3',
                    stepType: 'strip-framework-headers',
                    enabled: true,
                    options: {
                        frameworkHeaders: 'Content,Beat Sheet,Beats,Notes,Outline,Summary,Synopsis,Research,Character Bible,Worldbuilding,Meta',
                        headerLevel: 2,
                        caseSensitive: false
                    }
                },
                {
                    id: 'step-4',
                    stepType: 'clean-content',
                    enabled: true,
                    options: {
                        removeCallouts: true,
                        removeCodeBlocks: true,
                        removeTags: true,
                        removeBlockIds: true,
                        normalizeWhitespace: true
                    }
                },
                {
                    id: 'step-5',
                    stepType: 'remove-wikilinks',
                    enabled: true,
                    options: {
                        keepLinkText: true,
                        removeExternalLinks: true
                    }
                },
                {
                    id: 'step-6',
                    stepType: 'remove-comments',
                    enabled: true,
                    options: {
                        removeMarkdownComments: true,
                        removeHtmlComments: true
                    }
                },
                {
                    id: 'step-7',
                    stepType: 'concatenate-by-chapter',
                    enabled: true,
                    options: {
                        chapterFormat: '# Chapter $number: $name',
                        numberStyle: 'arabic',
                        sceneSeparator: '\n\n',
                        chapterSeparator: '\n\n---\n\n',
                        includeUnassigned: false
                    }
                },
                {
                    id: 'step-8',
                    stepType: 'export-markdown',
                    enabled: true,
                    options: {
                        outputPath: '$1-reader-draft.md',
                        openAfterExport: true
                    }
                }
            ]
        };
    }

    /**
     * Create Editor Draft workflow - Structured draft with chapters/scenes for editing
     * Use when: Exporting to Word/Docs/Scrivener for line-editing
     */
    public createEditorDraftWorkflow(): CompileWorkflow {
        return {
            id: 'editor-draft-workflow',
            get name() { return t('compileWorkflowEditorDraftName'); },
            get description() { return t('compileWorkflowEditorDraftDescription'); },
            steps: [
                {
                    id: 'step-1',
                    stepType: 'strip-frontmatter',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-2',
                    stepType: 'extract-content-section',
                    enabled: true,
                    options: {
                        contentHeaders: 'Content',
                        excludeHeaders: 'Beats,Beat Sheet,Notes,Outline,Summary,Synopsis,Research',
                        headerLevel: 2,
                        fallbackToAll: true
                    }
                },
                {
                    id: 'step-3',
                    stepType: 'strip-framework-headers',
                    enabled: true,
                    options: {
                        frameworkHeaders: 'Content,Beat Sheet,Beats,Notes,Outline,Summary,Synopsis,Research',
                        headerLevel: 2,
                        caseSensitive: false
                    }
                },
                {
                    id: 'step-4',
                    stepType: 'clean-content',
                    enabled: true,
                    options: {
                        removeCallouts: true,
                        removeCodeBlocks: true,
                        removeTags: true,
                        removeBlockIds: true,
                        normalizeWhitespace: true
                    }
                },
                {
                    id: 'step-5',
                    stepType: 'remove-wikilinks',
                    enabled: true,
                    options: {
                        keepLinkText: true,
                        removeExternalLinks: true
                    }
                },
                {
                    id: 'step-6',
                    stepType: 'remove-comments',
                    enabled: true,
                    options: {
                        removeMarkdownComments: true,
                        removeHtmlComments: true
                    }
                },
                {
                    id: 'step-7',
                    stepType: 'prepend-scene-title',
                    enabled: true,
                    options: {
                        format: '## $1',
                        separator: '\n\n'
                    }
                },
                {
                    id: 'step-8',
                    stepType: 'concatenate-by-chapter',
                    enabled: true,
                    options: {
                        chapterFormat: '# Chapter $number: $name',
                        numberStyle: 'arabic',
                        sceneSeparator: '\n\n',
                        chapterSeparator: '\n\n---\n\n',
                        includeUnassigned: true,
                        unassignedLabel: '# Additional Scenes'
                    }
                },
                {
                    id: 'step-9',
                    stepType: 'export-markdown',
                    enabled: true,
                    options: {
                        outputPath: '$1-editor-draft.md',
                        openAfterExport: true
                    }
                }
            ]
        };
    }

    /**
     * Create Beat Outline workflow - Beat sheet / outline for plotting and revision
     * Use when: Planning/revising at the outline level
     */
    public createBeatOutlineWorkflow(): CompileWorkflow {
        return {
            id: 'beat-outline-workflow',
            get name() { return t('compileWorkflowBeatOutlineName'); },
            get description() { return t('compileWorkflowBeatOutlineDescription'); },
            steps: [
                {
                    id: 'step-1',
                    stepType: 'strip-frontmatter',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-2',
                    stepType: 'extract-beat-sheet',
                    enabled: true,
                    options: {
                        beatHeaders: 'Beat Sheet,Beats,Outline,Story Beats',
                        headerLevel: 2,
                        includeSceneName: true,
                        sceneNameFormat: '### $name',
                        emptyBeatText: ''
                    }
                },
                {
                    id: 'step-3',
                    stepType: 'strip-framework-headers',
                    enabled: true,
                    options: {
                        frameworkHeaders: 'Content,Beat Sheet,Beats,Notes,Outline,Summary,Synopsis,Research',
                        headerLevel: 2,
                        caseSensitive: false
                    }
                },
                {
                    id: 'step-4',
                    stepType: 'remove-wikilinks',
                    enabled: true,
                    options: {
                        keepLinkText: true,
                        removeExternalLinks: false
                    }
                },
                {
                    id: 'step-5',
                    stepType: 'concatenate-by-chapter',
                    enabled: true,
                    options: {
                        chapterFormat: '## Chapter $number: $name',
                        numberStyle: 'arabic',
                        sceneSeparator: '\n\n',
                        chapterSeparator: '\n\n---\n\n',
                        includeUnassigned: true,
                        unassignedLabel: '## Unassigned Scenes'
                    }
                },
                {
                    id: 'step-6',
                    stepType: 'add-title-page',
                    enabled: true,
                    options: {
                        format: '# $title - Beat Sheet\n\n*Story outline compiled on $date*\n\n---\n\n',
                        includeWordCount: false
                    }
                },
                {
                    id: 'step-7',
                    stepType: 'export-markdown',
                    enabled: true,
                    options: {
                        outputPath: '$1-beat-outline.md',
                        openAfterExport: true
                    }
                }
            ]
        };
    }

    /**
     * Create Synopsis workflow - Condensed summary for query packages
     * Use when: Query packages, overviews, or sharing with agents/editors
     */
    public createSynopsisWorkflow(): CompileWorkflow {
        return {
            id: 'synopsis-workflow',
            get name() { return t('compileWorkflowSynopsisName'); },
            get description() { return t('compileWorkflowSynopsisDescription'); },
            steps: [
                {
                    id: 'step-1',
                    stepType: 'strip-frontmatter',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-2',
                    stepType: 'extract-beat-sheet',
                    enabled: true,
                    options: {
                        beatHeaders: 'Synopsis,Summary,Outline',
                        headerLevel: 2,
                        includeSceneName: false,
                        sceneNameFormat: '',
                        emptyBeatText: ''
                    }
                },
                {
                    id: 'step-3',
                    stepType: 'strip-framework-headers',
                    enabled: true,
                    options: {
                        frameworkHeaders: 'Content,Beat Sheet,Beats,Notes,Outline,Summary,Synopsis,Research',
                        headerLevel: 2,
                        caseSensitive: false
                    }
                },
                {
                    id: 'step-4',
                    stepType: 'clean-content',
                    enabled: true,
                    options: {
                        removeCallouts: true,
                        removeCodeBlocks: true,
                        removeTags: true,
                        removeBlockIds: true,
                        normalizeWhitespace: true
                    }
                },
                {
                    id: 'step-5',
                    stepType: 'remove-wikilinks',
                    enabled: true,
                    options: {
                        keepLinkText: true,
                        removeExternalLinks: true
                    }
                },
                {
                    id: 'step-6',
                    stepType: 'remove-comments',
                    enabled: true,
                    options: {
                        removeMarkdownComments: true,
                        removeHtmlComments: true
                    }
                },
                {
                    id: 'step-7',
                    stepType: 'concatenate',
                    enabled: true,
                    options: {
                        separator: '\n\n'
                    }
                },
                {
                    id: 'step-8',
                    stepType: 'add-title-page',
                    enabled: true,
                    options: {
                        format: '# $title - Synopsis\n\n*Compiled on $date*\n\n---\n\n',
                        includeWordCount: true
                    }
                },
                {
                    id: 'step-9',
                    stepType: 'export-markdown',
                    enabled: true,
                    options: {
                        outputPath: '$1-synopsis.md',
                        openAfterExport: true
                    }
                }
            ]
        };
    }

    /**
     * Create Printer Friendly workflow - Formatted for printing
     * Use when: Printing or creating PDFs for physical review
     */
    public createPrinterFriendlyWorkflow(): CompileWorkflow {
        return {
            id: 'printer-friendly-workflow',
            get name() { return t('compileWorkflowPrinterFriendlyName'); },
            get description() { return t('compileWorkflowPrinterFriendlyDescription'); },
            steps: [
                {
                    id: 'step-1',
                    stepType: 'strip-frontmatter',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-2',
                    stepType: 'extract-content-section',
                    enabled: true,
                    options: {
                        contentHeaders: 'Content',
                        excludeHeaders: 'Beats,Beat Sheet,Notes,Outline,Summary,Synopsis,Research',
                        headerLevel: 2,
                        fallbackToAll: true
                    }
                },
                {
                    id: 'step-3',
                    stepType: 'strip-framework-headers',
                    enabled: true,
                    options: {
                        frameworkHeaders: 'Content,Beat Sheet,Beats,Notes,Outline,Summary,Synopsis,Research',
                        headerLevel: 2,
                        caseSensitive: false
                    }
                },
                {
                    id: 'step-4',
                    stepType: 'clean-content',
                    enabled: true,
                    options: {
                        removeCallouts: true,
                        removeCodeBlocks: true,
                        removeTags: true,
                        removeBlockIds: true,
                        normalizeWhitespace: true
                    }
                },
                {
                    id: 'step-5',
                    stepType: 'remove-wikilinks',
                    enabled: true,
                    options: {
                        keepLinkText: true,
                        removeExternalLinks: true
                    }
                },
                {
                    id: 'step-6',
                    stepType: 'remove-comments',
                    enabled: true,
                    options: {
                        removeMarkdownComments: true,
                        removeHtmlComments: true
                    }
                },
                {
                    id: 'step-7',
                    stepType: 'remove-strikethroughs',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-8',
                    stepType: 'normalize-scene-separators',
                    enabled: true,
                    options: {
                        separator: '* * *',
                        addBlankLines: 1
                    }
                },
                {
                    id: 'step-9',
                    stepType: 'concatenate-by-chapter',
                    enabled: true,
                    options: {
                        chapterFormat: '# Chapter $number: $name',
                        numberStyle: 'arabic',
                        sceneSeparator: '\n\n',
                        chapterSeparator: '\n\n\n',
                        includeUnassigned: false
                    }
                },
                {
                    id: 'step-10',
                    stepType: 'add-title-page',
                    enabled: true,
                    options: {
                        format: '# $title\n\n*Compiled on $date*\n\n---\n\n',
                        includeWordCount: true
                    }
                },
                {
                    id: 'step-11',
                    stepType: 'export-markdown',
                    enabled: true,
                    options: {
                        outputPath: '$1-printer-friendly.md',
                        openAfterExport: true
                    }
                }
            ]
        };
    }

    /**
     * Create Full Export workflow - Everything, including framework headers and metadata
     * Use when: Power user needs to see exactly how the note is structured
     */
    public createFullExportWorkflow(): CompileWorkflow {
        return {
            id: 'full-export-workflow',
            get name() { return t('compileWorkflowFullExportName'); },
            get description() { return t('compileWorkflowFullExportDescription'); },
            steps: [
                {
                    id: 'step-1',
                    stepType: 'strip-frontmatter',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-2',
                    stepType: 'clean-content',
                    enabled: true,
                    options: {
                        removeCallouts: false,
                        removeCodeBlocks: false,
                        removeTags: false,
                        removeBlockIds: false,
                        normalizeWhitespace: false
                    }
                },
                {
                    id: 'step-3',
                    stepType: 'remove-wikilinks',
                    enabled: true,
                    options: {
                        keepLinkText: true,
                        removeExternalLinks: false
                    }
                },
                {
                    id: 'step-4',
                    stepType: 'prepend-scene-title',
                    enabled: true,
                    options: {
                        format: '## $1',
                        separator: '\n\n'
                    }
                },
                {
                    id: 'step-5',
                    stepType: 'concatenate-by-chapter',
                    enabled: true,
                    options: {
                        chapterFormat: '# Chapter $number: $name',
                        numberStyle: 'arabic',
                        sceneSeparator: '\n\n---\n\n',
                        chapterSeparator: '\n\n---\n\n',
                        includeUnassigned: true,
                        unassignedLabel: '# Additional Scenes'
                    }
                },
                {
                    id: 'step-6',
                    stepType: 'add-title-page',
                    enabled: true,
                    options: {
                        format: '# $title\n\n*Full export compiled on $date*\n\n---\n\n',
                        includeWordCount: true
                    }
                },
                {
                    id: 'step-7',
                    stepType: 'export-markdown',
                    enabled: true,
                    options: {
                        outputPath: '$1-full-export.md',
                        openAfterExport: true
                    }
                }
            ]
        };
    }

    /**
     * Create default workflow (kept for backward compatibility)
     */
    public createDefaultWorkflow(): CompileWorkflow {
        return this.createReaderDraftWorkflow();
    }

    /**
     * Get all preset workflows for common export formats
     */
    public getPresetWorkflows(): CompileWorkflow[] {
        return [
            this.createReaderDraftWorkflow(),
            this.createEditorDraftWorkflow(),
            this.createBeatOutlineWorkflow(),
            this.createSynopsisWorkflow(),
            this.createPrinterFriendlyWorkflow(),
            this.createFullExportWorkflow(),
            this.createChapterOnlyWorkflow(),
            this.createNovelSubmissionWorkflow(),
            this.createBeatSheetWorkflow(),
            this.createCleanProseWorkflow(),
            this.createPlainTextWorkflow(),
            this.createHtmlExportWorkflow()
        ];
    }

    /**
     * Get all user-defined workflows stored in plugin settings.
     */
    public getUserWorkflows(): CompileWorkflow[] {
        return this.plugin.settings.compileWorkflows ?? [];
    }

    /**
     * Get every workflow available to the user: presets first, then saved custom workflows.
     */
    public getAllWorkflows(): CompileWorkflow[] {
        const workflows = [...this.getPresetWorkflows(), ...this.getUserWorkflows()];
        const seen = new Set<string>();
        return workflows.filter(workflow => {
            if (!workflow?.id || seen.has(workflow.id)) return false;
            seen.add(workflow.id);
            return true;
        });
    }

    /**
     * Create chapter-only workflow - exports with just chapter headers and prose
     * Perfect for: Chapter number → Chapter name → Chapter content
     */
    public createChapterOnlyWorkflow(): CompileWorkflow {
        return {
            id: 'chapter-only-workflow',
            get name() { return t('compileWorkflowChapterOnlyName'); },
            get description() { return t('compileWorkflowChapterOnlyDescription'); },
            steps: [
                {
                    id: 'step-1',
                    stepType: 'strip-frontmatter',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-2',
                    stepType: 'clean-content',
                    enabled: true,
                    options: {
                        removeCallouts: true,
                        removeCodeBlocks: true,
                        removeTags: true,
                        removeBlockIds: true,
                        normalizeWhitespace: true
                    }
                },
                {
                    id: 'step-3',
                    stepType: 'remove-wikilinks',
                    enabled: true,
                    options: {
                        keepLinkText: true,
                        removeExternalLinks: false
                    }
                },
                {
                    id: 'step-4',
                    stepType: 'concatenate-by-chapter',
                    enabled: true,
                    options: {
                        chapterFormat: '# Chapter $number: $name',
                        numberStyle: 'arabic',
                        sceneSeparator: '\n\n',
                        chapterSeparator: '\n\n---\n\n',
                        includeUnassigned: false
                    }
                },
                {
                    id: 'step-5',
                    stepType: 'export-markdown',
                    enabled: true,
                    options: {
                        outputPath: '$1-chapters.md',
                        openAfterExport: true
                    }
                }
            ]
        };
    }

    /**
     * Create novel submission workflow - clean, professional format
     * Extracts ONLY the Content section from scenes, removing Beats/Beat Sheet/Notes
     * Result: Chapter Number → Chapter Name → Scene Content (like a real book)
     */
    public createNovelSubmissionWorkflow(): CompileWorkflow {
        return {
            id: 'novel-submission-workflow',
            get name() { return t('compileWorkflowNovelSubmissionName'); },
            get description() { return t('compileWorkflowNovelSubmissionDescription'); },
            steps: [
                {
                    id: 'step-1',
                    stepType: 'strip-frontmatter',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-2',
                    stepType: 'extract-content-section',
                    enabled: true,
                    options: {
                        contentHeaders: 'Content',
                        excludeHeaders: 'Beats,Beat Sheet,Notes,Outline,Summary,Synopsis,Research',
                        headerLevel: 2,
                        fallbackToAll: true
                    }
                },
                {
                    id: 'step-3',
                    stepType: 'clean-content',
                    enabled: true,
                    options: {
                        removeCallouts: true,
                        removeCodeBlocks: true,
                        removeTags: true,
                        removeBlockIds: true,
                        normalizeWhitespace: true
                    }
                },
                {
                    id: 'step-4',
                    stepType: 'remove-wikilinks',
                    enabled: true,
                    options: {
                        keepLinkText: true,
                        removeExternalLinks: true
                    }
                },
                {
                    id: 'step-5',
                    stepType: 'remove-comments',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-6',
                    stepType: 'concatenate-by-chapter',
                    enabled: true,
                    options: {
                        chapterFormat: '# Chapter $number: $name',
                        numberStyle: 'arabic',
                        sceneSeparator: '\n\n',
                        chapterSeparator: '\n\n---\n\n',
                        includeUnassigned: false
                    }
                },
                {
                    id: 'step-7',
                    stepType: 'export-markdown',
                    enabled: true,
                    options: {
                        outputPath: '$1-novel.md',
                        openAfterExport: true
                    }
                }
            ]
        };
    }

    /**
     * Create beat sheet workflow - compiles all beat sheets and story beats
     * Great for reviewing story structure and planning
     */
    public createBeatSheetWorkflow(): CompileWorkflow {
        return {
            id: 'beat-sheet-workflow',
            get name() { return t('compileWorkflowBeatSheetName'); },
            get description() { return t('compileWorkflowBeatSheetDescription'); },
            steps: [
                {
                    id: 'step-1',
                    stepType: 'strip-frontmatter',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-2',
                    stepType: 'extract-beat-sheet',
                    enabled: true,
                    options: {
                        beatHeaders: 'Beat Sheet,Beats,Outline,Story Beats',
                        headerLevel: 2,
                        includeSceneName: true,
                        sceneNameFormat: '### $name',
                        emptyBeatText: ''
                    }
                },
                {
                    id: 'step-3',
                    stepType: 'remove-wikilinks',
                    enabled: true,
                    options: {
                        keepLinkText: true,
                        removeExternalLinks: false
                    }
                },
                {
                    id: 'step-4',
                    stepType: 'concatenate-by-chapter',
                    enabled: true,
                    options: {
                        chapterFormat: '## Chapter $number: $name',
                        numberStyle: 'arabic',
                        sceneSeparator: '\n\n',
                        chapterSeparator: '\n\n---\n\n',
                        includeUnassigned: true,
                        unassignedLabel: '## Unassigned Scenes'
                    }
                },
                {
                    id: 'step-5',
                    stepType: 'add-title-page',
                    enabled: true,
                    options: {
                        format: '# $title - Beat Sheet\n\n*Story outline compiled on $date*\n\n---\n\n',
                        includeWordCount: false
                    }
                },
                {
                    id: 'step-6',
                    stepType: 'export-markdown',
                    enabled: true,
                    options: {
                        outputPath: '$1-beats.md',
                        openAfterExport: true
                    }
                }
            ]
        };
    }

    /**
     * Create clean prose workflow - minimal formatting, just prose with chapter headers
     */
    public createCleanProseWorkflow(): CompileWorkflow {
        return {
            id: 'clean-prose-workflow',
            get name() { return t('compileWorkflowCleanProseName'); },
            get description() { return t('compileWorkflowCleanProseDescription'); },
            steps: [
                {
                    id: 'step-1',
                    stepType: 'strip-frontmatter',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-2',
                    stepType: 'clean-content',
                    enabled: true,
                    options: {
                        removeCallouts: true,
                        removeCodeBlocks: true,
                        removeTags: true,
                        removeBlockIds: true,
                        normalizeWhitespace: true
                    }
                },
                {
                    id: 'step-3',
                    stepType: 'remove-wikilinks',
                    enabled: true,
                    options: {
                        keepLinkText: true
                    }
                },
                {
                    id: 'step-4',
                    stepType: 'remove-comments',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-5',
                    stepType: 'remove-strikethroughs',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-6',
                    stepType: 'concatenate-by-chapter',
                    enabled: true,
                    options: {
                        chapterFormat: '# $name',
                        numberStyle: 'none',
                        sceneSeparator: '\n\n',
                        chapterSeparator: '\n\n---\n\n',
                        includeUnassigned: true,
                        unassignedLabel: '# Extras'
                    }
                },
                {
                    id: 'step-7',
                    stepType: 'export-markdown',
                    enabled: true,
                    options: {
                        outputPath: '$1-clean.md',
                        openAfterExport: true
                    }
                }
            ]
        };
    }

    /**
     * Create plain text workflow - no markdown, just text
     */
    public createPlainTextWorkflow(): CompileWorkflow {
        return {
            id: 'plain-text-workflow',
            get name() { return t('compileWorkflowPlainTextName'); },
            get description() { return t('compileWorkflowPlainTextDescription'); },
            steps: [
                {
                    id: 'step-1',
                    stepType: 'strip-frontmatter',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-2',
                    stepType: 'clean-content',
                    enabled: true,
                    options: {
                        removeCallouts: true,
                        removeCodeBlocks: true,
                        removeTags: true,
                        removeBlockIds: true,
                        normalizeWhitespace: true
                    }
                },
                {
                    id: 'step-3',
                    stepType: 'remove-wikilinks',
                    enabled: true,
                    options: {
                        keepLinkText: true,
                        removeExternalLinks: true
                    }
                },
                {
                    id: 'step-4',
                    stepType: 'concatenate-by-chapter',
                    enabled: true,
                    options: {
                        chapterFormat: 'CHAPTER $number: $name',
                        numberStyle: 'arabic',
                        sceneSeparator: '\n\n',
                        chapterSeparator: '\n\n\n',
                        includeUnassigned: true
                    }
                },
                {
                    id: 'step-5',
                    stepType: 'convert-to-plain-text',
                    enabled: true,
                    options: {
                        preserveHeaders: true,
                        preserveParagraphs: true,
                        indentParagraphs: true
                    }
                },
                {
                    id: 'step-6',
                    stepType: 'export-markdown',
                    enabled: true,
                    options: {
                        outputPath: '$1.txt',
                        openAfterExport: true
                    }
                }
            ]
        };
    }

    /**
     * Create HTML export workflow
     */
    public createHtmlExportWorkflow(): CompileWorkflow {
        return {
            id: 'html-export-workflow',
            get name() { return t('compileWorkflowHtmlExportName'); },
            get description() { return t('compileWorkflowHtmlExportDescription'); },
            steps: [
                {
                    id: 'step-1',
                    stepType: 'strip-frontmatter',
                    enabled: true,
                    options: {}
                },
                {
                    id: 'step-2',
                    stepType: 'clean-content',
                    enabled: true,
                    options: {
                        removeCallouts: true,
                        removeCodeBlocks: false,
                        removeTags: true,
                        removeBlockIds: true,
                        normalizeWhitespace: true
                    }
                },
                {
                    id: 'step-3',
                    stepType: 'remove-wikilinks',
                    enabled: true,
                    options: {
                        keepLinkText: true
                    }
                },
                {
                    id: 'step-4',
                    stepType: 'concatenate-by-chapter',
                    enabled: true,
                    options: {
                        chapterFormat: '# Chapter $number: $name',
                        numberStyle: 'arabic',
                        sceneSeparator: '\n\n',
                        chapterSeparator: '\n\n---\n\n',
                        includeUnassigned: true
                    }
                },
                {
                    id: 'step-5',
                    stepType: 'add-title-page',
                    enabled: true,
                    options: {
                        format: '# $title\n\n*Compiled on $date*\n\n---\n\n',
                        includeWordCount: true
                    }
                },
                {
                    id: 'step-6',
                    stepType: 'export-html',
                    enabled: true,
                    options: {
                        outputPath: '$1.html',
                        includeStyles: true,
                        wrapInDocument: true
                    }
                }
            ]
        };
    }

    /**
     * Get workflow by ID
     */
    public getWorkflowById(workflowId: string): CompileWorkflow | undefined {
        const workflows = this.getAllWorkflows();
        // Older settings stored the English preset name, which is no longer what a preset shows.
        return workflows.find(w => w.id === workflowId || w.name === workflowId)
            ?? workflows.find(w => LEGACY_PRESET_NAMES[w.id] === workflowId);
    }

    /**
     * Resolve the workflow a draft should use, honoring draft-level and plugin-level defaults.
     */
    public resolveWorkflowForDraft(draft?: StoryDraft, preferredWorkflowId?: string): CompileWorkflow {
        const preferredIds = [
            preferredWorkflowId,
            draft?.workflow,
            this.plugin.settings.defaultCompileWorkflow
        ].filter((value): value is string => typeof value === 'string' && value.trim().length > 0);

        for (const workflowId of preferredIds) {
            const workflow = this.getWorkflowById(workflowId);
            if (workflow) return workflow;
        }

        return this.createDefaultWorkflow();
    }
}
