import { App, Modal, Setting, Notice, TextComponent } from 'obsidian';
import type StorytellerSuitePlugin from '../main';
import type { CausalityLink, Event } from '../types';
import { EventSuggestModal } from './EventSuggestModal';
import { setButtonDestructive } from '../utils/ButtonStyles';
import { t } from '../i18n/strings';

export type CausalityLinkModalSubmitCallback = (link: CausalityLink) => Promise<void>;
export type CausalityLinkModalDeleteCallback = (link: CausalityLink) => Promise<void>;

/**
 * Modal for creating and editing causality links between events
 */
export class CausalityLinkModal extends Modal {
    link: CausalityLink;
    plugin: StorytellerSuitePlugin;
    onSubmit: CausalityLinkModalSubmitCallback;
    onDelete?: CausalityLinkModalDeleteCallback;
    isNew: boolean;

    private causeEventSetting: Setting | null = null;
    private effectEventSetting: Setting | null = null;

    constructor(
        app: App,
        plugin: StorytellerSuitePlugin,
        link: CausalityLink | null,
        onSubmit: CausalityLinkModalSubmitCallback,
        onDelete?: CausalityLinkModalDeleteCallback
    ) {
        super(app);
        this.plugin = plugin;
        this.onSubmit = onSubmit;
        this.onDelete = onDelete;
        this.isNew = link === null;

        this.link = link || {
            id: `causality-${Date.now()}`,
            causeEvent: '',
            effectEvent: '',
            linkType: 'direct',
            strength: 'strong',
            description: ''
        };

        this.modalEl.addClass('storyteller-causality-link-modal', 'storyteller-modal-scroll');
    }

    async onOpen(): Promise<void> {
        const { contentEl } = this;
        contentEl.empty();

        contentEl.createEl('h2', {
            text: this.isNew ? t('causalityLinkModalCreateCausalityLink') : t('causalityLinkModalEditCausalityLink')
        });

        contentEl.createEl('p', {
            text: t('causalityLinkModalDefineACauseAndEffect'),
            cls: 'storyteller-modal-subtitle'
        });

        // Cause Event
        this.causeEventSetting = new Setting(contentEl)
            .setName(t('causalityLinkModalCauseEvent'))
            .setDesc(t('causalityLinkModalTheEventThatCausesThe'));

        this.causeEventSetting.addText(text => text
            .setPlaceholder(t('causalityLinkModalSelectTheCauseEvent'))
            .setValue(this.link.causeEvent)
            .onChange(value => this.link.causeEvent = value)
        );

        this.causeEventSetting.addButton(button => button
            .setButtonText(t('select'))
            .onClick(async () => {
                new EventSuggestModal(
                    this.app,
                    this.plugin,
                    (selectedEvent: Event) => {
                        this.link.causeEvent = selectedEvent.id || selectedEvent.name;
                        this.updateEventDisplay(this.causeEventSetting!, selectedEvent.name);
                    }
                ).open();
            })
        );

        // Arrow indicator
        contentEl.createDiv('storyteller-causality-arrow', (div) => {
            div.createDiv({ cls: 'storyteller-causality-arrow-icon', text: 'v' });
        });

        // Effect Event
        this.effectEventSetting = new Setting(contentEl)
            .setName(t('causalityLinkModalEffectEvent'))
            .setDesc(t('causalityLinkModalTheEventThatIsCaused'));

        this.effectEventSetting.addText(text => text
            .setPlaceholder(t('causalityLinkModalSelectTheEffectEvent'))
            .setValue(this.link.effectEvent)
            .onChange(value => this.link.effectEvent = value)
        );

        this.effectEventSetting.addButton(button => button
            .setButtonText(t('select'))
            .onClick(async () => {
                new EventSuggestModal(
                    this.app,
                    this.plugin,
                    (selectedEvent: Event) => {
                        this.link.effectEvent = selectedEvent.id || selectedEvent.name;
                        this.updateEventDisplay(this.effectEventSetting!, selectedEvent.name);
                    }
                ).open();
            })
        );

        // Link Type
        new Setting(contentEl)
            .setName(t('causalityLinkModalLinkType'))
            .setDesc(t('causalityLinkModalTheNatureOfTheCausal'))
            .addDropdown(dropdown => dropdown
                .addOptions({
                    'direct': t('causalityLinkModalDirectEventADirectlyCauses'),
                    'indirect': t('causalityLinkModalIndirectEventALeadsTo'),
                    'conditional': t('causalityLinkModalConditionalEventAEnablesEvent'),
                    'catalyst': t('causalityLinkModalCatalystEventATriggersOr')
                })
                .setValue(this.link.linkType)
                .onChange(value => this.link.linkType = value as 'direct' | 'indirect' | 'conditional' | 'catalyst')
            );

        // Strength
        new Setting(contentEl)
            .setName(t('causalityLinkModalCausalStrength'))
            .setDesc(t('causalityLinkModalHowStrongIsTheCausal'))
            .addDropdown(dropdown => dropdown
                .addOptions({
                    'weak': t('causalityLinkModalWeakMinorInfluence'),
                    'moderate': t('causalityLinkModalModerateSignificantInfluence'),
                    'strong': t('causalityLinkModalStrongMajorInfluence'),
                    'absolute': t('causalityLinkModalAbsoluteEventBCannotOccur')
                })
                .setValue(this.link.strength || 'strong')
                .onChange(value => this.link.strength = value as 'weak' | 'moderate' | 'strong' | 'absolute')
            );

        // Description
        new Setting(contentEl)
            .setName(t('description'))
            .setDesc(t('causalityLinkModalDescribeHowTheCauseEvent'))
            .setClass('storyteller-modal-setting-vertical')
            .addTextArea(text => {
                text.setValue(this.link.description || '')
                    .onChange(value => this.link.description = value);
                text.inputEl.rows = 4;
                text.inputEl.setCssStyles({ width: '100%' });
            });

        // Preview of the relationship
        const previewDiv = contentEl.createDiv('storyteller-causality-preview');
        this.updatePreview(previewDiv);

        // Buttons
        const buttonsSetting = new Setting(contentEl);

        buttonsSetting.addButton(button => button
            .setButtonText(t('save'))
            .setCta()
            .onClick(async () => {
                if (!this.link.causeEvent) {
                    new Notice(t('causalityLinkModalCauseEventIsRequired'));
                    return;
                }
                if (!this.link.effectEvent) {
                    new Notice(t('causalityLinkModalEffectEventIsRequired'));
                    return;
                }
                if (this.link.causeEvent === this.link.effectEvent) {
                    new Notice(t('causalityLinkModalCauseAndEffectEventsMust'));
                    return;
                }
                await this.onSubmit(this.link);
                this.close();
            })
        );

        buttonsSetting.addButton(button => button
            .setButtonText(t('cancel'))
            .onClick(() => this.close())
        );

        if (!this.isNew && this.onDelete) {
            buttonsSetting.addButton(button => setButtonDestructive(button
                .setButtonText(t('delete')))
                .onClick(async () => {
                    if (this.onDelete) {
                        await this.onDelete(this.link);
                        this.close();
                    }
                })
            );
        }
    }

    /**
     * Update the event display text field
     */
    private updateEventDisplay(setting: Setting, eventName: string): void {
        const textInput = setting.components.find((component): component is TextComponent => (
            'inputEl' in component && 'setValue' in component
        ));
        if (textInput) {
            textInput.setValue(eventName);
        }
    }

    /**
     * Update the preview of the causality relationship
     */
    private updatePreview(previewDiv: HTMLElement): void {
        previewDiv.empty();
        previewDiv.createEl('h4', { text: t('causalityLinkModalRelationshipPreview') });

        const previewText = previewDiv.createEl('div', { cls: 'storyteller-causality-preview-text' });

        const strengthEmoji = {
            weak: '▫️',
            moderate: '▪️',
            strong: '🔵',
            absolute: '🔴'
        };

        const typeDesc = {
            direct: '→',
            indirect: '⇢',
            conditional: '⤷',
            catalyst: '⚡→'
        };

        const previewCard = previewText.createDiv({ cls: 'storyteller-causality-preview-card' });
        previewCard.createEl('strong', { text: this.link.causeEvent || t('causalityLinkModalCauseEvent2') });
        previewCard.createDiv({
            cls: 'storyteller-causality-preview-arrow',
            text: `${strengthEmoji[this.link.strength || 'strong']} ${typeDesc[this.link.linkType]} ${strengthEmoji[this.link.strength || 'strong']}`
        });
        previewCard.createEl('strong', { text: this.link.effectEvent || t('causalityLinkModalEffectEvent2') });
    }

    onClose(): void {
        const { contentEl } = this;
        contentEl.empty();
    }
}
