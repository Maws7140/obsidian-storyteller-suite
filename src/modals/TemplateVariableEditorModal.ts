/**
 * Template Variable Editor Modal
 * Detailed editor for individual template variables
 * Allows editing name, label, type, default value, options, and description
 */

import { App, Notice, Setting, setIcon } from 'obsidian';
import { ResponsiveModal } from './ResponsiveModal';
import type StorytellerSuitePlugin from '../main';
import { TemplateVariable } from '../templates/TemplateTypes';
import { findTemplateEntityType, getTemplateEntityLabel } from '../templates/TemplateEntityRegistry';
import { VARIABLE_NAME_PATTERN } from '../templates/VariableBulkParser';
import { t } from '../i18n/strings';

export class TemplateVariableEditorModal extends ResponsiveModal {
    private plugin: StorytellerSuitePlugin;
    private variable: TemplateVariable;
    private onSave: (variable: TemplateVariable) => void;
    private isNewVariable: boolean;
    private typeSpecificContainer: HTMLElement | null = null;
    private previewContainer: HTMLElement | null = null;

    constructor(
        app: App,
        plugin: StorytellerSuitePlugin,
        variable: TemplateVariable | null,
        onSave: (variable: TemplateVariable) => void
    ) {
        super(app);
        this.plugin = plugin;
        this.onSave = onSave;
        this.isNewVariable = variable === null;

        // Clone variable to avoid mutations, or create new one
        this.variable = variable ? { ...variable } : this.createEmptyVariable();

        this.modalEl.addClass('storyteller-variable-editor-modal');
    }

    private createEmptyVariable(): TemplateVariable {
        return {
            name: 'newVariable',
            label: 'New Variable',
            type: 'text',
            defaultValue: '',
            description: ''
        };
    }

    onOpen(): void {
        super.onOpen();
        const { contentEl } = this;

        contentEl.empty();
        contentEl.addClass('variable-editor');

        // Header
        this.renderHeader(contentEl);

        // Form
        const formContainer = contentEl.createDiv('variable-editor-form');
        this.renderForm(formContainer);

        // Footer
        this.renderFooter(contentEl);
    }

    private renderHeader(container: HTMLElement): void {
        const header = container.createDiv('variable-editor-header');
        header.createEl('h2', {
            text: this.isNewVariable ? t('templateVariableEditorModalCreateNewVariable') : t('templateVariableEditorModalEditVariable0', this.variable.name)
        });
        header.createEl('p', {
            text: t('templateVariableEditorModalDefineAVariableThatUsers'),
            cls: 'variable-editor-subtitle'
        });
    }

    private renderForm(container: HTMLElement): void {
        // Variable Name
        new Setting(container)
            .setName(t('templateVariableEditorModalVariableName'))
            .setDesc(t('templateVariableEditorModalInternalNameUsedInVariablename'))
            .addText(text => {
                text.setPlaceholder(t('templateVariableEditorModalEGCharacternameKingdomage'))
                    .setValue(this.variable.name);
                
                const inputEl = text.inputEl;
                
                // Format on blur (when user leaves the field) to avoid interrupting typing
                inputEl.addEventListener('blur', () => {
                    const currentValue = inputEl.value;
                    const formatted = currentValue
                        .trim()
                        .replace(/[^a-zA-Z0-9_]/g, '')
                        .replace(/^[0-9]/, ''); // Can't start with number
                    
                    if (formatted !== currentValue) {
                        this.variable.name = formatted;
                        text.setValue(formatted);
                        this.renderPreviewSection();
                    }
                });
                
                // Also update the variable name on change (but don't reformat the input while typing)
                text.onChange(value => {
                    // Store the raw value while typing, format on blur
                    // This allows continuous typing without interruption
                    const tempFormatted = value
                        .trim()
                        .replace(/[^a-zA-Z0-9_]/g, '')
                        .replace(/^[0-9]/, '');
                    this.variable.name = tempFormatted;
                    this.renderPreviewSection();
                });
            });

        // Variable Label
        new Setting(container)
            .setName(t('templateVariableEditorModalDisplayLabel'))
            .setDesc(t('templateVariableEditorModalUserFriendlyLabelShownIn'))
            .addText(text => text
                .setPlaceholder(t('templateVariableEditorModalEGCharacterNameKingdom'))
                .setValue(this.variable.label)
                .onChange(value => {
                    this.variable.label = value;
                })
            );

        // Variable Type
        new Setting(container)
            .setName(t('templateVariableEditorModalVariableType'))
            .setDesc(t('templateVariableEditorModalDataTypeForThisVariable'))
            .addDropdown(dropdown => dropdown
                .addOption('text', t('templateVariableEditorModalTextSingleLineTextInput'))
                .addOption('number', t('templateVariableEditorModalNumberNumericInput'))
                .addOption('boolean', t('templateVariableEditorModalBooleanTrueFalseToggle'))
                .addOption('select', t('templateVariableEditorModalSelectDropdownWithPredefinedOptions'))
                .addOption('date', t('templateVariableEditorModalDateDatePicker'))
                .setValue(this.variable.type)
                .onChange(value => {
                    this.variable.type = value as TemplateVariable['type'];
                    this.renderTypeSpecificFields();
                    this.renderPreviewSection();
                })
            );

        this.typeSpecificContainer = container.createDiv('variable-type-specific-fields');
        this.renderTypeSpecificFields();

        // Description
        new Setting(container)
            .setName(t('description'))
            .setDesc(t('templateVariableEditorModalHelpTextExplainingWhatThis'))
            .addTextArea(text => {
                text
                    .setPlaceholder(t('templateVariableEditorModalEGTheNameOf'))
                    .setValue(this.variable.description || '')
                    .onChange(value => {
                        this.variable.description = value;
                    });
                text.inputEl.rows = 3;
                text.inputEl.cols = 50;
            });

        // Usage Information (read-only)
        if (this.variable.usedIn && this.variable.usedIn.length > 0) {
            this.renderUsageInfo(container);
        } else {
            container.createDiv('variable-usage-empty').createEl('p', {
                text: t('templateVariableTip', this.variable.name),
                cls: 'setting-item-description'
            });
        }

        // Example Preview
        this.previewContainer = container.createDiv('variable-example-preview-host');
        this.renderPreviewSection();
    }

    private renderTypeSpecificFields(): void {
        if (!this.typeSpecificContainer) {
            return;
        }

        this.typeSpecificContainer.empty();
        this.renderDefaultValueField(this.typeSpecificContainer);

        if (this.variable.type === 'select') {
            this.renderOptionsField(this.typeSpecificContainer);
        }
    }

    private renderPreviewSection(): void {
        if (!this.previewContainer) {
            return;
        }

        this.previewContainer.empty();
        this.renderExamplePreview(this.previewContainer);
    }

    private renderDefaultValueField(container: HTMLElement): void {
        const setting = new Setting(container)
            .setName(t('templateVariableEditorModalDefaultValue'))
            .setDesc(t('templateVariableEditorModalDefaultValueForThisVariable'));

        switch (this.variable.type) {
            case 'text':
            case 'date':
                setting.addText(text => text
                    .setPlaceholder(this.variable.type === 'date' ? t('templateVariableEditorModalYyyyMmDd') : t('templateVariableEditorModalEnterDefaultValue'))
                    .setValue(this.variable.defaultValue?.toString() || '')
                    .onChange(value => {
                        this.variable.defaultValue = value;
                    })
                );
                break;

            case 'number':
                setting.addText(text => text
                    .setPlaceholder(t('templateVariableEditorModalEnterDefaultNumber'))
                    .setValue(this.variable.defaultValue?.toString() || '')
                    .onChange(value => {
                        const num = parseFloat(value);
                        this.variable.defaultValue = isNaN(num) ? '' : num;
                    })
                );
                break;

            case 'boolean':
                setting.addToggle(toggle => toggle
                    .setValue(this.variable.defaultValue === true)
                    .onChange(value => {
                        this.variable.defaultValue = value;
                    })
                );
                break;

            case 'select':
                // For select, default value should be one of the options
                setting.addText(text => text
                    .setPlaceholder(t('templateVariableEditorModalEnterDefaultSelectionMustMatch'))
                    .setValue(this.variable.defaultValue?.toString() || '')
                    .onChange(value => {
                        this.variable.defaultValue = value;
                    })
                );
                break;
        }
    }

    private renderOptionsField(container: HTMLElement): void {
        const optionsContainer = container.createDiv('variable-options-section');

        optionsContainer.createEl('h4', { text: t('templateVariableEditorModalSelectOptions') });
        optionsContainer.createEl('p', {
            text: t('templateVariableEditorModalEnterOptionsOnePerLine'),
            cls: 'setting-item-description'
        });

        const textarea = optionsContainer.createEl('textarea', {
            placeholder: t('templateVariableEditorModalOption1Option2Option'),
            value: (this.variable.options || []).join('\n')
        });
        textarea.rows = 6;
        textarea.addClass('variable-options-textarea');

        const syncOptions = () => {
            const options = textarea.value
                .split('\n')
                .map(opt => opt.trim())
                .filter(opt => opt.length > 0);
            this.variable.options = options.length > 0 ? options : undefined;
            this.renderPreviewSection();
        };

        textarea.addEventListener('input', syncOptions);
        textarea.addEventListener('change', syncOptions);
    }

    private renderUsageInfo(container: HTMLElement): void {
        const usageSection = container.createDiv('variable-usage-section');

        usageSection.createEl('h4', { text: t('templateVariableEditorModalVariableUsage') });
        usageSection.createEl('p', {
            text: t('templateVariableEditorModalThisVariableIsUsedIn', this.variable.usedIn!.length),
            cls: 'setting-item-description'
        });

        const usageList = usageSection.createDiv('variable-usage-list');

        this.variable.usedIn!.forEach(usage => {
            const usageItem = usageList.createDiv('variable-usage-item');
            const usageSpan = usageItem.createEl('span', { cls: 'variable-usage-location' });
            const usageIcon = usageSpan.createSpan();
            setIcon(usageIcon, 'map-pin');
            usageSpan.appendText(` ${this.getEntityTypeLabel(usage.entityType)} → ${usage.field}`);
        });
    }

    private renderExamplePreview(container: HTMLElement): void {
        const previewSection = container.createDiv('variable-example-preview');

        previewSection.createEl('h4', { text: t('templateVariableEditorModalExampleUsage') });

        const exampleCode = previewSection.createEl('code', {
            cls: 'variable-example-code'
        });

        // Show example based on type
        let exampleText = '';
        switch (this.variable.type) {
            case 'text':
                exampleText = `name: "{{${this.variable.name}}}"  # User enters: "John Smith"`;
                break;
            case 'number':
                exampleText = `age: {{${this.variable.name}}}  # User enters: 25`;
                break;
            case 'boolean':
                exampleText = `isAlive: {{${this.variable.name}}}  # User toggles: true/false`;
                break;
            case 'select':
                exampleText = `rank: "{{${this.variable.name}}}"  # User selects from: [${(this.variable.options || []).join(', ')}]`;
                break;
            case 'date':
                exampleText = `birthdate: "{{${this.variable.name}}}"  # User picks: 2024-01-15`;
                break;
        }

        exampleCode.textContent = exampleText;

        previewSection.createEl('p', {
            text: t('templateVariableEditorModalWhenApplyingTheTemplateUsers'),
            cls: 'setting-item-description'
        });
    }

    private renderFooter(container: HTMLElement): void {
        const footer = container.createDiv('variable-editor-footer');

        const cancelBtn = footer.createEl('button', { text: t('cancel') });
        cancelBtn.addEventListener('click', () => this.close());

        const saveBtn = footer.createEl('button', {
            text: this.isNewVariable ? t('templateVariableEditorModalCreateVariable') : t('templateVariableEditorModalSaveChanges'),
            cls: 'mod-cta'
        });
        saveBtn.addEventListener('click', () => this.handleSave());
    }

    private handleSave(): void {
        // Validation
        if (!this.variable.name || this.variable.name.trim() === '') {
            new Notice(t('templateVariableEditorModalPleaseEnterAVariableName'));
            return;
        }

        // Validate name format. {{...}} substitution matches \w+, so underscores
        // are legal — rejecting them here refused names the bulk panel produces
        // and that the template body would have substituted fine.
        if (!VARIABLE_NAME_PATTERN.test(this.variable.name)) {
            new Notice(t('templateVariableEditorModalVariableNameMustStartWith'));
            return;
        }

        if (!this.variable.label || this.variable.label.trim() === '') {
            new Notice(t('templateVariableEditorModalPleaseEnterADisplayLabel'));
            return;
        }

        // Validate select type has options
        if (this.variable.type === 'select') {
            if (!this.variable.options || this.variable.options.length === 0) {
                new Notice(t('templateVariableEditorModalSelectTypeVariablesMustHave'));
                return;
            }

            // Validate default value is one of the options
            if (this.variable.defaultValue && !this.variable.options.includes(this.variable.defaultValue as string)) {
                new Notice(t('templateVariableEditorModalDefaultValueMustBeOne'));
                return;
            }
        }

        // Validate date format if type is date and has default value
        if (this.variable.type === 'date' && this.variable.defaultValue) {
            const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
            if (!dateRegex.test(this.variable.defaultValue as string)) {
                new Notice(t('templateVariableEditorModalDateDefaultValueMustBe'));
                return;
            }
        }

        // Call onSave callback
        this.onSave(this.variable);

        new Notice(t(this.isNewVariable ? 'templateVariableCreated' : 'templateVariableUpdated', this.variable.name));
        this.close();
    }

    private getEntityTypeLabel(entityType: string): string {
        const templateEntityType = findTemplateEntityType(entityType);
        return templateEntityType ? getTemplateEntityLabel(templateEntityType) : entityType;
    }

    onClose(): void {
        this.contentEl.empty();
    }
}
