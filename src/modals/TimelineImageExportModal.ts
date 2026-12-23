import { App, Modal, Setting } from 'obsidian';
import type { TimelineExportView } from '../utils/NativeTimelineRenderer';
import { t } from '../i18n/strings';

export interface TimelineImageExportChoice {
    view: TimelineExportView;
    scope: 'view' | 'full';
    format: 'png' | 'jpg';
}

const VIEW_LABELS: ReadonlyArray<{ view: TimelineExportView; label: string }> = [
    { view: 'chronology', get label() { return t('timelineImageExportModalChronology'); } },
    { view: 'timeline', get label() { return t('timelineImageExportModalTimeline'); } },
    { view: 'gantt', get label() { return t('timelineImageExportModalGantt'); } },
    { view: 'calendar', get label() { return t('timelineImageExportModalCalendar'); } },
];

/** Pick which timeline view to save as an image, how much of it, and the file type. */
export class TimelineImageExportModal extends Modal {
    private choice: TimelineImageExportChoice;

    constructor(app: App, currentView: TimelineExportView, private readonly onExport: (choice: TimelineImageExportChoice) => void) {
        super(app);
        this.choice = { view: currentView, scope: 'view', format: 'png' };
    }

    onOpen(): void {
        const { contentEl } = this;
        contentEl.empty();
        this.setTitle(t('timelineImageExportModalExportTimelineImage'));

        new Setting(contentEl)
            .setName(t('view'))
            .setDesc(t('timelineImageExportModalAnyViewCanBeExported'))
            .addDropdown(dropdown => {
                for (const { view, label } of VIEW_LABELS) dropdown.addOption(view, label);
                dropdown.setValue(this.choice.view);
                dropdown.onChange(value => { this.choice.view = value as TimelineExportView; });
            });

        new Setting(contentEl)
            .setName(t('timelineImageExportModalRange'))
            .setDesc(t('timelineImageExportModalCalendarExportsTheMonthOn'))
            .addDropdown(dropdown => {
                dropdown.addOption('view', t('timelineImageExportModalWhatIsInViewNow'));
                dropdown.addOption('full', t('timelineImageExportModalEveryEvent'));
                dropdown.setValue(this.choice.scope);
                dropdown.onChange(value => { this.choice.scope = value === 'full' ? 'full' : 'view'; });
            });

        new Setting(contentEl)
            .setName(t('timelineImageExportModalFormat'))
            .addDropdown(dropdown => {
                dropdown.addOption('png', t('timelineImageExportModalPng'));
                dropdown.addOption('jpg', t('timelineImageExportModalJpg'));
                dropdown.setValue(this.choice.format);
                dropdown.onChange(value => { this.choice.format = value === 'jpg' ? 'jpg' : 'png'; });
            });

        new Setting(contentEl)
            .addButton(button => button.setButtonText(t('cancel')).onClick(() => this.close()))
            .addButton(button => button.setButtonText(t('export')).setCta().onClick(() => {
                this.close();
                this.onExport({ ...this.choice });
            }));
    }

    onClose(): void {
        this.contentEl.empty();
    }
}
