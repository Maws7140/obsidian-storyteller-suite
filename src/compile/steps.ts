/**
 * Built-in compile steps for manuscript generation
 * Inspired by Obsidian Longform plugin
 */

import { App, Component, MarkdownRenderer, TFile, normalizePath } from 'obsidian';
import type {
    CompileStepDefinition,
    SceneCompileInput,
    ManuscriptCompileInput
} from '../types';
import { t } from '../i18n/strings';

// ============================================================
// Strip Frontmatter Step
// ============================================================
const stripFrontmatterStep: CompileStepDefinition = {
    id: 'strip-frontmatter',
    get name() { return t('stepsStripFrontmatter'); },
    get description() { return t('stepsRemovesYamlFrontmatterFromTheBeginningOf'); },
    availableKinds: ['scene', 'manuscript'],
    options: [],
    compile: async (input, context) => {
        const stripFm = (text: string): string => {
            // Match YAML frontmatter at the start of the activeDocument
            const fmRegex = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;
            return text.replace(fmRegex, '');
        };

        if (context.kind === 'scene') {
            const scenes = input as SceneCompileInput[];
            return scenes.map(scene => ({
                ...scene,
                contents: stripFm(scene.contents)
            }));
        } else {
            const manuscript = input as ManuscriptCompileInput;
            return {
                contents: stripFm(manuscript.contents)
            };
        }
    }
};

// ============================================================
// Prepend Scene Title Step
// ============================================================
const prependSceneTitleStep: CompileStepDefinition = {
    id: 'prepend-scene-title',
    get name() { return t('stepsPrependSceneTitle'); },
    get description() { return t('stepsAddsTheSceneTitleAsAHeader'); },
    availableKinds: ['scene'],
    options: [
        {
            id: 'format',
            get name() { return t('stepsTitleFormat'); },
            get description() { return t('stepsFormatStringForTheTitle1Scene'); },
            type: 'text',
            default: '## $1'
        },
        {
            id: 'separator',
            get name() { return t('stepsSeparator'); },
            get description() { return t('stepsTextToInsertBetweenTheTitleAnd'); },
            type: 'text',
            default: '\n\n'
        }
    ],
    compile: async (input, context) => {
        const scenes = input as SceneCompileInput[];
        const format = (context.optionValues.format as string) || '## $1';
        const separator = (context.optionValues.separator as string) || '\n\n';

        return scenes.map(scene => {
            let title = format
                .replace(/\$1/g, scene.name)
                .replace(/\$2/g, scene.sceneNumber || String(scene.index + 1));
            
            // Handle $3{text} pattern - repeat text by indent level + 1
            title = title.replace(/\$3\{([^}]+)\}/g, (_match: string, text: string) => {
                return text.repeat(scene.indentLevel + 1);
            });

            return {
                ...scene,
                contents: title + separator + scene.contents
            };
        });
    }
};

// ============================================================
// Prepend Chapter Title Step
// ============================================================
const prependChapterTitleStep: CompileStepDefinition = {
    id: 'prepend-chapter-title',
    get name() { return t('stepsPrependChapterTitle'); },
    get description() { return t('stepsAddsTheChapterTitleAsAHeader'); },
    availableKinds: ['scene'],
    options: [
        {
            id: 'format',
            get name() { return t('stepsTitleFormat'); },
            get description() { return t('stepsFormatStringForTheChapterTitle1'); },
            type: 'text',
            default: '# $1'
        },
        {
            id: 'separator',
            get name() { return t('stepsSeparator'); },
            get description() { return t('stepsTextToInsertAfterTheChapterTitle'); },
            type: 'text',
            default: '\n\n'
        }
    ],
    compile: async (input, context) => {
        const scenes = input as SceneCompileInput[];
        const format = (context.optionValues.format as string) || '# $1';
        const separator = (context.optionValues.separator as string) || '\n\n';

        let lastChapter = '';
        return scenes.map(scene => {
            if (scene.chapterName && scene.chapterName !== lastChapter) {
                lastChapter = scene.chapterName;
                const chapterHeader = format.replace(/\$1/g, scene.chapterName);
                return {
                    ...scene,
                    contents: chapterHeader + separator + scene.contents
                };
            }
            return scene;
        });
    }
};

// ============================================================
// Remove Wikilinks Step
// ============================================================
const removeWikilinksStep: CompileStepDefinition = {
    id: 'remove-wikilinks',
    get name() { return t('stepsRemoveWikilinks'); },
    get description() { return t('stepsConvertsWikilinksToPlainTextOrRemoves'); },
    availableKinds: ['scene', 'manuscript'],
    options: [
        {
            id: 'keepLinkText',
            get name() { return t('stepsKeepLinkText'); },
            get description() { return t('stepsIfEnabledKeepsTheDisplayTextOf'); },
            type: 'boolean',
            default: true
        },
        {
            id: 'removeExternalLinks',
            get name() { return t('stepsRemoveExternalLinks'); },
            get description() { return t('stepsAlsoRemoveTextUrlStyleLinks'); },
            type: 'boolean',
            default: false
        }
    ],
    compile: async (input, context) => {
        const keepLinkText = context.optionValues.keepLinkText !== false;
        const removeExternal = context.optionValues.removeExternalLinks === true;

        const processText = (text: string): string => {
            if (!text || typeof text !== 'string') return '';
            
            let result = text;
            
            // Handle wikilinks: [[link]] or [[link|display]]
            if (keepLinkText) {
                result = result.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2'); // [[link|display]] -> display
                result = result.replace(/\[\[([^\]]+)\]\]/g, '$1'); // [[link]] -> link
            } else {
                result = result.replace(/\[\[[^\]]+\]\]/g, '');
            }

            // Handle external links if requested
            if (removeExternal) {
                if (keepLinkText) {
                    result = result.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'); // [text](url) -> text
                } else {
                    result = result.replace(/\[[^\]]+\]\([^)]+\)/g, '');
                }
            }

            return result;
        };

        if (context.kind === 'scene') {
            const scenes = input as SceneCompileInput[];
            return scenes.map(scene => ({
                ...scene,
                contents: processText(scene.contents)
            }));
        } else {
            const manuscript = input as ManuscriptCompileInput;
            return {
                contents: processText(manuscript.contents)
            };
        }
    }
};

// ============================================================
// Remove Comments Step
// ============================================================
const removeCommentsStep: CompileStepDefinition = {
    id: 'remove-comments',
    get name() { return t('stepsRemoveComments'); },
    get description() { return t('stepsRemovesMarkdownAndOrHtmlComments'); },
    availableKinds: ['scene', 'manuscript'],
    options: [
        {
            id: 'removeMarkdownComments',
            get name() { return t('stepsRemoveMarkdownComments'); },
            get description() { return t('stepsRemoveCommentStyleComments'); },
            type: 'boolean',
            default: true
        },
        {
            id: 'removeHtmlComments',
            get name() { return t('stepsRemoveHtmlComments'); },
            get description() { return t('stepsRemoveCommentStyleComments2'); },
            type: 'boolean',
            default: true
        }
    ],
    compile: async (input, context) => {
        const removeMd = context.optionValues.removeMarkdownComments !== false;
        const removeHtml = context.optionValues.removeHtmlComments !== false;

        const processText = (text: string): string => {
            if (!text || typeof text !== 'string') return '';
            
            let result = text;
            
            if (removeMd) {
                result = result.replace(/%%[\s\S]*?%%/g, '');
            }
            
            if (removeHtml) {
                result = result.replace(/<!--[\s\S]*?-->/g, '');
            }

            return result;
        };

        if (context.kind === 'scene') {
            const scenes = input as SceneCompileInput[];
            return scenes.map(scene => ({
                ...scene,
                contents: processText(scene.contents)
            }));
        } else {
            const manuscript = input as ManuscriptCompileInput;
            return {
                contents: processText(manuscript.contents)
            };
        }
    }
};

// ============================================================
// Remove Strikethroughs Step
// ============================================================
const removeStrikethroughsStep: CompileStepDefinition = {
    id: 'remove-strikethroughs',
    get name() { return t('stepsRemoveStrikethroughs'); },
    get description() { return t('stepsRemovesStrikethroughTextEntirely'); },
    availableKinds: ['scene', 'manuscript'],
    options: [],
    compile: async (input, context) => {
        const processText = (text: string): string => {
            if (!text || typeof text !== 'string') return '';
            return text.replace(/~~[^~]+~~/g, '');
        };

        if (context.kind === 'scene') {
            const scenes = input as SceneCompileInput[];
            return scenes.map(scene => ({
                ...scene,
                contents: processText(scene.contents)
            }));
        } else {
            const manuscript = input as ManuscriptCompileInput;
            return {
                contents: processText(manuscript.contents)
            };
        }
    }
};

// ============================================================
// Insert Separator Step
// ============================================================
const insertSeparatorStep: CompileStepDefinition = {
    id: 'insert-separator',
    get name() { return t('stepsInsertSeparator'); },
    get description() { return t('stepsAddsASeparatorLikeBetweenScenes'); },
    availableKinds: ['scene'],
    options: [
        {
            id: 'separator',
            get name() { return t('stepsSeparatorText'); },
            get description() { return t('stepsTextToInsertBetweenScenes'); },
            type: 'text',
            default: '\n\n***\n\n'
        },
        {
            id: 'skipFirst',
            get name() { return t('stepsSkipFirstScene'); },
            get description() { return t('stepsDonTAddSeparatorBeforeTheFirst'); },
            type: 'boolean',
            default: true
        }
    ],
    compile: async (input, context) => {
        const scenes = input as SceneCompileInput[];
        const separator = (context.optionValues.separator as string) || '\n\n***\n\n';
        const skipFirst = context.optionValues.skipFirst !== false;

        return scenes.map((scene, index) => {
            if (index === 0 && skipFirst) {
                return scene;
            }
            return {
                ...scene,
                contents: separator + scene.contents
            };
        });
    }
};

// ============================================================
// Concatenate Step (Join)
// ============================================================
const concatenateStep: CompileStepDefinition = {
    id: 'concatenate',
    get name() { return t('stepsConcatenateScenes'); },
    get description() { return t('stepsJoinsAllScenesIntoASingleManuscript'); },
    availableKinds: ['join'],
    options: [
        {
            id: 'separator',
            get name() { return t('stepsSeparator'); },
            get description() { return t('stepsTextToPutBetweenJoinedScenes'); },
            type: 'text',
            default: '\n\n'
        }
    ],
    compile: async (input, context) => {
        const scenes = input as SceneCompileInput[];
        const separator = (context.optionValues.separator as string) || '\n\n';

        const combined = scenes.map(s => s.contents).join(separator);
        
        return {
            contents: combined
        };
    }
};

// ============================================================
// Add Title Page Step
// ============================================================
const addTitlePageStep: CompileStepDefinition = {
    id: 'add-title-page',
    get name() { return t('stepsAddTitlePage'); },
    get description() { return t('stepsAddsATitlePageWithStoryMetadata'); },
    availableKinds: ['manuscript'],
    options: [
        {
            id: 'format',
            get name() { return t('stepsTitlePageFormat'); },
            get description() { return t('stepsFormatForTheTitlePageTitleStory'); },
            type: 'text',
            default: '# $title\n\n*Compiled on $date*\n\n---\n\n'
        },
        {
            id: 'includeWordCount',
            get name() { return t('stepsIncludeWordCount'); },
            get description() { return t('stepsAddWordCountToTheTitlePage'); },
            type: 'boolean',
            default: true
        }
    ],
    compile: async (input, context) => {
        const manuscript = input as ManuscriptCompileInput;
        const format = (context.optionValues.format as string) || '# $title\n\n*Compiled on $date*\n\n---\n\n';
        const includeWordCount = context.optionValues.includeWordCount !== false;

        const date = new Date().toLocaleDateString();
        let titlePage = format
            .replace(/\$title/g, context.story.name)
            .replace(/\$date/g, date);

        if (includeWordCount) {
            const wordCount = manuscript.contents.split(/\s+/).filter(w => w.length > 0).length;
            titlePage = titlePage.replace(/---\n\n$/, `\n*Word count: ${wordCount.toLocaleString()}*\n\n---\n\n`);
        }

        return {
            contents: titlePage + manuscript.contents
        };
    }
};

// ============================================================
// Chapter-Based Concatenate Step (Join by Chapter)
// ============================================================
const concatenateByChapterStep: CompileStepDefinition = {
    id: 'concatenate-by-chapter',
    get name() { return t('stepsConcatenateByChapter'); },
    get description() { return t('stepsGroupsScenesByChapterAndCreatesA'); },
    availableKinds: ['join'],
    options: [
        {
            id: 'chapterFormat',
            get name() { return t('stepsChapterHeaderFormat'); },
            get description() { return t('stepsFormatForChapterHeadersNumberChapterNumber'); },
            type: 'text',
            default: '# Chapter $number: $name'
        },
        {
            id: 'numberStyle',
            get name() { return t('stepsChapterNumberStyle'); },
            get description() { return t('stepsHowToFormatChapterNumbers'); },
            type: 'select',
            default: 'arabic',
            choices: [
                { value: 'arabic', get label() { return t('stepsArabic123'); } },
                { value: 'roman', get label() { return t('stepsRomanIIiIii'); } },
                { value: 'word', get label() { return t('stepsWordOneTwoThree'); } },
                { value: 'ordinal', get label() { return t('stepsOrdinal1st2nd3rd'); } },
                { value: 'none', get label() { return t('stepsNone'); } }
            ]
        },
        {
            id: 'sceneSeparator',
            get name() { return t('stepsSceneSeparator'); },
            get description() { return t('stepsTextBetweenScenesWithinAChapter'); },
            type: 'text',
            default: '\n\n'
        },
        {
            id: 'chapterSeparator',
            get name() { return t('stepsChapterSeparator'); },
            get description() { return t('stepsTextBetweenChapters'); },
            type: 'text',
            default: '\n\n---\n\n'
        },
        {
            id: 'includeUnassigned',
            get name() { return t('stepsIncludeUnassignedScenes'); },
            get description() { return t('stepsIncludeScenesNotAssignedToAnyChapter'); },
            type: 'boolean',
            default: true
        },
        {
            id: 'unassignedLabel',
            get name() { return t('stepsUnassignedSectionLabel'); },
            get description() { return t('stepsHeaderForUnassignedScenesSection'); },
            type: 'text',
            default: '# Additional Scenes'
        }
    ],
    compile: async (input, context) => {
        const scenes = input as SceneCompileInput[];
        const chapterFormat = (context.optionValues.chapterFormat as string) || '# Chapter $number: $name';
        const numberStyle = (context.optionValues.numberStyle as string) || 'arabic';
        const sceneSeparator = (context.optionValues.sceneSeparator as string) || '\n\n';
        const chapterSeparator = (context.optionValues.chapterSeparator as string) || '\n\n---\n\n';
        const includeUnassigned = context.optionValues.includeUnassigned !== false;
        const unassignedLabel = (context.optionValues.unassignedLabel as string) || '# Additional Scenes';

        // Group scenes by chapter
        const chapterMap = new Map<string, { name: string; number: number; scenes: SceneCompileInput[] }>();
        const unassigned: SceneCompileInput[] = [];
        let chapterCounter = 0;

        for (const scene of scenes) {
            if (scene.chapterName) {
                if (!chapterMap.has(scene.chapterName)) {
                    chapterCounter++;
                    chapterMap.set(scene.chapterName, {
                        name: scene.chapterName,
                        number: chapterCounter,
                        scenes: []
                    });
                }
                chapterMap.get(scene.chapterName)!.scenes.push(scene);
            } else {
                unassigned.push(scene);
            }
        }

        // Format chapter number based on style
        const formatNumber = (num: number): string => {
            switch (numberStyle) {
                case 'roman':
                    return toRoman(num);
                case 'word':
                    return numberToWord(num);
                case 'ordinal':
                    return toOrdinal(num);
                case 'none':
                    return '';
                default:
                    return String(num);
            }
        };

        // Build manuscript
        const parts: string[] = [];

        for (const chapter of chapterMap.values()) {
            const chapterContent = chapter.scenes.map(s => s.contents).join(sceneSeparator);
            const wordCount = chapterContent.split(/\s+/).filter(w => w.length > 0).length;
            
            let header = chapterFormat
                .replace(/\$number/g, formatNumber(chapter.number))
                .replace(/\$name/g, chapter.name)
                .replace(/\$wordcount/g, wordCount.toLocaleString());
            
            // Clean up if number style is 'none'
            if (numberStyle === 'none') {
                header = header.replace(/Chapter\s*:\s*/g, '').replace(/\s*:\s*$/g, '');
            }
            
            parts.push(header + '\n\n' + chapterContent);
        }

        // Add unassigned scenes if requested
        if (includeUnassigned && unassigned.length > 0) {
            const unassignedContent = unassigned.map(s => s.contents).join(sceneSeparator);
            parts.push(unassignedLabel + '\n\n' + unassignedContent);
        }

        return {
            contents: parts.join(chapterSeparator)
        };
    }
};

// ============================================================
// Strip Scene Titles Step
// ============================================================
const stripSceneTitlesStep: CompileStepDefinition = {
    id: 'strip-scene-titles',
    get name() { return t('stepsStripSceneTitles'); },
    get description() { return t('stepsRemovesSceneLevelHeadingsKeepingOnlyChapter'); },
    availableKinds: ['scene', 'manuscript'],
    options: [
        {
            id: 'headerLevels',
            get name() { return t('stepsHeaderLevelsToRemove'); },
            get description() { return t('stepsWhichHeadingLevelsToStripCommaSeparated'); },
            type: 'text',
            default: '2,3'
        },
        {
            id: 'keepFirstParagraph',
            get name() { return t('stepsKeepFirstParagraphAfterHeader'); },
            get description() { return t('stepsPreserveTheParagraphImmediatelyAfterRemovedHeaders'); },
            type: 'boolean',
            default: true
        }
    ],
    compile: async (input, context) => {
        const levels = ((context.optionValues.headerLevels as string) || '2,3')
            .split(',')
            .map(l => parseInt(l.trim()))
            .filter(l => !isNaN(l));
        
        const stripHeaders = (text: string): string => {
            let result = text;
            for (const level of levels) {
                const hashes = '#'.repeat(level);
                // Match header line and preserve content after
                const regex = new RegExp(`^${hashes} .+$\\n?`, 'gm');
                result = result.replace(regex, '');
            }
            // Clean up multiple consecutive newlines
            result = result.replace(/\n{3,}/g, '\n\n');
            return result.trim();
        };

        if (context.kind === 'scene') {
            const scenes = input as SceneCompileInput[];
            return scenes.map(scene => ({
                ...scene,
                contents: stripHeaders(scene.contents)
            }));
        } else {
            const manuscript = input as ManuscriptCompileInput;
            return {
                contents: stripHeaders(manuscript.contents)
            };
        }
    }
};

// ============================================================
// Extract Content Section Step
// ============================================================
const extractContentSectionStep: CompileStepDefinition = {
    id: 'extract-content-section',
    get name() { return t('stepsExtractContentSection'); },
    get description() { return t('stepsExtractsOnlyTheContentSectionFromScene'); },
    availableKinds: ['scene'],
    options: [
        {
            id: 'contentHeaders',
            get name() { return t('stepsContentSectionHeaders'); },
            get description() { return t('stepsHeadersThatMarkContentSectionsCommaSeparated'); },
            type: 'text',
            default: 'Content'
        },
        {
            id: 'excludeHeaders',
            get name() { return t('stepsExcludeSectionHeaders'); },
            get description() { return t('stepsHeadersToExcludeCommaSeparatedTextUnder'); },
            type: 'text',
            default: 'Beats,Beat Sheet,Notes,Outline,Summary,Synopsis'
        },
        {
            id: 'headerLevel',
            get name() { return t('stepsSectionHeaderLevel'); },
            get description() { return t('stepsTheMarkdownHeaderLevelUsedForSections'); },
            type: 'number',
            default: 2
        },
        {
            id: 'fallbackToAll',
            get name() { return t('stepsFallbackToFullContent'); },
            get description() { return t('stepsIfNoContentSectionFoundUseAll'); },
            type: 'boolean',
            default: true
        }
    ],
    compile: async (input, context) => {
        const scenes = input as SceneCompileInput[];
        const contentHeaders = ((context.optionValues.contentHeaders as string) || 'Content')
            .split(',')
            .map(h => h.trim().toLowerCase())
            .filter(h => h.length > 0);
        const excludeHeaders = ((context.optionValues.excludeHeaders as string) || 'Beats,Beat Sheet')
            .split(',')
            .map(h => h.trim().toLowerCase())
            .filter(h => h.length > 0);
        const headerLevel = Math.max(1, Math.min(6, (context.optionValues.headerLevel as number) || 2));
        const fallbackToAll = context.optionValues.fallbackToAll !== false;
        
        const hashes = '#'.repeat(headerLevel);
        const extractContent = (text: string): string => {
            if (!text || typeof text !== 'string') return '';
            
            // First, strip frontmatter if present
            let content = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
            
            // Helper to strip markdown formatting from header text for comparison
            const stripMarkdownFromHeader = (headerText: string): string => {
                return headerText
                    .replace(/\*\*([^*]+)\*\*/g, '$1')  // Bold
                    .replace(/\*([^*]+)\*/g, '$1')     // Italic
                    .replace(/_([^_]+)_/g, '$1')       // Italic alt
                    .replace(/`([^`]+)`/g, '$1')        // Code
                    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // Links
                    .trim()
                    .toLowerCase();
            };
            
            // Find all sections at the specified level
            const sections: { header: string; headerRaw: string; startIndex: number; endIndex: number; headerMatchIndex: number }[] = [];
            let match: RegExpExecArray | null;
            const regex = new RegExp(`^${hashes}\\s+(.+)$`, 'gm');
            
            while ((match = regex.exec(content)) !== null) {
                const headerRaw = match[1];
                const headerClean = stripMarkdownFromHeader(headerRaw);
                sections.push({
                    header: headerClean,
                    headerRaw: headerRaw,
                    startIndex: match.index + match[0].length,
                    endIndex: content.length, // Will be updated
                    headerMatchIndex: match.index
                });
            }
            
            // Update end indices - find next header at same or higher level
            for (let i = 0; i < sections.length - 1; i++) {
                // Look for next header at same level or higher (smaller number)
                const searchStart = sections[i].startIndex;
                const nextHeaderRegex = new RegExp(`\n(#{1,${headerLevel}})\\s+`, 'g');
                nextHeaderRegex.lastIndex = searchStart;
                const nextMatch = nextHeaderRegex.exec(content);
                if (nextMatch) {
                    sections[i].endIndex = nextMatch.index;
                }
            }
            
            // If we found sections, extract content sections
            if (sections.length > 0) {
                const contentParts: string[] = [];
                
                for (const section of sections) {
                    // Use exact match or word boundary to avoid false positives
                    // e.g., "Content" should match "Content" but not "Content Warning"
                    const isContentSection = contentHeaders.some(ch => {
                        const chLower = ch.toLowerCase();
                        // Exact match
                        if (section.header === chLower) return true;
                        // Word boundary match (starts with the header followed by space/end)
                        const wordBoundaryRegex = new RegExp(`^${chLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|$)`, 'i');
                        return wordBoundaryRegex.test(section.header);
                    });
                    
                    // Check if this is an excluded section (same logic)
                    const isExcludedSection = excludeHeaders.some(eh => {
                        const ehLower = eh.toLowerCase();
                        if (section.header === ehLower) return true;
                        const wordBoundaryRegex = new RegExp(`^${ehLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|$)`, 'i');
                        return wordBoundaryRegex.test(section.header);
                    });
                    
                    if (isContentSection && !isExcludedSection) {
                        const sectionContent = content
                            .substring(section.startIndex, section.endIndex)
                            .trim();
                        if (sectionContent) {
                            contentParts.push(sectionContent);
                        }
                    }
                }
                
                if (contentParts.length > 0) {
                    return contentParts.join('\n\n');
                }
            }
            
            // Fallback: remove excluded sections and return rest
            if (fallbackToAll) {
                let result = content;
                
                // Remove excluded sections (in reverse order to preserve indices)
                for (let i = sections.length - 1; i >= 0; i--) {
                    const section = sections[i];
                    const isExcluded = excludeHeaders.some(eh => {
                        const ehLower = eh.toLowerCase();
                        if (section.header === ehLower) return true;
                        const wordBoundaryRegex = new RegExp(`^${ehLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|$)`, 'i');
                        return wordBoundaryRegex.test(section.header);
                    });
                    
                    if (isExcluded) {
                        // Remove from header match to end index
                        const sectionText = content.substring(section.headerMatchIndex, section.endIndex);
                        result = result.replace(sectionText, '');
                    }
                }
                
                // Clean up multiple newlines
                result = result.replace(/\n{3,}/g, '\n\n').trim();
                return result;
            }
            
            return content.trim();
        };

        return scenes.map(scene => ({
            ...scene,
            contents: extractContent(scene.contents || '')
        }));
    }
};

// ============================================================
// Extract Beat Sheet Section Step
// ============================================================
const extractBeatSheetStep: CompileStepDefinition = {
    id: 'extract-beat-sheet',
    get name() { return t('stepsExtractBeatSheet'); },
    get description() { return t('stepsExtractsBeatSheetAndBeatsSectionsFrom'); },
    availableKinds: ['scene'],
    options: [
        {
            id: 'beatHeaders',
            get name() { return t('stepsBeatSectionHeaders'); },
            get description() { return t('stepsHeadersThatMarkBeatSectionsCommaSeparated'); },
            type: 'text',
            default: 'Beat Sheet,Beats,Outline,Story Beats'
        },
        {
            id: 'headerLevel',
            get name() { return t('stepsSectionHeaderLevel'); },
            get description() { return t('stepsTheMarkdownHeaderLevelUsedForSections'); },
            type: 'number',
            default: 2
        },
        {
            id: 'includeSceneName',
            get name() { return t('stepsIncludeSceneName'); },
            get description() { return t('stepsAddSceneNameAsHeaderBeforeBeats'); },
            type: 'boolean',
            default: true
        },
        {
            id: 'sceneNameFormat',
            get name() { return t('stepsSceneNameFormat'); },
            get description() { return t('stepsFormatForSceneNameHeaderNameScene'); },
            type: 'text',
            default: '### $name'
        },
        {
            id: 'emptyBeatText',
            get name() { return t('stepsEmptyBeatText'); },
            get description() { return t('stepsTextToShowIfNoBeatsFound'); },
            type: 'text',
            default: '*(No beats defined)*'
        }
    ],
    compile: async (input, context) => {
        const scenes = input as SceneCompileInput[];
        const beatHeaders = ((context.optionValues.beatHeaders as string) || 'Beat Sheet,Beats')
            .split(',')
            .map(h => h.trim().toLowerCase())
            .filter(h => h.length > 0);
        const headerLevel = Math.max(1, Math.min(6, (context.optionValues.headerLevel as number) || 2));
        const includeSceneName = context.optionValues.includeSceneName !== false;
        const sceneNameFormat = (context.optionValues.sceneNameFormat as string) || '### $name';
        const emptyBeatText = (context.optionValues.emptyBeatText as string) || '';
        
        const hashes = '#'.repeat(headerLevel);

        const extractBeats = (text: string, sceneName: string): string => {
            if (!text || typeof text !== 'string') return emptyBeatText || '';
            
            // Strip frontmatter
            let content = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
            
            // Helper to strip markdown formatting from header text
            const stripMarkdownFromHeader = (headerText: string): string => {
                return headerText
                    .replace(/\*\*([^*]+)\*\*/g, '$1')
                    .replace(/\*([^*]+)\*/g, '$1')
                    .replace(/_([^_]+)_/g, '$1')
                    .replace(/`([^`]+)`/g, '$1')
                    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
                    .trim()
                    .toLowerCase();
            };
            
            // Find all sections at the specified level
            const sections: { header: string; startIndex: number; endIndex: number }[] = [];
            const regex = new RegExp(`^${hashes}\\s+(.+)$`, 'gm');
            let match: RegExpExecArray | null;
            
            while ((match = regex.exec(content)) !== null) {
                const headerRaw = match[1];
                const headerClean = stripMarkdownFromHeader(headerRaw);
                sections.push({
                    header: headerClean,
                    startIndex: match.index + match[0].length,
                    endIndex: content.length
                });
            }
            
            // Update end indices - find next header at same or higher level
            for (let i = 0; i < sections.length - 1; i++) {
                const searchStart = sections[i].startIndex;
                const nextHeaderRegex = new RegExp(`\n(#{1,${headerLevel}})\\s+`, 'g');
                nextHeaderRegex.lastIndex = searchStart;
                const nextMatch = nextHeaderRegex.exec(content);
                if (nextMatch) {
                    sections[i].endIndex = nextMatch.index;
                }
            }
            
            // Extract beat sections
            const beatParts: string[] = [];
            
            for (const section of sections) {
                // Use word boundary matching to avoid false positives
                const isBeatSection = beatHeaders.some(bh => {
                    const bhLower = bh.toLowerCase();
                    // Exact match
                    if (section.header === bhLower) return true;
                    // Word boundary match
                    const wordBoundaryRegex = new RegExp(`^${bhLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|$)`, 'i');
                    return wordBoundaryRegex.test(section.header);
                });
                
                if (isBeatSection) {
                    const sectionContent = content
                        .substring(section.startIndex, section.endIndex)
                        .trim();
                    if (sectionContent) {
                        beatParts.push(sectionContent);
                    }
                }
            }
            
            // Build output
            let result = '';
            
            if (beatParts.length > 0) {
                if (includeSceneName) {
                    result = sceneNameFormat.replace(/\$name/g, sceneName || 'Untitled Scene') + '\n\n';
                }
                result += beatParts.join('\n\n');
            } else if (emptyBeatText) {
                if (includeSceneName) {
                    result = sceneNameFormat.replace(/\$name/g, sceneName || 'Untitled Scene') + '\n\n';
                }
                result += emptyBeatText;
            }
            
            return result;
        };

        return scenes.map(scene => ({
            ...scene,
            contents: extractBeats(scene.contents || '', scene.name || 'Untitled Scene')
        })).filter(scene => scene.contents && scene.contents.trim().length > 0);
    }
};

// ============================================================
// Clean Content Step
// ============================================================
const cleanContentStep: CompileStepDefinition = {
    id: 'clean-content',
    get name() { return t('stepsCleanContent'); },
    get description() { return t('stepsRemovesMetadataNotesAndFormattingArtifactsFor'); },
    availableKinds: ['scene', 'manuscript'],
    options: [
        {
            id: 'removeCallouts',
            get name() { return t('stepsRemoveCallouts'); },
            get description() { return t('stepsRemoveObsidianCalloutBlocksNoteEtc'); },
            type: 'boolean',
            default: true
        },
        {
            id: 'removeCodeBlocks',
            get name() { return t('stepsRemoveCodeBlocks'); },
            get description() { return t('stepsRemoveFencedCodeBlocks'); },
            type: 'boolean',
            default: true
        },
        {
            id: 'removeTags',
            get name() { return t('stepsRemoveTags'); },
            get description() { return t('stepsRemoveHashtags'); },
            type: 'boolean',
            default: true
        },
        {
            id: 'removeBlockIds',
            get name() { return t('stepsRemoveBlockIds'); },
            get description() { return t('stepsRemoveBlockIdReferences'); },
            type: 'boolean',
            default: true
        },
        {
            id: 'normalizeWhitespace',
            get name() { return t('stepsNormalizeWhitespace'); },
            get description() { return t('stepsConvertMultipleSpacesNewlinesToSingle'); },
            type: 'boolean',
            default: true
        }
    ],
    compile: async (input, context) => {
        const removeCallouts = context.optionValues.removeCallouts !== false;
        const removeCodeBlocks = context.optionValues.removeCodeBlocks !== false;
        const removeTags = context.optionValues.removeTags !== false;
        const removeBlockIds = context.optionValues.removeBlockIds !== false;
        const normalizeWs = context.optionValues.normalizeWhitespace !== false;

        const cleanText = (text: string): string => {
            if (!text || typeof text !== 'string') return '';
            
            let result = text;

            if (removeCodeBlocks) {
                result = result.replace(/```[\s\S]*?```/g, '');
            }

            if (removeCallouts) {
                // Remove callout blocks
                result = result.replace(/^>\s*\[![^\]]+\].*$(\n>.*$)*/gm, '');
            }

            if (removeTags) {
                result = result.replace(/#[a-zA-Z0-9_-]+/g, '');
            }

            if (removeBlockIds) {
                result = result.replace(/\s*\^[a-zA-Z0-9-]+$/gm, '');
            }

            if (normalizeWs) {
                result = result.replace(/[ \t]+/g, ' ');
                result = result.replace(/\n{3,}/g, '\n\n');
            }

            return result.trim();
        };

        if (context.kind === 'scene') {
            const scenes = input as SceneCompileInput[];
            return scenes.map(scene => ({
                ...scene,
                contents: cleanText(scene.contents)
            }));
        } else {
            const manuscript = input as ManuscriptCompileInput;
            return {
                contents: cleanText(manuscript.contents)
            };
        }
    }
};

// ============================================================
// Apply Template Step
// ============================================================
const applyTemplateStep: CompileStepDefinition = {
    id: 'apply-template',
    get name() { return t('stepsApplyManuscriptTemplate'); },
    get description() { return t('stepsWrapsTheManuscriptContentInACustomizable'); },
    availableKinds: ['manuscript'],
    options: [
        {
            id: 'template',
            get name() { return t('stepsTemplate'); },
            get description() { return t('stepsTemplateWithPlaceholdersTitleAuthorDateWordcount'); },
            type: 'text',
            default: '# $title\n\nby $author\n\n---\n\n$content'
        },
        {
            id: 'author',
            get name() { return t('stepsAuthorName'); },
            get description() { return t('stepsAuthorNameForTemplate'); },
            type: 'text',
            default: ''
        },
        {
            id: 'includeTableOfContents',
            get name() { return t('stepsIncludeTableOfContents'); },
            get description() { return t('stepsAddATableOfContentsBeforeThe'); },
            type: 'boolean',
            default: false
        }
    ],
    compile: async (input, context) => {
        const manuscript = input as ManuscriptCompileInput;
        const template = (context.optionValues.template as string) || '# $title\n\n$content';
        const author = (context.optionValues.author as string) || 'Unknown Author';
        const includeToc = context.optionValues.includeTableOfContents === true;

        const date = new Date().toLocaleDateString();
        const wordCount = manuscript.contents.split(/\s+/).filter(w => w.length > 0).length;

        // Extract chapter headings for TOC
        let toc = '';
        if (includeToc) {
            const headings: string[] = manuscript.contents.match(/^# .+$/gm) ?? [];
            if (headings.length > 0) {
                toc = '## Table of Contents\n\n' + 
                    headings.map((h, i) => `${i + 1}. ${h.replace(/^# /, '')}`).join('\n') +
                    '\n\n---\n\n';
            }
        }

        let result = template
            .replace(/\$title/g, context.story.name)
            .replace(/\$author/g, author)
            .replace(/\$date/g, date)
            .replace(/\$wordcount/g, wordCount.toLocaleString())
            .replace(/\$chapters/g, String((manuscript.contents.match(/^# /gm) || []).length))
            .replace(/\$content/g, toc + manuscript.contents);

        return {
            contents: result
        };
    }
};

// ============================================================
// Convert to Plain Text Step
// ============================================================
const convertToPlainTextStep: CompileStepDefinition = {
    id: 'convert-to-plain-text',
    get name() { return t('stepsConvertToPlainText'); },
    get description() { return t('stepsStripsAllMarkdownFormattingForAPlain'); },
    availableKinds: ['manuscript'],
    options: [
        {
            id: 'preserveHeaders',
            get name() { return t('stepsPreserveHeaders'); },
            get description() { return t('stepsKeepHeaderTextWithoutSymbols'); },
            type: 'boolean',
            default: true
        },
        {
            id: 'preserveParagraphs',
            get name() { return t('stepsPreserveParagraphs'); },
            get description() { return t('stepsKeepParagraphBreaks'); },
            type: 'boolean',
            default: true
        },
        {
            id: 'indentParagraphs',
            get name() { return t('stepsIndentParagraphs'); },
            get description() { return t('stepsAddIndentationToStartOfParagraphs'); },
            type: 'boolean',
            default: false
        }
    ],
    compile: async (input, context) => {
        const manuscript = input as ManuscriptCompileInput;
        const preserveHeaders = context.optionValues.preserveHeaders !== false;
        const preserveParagraphs = context.optionValues.preserveParagraphs !== false;
        const indentParagraphs = context.optionValues.indentParagraphs === true;

        let text = manuscript.contents;

        // Remove horizontal rules
        text = text.replace(/^---+$/gm, '');
        text = text.replace(/^\*\*\*+$/gm, '');

        // Handle headers
        if (preserveHeaders) {
            text = text.replace(/^#{1,6} (.+)$/gm, '\n$1\n');
        } else {
            text = text.replace(/^#{1,6} .+$/gm, '');
        }

        // Remove markdown formatting
        text = text.replace(/\*\*\*(.+?)\*\*\*/g, '$1');
        text = text.replace(/\*\*(.+?)\*\*/g, '$1');
        text = text.replace(/\*(.+?)\*/g, '$1');
        text = text.replace(/_(.+?)_/g, '$1');
        text = text.replace(/~~(.+?)~~/g, '$1');
        text = text.replace(/`(.+?)`/g, '$1');

        // Remove links - keep text only
        text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
        text = text.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2');
        text = text.replace(/\[\[([^\]]+)\]\]/g, '$1');

        // Remove images
        text = text.replace(/!\[([^\]]*)\]\([^)]+\)/g, '');

        // Clean up whitespace
        if (preserveParagraphs) {
            text = text.replace(/\n{3,}/g, '\n\n');
        } else {
            text = text.replace(/\n+/g, ' ');
        }

        // Indent paragraphs if requested
        if (indentParagraphs && preserveParagraphs) {
            const paragraphs = text.split(/\n\n+/);
            text = paragraphs.map(p => '    ' + p.trim()).join('\n\n');
        }

        return {
            contents: text.trim()
        };
    }
};

// ============================================================
// Normalize Scene Separators Step
// ============================================================
const normalizeSceneSeparatorsStep: CompileStepDefinition = {
    id: 'normalize-scene-separators',
    get name() { return t('stepsNormalizeSceneSeparators'); },
    get description() { return t('stepsReplacesVariedSceneBreakMarkersWithA'); },
    availableKinds: ['scene', 'manuscript'],
    options: [
        {
            id: 'separator',
            get name() { return t('stepsNewSeparator'); },
            get description() { return t('stepsTheSeparatorToUseUseNFor'); },
            type: 'text',
            default: '* * *'
        },
        {
            id: 'addBlankLines',
            get name() { return t('stepsAddBlankLines'); },
            get description() { return t('stepsNumberOfBlankLinesBeforeAfterSeparator'); },
            type: 'number',
            default: 1
        }
    ],
    compile: async (input, context) => {
        const separator = ((context.optionValues.separator as string) || '* * *').replace(/\\n/g, '\n');
        const blankLines = Math.max(0, (context.optionValues.addBlankLines as number) || 1);
        const padding = '\n'.repeat(blankLines + 1);
        const fullSeparator = padding + separator + padding;

        const normalize = (text: string): string => {
            // Match common scene break patterns
            return text
                .replace(/^---+$/gm, fullSeparator)
                .replace(/^\*\s*\*\s*\*$/gm, fullSeparator)
                .replace(/^#\s*#\s*#$/gm, fullSeparator)
                .replace(/^~~~+$/gm, fullSeparator)
                .replace(/\n{4,}/g, fullSeparator);
        };

        if (context.kind === 'scene') {
            const scenes = input as SceneCompileInput[];
            return scenes.map(scene => ({
                ...scene,
                contents: normalize(scene.contents)
            }));
        } else {
            const manuscript = input as ManuscriptCompileInput;
            return {
                contents: normalize(manuscript.contents)
            };
        }
    }
};

// ============================================================
// Helper Functions
// ============================================================

/**
 * Convert number to Roman numerals
 */
function toRoman(num: number): string {
    const romanNumerals: [number, string][] = [
        [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'],
        [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
        [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']
    ];
    
    let result = '';
    for (const [value, numeral] of romanNumerals) {
        while (num >= value) {
            result += numeral;
            num -= value;
        }
    }
    return result;
}

/**
 * Convert number to English word (1-100)
 */
function numberToWord(num: number): string {
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
        'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    
    if (num < 20) return ones[num];
    if (num < 100) {
        const t = Math.floor(num / 10);
        const o = num % 10;
        return tens[t] + (o ? '-' + ones[o] : '');
    }
    return String(num);
}

/**
 * Convert number to ordinal (1st, 2nd, 3rd, etc.)
 */
function toOrdinal(num: number): string {
    const s = ['th', 'st', 'nd', 'rd'];
    const v = num % 100;
    return num + (s[(v - 20) % 10] || s[v] || s[0]);
}

// ============================================================
// Export to Markdown Step
// ============================================================
const exportMarkdownStep: CompileStepDefinition = {
    id: 'export-markdown',
    get name() { return t('stepsExportToMarkdown'); },
    get description() { return t('stepsSavesTheCompiledManuscriptAsAMarkdown'); },
    availableKinds: ['manuscript'],
    options: [
        {
            id: 'outputPath',
            get name() { return t('stepsOutputPath'); },
            get description() { return t('stepsPathRelativeToStoryFolder1Story'); },
            type: 'text',
            default: 'manuscript.md'
        },
        {
            id: 'openAfterExport',
            get name() { return t('stepsOpenAfterExport'); },
            get description() { return t('stepsOpenTheExportedFileInANew'); },
            type: 'boolean',
            default: true
        }
    ],
    compile: async (input, context) => {
        const manuscript = input as ManuscriptCompileInput;
        let outputPath = (context.optionValues.outputPath as string) || 'manuscript.md';
        const openAfter = context.optionValues.openAfterExport !== false;

        // Replace placeholders
        const date = new Date().toISOString().split('T')[0];
        outputPath = outputPath
            .replace(/\$1/g, context.story.name)
            .replace(/\$2/g, context.draft.name)
            .replace(/\$date/g, date);

        // Ensure .md extension
        if (!outputPath.endsWith('.md')) {
            outputPath += '.md';
        }

        // Build full path
        const fullPath = normalizePath(context.projectPath ? `${context.projectPath}/${outputPath}` : outputPath);

        // Create or update file
        const app = context.app;
        const existingFile = app.vault.getAbstractFileByPath(fullPath);
        
        if (existingFile instanceof TFile) {
            await app.vault.modify(existingFile, manuscript.contents);
        } else {
            // Ensure parent folder exists
            const parentPath = fullPath.substring(0, fullPath.lastIndexOf('/'));
            if (parentPath) {
                const parentFolder = app.vault.getAbstractFileByPath(parentPath);
                if (!parentFolder) {
                    await app.vault.createFolder(parentPath);
                }
            }
            await app.vault.create(fullPath, manuscript.contents);
        }

        // Open if requested
        if (openAfter) {
            const file = app.vault.getAbstractFileByPath(fullPath);
            if (file instanceof TFile) {
                void app.workspace.openLinkText(fullPath, '', true);
            }
        }

        return manuscript;
    }
};

// ============================================================
// Export to HTML Step
// ============================================================
const exportHtmlStep: CompileStepDefinition = {
    id: 'export-html',
    get name() { return t('stepsExportToHtml'); },
    get description() { return t('stepsSavesTheCompiledManuscriptAsAnHtml'); },
    availableKinds: ['manuscript'],
    options: [
        {
            id: 'outputPath',
            get name() { return t('stepsOutputPath'); },
            get description() { return t('stepsPathForTheHtmlFile1Story'); },
            type: 'text',
            default: 'manuscript.html'
        },
        {
            id: 'includeStyles',
            get name() { return t('stepsIncludeStyles'); },
            get description() { return t('stepsEmbedBasicCssStylingInTheHtml'); },
            type: 'boolean',
            default: true
        },
        {
            id: 'wrapInDocument',
            get name() { return t('stepsFullHtmlDocument'); },
            get description() { return t('stepsWrapContentInCompleteHtmlActivedocumentStructure'); },
            type: 'boolean',
            default: true
        }
    ],
    compile: async (input, context) => {
        const manuscript = input as ManuscriptCompileInput;
        let outputPath = (context.optionValues.outputPath as string) || 'manuscript.html';
        const includeStyles = context.optionValues.includeStyles !== false;
        const wrapInDocument = context.optionValues.wrapInDocument !== false;

        // Replace placeholders
        outputPath = outputPath.replace(/\$1/g, context.story.name);

        // Ensure .html extension
        if (!outputPath.endsWith('.html')) {
            outputPath += '.html';
        }

        let html = await convertMarkdownToHtml(context.app, manuscript.contents, '');

        if (wrapInDocument) {
            const styles = includeStyles ? `
    <style>
        body {
            font-family: Georgia, 'Times New Roman', serif;
            max-width: 800px;
            margin: 0 auto;
            padding: 2rem;
            line-height: 1.6;
            color: #333;
        }
        h1 { font-size: 2.5rem; margin-bottom: 1rem; }
        h2 { font-size: 1.8rem; margin-top: 2rem; margin-bottom: 0.8rem; }
        h3 { font-size: 1.4rem; margin-top: 1.5rem; }
        p { margin-bottom: 1rem; text-indent: 1.5rem; }
        p:first-of-type { text-indent: 0; }
        hr { margin: 2rem 0; border: none; border-top: 1px solid #ccc; }
        blockquote {
            margin: 1rem 2rem;
            padding-left: 1rem;
            border-left: 3px solid #ccc;
            font-style: italic;
        }
        img { max-width: 100%; height: auto; }
        ul, ol { margin-bottom: 1rem; padding-left: 2rem; }
        table { border-collapse: collapse; margin-bottom: 1rem; }
        th, td { border: 1px solid #ccc; padding: 0.4rem 0.8rem; }
        pre { background: #f5f5f5; padding: 1rem; overflow-x: auto; }
        code { font-family: 'Consolas', 'Menlo', monospace; font-size: 0.9em; }
    </style>` : '';

            html = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${context.story.name}</title>${styles}
</head>
<body>
${html}
</body>
</html>`;
        }

        // Build full path
        const fullPath = normalizePath(context.projectPath ? `${context.projectPath}/${outputPath}` : outputPath);

        // Create or update file
        const app = context.app;
        const existingFile = app.vault.getAbstractFileByPath(fullPath);
        
        if (existingFile instanceof TFile) {
            await app.vault.modify(existingFile, html);
        } else {
            const parentPath = fullPath.substring(0, fullPath.lastIndexOf('/'));
            if (parentPath) {
                const parentFolder = app.vault.getAbstractFileByPath(parentPath);
                if (!parentFolder) {
                    await app.vault.createFolder(parentPath);
                }
            }
            await app.vault.create(fullPath, html);
        }

        return manuscript;
    }
};

/**
 * Render manuscript markdown to HTML using Obsidian's own renderer, then
 * inline vault images as base64 data URIs so the exported file works
 * outside the vault.
 */
async function convertMarkdownToHtml(app: App, markdown: string, sourcePath: string): Promise<string> {
    const component = new Component();
    component.load();
    const el = activeDocument.createElement('div');
    try {
        await MarkdownRenderer.render(app, markdown, el, sourcePath, component);
        await inlineVaultImages(app, el, sourcePath);
        return el.innerHTML;
    } finally {
        component.unload();
    }
}

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'avif']);

function imageMimeType(extension: string): string {
    const ext = extension.toLowerCase();
    switch (ext) {
        case 'jpg':
        case 'jpeg': return 'image/jpeg';
        case 'webp': return 'image/webp';
        case 'gif':  return 'image/gif';
        case 'svg':  return 'image/svg+xml';
        case 'bmp':  return 'image/bmp';
        case 'avif': return 'image/avif';
        default:     return 'image/png';
    }
}

async function vaultImageToDataUri(app: App, file: TFile): Promise<string | null> {
    try {
        const buf = await app.vault.readBinary(file);
        const arr = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
        return `data:${imageMimeType(file.extension)};base64,${btoa(binary)}`;
    } catch {
        return null;
    }
}

/**
 * Replace image embeds and vault-relative <img> sources with data URIs.
 * Detached rendering leaves ![[embeds]] as unresolved .internal-embed spans,
 * so both forms have to be handled here.
 */
async function inlineVaultImages(app: App, el: HTMLElement, sourcePath: string): Promise<void> {
    // ![[file.png]] embeds
    for (const embed of Array.from(el.querySelectorAll('.internal-embed[src]'))) {
        const src = embed.getAttribute('src');
        if (!src) continue;
        const file = app.metadataCache.getFirstLinkpathDest(src, sourcePath);
        if (!(file instanceof TFile) || !IMAGE_EXTENSIONS.has(file.extension.toLowerCase())) continue;
        const dataUri = await vaultImageToDataUri(app, file);
        if (!dataUri) continue;
        const img = el.doc.createElement('img');
        img.src = dataUri;
        img.alt = embed.getAttribute('alt') || file.basename;
        embed.replaceWith(img);
    }

    // ![alt](file.png) images with vault-relative sources
    for (const img of Array.from(el.querySelectorAll('img'))) {
        const src = img.getAttribute('src');
        if (!src || src.startsWith('data:') || /^https?:\/\//i.test(src)) continue;
        const linkpath = decodeURIComponent(src.replace(/^app:\/\/[^/]+\//, '').split(/[?#]/)[0]);
        const file = app.metadataCache.getFirstLinkpathDest(linkpath, sourcePath);
        if (!(file instanceof TFile)) continue;
        const dataUri = await vaultImageToDataUri(app, file);
        if (dataUri) img.src = dataUri;
    }
}

// ============================================================
// Custom Regex Step
// ============================================================
const customRegexStep: CompileStepDefinition = {
    id: 'custom-regex',
    get name() { return t('stepsCustomRegexReplace'); },
    get description() { return t('stepsApplyACustomRegexFindAndReplace'); },
    availableKinds: ['scene', 'manuscript'],
    options: [
        {
            id: 'pattern',
            get name() { return t('stepsRegexPattern'); },
            get description() { return t('stepsRegularExpressionPatternToFind'); },
            type: 'text',
            default: ''
        },
        {
            id: 'replacement',
            get name() { return t('stepsReplacement'); },
            get description() { return t('stepsReplacementText12EtcForCapture'); },
            type: 'text',
            default: ''
        },
        {
            id: 'flags',
            get name() { return t('stepsRegexFlags'); },
            get description() { return t('stepsRegexFlagsGGlobalICaseInsensitive'); },
            type: 'text',
            default: 'g'
        }
    ],
    compile: async (input, context) => {
        const pattern = context.optionValues.pattern as string;
        const replacement = context.optionValues.replacement as string;
        const flags = (context.optionValues.flags as string) || 'g';

        if (!pattern) {
            return input;
        }

        const regex = new RegExp(pattern, flags);
        const processText = (text: string): string => {
            return text.replace(regex, replacement);
        };

        if (context.kind === 'scene') {
            const scenes = input as SceneCompileInput[];
            return scenes.map(scene => ({
                ...scene,
                contents: processText(scene.contents)
            }));
        } else {
            const manuscript = input as ManuscriptCompileInput;
            return {
                contents: processText(manuscript.contents)
            };
        }
    }
};

// ============================================================
// Strip Framework Headers Step
// ============================================================
const stripFrameworkHeadersStep: CompileStepDefinition = {
    id: 'strip-framework-headers',
    get name() { return t('stepsStripFrameworkHeaders'); },
    get description() { return t('stepsRemovesFrameworkToolHeadersLikeContentBeat'); },
    availableKinds: ['scene', 'manuscript'],
    options: [
        {
            id: 'frameworkHeaders',
            get name() { return t('stepsFrameworkHeadersToRemove'); },
            get description() { return t('stepsCommaSeparatedListOfHeadersToStrip'); },
            type: 'text',
            default: 'Content,Beat Sheet,Beats,Notes,Outline,Summary,Synopsis,Research,Character Bible,Worldbuilding,Meta'
        },
        {
            id: 'headerLevel',
            get name() { return t('stepsHeaderLevel'); },
            get description() { return t('stepsTheMarkdownHeaderLevelToCheck1'); },
            type: 'number',
            default: 2
        },
        {
            id: 'caseSensitive',
            get name() { return t('stepsCaseSensitive'); },
            get description() { return t('stepsMatchHeadersCaseSensitively'); },
            type: 'boolean',
            default: false
        }
    ],
    compile: async (input, context) => {
        const frameworkHeaders = ((context.optionValues.frameworkHeaders as string) || 'Content,Beat Sheet')
            .split(',')
            .map(h => h.trim())
            .filter(h => h.length > 0);
        const headerLevel = Math.max(1, Math.min(6, (context.optionValues.headerLevel as number) || 2));
        const caseSensitive = context.optionValues.caseSensitive === true;
        
        const hashes = '#'.repeat(headerLevel);
        
        const stripHeaders = (text: string): string => {
            if (!text || typeof text !== 'string') return '';
            
            let result = text;
            
            for (const header of frameworkHeaders) {
                // Escape special regex characters
                const escapedHeader = header.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                // Match header exactly, allowing for optional trailing whitespace and markdown formatting
                // Also handle headers that might have markdown formatting inside them
                const pattern = caseSensitive 
                    ? new RegExp(`^${hashes}\\s+${escapedHeader}(?:\\s*\\*\\*.*?\\*\\*)?(?:\\s*\\*.*?\\*)?(?:\\s*_.*?_)?\\s*$\\n?`, 'gm')
                    : new RegExp(`^${hashes}\\s+${escapedHeader}(?:\\s*\\*\\*.*?\\*\\*)?(?:\\s*\\*.*?\\*)?(?:\\s*_.*?_)?\\s*$\\n?`, 'gmi');
                
                result = result.replace(pattern, '');
            }
            
            // Clean up multiple consecutive newlines
            result = result.replace(/\n{3,}/g, '\n\n');
            return result.trim();
        };
        
        if (context.kind === 'scene') {
            const scenes = input as SceneCompileInput[];
            return scenes.map(scene => ({
                ...scene,
                contents: stripHeaders(scene.contents || '')
            }));
        } else {
            const manuscript = input as ManuscriptCompileInput;
            return {
                contents: stripHeaders(manuscript.contents || '')
            };
        }
    }
};

// ============================================================
// Export all built-in steps
// ============================================================
export const builtInSteps: CompileStepDefinition[] = [
    stripFrontmatterStep,
    prependSceneTitleStep,
    prependChapterTitleStep,
    removeWikilinksStep,
    removeCommentsStep,
    removeStrikethroughsStep,
    insertSeparatorStep,
    concatenateStep,
    concatenateByChapterStep,
    addTitlePageStep,
    stripSceneTitlesStep,
    extractContentSectionStep,
    extractBeatSheetStep,
    cleanContentStep,
    applyTemplateStep,
    convertToPlainTextStep,
    normalizeSceneSeparatorsStep,
    stripFrameworkHeadersStep,
    exportMarkdownStep,
    exportHtmlStep,
    customRegexStep
];

// Export individual steps for direct use
export {
    stripFrontmatterStep,
    prependSceneTitleStep,
    prependChapterTitleStep,
    removeWikilinksStep,
    removeCommentsStep,
    removeStrikethroughsStep,
    insertSeparatorStep,
    concatenateStep,
    concatenateByChapterStep,
    addTitlePageStep,
    stripSceneTitlesStep,
    extractContentSectionStep,
    extractBeatSheetStep,
    cleanContentStep,
    applyTemplateStep,
    convertToPlainTextStep,
    normalizeSceneSeparatorsStep,
    stripFrameworkHeadersStep,
    exportMarkdownStep,
    exportHtmlStep,
    customRegexStep
};
