// Analytics Dashboard View - Writing analytics and insights
// Provides comprehensive story analytics including character screen time,
// writing velocity, dialogue analysis, pacing, and more

import { ItemView, WorkspaceLeaf, Notice, Setting, App, Modal, setIcon, TFile } from 'obsidian';
import StorytellerSuitePlugin from '../main';
import {
    StoryAnalytics,
    WritingSession,
    CharacterScreenTime,
    EventDistribution,
    POVStats,
    VelocityData,
    ForeshadowingPair,
    DialogueAnalysis,
    Event,
    Scene,
    Chapter
} from '../types';
import { t } from '../i18n/strings';

export const VIEW_TYPE_ANALYTICS = 'storyteller-analytics-view';

function isForeshadowingStatus(value: string): value is ForeshadowingPair['status'] {
    return value === 'planted' || value === 'resolved' || value === 'abandoned';
}

/**
 * AnalyticsDashboardView provides comprehensive writing analytics
 * Features:
 * - Writing session tracking
 * - Character screen time analysis
 * - Dialogue analysis by character
 * - Event distribution over time
 * - Pacing analysis
 * - Foreshadowing tracker
 * - Writing velocity metrics
 */
export class AnalyticsDashboardView extends ItemView {
    plugin: StorytellerSuitePlugin;
    private analytics: StoryAnalytics | null = null;
    private refreshing = false;
    private contentContainer: HTMLElement | null = null;

    constructor(leaf: WorkspaceLeaf, plugin: StorytellerSuitePlugin) {
        super(leaf);
        this.plugin = plugin;
    }

    getViewType(): string {
        return VIEW_TYPE_ANALYTICS;
    }

    getDisplayText(): string {
        return t('writingAnalytics');
    }

    getIcon(): string {
        return 'bar-chart-2';
    }

    async onOpen(): Promise<void> {
        const container = this.containerEl.children[1] as HTMLElement;
        container.empty();
        container.addClass('storyteller-analytics-view');

        this.contentContainer = container;

        // Build UI
        this.buildHeader();
        await this.refreshAnalytics();
        this.renderAnalytics();
    }

    buildHeader(): void {
        if (!this.contentContainer) return;

        const header = this.contentContainer.createDiv('storyteller-analytics-header');

        // Title
        header.createEl('h2', { text: t('writingAnalytics') });

        // Toolbar
        const toolbar = header.createDiv('storyteller-analytics-toolbar');

        // Refresh button
        const refreshBtn = toolbar.createEl('button', {
            cls: 'mod-cta',
            text: t('analyticsDashboardViewRefreshAnalytics')
        });
        refreshBtn.addEventListener('click', () => { void (async () => {
            await this.refreshAnalytics();
            this.renderAnalytics();
        })(); });

        // Export button
        const exportBtn = toolbar.createEl('button', {
            text: t('conflictViewModalExportReport')
        });
        exportBtn.addEventListener('click', () => {
            this.exportAnalyticsReport();
        });
    }

    async refreshAnalytics(): Promise<void> {
        if (this.refreshing) return;
        this.refreshing = true;

        try {
            await this.plugin.captureCurrentWritingProgress();

            // Calculate analytics
            this.analytics = await this.calculateAnalytics();

            // Save to settings
            this.plugin.settings.analyticsData = this.analytics;
            await this.plugin.saveSettings();
        } catch {
            
            new Notice(t('analyticsDashboardViewFailedToRefreshAnalytics'));
        } finally {
            this.refreshing = false;
        }
    }

    async calculateAnalytics(): Promise<StoryAnalytics> {
        const characters = await this.plugin.listCharacters();
        const events = await this.plugin.listEvents();
        const scenes = await this.plugin.listScenes();
        const chapters = await this.plugin.listChapters();

        const characterScreenTime: CharacterScreenTime[] = characters.map(char => {
            const appearances = events.filter(e =>
                e.characters?.includes(char.name)
            ).length + scenes.filter(s =>
                s.linkedCharacters?.includes(char.name)
            ).length;

            return {
                characterName: char.name,
                appearances,
                percentage: events.length > 0 ? (appearances / events.length) * 100 : 0
            };
        }).sort((a, b) => b.appearances - a.appearances);

        const eventDistribution: EventDistribution[] = this.calculateEventDistribution(events);
        const povStats: POVStats[] = this.calculatePOVStats(scenes, chapters);
        const writingSessions = this.plugin.settings.writingSessions || [];
        const velocity = this.calculateVelocity(writingSessions);
        const foreshadowing = this.plugin.settings.analyticsData?.foreshadowing || [];

        const dialogueAnalysis: DialogueAnalysis = {
            totalLines: 0,
            byCharacter: {},
            density: 0
        };

        const totalWords = await this.calculateTotalWords(scenes);

        return {
            lastUpdated: new Date().toISOString(),
            totalWords,
            characterScreenTime,
            eventDistribution,
            totalEvents: events.length,
            povStats,
            velocity,
            foreshadowing,
            dialogueAnalysis
        };
    }

    calculateEventDistribution(events: Event[]): EventDistribution[] {
        const distribution: Record<string, number> = {};
        let datedTotal = 0;

        events.forEach(event => {
            if (event.dateTime) {
                const year = event.dateTime.split('-')[0];
                distribution[year] = (distribution[year] || 0) + 1;
                datedTotal++;
            }
        });

        if (datedTotal === 0) return [];
        return Object.entries(distribution)
            .map(([category, count]) => ({
                category,
                count,
                percentage: (count / datedTotal) * 100
            }))
            .sort((a, b) => a.category.localeCompare(b.category));
    }

    calculatePOVStats(scenes: Scene[], chapters: Chapter[]): POVStats[] {
        const povCounts: Record<string, number> = {};
        const total = scenes.length;

        scenes.forEach(scene => {
            if (scene.povCharacter) {
                povCounts[scene.povCharacter] = (povCounts[scene.povCharacter] || 0) + 1;
            }
        });

        return Object.entries(povCounts)
            .map(([character, sceneCount]) => ({
                character,
                sceneCount,
                percentage: (sceneCount / total) * 100
            }))
            .sort((a, b) => b.sceneCount - a.sceneCount);
    }

    calculateVelocity(sessions: WritingSession[]): VelocityData[] {
        const velocityMap: Record<string, number> = {};

        sessions.forEach(session => {
            const date = this.getLocalDateKey(session.startTime);
            velocityMap[date] = (velocityMap[date] || 0) + session.wordsWritten;
        });

        return Object.entries(velocityMap)
            .map(([date, wordsWritten]) => ({
                date,
                wordsWritten
            }))
            .sort((a, b) => a.date.localeCompare(b.date));
    }

    async calculateTotalWords(scenes: Scene[]): Promise<number> {
        const activeStory = this.plugin.settings.stories.find(
            story => story.id === this.plugin.settings.activeStoryId
        );

        if (activeStory) {
            const { SceneOrderManager } = await import('../compile');
            const sceneManager = new SceneOrderManager(this.plugin);
            const activeDraft = sceneManager.getActiveDraft(activeStory);
            if (activeDraft) {
                return sceneManager.calculateDraftWordCount(activeDraft);
            }
        }

        let total = 0;
        for (const scene of scenes) {
            if (scene.filePath) {
                const file = this.app.vault.getAbstractFileByPath(scene.filePath);
                if (file instanceof TFile) {
                    try {
                        const content = await this.app.vault.cachedRead(file);
                        total += this.plugin.wordTracker.countWords(content);
                    } catch {
                        // skip unreadable files
                    }
                }
            }
        }
        return total;
    }

    private getLocalDateKey(timestamp: string): string {
        const parsed = new Date(timestamp);
        if (Number.isNaN(parsed.getTime())) {
            return timestamp.split('T')[0] || timestamp;
        }

        const year = parsed.getFullYear();
        const month = String(parsed.getMonth() + 1).padStart(2, '0');
        const day = String(parsed.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    renderAnalytics(): void {
        if (!this.contentContainer || !this.analytics) return;

        // Remove previous content
        const existingContent = this.contentContainer.querySelector('.storyteller-analytics-content');
        if (existingContent) existingContent.remove();

        const content = this.contentContainer.createDiv('storyteller-analytics-content');

        // Overview section
        this.renderOverview(content);

        // Character screen time
        this.renderCharacterScreenTime(content);

        // Event distribution
        this.renderEventDistribution(content);

        // POV statistics
        this.renderPOVStats(content);

        // Writing velocity
        this.renderWritingVelocity(content);

        // Foreshadowing tracker
        this.renderForeshadowing(content);

        // Writing sessions
        this.renderWritingSessions(content);
    }

    renderOverview(container: HTMLElement): void {
        const section = container.createDiv('storyteller-analytics-section');
        section.createEl('h3', { text: t('analyticsDashboardViewOverview') });

        const grid = section.createDiv('storyteller-analytics-grid');

        this.createStatCard(grid, t('totalWords'), this.analytics?.totalWords?.toLocaleString() || '0', 'file-text');
        this.createStatCard(grid, t('statCharacters'), this.analytics?.characterScreenTime?.length.toString() || '0', 'users');
        this.createStatCard(grid, t('uiEvents'), this.analytics?.totalEvents?.toString() || '0', 'calendar');
        this.createStatCard(grid, t('uiPovs'), this.analytics?.povStats?.length.toString() || '0', 'eye');
    }

    createStatCard(container: HTMLElement, label: string, value: string, icon: string): void {
        const card = container.createDiv('storyteller-stat-card');
        const iconEl = card.createDiv('storyteller-stat-icon');
        setIcon(iconEl, icon);
        card.createDiv('storyteller-stat-value').setText(value);
        card.createDiv('storyteller-stat-label').setText(label);
    }

    renderCharacterScreenTime(container: HTMLElement): void {
        const section = container.createDiv('storyteller-analytics-section');
        section.createEl('h3', { text: t('analyticsDashboardViewCharacterScreenTime') });

        if (!this.analytics?.characterScreenTime || this.analytics.characterScreenTime.length === 0) {
            section.createEl('p', { text: t('analyticsDashboardViewNoCharacterDataAvailable') });
            return;
        }

        const table = section.createEl('table', { cls: 'storyteller-analytics-table' });
        const thead = table.createEl('thead');
        const headerRow = thead.createEl('tr');
        headerRow.createEl('th', { text: t('character') });
        headerRow.createEl('th', { text: t('analyticsDashboardViewAppearances') });
        headerRow.createEl('th', { text: t('analyticsDashboardViewPercentage') });
        headerRow.createEl('th', { text: t('analyticsDashboardViewBar') });

        const tbody = table.createEl('tbody');
        this.analytics.characterScreenTime.forEach(char => {
            const row = tbody.createEl('tr');
            row.createEl('td', { text: char.characterName });
            row.createEl('td', { text: char.appearances.toString() });
            row.createEl('td', { text: `${char.percentage?.toFixed(1)}%` });

            const barCell = row.createEl('td');
            const bar = barCell.createDiv('storyteller-progress-bar');
            const fill = bar.createDiv('storyteller-progress-fill');
            fill.setCssStyles({ width: `${char.percentage}%` });
        });
    }

    renderEventDistribution(container: HTMLElement): void {
        const section = container.createDiv('storyteller-analytics-section');
        section.createEl('h3', { text: t('analyticsDashboardViewEventDistribution') });

        if (!this.analytics?.eventDistribution || this.analytics.eventDistribution.length === 0) {
            section.createEl('p', { text: t('analyticsDashboardViewNoEventDataAvailable') });
            return;
        }

        const chart = section.createDiv('storyteller-bar-chart');
        const maxCount = Math.max(...this.analytics.eventDistribution.map(e => e.count));

        this.analytics.eventDistribution.forEach(dist => {
            const item = chart.createDiv('storyteller-bar-item');
            const bar = item.createDiv('storyteller-bar');
            const fill = bar.createDiv('storyteller-bar-fill');
            fill.setCssStyles({ height: `${(dist.count / maxCount) * 100}%` });
            fill.setAttribute('title', t('timelineCalendarPanel0Events', dist.count));
            item.createDiv('storyteller-bar-label').setText(dist.category);
        });
    }

    renderPOVStats(container: HTMLElement): void {
        const section = container.createDiv('storyteller-analytics-section');
        section.createEl('h3', { text: t('analyticsDashboardViewPointOfViewDistribution') });

        if (!this.analytics?.povStats || this.analytics.povStats.length === 0) {
            section.createEl('p', { text: t('analyticsDashboardViewNoPovDataAvailable'), cls: 'storyteller-analytics-empty' });
            return;
        }

        const list = section.createDiv('storyteller-pov-list');
        this.analytics.povStats.forEach(pov => {
            const row = list.createDiv('storyteller-pov-row');
            row.createSpan({ text: pov.character, cls: 'storyteller-pov-name' });
            const barWrap = row.createDiv('storyteller-pov-bar-wrap');
            const fill = barWrap.createDiv('storyteller-pov-bar-fill');
            fill.setCssStyles({ width: `${pov.percentage}%` });
            row.createSpan({ text: `${pov.sceneCount}`, cls: 'storyteller-pov-count' });
            row.createSpan({ text: `${pov.percentage?.toFixed(1)}%`, cls: 'storyteller-pov-pct' });
        });
    }

    renderWritingVelocity(container: HTMLElement): void {
        const section = container.createDiv('storyteller-analytics-section');
        section.createEl('h3', { text: t('analyticsDashboardViewWritingVelocity') });

        if (!this.analytics?.velocity || this.analytics.velocity.length === 0) {
            section.createEl('p', { text: t('analyticsDashboardViewNoWritingSessionDataAvailable') });
            return;
        }

        const chart = section.createDiv('storyteller-velocity-chart');
        const maxWords = Math.max(...this.analytics.velocity.map(v => v.wordsWritten));

        this.analytics.velocity.slice(-30).forEach(day => {
            const item = chart.createDiv('storyteller-velocity-item');
            const bar = item.createDiv('storyteller-velocity-bar');
            const fill = bar.createDiv('storyteller-velocity-fill');
            fill.setCssStyles({ height: `${(day.wordsWritten / maxWords) * 100}%` });
            fill.setAttribute('title', t('analyticsDashboardView0WordsOn1', day.wordsWritten, day.date));
            item.createDiv('storyteller-velocity-label').setText(day.date.split('-')[2]);
        });
    }

    renderForeshadowing(container: HTMLElement): void {
        const section = container.createDiv('storyteller-analytics-section');
        section.createEl('h3', { text: t('analyticsDashboardViewForeshadowingTracker') });

        const toolbar = section.createDiv('storyteller-section-toolbar');
        const addBtn = toolbar.createEl('button', { cls: 'mod-cta storyteller-analytics-add-btn' });
        const addIcon = addBtn.createSpan();
        setIcon(addIcon, 'plus');
        addBtn.createSpan({ text: t('analyticsDashboardViewAddForeshadowing') });
        addBtn.addEventListener('click', () => {
            this.addForeshadowing();
        });

        if (!this.analytics?.foreshadowing || this.analytics.foreshadowing.length === 0) {
            section.createEl('p', { text: t('analyticsDashboardViewNoForeshadowingTrackedYet') });
            return;
        }

        const list = section.createDiv('storyteller-foreshadowing-list');
        this.analytics.foreshadowing.forEach((pair) => {
            const item = list.createDiv('storyteller-foreshadow-item');
            const badge = item.createSpan({
                cls: `storyteller-foreshadow-badge storyteller-foreshadow-badge--${pair.status}`
            });
            const badgeIcon = badge.createSpan();
            if (pair.status === 'resolved') {
                setIcon(badgeIcon, 'check');
                badge.createSpan({ text: t('analyticsDashboardViewResolved') });
            } else if (pair.status === 'planted') {
                setIcon(badgeIcon, 'sprout');
                badge.createSpan({ text: t('analyticsDashboardViewPlanted') });
            } else {
                setIcon(badgeIcon, 'x');
                badge.createSpan({ text: t('campaignThreadStateAbandoned') });
            }
            const body = item.createDiv('storyteller-foreshadow-body');
            body.createSpan({ text: pair.setup, cls: 'storyteller-foreshadow-setup' });
            if (pair.payoff) {
                const payoff = body.createDiv('storyteller-foreshadow-payoff');
                const arrow = payoff.createSpan();
                setIcon(arrow, 'arrow-right');
                payoff.createSpan({ text: pair.payoff });
            }
        });
    }

    renderWritingSessions(container: HTMLElement): void {
        const section = container.createDiv('storyteller-analytics-section');
        section.createEl('h3', { text: t('analyticsDashboardViewRecentWritingSessions') });

        const sessions = this.plugin.settings.writingSessions || [];
        if (sessions.length === 0) {
            section.createEl('p', { text: t('analyticsDashboardViewNoWritingSessionsTrackedYet') });
            return;
        }

        const list = section.createDiv('storyteller-sessions-list');
        sessions.slice(-10).reverse().forEach(session => {
            const item = list.createDiv('storyteller-session-row');
            const dateEl = item.createSpan({ cls: 'storyteller-session-date' });
            const dateIcon = dateEl.createSpan();
            setIcon(dateIcon, 'calendar');
            dateEl.createSpan({ text: new Date(session.startTime).toLocaleDateString() });
            const wordsEl = item.createSpan({ cls: 'storyteller-session-words' });
            const wordIcon = wordsEl.createSpan();
            setIcon(wordIcon, 'pencil');
            wordsEl.createSpan({ text: t('wordsOnly', session.wordsWritten.toLocaleString()) });
        });
    }

    addForeshadowing(): void {
        const modal = new ForeshadowingModal(this.app, this.plugin, null, (pair) => { void (async () => {
            if (!this.analytics) this.analytics = await this.calculateAnalytics();
            if (!this.analytics.foreshadowing) this.analytics.foreshadowing = [];

            this.analytics.foreshadowing.push(pair);
            this.plugin.settings.analyticsData = this.analytics;
            await this.plugin.saveSettings();

            this.renderAnalytics();
            new Notice(t('analyticsDashboardViewForeshadowingAdded'));
        })(); });
        modal.open();
    }

    exportAnalyticsReport(): void {
        if (!this.analytics) {
            new Notice(t('analyticsDashboardViewNoAnalyticsDataToExport'));
            return;
        }

        const report = this.generateMarkdownReport();

        // Create report file
        const fileName = `Analytics-Report-${new Date().toISOString().split('T')[0]}.md`;
        const filePath = `${fileName}`;

        this.app.vault.create(filePath, report).then(() => {
            new Notice(t('analyticsDashboardViewAnalyticsReportExportedTo0', fileName));
        }).catch(err => {
            
            new Notice(t('analyticsDashboardViewFailedToExportAnalyticsReport'));
        });
    }

    generateMarkdownReport(): string {
        if (!this.analytics) return '';

        let report = `# Writing Analytics Report\n\n`;
        report += `Generated: ${new Date().toLocaleString()}\n\n`;

        report += `## Overview\n\n`;
        report += `- **Total Words**: ${this.analytics.totalWords?.toLocaleString() || 0}\n`;
        report += `- **Characters**: ${this.analytics.characterScreenTime?.length || 0}\n`;
        report += `- **Events**: ${this.analytics.totalEvents ?? 0}\n\n`;

        if (this.analytics.characterScreenTime && this.analytics.characterScreenTime.length > 0) {
            report += `## Character Screen Time\n\n`;
            report += `| Character | Appearances | Percentage |\n`;
            report += `|-----------|-------------|------------|\n`;
            this.analytics.characterScreenTime.forEach(char => {
                report += `| ${char.characterName} | ${char.appearances} | ${char.percentage?.toFixed(1)}% |\n`;
            });
            report += `\n`;
        }

        if (this.analytics.povStats && this.analytics.povStats.length > 0) {
            report += `## POV Distribution\n\n`;
            this.analytics.povStats.forEach(pov => {
                report += `- **${pov.character}**: ${pov.sceneCount} scenes (${pov.percentage?.toFixed(1)}%)\n`;
            });
            report += `\n`;
        }

        return report;
    }

    async onClose(): Promise<void> {
        // Cleanup
    }
}

// Simple modal for adding foreshadowing
class ForeshadowingModal extends Modal {
    plugin: StorytellerSuitePlugin;
    onSubmit: (pair: ForeshadowingPair) => void;
    pair: ForeshadowingPair;

    constructor(app: App, plugin: StorytellerSuitePlugin, pair: ForeshadowingPair | null, onSubmit: (pair: ForeshadowingPair) => void) {
        super(app);
        this.plugin = plugin;
        this.onSubmit = onSubmit;
        this.pair = pair || {
            setup: '',
            payoff: '',
            status: 'planted'
        };
    }

    onOpen(): void {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl('h2', { text: t('analyticsDashboardViewAddForeshadowing2') });

        new Setting(contentEl)
            .setName(t('analyticsDashboardViewSetupHint'))
            .setDesc(t('analyticsDashboardViewTheForeshadowingElementOrHint'))
            .addText(text => text
                .setValue(this.pair.setup)
                .onChange(value => this.pair.setup = value));

        new Setting(contentEl)
            .setName(t('analyticsDashboardViewPayoffOptional'))
            .setDesc(t('analyticsDashboardViewTheResolutionOrReveal'))
            .addText(text => text
                .setValue(this.pair.payoff || '')
                .onChange(value => this.pair.payoff = value));

        new Setting(contentEl)
            .setName(t('status'))
            .addDropdown(dropdown => dropdown
                .addOption('planted', t('analyticsDashboardViewPlanted'))
                .addOption('resolved', t('analyticsDashboardViewResolved'))
                .addOption('abandoned', t('campaignThreadStateAbandoned'))
                .setValue(this.pair.status)
                .onChange(value => {
                    if (isForeshadowingStatus(value)) {
                        this.pair.status = value;
                    }
                }));

        new Setting(contentEl)
            .addButton(button => button
                .setButtonText(t('save'))
                .setCta()
                .onClick(() => {
                    if (!this.pair.setup) {
                        new Notice(t('analyticsDashboardViewSetupIsRequired'));
                        return;
                    }
                    this.onSubmit(this.pair);
                    this.close();
                }))
            .addButton(button => button
                .setButtonText(t('cancel'))
                .onClick(() => this.close()));
    }

    onClose(): void {
        this.contentEl.empty();
    }
}
