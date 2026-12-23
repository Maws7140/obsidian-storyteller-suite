/*
 * Preview and apply for "Apply ripples to entities". Existing entities gain their bullets
 * (selected by default). New entities are offered unselected. Nothing is deleted.
 *
 * Lorelog by Roberto Bisceglie (Loreseed Workshop), a sibling of Lonelog.
 * Licensed under CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/
 */
import { ButtonComponent, Notice, Setting } from 'obsidian';
import type StorytellerSuitePlugin from '../main';
import { LORELOG_NAME, createLoreEntity, saveLoreEntityDescription } from '../lore/WorldLog';
import type { LoreEntityRef } from '../lore/WorldLog';
import type { LorelogSyncItem, LorelogSyncPlan } from '../lore/lorelog';
import { ResponsiveModal } from './ResponsiveModal';
import { t, tPlural } from '../i18n/strings';

const KIND_LABEL: Record<LorelogSyncItem['kind'], string> = {
	get character() { return t('lorelogPerson'); },
	get location() { return t('entityLabelLocation'); },
	get group() { return t('lorelogFaction'); },
	get event() { return t('entityLabelEvent'); },
};

export class LorelogSyncModal extends ResponsiveModal {
	private plugin: StorytellerSuitePlugin;
	private plan: LorelogSyncPlan;
	private refs: LoreEntityRef[];
	private selected = new Set<string>();
	private onApplied: () => void;
	/** True while the selected changes are being written, so a second click cannot repeat them. */
	private applying = false;
	private applyButton?: ButtonComponent;

	constructor(plugin: StorytellerSuitePlugin, plan: LorelogSyncPlan, refs: LoreEntityRef[], onApplied: () => void) {
		super(plugin.app);
		this.plugin = plugin;
		this.plan = plan;
		this.refs = refs;
		this.onApplied = onApplied;
		for (const item of plan.updates) this.selected.add(`update:${item.id}`);
	}

	onOpen(): void {
		void super.onOpen();
		this.render();
	}

	private render(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl('h2', { text: t('lorelogSyncModalApply0RipplesToEntities', LORELOG_NAME) });
		const { plan } = this;
		if (plan.updates.length === 0 && plan.creates.length === 0) {
			contentEl.createEl('p', {
				text: plan.alreadyRecorded > 0
					? t('lorelogSyncModalEveryRippleIsAlreadyRecorded')
					: t('lorelogSyncModalNoRipplesMatchAnEntity'),
			});
			return;
		}
		contentEl.createEl('p', {
			text: t('lorelogSyncModalEachRippleIsAddedAs', LORELOG_NAME),
			cls: 'setting-item-description',
		});

		if (plan.updates.length > 0) {
			contentEl.createEl('h3', { text: t('lorelogSyncModalExistingEntities') });
			for (const item of plan.updates) this.renderItem(item, 'update');
		}
		if (plan.creates.length > 0) {
			contentEl.createEl('h3', { text: t('lorelogSyncModalNewEntitiesNotSelected') });
			for (const item of plan.creates) this.renderItem(item, 'create');
		}

		new Setting(contentEl)
			.addButton((button) => {
				this.applyButton = button;
				button
					.setButtonText(t('lorelogSyncModalApplySelected'))
					.setCta()
					.setDisabled(this.applying)
					.onClick(() => { void this.apply(); });
			})
			.addButton((button) => button
				.setButtonText(t('cancel'))
				.onClick(() => this.close()));
	}

	private renderItem(item: LorelogSyncItem, mode: 'update' | 'create'): void {
		const key = `${mode}:${item.id}`;
		const block = this.contentEl.createDiv({ cls: 'storyteller-lore-sync-item' });
		const label = block.createEl('label', { cls: 'storyteller-lore-sync-label' });
		const box = label.createEl('input', { type: 'checkbox' });
		box.checked = this.selected.has(key);
		box.addEventListener('change', () => {
			if (box.checked) this.selected.add(key);
			else this.selected.delete(key);
		});
		label.createSpan({ text: ` ${KIND_LABEL[item.kind]}: ${item.name}` });
		const list = block.createEl('ul');
		for (const change of item.changes) list.createEl('li', { text: change.bullet.replace(/^- /, '') });
	}

	private async apply(): Promise<void> {
		if (this.applying) return;
		this.applying = true;
		this.applyButton?.setDisabled(true);
		let written = 0;
		let failed = 0;
		for (const item of this.plan.updates) {
			if (!this.selected.has(`update:${item.id}`)) continue;
			const ref = this.refs.find((r) => r.kind === item.kind && r.name.trim().toLowerCase() === item.name.trim().toLowerCase());
			if (!ref) continue;
			try {
				await saveLoreEntityDescription(this.plugin, ref, item.nextDescription);
				written++;
			} catch {
				failed++;
			}
		}
		for (const item of this.plan.creates) {
			if (!this.selected.has(`create:${item.id}`)) continue;
			try {
				await createLoreEntity(this.plugin, item.kind, item.name, item.nextDescription);
				written++;
			} catch {
				failed++;
			}
		}
		new Notice(failed > 0
			? tPlural('lorelogUpdatedOneFailed', 'lorelogUpdatedOtherFailed', written, failed)
			: tPlural('lorelogUpdatedOne', 'lorelogUpdatedOther', written));
		this.onApplied();
		this.close();
	}
}
