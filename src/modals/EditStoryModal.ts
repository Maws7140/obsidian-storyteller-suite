 
import { App, ButtonComponent, Modal, Setting, TextComponent, TextAreaComponent, setIcon } from 'obsidian';
import { Story } from '../types';
import { t } from '../i18n/strings';
import type StorytellerSuitePlugin from '../main';
import type { StoryFolderOverrides } from '../folders/FolderResolver';

export type EditStoryModalSubmitCallback = (name: string, description?: string, folderOverrides?: StoryFolderOverrides) => Promise<void>;

/** The folder settings a story can override, in the order they are shown. */
const FOLDER_OVERRIDE_FIELDS: Array<{ key: keyof StoryFolderOverrides; label: string; defaultLeaf?: string }> = [
    { key: 'storyRootFolderTemplate', get label() { return t('editStoryModalStoryRoot'); } },
    { key: 'characterFolderPath', get label() { return t('editStoryModalCharacters'); }, defaultLeaf: 'Characters' },
    { key: 'locationFolderPath', get label() { return t('editStoryModalLocations'); }, defaultLeaf: 'Locations' },
    { key: 'eventFolderPath', get label() { return t('editStoryModalEvents'); }, defaultLeaf: 'Events' },
    { key: 'itemFolderPath', get label() { return t('editStoryModalItems'); }, defaultLeaf: 'Items' },
    { key: 'referenceFolderPath', get label() { return t('editStoryModalReferences'); }, defaultLeaf: 'References' },
    { key: 'chapterFolderPath', get label() { return t('editStoryModalChapters'); }, defaultLeaf: 'Chapters' },
    { key: 'sceneFolderPath', get label() { return t('editStoryModalScenes'); }, defaultLeaf: 'Scenes' },
    { key: 'mapFolderPath', get label() { return t('editStoryModalMaps'); }, defaultLeaf: 'Maps' },
    { key: 'cultureFolderPath', get label() { return t('editStoryModalCultures'); }, defaultLeaf: 'Cultures' },
    { key: 'factionFolderPath', get label() { return t('editStoryModalFactions'); }, defaultLeaf: 'Factions' },
    { key: 'economyFolderPath', get label() { return t('editStoryModalEconomies'); }, defaultLeaf: 'Economies' },
    { key: 'magicSystemFolderPath', get label() { return t('editStoryModalMagicSystems'); }, defaultLeaf: 'MagicSystems' },
    { key: 'groupFolderPath', get label() { return t('editStoryModalGroups'); }, defaultLeaf: 'Groups' },
    { key: 'compendiumFolderPath', get label() { return t('editStoryModalCompendium'); }, defaultLeaf: 'Compendium' },
    { key: 'bookFolderPath', get label() { return t('editStoryModalBooks'); }, defaultLeaf: 'Books' },
    { key: 'sessionsFolderPath', get label() { return t('editStoryModalSessions'); }, defaultLeaf: 'Sessions' },
    { key: 'eraFolderPath', get label() { return t('editStoryModalEras'); }, defaultLeaf: 'Eras' },
    { key: 'trackFolderPath', get label() { return t('editStoryModalTracks'); }, defaultLeaf: 'Tracks' },
    { key: 'branchFolderPath', get label() { return t('editStoryModalBranches'); }, defaultLeaf: 'Branches' },
];

export class EditStoryModal extends Modal {
    plugin: StorytellerSuitePlugin;
    story: Story;
    onSubmit: EditStoryModalSubmitCallback;
    existingNames: string[];

    private name = '';
    private description = '';
    private folderOverrides: StoryFolderOverrides = {};
    private nameInput!: TextComponent;
    private descInput!: TextAreaComponent;
    private errorEl!: HTMLElement;

    constructor(app: App, plugin: StorytellerSuitePlugin, story: Story, existingNames: string[], onSubmit: EditStoryModalSubmitCallback) {
        super(app);
        this.plugin = plugin;
        this.story = story;
        this.onSubmit = onSubmit;
        this.existingNames = existingNames.filter(n => n !== story.name).map(n => n.toLowerCase());
        this.name = story.name;
        this.description = story.description || '';
        this.folderOverrides = { ...(story.folderOverrides || {}) };
    }

    onOpen() {
        const { contentEl } = this;
        contentEl.empty();
        this.modalEl.addClass('storyteller-modal-scroll');
        contentEl.createEl('h2', { text: t('editStory') });

        // Name input
        new Setting(contentEl)
            .setName(t('storyNameField'))
            .setDesc(t('storyNameDesc'))
            .addText((text: TextComponent) => {
                this.nameInput = text;
                text.setPlaceholder(t('enterStoryNamePh'))
                    .setValue(this.name)
                    .onChange((value: string) => {
                        this.name = value.trim();
                        this.clearError();
                    });
                text.inputEl.addEventListener('keydown', (e: KeyboardEvent) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        void this.trySubmit();
                    }
                });
                text.inputEl.focus();
            });

        // Description input
        new Setting(contentEl)
            .setName(t('descriptionField'))
            .setDesc(t('descriptionOptionalDesc'))
            .addTextArea((text: TextAreaComponent) => {
                this.descInput = text;
                text.setPlaceholder(t('describeStoryPh'))
                    .setValue(this.description)
                    .onChange((value: string) => {
                        this.description = value;
                    });
                text.inputEl.rows = 3;
            });

        this.renderFolderOverrides(contentEl);

        // Error message
        this.errorEl = contentEl.createEl('div', { cls: 'storyteller-modal-error' });
        this.clearError();

        // Action buttons
        const buttonSetting = new Setting(contentEl);
        buttonSetting.addButton((btn: ButtonComponent) =>
            btn.setButtonText(t('cancel'))
                .onClick(() => this.close())
        );
        buttonSetting.addButton((btn: ButtonComponent) =>
            btn.setButtonText(t('saveChanges'))
                .setCta()
                .onClick(() => this.trySubmit())
        );
    }

    /**
     * Per-story folder overrides. Every field is optional: leaving one blank
     * inherits the plugin-wide setting, which is what a story that has never
     * been customized does, so existing notes stay where they are.
     */
    private renderFolderOverrides(contentEl: HTMLElement) {
        const header = new Setting(contentEl)
            .setName(t('editStoryModalFolders'))
            .setDesc(t('editStoryModalOverrideWhereThisStoryKeeps'))
            .setHeading();

        const body = contentEl.createDiv('storyteller-story-folder-overrides');
        body.hide();

        const toggle = header.controlEl.createEl('button', { cls: 'clickable-icon' });
        setIcon(toggle, 'chevron-down');
        toggle.addEventListener('click', () => {
            const showing = body.isShown();
            if (showing) body.hide(); else body.show();
            setIcon(toggle, showing ? 'chevron-down' : 'chevron-up');
        });

        if (!this.plugin.settings.enableCustomEntityFolders) {
            body.createEl('p', {
                cls: 'setting-item-description',
                text: t('editStoryModalCustomEntityFoldersAreOff'),
            });
        }

        for (const field of FOLDER_OVERRIDE_FIELDS) {
            const inherited = this.inheritedValueFor(field);
            new Setting(body)
                .setName(field.label)
                .setDesc(t('editStoryModalInherits0', inherited))
                .addText(text => {
                    text.setPlaceholder(inherited)
                        .setValue(this.folderOverrides[field.key] || '')
                        .onChange(value => {
                            const trimmed = value.trim();
                            // Blank means inherit, so drop the key rather than
                            // storing an empty string the resolver would have
                            // to interpret.
                            if (trimmed) this.folderOverrides[field.key] = trimmed;
                            else delete this.folderOverrides[field.key];
                        });
                });
        }
    }

    /** What this field resolves to today if the story does not override it. */
    private inheritedValueFor(field: { key: keyof StoryFolderOverrides; defaultLeaf?: string }): string {
        const global = this.plugin.settings[field.key];
        if (typeof global === 'string' && global.trim()) return global;
        const root = this.plugin.settings.storyRootFolderTemplate;
        if (field.defaultLeaf && root && root.trim()) return `${root}/${field.defaultLeaf}`;
        if (field.defaultLeaf) return `StorytellerSuite/Stories/{storyName}/${field.defaultLeaf}`;
        return 'StorytellerSuite/Stories/{storyName}';
    }

    private clearError() {
        this.errorEl.textContent = '';
    }

    private showError(msg: string) {
        this.errorEl.textContent = msg;
        this.errorEl.setCssStyles({ color: 'var(--text-error, red)' });
    }

    private async trySubmit() {
        if (!this.name) {
            this.showError('Story name is required.');
            this.nameInput.inputEl.focus();
            return;
        }
        if (this.existingNames.includes(this.name.toLowerCase())) {
            this.showError('A story with this name already exists.');
            this.nameInput.inputEl.focus();
            return;
        }
        try {
            await this.onSubmit(this.name, this.description, this.folderOverrides);
            this.close();
        } catch {
            this.showError('Failed to update story.');
        }
    }

    onClose() {
        this.contentEl.empty();
    }
}
