import { setIcon } from 'obsidian';
import type { DashboardTabController, DashboardWritingViewMode } from './types';
import type { WritingPanelMode } from '../../WritingViewRenderers';
import { t } from '../../../i18n/strings';

type ModeKey = Parameters<typeof t>[0];

const WRITING_MODES: Array<{ id: DashboardWritingViewMode; icon: string; labelKey: ModeKey }> = [
    { id: 'list', icon: 'list', labelKey: 'viewModeList' },
    { id: 'board', icon: 'columns-3', labelKey: 'viewModeBoard' },
    { id: 'arc', icon: 'activity', labelKey: 'viewModeArc' },
    { id: 'heatmap', icon: 'grid', labelKey: 'viewModeHeatmap' },
    { id: 'holes', icon: 'shield-alert', labelKey: 'viewModeHoles' },
];

export const writingController: DashboardTabController = {
    id: 'writing',
    async render(container, context) {
        const buildBody = async (mode: DashboardWritingViewMode) => {
            const body = container.ownerDocument.win.createDiv();
            body.className = 'storyteller-writing-view-body';
            await context.renderWritingMode(mode, body);
            return body;
        };
        let body: HTMLElement;
        while (true) {
            const mode = context.getWritingViewMode();
            const filter = context.getCurrentFilter();
            body = await buildBody(mode);
            if (!context.isCurrentRender()) return;
            if (mode === context.getWritingViewMode() && filter === context.getCurrentFilter()) break;
        }

        context.beforeContentReplace?.();
        container.empty();
        context.renderWritingGoalBanner(container);

        const switcher = container.createDiv(`storyteller-writing-switcher${context.isSimplifiedMobileDashboard() ? ' storyteller-writing-switcher--mobile' : ''}`);
        let renderRequest = 0;
        const renderActive = async () => {
            const request = ++renderRequest;
            const next = await buildBody(context.getWritingViewMode());
            if (request !== renderRequest || !context.isCurrentRender() || body.parentElement !== container) return;
            body.replaceWith(next);
            body = next;
        };

        const popOutBtn = switcher.createEl('button', {
            cls: 'storyteller-switcher-btn storyteller-switcher-popout',
        });

        const updatePopOut = () => {
            popOutBtn.empty();
            const currentMode = context.getWritingViewMode();
            const panelMode = currentMode === 'list' ? 'board' : currentMode;
            const modeInfo = WRITING_MODES.find(mode => mode.id === panelMode) ?? WRITING_MODES[1];
            setIcon(popOutBtn.createSpan(''), modeInfo.icon);
            const label = popOutBtn.createSpan({ cls: 'storyteller-popout-label' });
            label.setText(t('openX', t(modeInfo.labelKey)));
            setIcon(popOutBtn.createSpan(''), 'panel-right-open');
            popOutBtn.title = t('openXInPanel', t(modeInfo.labelKey));
        };

        if (context.isSimplifiedMobileDashboard()) {
            const modeSelect = switcher.createEl('select', {
                cls: 'storyteller-writing-mode-select',
                attr: {
                    'aria-label': t('writingViewMode')
                }
            });

            WRITING_MODES.forEach(mode => {
                const option = modeSelect.createEl('option', { text: t(mode.labelKey) });
                option.value = mode.id;
            });

            modeSelect.value = context.getWritingViewMode();
            modeSelect.addEventListener('change', () => { void (async () => {
                context.setWritingViewMode(modeSelect.value as DashboardWritingViewMode);
                updatePopOut();
                await renderActive();
            })(); });
            switcher.prepend(modeSelect);
        } else {
            WRITING_MODES.forEach(mode => {
                const button = switcher.createEl('button', {
                    cls: `storyteller-switcher-btn${context.getWritingViewMode() === mode.id ? ' is-active' : ''}`
                });
                setIcon(button.createSpan(), mode.icon);
                button.createSpan({ text: t(mode.labelKey) });
                button.onclick = async () => {
                    context.setWritingViewMode(mode.id);
                    switcher.querySelectorAll('.storyteller-switcher-btn:not(.storyteller-switcher-popout)')
                        .forEach(element => element.removeClass('is-active'));
                    button.addClass('is-active');
                    updatePopOut();
                    await renderActive();
                };
            });
        }

        updatePopOut();

        popOutBtn.onclick = () => {
            const currentMode = context.getWritingViewMode();
            const mode: WritingPanelMode = currentMode === 'list' ? 'board' : currentMode;
            void context.plugin.activateWritingPanelView(mode);
        };

        context.renderHeaderControls(
            container,
            t('writing'),
            async (filter: string) => {
                context.setCurrentFilter(filter);
                await renderActive();
            },
            () => {
                void import('../../../modals/ChapterModal').then(({ ChapterModal }) => {
                    new ChapterModal(context.app, context.plugin, null, async (chapter) => {
                        await context.mutationRunner.runCreate({
                            action: async () => {
                                await context.plugin.saveChapter(chapter);
                            },
                            successNotice: t('created', t('chapter'), chapter.name),
                            refreshMode: 'immediate',
                            refreshDetail: 'writing-chapter-created',
                        });
                    }).open();
                });
            },
            t('addChapter'),
            (setting) => {
                setting.addButton(button => {
                    button.setButtonText(t('addScene')).onClick(() => {
                        void import('../../../modals/SceneModal').then(({ SceneModal }) => {
                            new SceneModal(context.app, context.plugin, null, async (scene) => {
                                await context.mutationRunner.runCreate({
                                    action: async () => {
                                        await context.plugin.saveScene(scene);
                                    },
                                    successNotice: t('created', t('scene'), scene.name),
                                    refreshMode: 'immediate',
                                    refreshDetail: 'writing-scene-created',
                                });
                            }).open();
                        });
                    });
                });
                setting.addButton(button => {
                    button.setIcon('layout-dashboard').setTooltip(t('openStoryBoardCanvas')).onClick(async () => {
                        await context.plugin.openStoryBoard();
                    });
                });
            },
            (menu) => {
                menu.addItem(item => {
                    item.setTitle(t('addScene'));
                    item.setIcon('plus-circle');
                    item.onClick(() => {
                        void import('../../../modals/SceneModal').then(({ SceneModal }) => {
                            new SceneModal(context.app, context.plugin, null, async (scene) => {
                                await context.mutationRunner.runCreate({
                                    action: async () => {
                                        await context.plugin.saveScene(scene);
                                    },
                                    successNotice: t('created', t('scene'), scene.name),
                                    refreshMode: 'immediate',
                                    refreshDetail: 'writing-scene-created-menu',
                                });
                            }).open();
                        });
                    });
                });
                menu.addItem(item => {
                    item.setTitle(t('openStoryBoard'));
                    item.setIcon('layout-dashboard');
                    item.onClick(() => {
                        void context.plugin.openStoryBoard();
                    });
                });
            }
        );

        container.append(body);
    },
};
