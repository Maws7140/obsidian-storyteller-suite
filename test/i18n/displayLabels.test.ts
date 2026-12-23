import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../src/i18n/strings';
import { BUILT_IN_SHEET_TEMPLATES } from '../../src/utils/CharacterSheetTemplates';
import { dndTermLabel, graphEdgeLabel, healthLabel, relationLabel, sheetTemplateText } from '../../src/i18n/storedLabels';
import { getGettingStartedGuide, getWhatsNewGuide } from '../../src/tutorial/StorytellerGuideContent';
import { readFileSync } from 'node:fs';
import { EraManager } from '../../src/utils/EraManager';
import type { TimelineEra } from '../../src/types';

const count = (html: string, tag: string) => html.split(`<${tag}>`).length - 1;
const era = (startDate: string, endDate: string) => ({ id: 'e', name: 'E', startDate, endDate }) as TimelineEra;

afterEach(() => setLocale('en'));

describe('labels for values stored in English', () => {
    it('shows the stored value itself in English', () => {
        for (const value of ['lives here', 'operates here', 'researched here']) expect(relationLabel(value)).toBe(value);
        for (const value of ['Exhaustion', 'Sleight of Hand', 'STR']) expect(dndTermLabel(value)).toBe(value);
        for (const value of ['Down', 'Bloodied', 'Hurt', 'Unhurt']) expect(healthLabel(value)).toBe(value);
    });

    it('translates known values and leaves anything else alone', () => {
        setLocale('zh');
        expect(relationLabel('lives here')).toBe('居住于此');
        expect(dndTermLabel('Prone')).toBe('倒地');
        expect(healthLabel('Bloodied')).toBe('重伤');
        expect(dndTermLabel('Cursed by Aldric')).toBe('Cursed by Aldric');
        expect(relationLabel('constructor')).toBe('constructor');
    });
});

describe('built-in names shown on screen', () => {
    it('matches the built-in character sheets in English and translates every one', () => {
        for (const sheet of BUILT_IN_SHEET_TEMPLATES) {
            expect(sheetTemplateText(sheet)).toEqual({ name: sheet.name, description: sheet.description });
        }
        setLocale('zh');
        for (const sheet of BUILT_IN_SHEET_TEMPLATES) expect(sheetTemplateText(sheet).description).toMatch(/[一-鿿]/);
        expect(sheetTemplateText({ id: 'mine', name: 'Mine', description: 'Own' })).toEqual({ name: 'Mine', description: 'Own' });
    });

    it('has Chinese text for every link the graph builds', () => {
        setLocale('zh');
        const source = readFileSync('src/utils/GraphUtils.ts', 'utf8');
        const labels = [...source.matchAll(/label: '([^']+)'/g)].map(match => match[1]);
        expect(labels.length).toBeGreaterThan(10);
        for (const label of labels) expect(graphEdgeLabel(label), label).toMatch(/[一-鿿]/);
    });

    it('translates the links the graph works out, and keeps a label the writer typed', () => {
        expect(graphEdgeLabel('owned by')).toBe('owned by');
        setLocale('zh');
        expect(graphEdgeLabel('owned by')).toBe('归属于');
        expect(graphEdgeLabel('sworn enemy')).toBe('sworn enemy');
    });
});

describe('era duration', () => {
    it('keeps the English wording', () => {
        expect(EraManager.getEraDuration(era('2020-01-01', '2021-03-01'))).toBe('1 year, 2 months');
        expect(EraManager.getEraDuration(era('2020-01-01', '2020-02-02'))).toBe('1 month, 1 day');
        expect(EraManager.getEraDuration(era('2020-01-01', '2020-01-04'))).toBe('3 days');
    });

    it('follows the interface language', () => {
        setLocale('zh');
        expect(EraManager.getEraDuration(era('2020-01-01', '2021-03-01'))).toBe('1 年 2 个月');
    });
});

describe('in-app guides', () => {
    for (const [name, build] of [['getting started', getGettingStartedGuide], ['what is new', getWhatsNewGuide]] as const) {
        it(`has the whole "${name}" guide in Chinese, with the same structure and images`, () => {
            const en = build('2.0.2');
            setLocale('zh');
            const zh = build('2.0.2');
            expect(zh.sections).toHaveLength(en.sections.length);
            expect(zh.introHtml).toContain('2.0.2');
            zh.sections.forEach((section, i) => {
                const source = en.sections[i];
                expect(section.title).toMatch(/[\u4e00-\u9fff]/);
                for (const tag of ['li', 'code', 'em', 'strong']) {
                    expect(count(section.bodyHtml, tag), `${section.title} <${tag}>`).toBe(count(source.bodyHtml, tag));
                }
                expect(section.images?.map(image => image.src)).toEqual(source.images?.map(image => image.src));
                section.images?.forEach(image => {
                    expect(image.alt).toMatch(/[\u4e00-\u9fff]/);
                    expect(image.caption).toMatch(/[\u4e00-\u9fff]/);
                });
            });
        });
    }
});
