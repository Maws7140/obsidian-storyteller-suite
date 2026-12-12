import type { CompileWorkflow } from '../types';
import enJson from '../i18n/locales/en.json';
import type { TranslationKey } from '../i18n/strings';

/** English names that presets showed before names followed the interface language. */
export const LEGACY_PRESET_NAMES: Readonly<Record<string, string>> = {
    'reader-draft-workflow': 'Reader Draft',
    'editor-draft-workflow': 'Editor Draft',
    'beat-outline-workflow': 'Beat Outline',
    'synopsis-workflow': 'Synopsis',
    'printer-friendly-workflow': 'Printer Friendly',
    'full-export-workflow': 'Full Export',
    'chapter-only-workflow': 'Chapter Only',
    'novel-submission-workflow': 'Novel (Book Format)',
    'beat-sheet-workflow': 'Beat Sheet / Outline',
    'clean-prose-workflow': 'Clean Prose',
    'plain-text-workflow': 'Plain Text',
    'html-export-workflow': 'HTML Export',
};

/** English descriptions of the presets, used when a copy is stored so saved data stays language independent. */
const PRESET_DESCRIPTION_KEYS: Readonly<Record<string, TranslationKey>> = {
    'reader-draft-workflow': 'compileWorkflowReaderDraftDescription',
    'editor-draft-workflow': 'compileWorkflowEditorDraftDescription',
    'beat-outline-workflow': 'compileWorkflowBeatOutlineDescription',
    'synopsis-workflow': 'compileWorkflowSynopsisDescription',
    'printer-friendly-workflow': 'compileWorkflowPrinterFriendlyDescription',
    'full-export-workflow': 'compileWorkflowFullExportDescription',
    'chapter-only-workflow': 'compileWorkflowChapterOnlyDescription',
    'novel-submission-workflow': 'compileWorkflowNovelSubmissionDescription',
    'beat-sheet-workflow': 'compileWorkflowBeatSheetDescription',
    'clean-prose-workflow': 'compileWorkflowCleanProseDescription',
    'plain-text-workflow': 'compileWorkflowPlainTextDescription',
    'html-export-workflow': 'compileWorkflowHtmlExportDescription',
};

/**
* Stable English name and description for a preset, or the workflow's own text when it is not a preset.
* Presets show translated text on screen, but a copy the user saves must not freeze that translation.
*/
export function storedWorkflowText(workflow: Pick<CompileWorkflow, 'id' | 'name' | 'description'>): { name: string; description: string | undefined } {
    const descriptionKey = PRESET_DESCRIPTION_KEYS[workflow.id];
    return {
        name: LEGACY_PRESET_NAMES[workflow.id] ?? workflow.name,
        description: descriptionKey ? enJson[descriptionKey] : workflow.description,
    };
}
