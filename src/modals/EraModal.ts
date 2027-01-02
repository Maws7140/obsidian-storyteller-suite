import { App, Modal, Setting, Notice, ColorComponent } from 'obsidian';
import { TimelineEra } from '../types';
import StorytellerSuitePlugin from '../main';
import { EraManager } from '../utils/EraManager';
import { ResponsiveModal } from './ResponsiveModal';
import { t } from '../i18n/strings';

export type EraModalSubmitCallback = (era: TimelineEra) => Promise<void>;
export type EraModalDeleteCallback = (era: TimelineEra) => Promise<void>;

export class EraModal extends ResponsiveModal {
    era: TimelineEra;
    plugin: StorytellerSuitePlugin;
    onSubmit: EraModalSubmitCallback;
    onDelete?: EraModalDeleteCallback;
    isNew: boolean;

    constructor(
        app: App,
        plugin: StorytellerSuitePlugin,
        era: TimelineEra | null,
        onSubmit: EraModalSubmitCallback,
        onDelete?: EraModalDeleteCallback
    ) {
        super(app);
        this.plugin = plugin;
        this.isNew = era === null;

        // Initialize with default values for new era
        const initialEra: TimelineEra = era ? { ...era } : {
            id: `era-${Date.now()}`,
            name: '',
            description: '',
            startDate: '',
            endDate: '',
            color: EraManager.generateEraColor(),
            type: 'custom',
            visible: true,
            sortOrder: 0,
            events: [],
            tags: []
        };

        this.era = initialEra;
        this.onSubmit = onSubmit;
        this.onDelete = onDelete;
        this.modalEl.addClass('storyteller-era-modal');
    }

    onOpen() {
        super.onOpen();
        const { contentEl, footerEl } = this.createStructuredModalLayout();

        contentEl.createEl('h2', {
            text: this.isNew ? t('eraModalCreateTimelineEra') : t('eraModalEditEra0', this.era.name)
        });

        // Name
        new Setting(contentEl)
            .setName(t('eraModalEraName'))
            .setDesc(t('eraModalNameOfThisPeriodArc'))
            .addText(text => text
                .setPlaceholder(t('eraModalEGActIRising'))
                .setValue(this.era.name)
                .onChange(value => {
                    this.era.name = value;
                })
                .inputEl.addClass('storyteller-modal-input-large'));

        new Setting(contentEl)
            .setName(t('calendarManagerModalAbbreviation'))
            .setDesc(t('eraModalOptionalShortLabelShownOn'))
            .addText(text => text
                .setPlaceholder(t('eraModalEGAcw'))
                .setValue(this.era.abbreviation || '')
                .onChange(value => {
                    this.era.abbreviation = value.trim() || undefined;
                }));

        // Start Date
        new Setting(contentEl)
            .setName(t('eraModalStartDate'))
            .setDesc(t('eraModalWhenThisEraBeginsSupports'))
            .addText(text => text
                .setPlaceholder(t('eraModalExample12000101January'))
                .setValue(this.era.startDate)
                .onChange(value => {
                    this.era.startDate = value;
                }));

        // End Date
        new Setting(contentEl)
            .setName(t('eraModalEndDate'))
            .setDesc(t('eraModalWhenThisEraEnds'))
            .addText(text => text
                .setPlaceholder(t('eraModalEG13001231'))
                .setValue(this.era.endDate)
                .onChange(value => {
                    this.era.endDate = value;
                }));

        // Type
        new Setting(contentEl)
            .setName(t('eraModalEraType'))
            .setDesc(t('eraModalCategoryOfThisEra'))
            .addDropdown(dropdown => {
                dropdown
                    .addOption('custom', t('custom'))
                    .addOption('act', t('eraManagerModalAct'))
                    .addOption('arc', t('eraManagerModalStoryArc'))
                    .addOption('period', t('eraModalHistoricalPeriod'))
                    .addOption('season', t('eraManagerModalSeason'))
                    .addOption('chapter', t('eraModalChapterRange'))
                    .setValue(this.era.type || 'custom')
                    .onChange(value => {
                        this.era.type = value as TimelineEra['type'];
                    });
            });

        // Color
        let colorPickerComponent: ColorComponent | undefined;
        new Setting(contentEl)
            .setName(t('eraModalBackgroundColor'))
            .setDesc(t('eraModalColorForTimelineVisualization'))
            .addColorPicker(colorPicker => {
                colorPickerComponent = colorPicker;
                colorPicker
                    .setValue(this.era.color || EraManager.generateEraColor())
                    .onChange(value => {
                        this.era.color = value;
                    });
            })
            .addButton(button => button
                .setButtonText(t('eraModalRandom'))
                .setTooltip(t('eraModalGenerateRandomColor'))
                .onClick(() => {
                    const randomColor = EraManager.generateEraColor();
                    this.era.color = randomColor;
                    colorPickerComponent?.setValue(randomColor);
                    new Notice(t('eraModalColorSetTo0', randomColor));
                }));

        // Description
        new Setting(contentEl)
            .setName(t('description'))
            .setDesc(t('eraModalWhatDefinesThisEraOr'))
            .setClass('storyteller-modal-setting-vertical')
            .addTextArea(text => {
                text
                    .setPlaceholder(t('eraModalDescribeWhatHappensDuringThis'))
                    .setValue(this.era.description || '')
                    .onChange(value => {
                        this.era.description = value || undefined;
                    });
                text.inputEl.rows = 3;
                text.inputEl.addClass('storyteller-modal-textarea');
            });

        // Visible Toggle
        new Setting(contentEl)
            .setName(t('eraModalVisibleOnTimeline'))
            .setDesc(t('eraModalShowThisEraOnThe'))
            .addToggle(toggle => toggle
                .setValue(this.era.visible !== false)
                .onChange(value => {
                    this.era.visible = value;
                }));

        // Sort Order
        new Setting(contentEl)
            .setName(t('eraModalSortOrder'))
            .setDesc(t('eraModalLowerNumbersAppearFirstOptional'))
            .addText(text => text
                .setPlaceholder('0')
                .setValue(this.era.sortOrder?.toString() || '')
                .onChange(value => {
                    const num = parseInt(value);
                    this.era.sortOrder = isNaN(num) ? undefined : num;
                })
                .inputEl.setAttribute('type', 'number'));

        // Show duration preview if both dates are set
        if (this.era.startDate && this.era.endDate) {
            const validation = EraManager.validateEra(this.era);
            if (validation.valid) {
                const duration = EraManager.getEraDuration(this.era);
                contentEl.createDiv('storyteller-era-duration', div => {
                    div.createEl('strong', { text: t('eraListModalDuration') });
                    div.createSpan({ text: duration });
                });
            }
        }

        // Action Buttons
        if (!this.isNew && this.onDelete) {
            this.createFooterButton(footerEl, t('eraModalDeleteEra'), async () => {
                const confirm = await new Promise<boolean>(resolve => {
                    const confirmModal = new Modal(this.app);
                    confirmModal.contentEl.createEl('h3', { text: t('eraListModalDeleteEra') });
                    confirmModal.contentEl.createEl('p', {
                        text: t('eraListModalAreYouSureYouWant', this.era.name)
                    });

                    const btnContainer = confirmModal.contentEl.createDiv('modal-button-container');
                    btnContainer.createEl('button', { text: t('cancel') }, cancelBtn => {
                        cancelBtn.addEventListener('click', () => {
                            resolve(false);
                            confirmModal.close();
                        });
                    });
                    btnContainer.createEl('button', {
                        text: t('delete'),
                        cls: 'mod-warning'
                    }, deleteBtn => {
                        deleteBtn.addEventListener('click', () => {
                            resolve(true);
                            confirmModal.close();
                        });
                    });

                    confirmModal.open();
                });

                if (confirm && this.onDelete) {
                    await this.onDelete(this.era);
                    this.close();
                }
            }, { warning: true });
        }
        footerEl.createDiv({ cls: 'storyteller-modal-button-spacer', attr: { 'aria-hidden': 'true' } });
        this.createFooterButton(footerEl, t('uiCancel'), () => {
            this.close();
        });
        this.createFooterButton(footerEl, this.isNew ? t('eraModalCreateEra') : t('templateVariableEditorModalSaveChanges'), async () => {
            const validation = EraManager.validateEra(this.era);
            if (!validation.valid) {
                new Notice(t('eraModalValidationFailed0', validation.errors.join('\n')));
                return;
            }

            try {
                await this.onSubmit(this.era);
                new Notice(t(this.isNew ? 'eraSaved' : 'eraUpdated', this.era.name));
                this.close();
            } catch {
                
                new Notice(t('eraModalErrorSavingEraCheckConsole'));
            }
        }, { cta: true });
    }

    onClose() {
        const { contentEl } = this;
        contentEl.empty();
    }
}
