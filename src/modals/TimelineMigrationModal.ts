import { App, Modal, Setting, DropdownComponent } from 'obsidian';
import StorytellerSuitePlugin from '../main';
import { t } from '../i18n/strings';

/**
 * Asks which story should adopt timeline data that predates story scoping.
 *
 * Eras, tracks and branches used to be rows in the plugin's settings, shared by
 * every story in the vault. Becoming notes means being filed somewhere, and a
 * folder is a story, so anything still unlabelled needs an owner before it can
 * move. Rows that already name a story are left alone and go to that story.
 */
export class TimelineMigrationModal extends Modal {
    private plugin: StorytellerSuitePlugin;
    private onConfirm: (storyId: string) => void;
    private onDismiss?: () => void;
    private selectedStoryId: string;
    private confirmed = false;

    constructor(
        app: App,
        plugin: StorytellerSuitePlugin,
        onConfirm: (storyId: string) => void,
        onDismiss?: () => void
    ) {
        super(app);
        this.plugin = plugin;
        this.onConfirm = onConfirm;
        this.onDismiss = onDismiss;
        this.selectedStoryId = plugin.settings.activeStoryId || plugin.settings.stories[0]?.id || '';
    }

    onOpen(): void {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl('h2', { text: t('timelineMigrationModalMoveTimelineDataIntoNotes') });

        const counts = {
            eras: this.plugin.settings.timelineEras?.length || 0,
            tracks: this.plugin.settings.timelineTracks?.length || 0,
            branches: this.plugin.settings.timelineForks?.length || 0
        };
        const unassigned = [
            ...(this.plugin.settings.timelineEras || []),
            ...(this.plugin.settings.timelineTracks || []),
            ...(this.plugin.settings.timelineForks || [])
        ].filter(entry => !entry.storyId).length;

        contentEl.createEl('p', {
            text: t('timelineMigrationIntro', counts.eras, counts.tracks, counts.branches)
        });

        if (unassigned > 0) {
            contentEl.createEl('p', {
                text: t('timelineMigrationUnassigned', unassigned)
            });

            new Setting(contentEl)
                .setName(t('timelineMigrationModalAdoptUnassignedDataInto'))
                .addDropdown((dropdown: DropdownComponent) => {
                    for (const story of this.plugin.settings.stories) dropdown.addOption(story.id, story.name);
                    dropdown.setValue(this.selectedStoryId);
                    dropdown.onChange((value: string) => { this.selectedStoryId = value; });
                });
        }

        contentEl.createEl('p', {
            cls: 'setting-item-description',
            text: t('timelineMigrationOutro')
        });

        new Setting(contentEl)
            .addButton(button => button.setButtonText(t('timelineMigrationModalNotNow')).onClick(() => this.close()))
            .addButton(button => button
                .setButtonText(t('settingsMoveIntoNotes'))
                .setCta()
                .onClick(() => {
                    this.confirmed = true;
                    this.close();
                    this.onConfirm(this.selectedStoryId);
                }));
    }

    onClose(): void {
        this.contentEl.empty();
        // Dismissing counts however the modal was closed, Escape included:
        // asking again on every single load is nagging, not informing.
        if (!this.confirmed) this.onDismiss?.();
    }
}
