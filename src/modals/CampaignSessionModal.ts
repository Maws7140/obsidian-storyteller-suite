/**
 * CampaignSessionModal — create or resume a campaign session.
 * Shows existing sessions as "Resume" cards and provides a form to start a new one.
 */

import { App, Notice, Setting } from 'obsidian';
import { CalendarRegistry } from '../calendar/CalendarRegistry';
import { applyCampaignSetup, campaignSetupProblem, defaultCampaignSetup, knownCampaigns, renderCampaignSetupFields } from '../campaign/CampaignSetup';
import { CampaignSession } from '../types';
import StorytellerSuitePlugin from '../main';
import { ResponsiveModal } from './ResponsiveModal';
import { confirmWithModal } from './ui/ConfirmModal';
import { t } from '../i18n/strings';

/** Display label for a stored session status; an unknown value is shown as it was stored. */
function sessionStatusLabel(status: CampaignSession['status']): string {
    switch (status) {
        case 'active': return t('campaignStatusActive');
        case 'paused': return t('campaignStatusPaused');
        case 'completed': return t('campaignStatusCompleted');
        default: return status ?? t('campaignStatusActive');
    }
}

export class CampaignSessionModal extends ResponsiveModal {
    private plugin: StorytellerSuitePlugin;
    private onSessionSelected: (session: CampaignSession, isNew?: boolean) => void;
    private preferredStartingScene?: import('../types').Scene;

    private sessions: CampaignSession[] = [];
    private scenes: import('../types').Scene[] = [];
    private characters: import('../types').Character[] = [];

    constructor(
        app: App,
        plugin: StorytellerSuitePlugin,
        onSessionSelected: (session: CampaignSession, isNew?: boolean) => void,
        preferredStartingScene?: import('../types').Scene
    ) {
        super(app);
        this.plugin = plugin;
        this.onSessionSelected = onSessionSelected;
        this.preferredStartingScene = preferredStartingScene;
    }

    onOpen(): void { void (async () => {
        super.onOpen();
        const { contentEl } = this;
        this.modalEl.addClass('storyteller-campaign-session-modal');
        contentEl.empty();

        contentEl.createEl('h2', { text: t('campaignSessionModalTitle') });

        // Load data
        const [sessions, scenes, characters] = await Promise.all([
            this.plugin.listSessions().catch(() => [] as CampaignSession[]),
            this.plugin.listScenes().catch(() => [] as import('../types').Scene[]),
            this.plugin.listCharacters().catch(() => [] as import('../types').Character[])
        ]);
        this.sessions = sessions;
        this.scenes = scenes;
        this.characters = characters;

        // Existing sessions
        if (sessions.length > 0) {
            contentEl.createEl('h3', { text: t('campaignResumeHeader') });
            const sessionList = contentEl.createDiv('storyteller-campaign-session-list');
            for (const sess of sessions) {
                const card = sessionList.createDiv('storyteller-campaign-session-card');
                const info = card.createDiv('storyteller-campaign-session-info');
                info.createEl('strong', { text: sess.name });
                if (sess.currentSceneName) info.createEl('p', { text: t('campaignSceneLabel', sess.currentSceneName), cls: 'storyteller-campaign-session-detail' });
                if (sess.partyCharacterNames?.length) info.createEl('p', { text: t('campaignPartyLabel', sess.partyCharacterNames.join(', ')), cls: 'storyteller-campaign-session-detail' });
                info.createSpan({ cls: `storyteller-campaign-status-badge is-${sess.status ?? 'active'}`, text: sessionStatusLabel(sess.status) });

                const actions = card.createDiv('storyteller-campaign-session-actions');
                const resumeBtn = actions.createEl('button', { cls: 'storyteller-modal-btn mod-cta', text: t('campaignResume') });
                resumeBtn.addEventListener('click', () => {
                    this.close();
                    this.onSessionSelected(sess);
                });

                const deleteBtn = actions.createEl('button', { cls: 'storyteller-modal-btn mod-warning', text: t('delete') });
                deleteBtn.addEventListener('click', () => { void (async () => {
                    if (sess.filePath && await confirmWithModal(this.app, {
                        title: t('campaignConfirm'),
                        body: t('campaignDeleteSessionConfirm', sess.name),
                        confirmText: t('delete'),
                    })) {
                        await this.plugin.deleteSession(sess.filePath);
                        this.onOpen();
                    }
                })(); });
            }
        }

        // New session form
        contentEl.createEl('h3', { text: t('campaignStartNewSession') });
        const form = contentEl.createDiv('storyteller-campaign-new-session-form');

        let sessionName = '';
        let startingSceneId: string | undefined = this.preferredStartingScene?.id;
        let startingSceneName: string | undefined = this.preferredStartingScene?.name;
        const partyCharacterIds: string[] = [];
        const partyCharacterNames: string[] = [];

        new Setting(form)
            .setName(t('campaignSessionName'))
            .addText(text => text.setPlaceholder(t('campaignSessionNamePlaceholder')).onChange(v => { sessionName = v; }));

        new Setting(form)
            .setName(t('campaignStartingScene'))
            .addDropdown(dd => {
                dd.addOption('', t('campaignSelectSceneOption'));
                for (const sc of this.scenes) dd.addOption(sc.id ?? sc.name, sc.name);
                if (this.preferredStartingScene) {
                    dd.setValue(this.preferredStartingScene.id ?? this.preferredStartingScene.name);
                }
                dd.onChange(v => {
                    const sc = this.scenes.find(s => (s.id ?? s.name) === v);
                    startingSceneId = sc?.id;
                    startingSceneName = sc?.name;
                });
            });

        new Setting(form)
            .setName(t('campaignPartyMembers'))
            .setDesc(t('campaignPartyMembersDesc'));

        const partyEl = form.createDiv('storyteller-campaign-party-selector');
        const renderParty = () => {
            partyEl.empty();
            // Chip list of selected characters
            for (const name of partyCharacterNames) {
                const chip = partyEl.createSpan({ cls: 'storyteller-campaign-party-chip', text: name });
                chip.setCssStyles({ cursor: 'pointer' });
                chip.title = t('campaignClickToRemove');
                chip.addEventListener('click', () => {
                    const idx = partyCharacterNames.indexOf(name);
                    if (idx >= 0) { partyCharacterNames.splice(idx, 1); partyCharacterIds.splice(idx, 1); }
                    renderParty();
                });
            }
            // Add dropdown
            const addSel = partyEl.createEl('select', { cls: 'storyteller-campaign-party-add' });
            addSel.createEl('option', { value: '', text: t('campaignAddCharacterOption') });
            for (const ch of this.characters) {
                if (!partyCharacterIds.includes(ch.id ?? ch.name)) {
                    addSel.createEl('option', { value: ch.id ?? ch.name, text: ch.name });
                }
            }
            addSel.addEventListener('change', () => {
                const ch = this.characters.find(c => (c.id ?? c.name) === addSel.value);
                if (ch) {
                    partyCharacterIds.push(ch.id ?? ch.name);
                    partyCharacterNames.push(ch.name);
                    renderParty();
                }
            });
        };
        renderParty();

        const calendar = new CalendarRegistry(this.plugin).getActiveCalendar();
        const existingSessions = await this.plugin.listSessions().catch(() => [] as CampaignSession[]);
        const campaigns = knownCampaigns(existingSessions, this.plugin.getTimelineForks(), this.plugin.getTimelineTracks());
        const setup = defaultCampaignSetup(campaigns, this.plugin.getActiveStory()?.name);
        renderCampaignSetupFields(form, setup, campaigns, calendar);

        // Footer buttons
        const footer = form.createDiv('storyteller-modal-footer');
        const cancelBtn = footer.createEl('button', { cls: 'storyteller-modal-btn', text: t('campaignCancel') });
        cancelBtn.addEventListener('click', () => this.close());

        const startBtn = footer.createEl('button', { cls: 'storyteller-modal-btn mod-cta', text: t('campaignStartSession') });
        startBtn.addEventListener('click', () => { void (async () => {
            if (!sessionName.trim()) {
                new Notice(t('campaignSessionNameRequired'));
                return;
            }
            const activeStory = this.plugin.getActiveStory();
            if (!activeStory) {
                new Notice(t('campaignNoActiveStory'));
                return;
            }
            const setupProblem = campaignSetupProblem(setup, calendar);
            if (setupProblem) {
                new Notice(setupProblem);
                return;
            }

            const partyItems: string[] = [];
            for (const character of this.characters) {
                const charId = character.id ?? character.name;
                if (!partyCharacterIds.includes(charId)) continue;
                for (const ownedItem of character.ownedItems ?? []) {
                    const exists = partyItems.some(item => item.trim().toLowerCase() === ownedItem.trim().toLowerCase());
                    if (!exists) partyItems.push(ownedItem);
                }
            }

            const session: CampaignSession = {
                name: sessionName.trim(),
                storyId: activeStory.id,
                currentSceneId: startingSceneId,
                currentSceneName: startingSceneName,
                partyCharacterIds,
                partyCharacterNames,
                partyItems,
                partyState: partyCharacterIds.map((id, i) => ({
                    characterId: id,
                    characterName: partyCharacterNames[i],
                    currentHp: 0,
                    maxHp: 0,
                })),
                status: 'active',
            };

            await applyCampaignSetup(this.plugin, setup, session, calendar);
            await this.plugin.saveSession(session);
            new Notice(t('campaignSessionCreated', session.name));
            this.close();
            this.onSessionSelected(session, true);
        })(); });
    })(); }

    onClose(): void {
        this.contentEl.empty();
    }
}
