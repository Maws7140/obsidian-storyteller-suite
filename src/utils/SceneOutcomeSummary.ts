import type { SceneBranch, SceneOutcomeFields } from '../types';
import { t } from '../i18n/strings';

/** One effect shown as a chip: `kind` picks the colour (`is-grant`, `is-remove`, ...). */
export interface OutcomeChip {
    kind: 'grant' | 'remove' | 'flag' | 'event' | 'standing' | 'lore' | 'tags' | 'encounter' | 'time';
    text: string;
}

/** Describes what a choice or encounter row does when it happens, in a fixed order. */
export function outcomeChips(fields: SceneOutcomeFields & Pick<SceneBranch, 'rollsEncounter'>): OutcomeChip[] {
    const chips: OutcomeChip[] = [];
    if (fields.rollsEncounter) chips.push({ kind: 'encounter', text: t('branchRollsEncounter') });
    if (fields.grantsItem) chips.push({ kind: 'grant', text: `+ ${fields.grantsItem}` });
    if (fields.removesItem) chips.push({ kind: 'remove', text: `- ${fields.removesItem}` });
    if (fields.grantsCharacter) chips.push({ kind: 'grant', text: t('sceneOutcomeSummary0Joins', fields.grantsCharacter) });
    if (fields.removesCharacter) chips.push({ kind: 'remove', text: t('sceneOutcomeSummary0Leaves', fields.removesCharacter) });
    if (fields.setsFlag) chips.push({ kind: 'flag', text: t('campaignTagFlag', fields.setsFlag) });
    if (fields.clearsFlag) chips.push({ kind: 'flag', text: t('sceneOutcomeSummaryClears0', fields.clearsFlag) });
    if (fields.changesGroupStanding || fields.changesGroupStandingId) {
        const delta = fields.groupStandingDelta ?? 1;
        const name = fields.changesGroupStanding ?? fields.changesGroupStandingId;
        chips.push({ kind: 'standing', text: `${name} ${delta > 0 ? '+' : ''}${delta}` });
    }
    if (fields.revealsCompendiumEntry || fields.revealsCompendiumEntryId) {
        chips.push({ kind: 'lore', text: t('sceneChipLore', String(fields.revealsCompendiumEntry ?? fields.revealsCompendiumEntryId)) });
    }
    if (fields.triggersEvent || fields.triggersEventId) {
        chips.push({ kind: 'event', text: t('sceneChipEvent', String(fields.triggersEvent ?? fields.triggersEventId)) });
    }
    if (fields.tags?.trim()) chips.push({ kind: 'tags', text: fields.tags.trim() });
    if (fields.advances?.trim()) chips.push({ kind: 'time', text: t('sceneOutcomeSummaryTakes0', fields.advances.trim()) });
    return chips;
}
