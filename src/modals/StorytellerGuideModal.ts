import { App, ButtonComponent, Modal, Notice } from 'obsidian';
import StorytellerSuitePlugin from '../main';
import {
    getGettingStartedGuide,
    getWhatsNewGuide,
    renderGuideDocument,
} from '../tutorial/StorytellerGuideContent';
import { t } from '../i18n/strings';

export type StorytellerGuideMode = 'getting-started' | 'whats-new';

export class StorytellerGuideModal extends Modal {
    constructor(
        app: App,
        private plugin: StorytellerSuitePlugin,
        private mode: StorytellerGuideMode
    ) {
        super(app);
    }

    onOpen(): void {
        const { contentEl } = this;
        contentEl.empty();
        this.modalEl.addClass('storyteller-guide-modal', 'storyteller-modal-scroll');

        const version = this.plugin.manifest.version;
        const guide = this.mode === 'whats-new'
            ? getWhatsNewGuide(version)
            : getGettingStartedGuide(version);

        this.titleEl.setText(guide.title);
        renderGuideDocument(contentEl, guide, {
            collapsible: true,
            openFirstCount: this.mode === 'whats-new' ? 2 : 1,
            hideTitle: true,
        });

        const footerEl = contentEl.createDiv('storyteller-guide-footer');

        new ButtonComponent(footerEl)
            .setIcon('layout-dashboard')
            .setButtonText(t('cmdOpenDashboard'))
            .setCta()
            .onClick(() => {
                this.close();
                void this.plugin.activateView();
            });

        new ButtonComponent(footerEl)
            .setIcon('coffee')
            .setButtonText(t('storytellerGuideModalEverythingRunsOnCoffee'))
            .setTooltip(t('settingsKofiTooltip'))
            .onClick(() => {
                window.open('https://ko-fi.com/kingmaws', '_blank');
            });

        new ButtonComponent(footerEl)
            .setIcon('circle-help')
            .setButtonText(t('storytellerGuideModalHelpSection'))
            .setTooltip(t('storytellerGuideModalFindMoreHelpInSettings'))
            .onClick(() => {
                new Notice(t('storytellerGuideModalOpenStorytellerSuiteInObsidian'));
            });

        if (this.mode === 'whats-new') {
            new ButtonComponent(footerEl)
                .setIcon('book-open')
                .setButtonText(t('settingsOpenGuide'))
                .onClick(() => {
                    this.close();
                    this.plugin.openGettingStartedGuide();
                });
        } else {
            new ButtonComponent(footerEl)
                .setIcon('sparkles')
                .setButtonText(t('settingsOpenHighlights'))
                .onClick(() => {
                    this.close();
                    this.plugin.openWhatsNewGuide();
                });
        }

        new ButtonComponent(footerEl)
            .setButtonText(t('close'))
            .onClick(() => this.close());
    }

    onClose(): void {
        this.contentEl.empty();
    }
}
