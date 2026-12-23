/**
 * ImportPartylogModal: brings a Partylog or Lonelog log into the active story. Paste text or
 * pick a vault note, preview the planned entities and sessions, untick anything unwanted, then
 * apply. Nothing is deleted, and a failed item does not stop the others.
 */
import { App, ButtonComponent, FuzzySuggestModal, Notice, Setting, TFile } from 'obsidian';
import type StorytellerSuitePlugin from '../main';
import {
	LONELOG_NAME,
	applyImportPlan,
	buildImportPlan,
	sessionLogBodyOf,
	withSessionLogBody,
} from '../campaign/PartylogImport';
import type { ImportApplyResult, ImportExistingData, ImportPlan, ImportPlanItem, ImportPorts } from '../campaign/PartylogImport';
import type { CampaignSession } from '../types';
import { ResponsiveModal } from './ResponsiveModal';
import { PARTYLOG_NAME } from '../campaign/PartylogExport';
import { t } from '../i18n/strings';

const ITEM_NOUNS = {
	character: 'partylogNounCharacter',
	location: 'partylogNounLocation',
	group: 'partylogNounFaction',
	item: 'partylogNounItem',
} as const;

function itemLabel(item: ImportPlanItem): string {
	if (item.kind === 'session') return t('importPartylogModalCreateSession');
	const noun = t(ITEM_NOUNS[item.kind]);
	return item.action === 'create' ? t('partylogCreateItem', noun) : t('partylogUpdateItem', noun);
}

class VaultNotePicker extends FuzzySuggestModal<TFile> {
	private onPick: (file: TFile) => void;

	constructor(app: App, onPick: (file: TFile) => void) {
		super(app);
		this.onPick = onPick;
		this.setPlaceholder(t('importPartylogModalChooseANoteToImport'));
	}

	getItems(): TFile[] {
		return this.app.vault.getMarkdownFiles().slice().sort((a, b) => a.path.localeCompare(b.path));
	}

	getItemText(item: TFile): string {
		return item.path;
	}

	onChooseItem(item: TFile): void {
		this.onPick(item);
	}
}

export class ImportPartylogModal extends ResponsiveModal {
	private plugin: StorytellerSuitePlugin;
	private textArea?: HTMLTextAreaElement;
	private previewEl?: HTMLElement;
	private sourceName?: string;
	private plan?: ImportPlan;
	private selected = new Set<string>();
	private applying = false;
	private importButton?: ButtonComponent;

	constructor(app: App, plugin: StorytellerSuitePlugin) {
		super(app);
		this.plugin = plugin;
	}

	onOpen(): void {
		void super.onOpen();
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl('h2', { text: t('cmdImportPartylog', PARTYLOG_NAME, LONELOG_NAME) });
		contentEl.createEl('p', {
			text: t('importPartylogModalPasteALogOrChoose', PARTYLOG_NAME, LONELOG_NAME),
		});

		this.textArea = contentEl.createEl('textarea', { cls: 'storyteller-partylog-import-text' });
		this.textArea.rows = 12;
		this.textArea.setCssProps({ width: '100%' });
		this.textArea.placeholder = t('importPartylogModalPasteLogTextHere');

		new Setting(contentEl)
			.addButton((button) => button.setButtonText(t('importPartylogModalChooseVaultNote')).onClick(() => {
				new VaultNotePicker(this.app, (file) => { void this.loadNote(file); }).open();
			}))
			.addButton((button) => button.setButtonText(t('previewBtn')).setCta().onClick(() => { void this.preview(); }));

		this.previewEl = contentEl.createDiv('storyteller-partylog-import-preview');
	}

	private async loadNote(file: TFile): Promise<void> {
		const content = await this.app.vault.cachedRead(file);
		if (this.textArea) this.textArea.value = content;
		this.sourceName = file.basename;
	}

	private async loadExisting(): Promise<ImportExistingData> {
		const [characters, locations, items, sessions] = await Promise.all([
			this.plugin.listCharacters().catch(() => [] as import('../types').Character[]),
			this.plugin.listLocations().catch(() => [] as import('../types').Location[]),
			this.plugin.listPlotItems().catch(() => [] as import('../types').PlotItem[]),
			this.plugin.listSessions().catch(() => [] as CampaignSession[]),
		]);
		const sessionLogBodies: string[] = [];
		for (const session of sessions) {
			const file = session.filePath ? this.app.vault.getAbstractFileByPath(session.filePath) : null;
			if (!(file instanceof TFile)) continue;
			const body = sessionLogBodyOf(await this.app.vault.cachedRead(file));
			if (body) sessionLogBodies.push(body);
		}
		return {
			sessionLogBodies,
			storyId: this.plugin.getActiveStory()?.id ?? '',
			characters,
			locations,
			groups: this.plugin.getGroups(),
			items,
			sessionNames: sessions.map((session) => session.name),
		};
	}

	private async preview(): Promise<void> {
		const text = this.textArea?.value ?? '';
		if (!text.trim()) {
			new Notice(t('importPartylogModalPasteALogOrChoose2'));
			return;
		}
		const existing = await this.loadExisting();
		this.plan = buildImportPlan(text, existing, { sourceName: this.sourceName });
		this.selected = new Set(this.plan.items.filter((item) => item.selected).map((item) => item.id));
		this.renderPlan();
	}

	private renderPlan(): void {
		const container = this.previewEl;
		const plan = this.plan;
		if (!container || !plan) return;
		container.empty();
		container.createEl('h3', { text: t('importPartylogModalPlannedChanges') });
		if (plan.title) container.createEl('p', { text: t('importPartylogModalCampaign0', plan.title) });
		for (const warning of plan.warnings) container.createEl('p', { text: warning, cls: 'mod-warning' });
		if (plan.items.length === 0) {
			container.createEl('p', { text: t('importPartylogModalNothingNewToImport') });
			return;
		}
		for (const item of plan.items) {
			new Setting(container)
				.setName(`${itemLabel(item)}: ${item.name}`)
				.setDesc(item.detail)
				.addToggle((toggle) => toggle
					.setValue(this.selected.has(item.id))
					.onChange((value) => {
						if (value) this.selected.add(item.id);
						else this.selected.delete(item.id);
					}));
		}
		new Setting(container).addButton((button) => {
			this.importButton = button;
			button
				.setButtonText(t('importPartylogModalImportSelected'))
				.setCta()
				.setDisabled(this.applying)
				.onClick(() => { void this.apply(); });
		});
	}

	private ports(): ImportPorts {
		const plugin = this.plugin;
		return {
			saveCharacter: (character) => plugin.saveCharacter(character),
			saveLocation: (location) => plugin.saveLocation(location),
			savePlotItem: (item) => plugin.savePlotItem(item),
			createGroup: (name) => plugin.createGroup(name),
			findGroupByName: async (name) => {
				const key = name.trim().toLowerCase();
				return plugin.getGroups().find((group) => group.name.trim().toLowerCase() === key);
			},
			saveGroup: (group) => plugin.saveGroupFull(group),
			saveSession: (session) => plugin.saveSession(session),
			writeSessionLog: async (session, body) => {
				const file = this.app.vault.getAbstractFileByPath(session.filePath ?? '');
				if (!(file instanceof TFile)) throw new Error('the session note was not found');
				await this.app.vault.process(file, (content: string) => withSessionLogBody(content, body));
			},
		};
	}

	private async apply(): Promise<void> {
		const plan = this.plan;
		// A second click while the first run is still writing would create everything twice
		if (!plan || this.applying) return;
		this.applying = true;
		this.importButton?.setDisabled(true);
		let result: ImportApplyResult;
		try {
			result = await applyImportPlan(plan, this.selected, this.ports());
		} finally {
			this.applying = false;
		}
		new Notice(result.errors.length
			? t('importPartylogDoneFailed', result.created, result.updated, result.sessions, result.errors.length)
			: t('importPartylogDone', result.created, result.updated, result.sessions));
		for (const error of result.errors) console.error(`Partylog import: ${error}`);
		if (result.errors.length === 0) {
			this.close();
			return;
		}
		// Items that were saved are unticked, so a retry only repeats the ones that failed
		for (const id of result.succeeded) this.selected.delete(id);
		this.renderPlan();
		const errorList = this.previewEl?.createDiv('storyteller-partylog-import-errors');
		errorList?.createEl('h4', { text: t('importPartylogModalSomeItemsFailed') });
		for (const error of result.errors) errorList?.createEl('p', { text: error });
	}
}
