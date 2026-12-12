import { Notice, Setting } from 'obsidian';
import { PlotItemModal } from '../../../modals/PlotItemModal';
import { getOwners } from '../../../utils/ItemOwnership';
import { t, tPlural } from '../../../i18n/strings';
import type { PlotItem } from '../../../types';
import type { DashboardControllerContext, DashboardTabController } from './types';

export const itemsController: DashboardTabController = {
    id: 'items',
    async render(container, context) {
        container.empty();

        const controlsGroup = container.createDiv('storyteller-controls-group');
        new Setting(controlsGroup)
            .setName(t('filterItems'))
            .addText(text => text
                .setPlaceholder(t('searchX', 'items'))
                .onChange(async (value) => {
                    context.setCurrentFilter(value);
                    await renderItemsList(container, context, context.getItemsPlotCriticalOnly());
                }));

        new Setting(controlsGroup)
            .setName(t('plotCritical'))
            .setDesc(t('filterX', 'bookmarked'))
            .addToggle(toggle => {
                toggle.setValue(context.getItemsPlotCriticalOnly())
                    .onChange(async (value) => {
                        context.setItemsPlotCriticalOnly(value);
                        await renderItemsList(container, context, value);
                    });
            });

        new Setting(controlsGroup)
            .addButton(button => {
                const hasActiveStory = !!context.plugin.getActiveStory();
                button
                    .setButtonText(t('createNew'))
                    .setCta()
                    .onClick(() => {
                        if (!context.plugin.getActiveStory()) {
                            new Notice(t('selectOrCreateStoryFirst'));
                            return;
                        }
                        new PlotItemModal(context.app, context.plugin, null, async (item: PlotItem) => {
                            await context.mutationRunner.runCreate({
                                action: async () => {
                                    await context.plugin.savePlotItem(item);
                                },
                                successNotice: t('created', t('item'), item.name),
                                refreshMode: 'immediate',
                                refreshDetail: 'plot-item-created',
                            });
                        }).open();
                    });
                if (!hasActiveStory) {
                    button.setDisabled(true).setTooltip(t('selectOrCreateStoryFirst'));
                }
            });

        await renderItemsList(container, context, context.getItemsPlotCriticalOnly());
    },
};

async function renderItemsList(container: HTMLElement, context: DashboardControllerContext, plotCriticalOnly: boolean): Promise<void> {
    const existingListContainer = container.querySelector('.storyteller-list-container');
    if (existingListContainer) existingListContainer.remove();

    let items = await context.plugin.listPlotItems();
    const locations = await context.plugin.listLocations();

    if (plotCriticalOnly) items = items.filter(item => item.isPlotCritical);

    const filter = context.getCurrentFilter();
    items = items.filter(item =>
        item.name.toLowerCase().includes(filter) ||
        (item.description || '').toLowerCase().includes(filter)
    );

    const listContainer = container.createDiv('storyteller-list-container');
    if (items.length === 0) {
        listContainer.createEl('p', { text: t('noItemsFound') });
        return;
    }

    items.forEach(item => {
        const itemEl = listContainer.createDiv('storyteller-list-item');
        const pfpContainer = itemEl.createDiv('storyteller-list-item-pfp');
        if (item.profileImagePath) {
            const imgEl = pfpContainer.createEl('img');
            imgEl.src = context.getImageSrc(item.profileImagePath);
            imgEl.alt = item.name;
        } else {
            pfpContainer.setText(item.isPlotCritical ? '★' : '●');
        }

        const infoEl = itemEl.createDiv('storyteller-list-item-info');
        const titleEl = infoEl.createEl('strong', { text: item.name });
        if (item.isPlotCritical) {
            titleEl.setText(`★ ${item.name}`);
            titleEl.setCssStyles({ color: 'var(--text-accent)' });
        }
        if (item.description) infoEl.createEl('p', { text: item.description.substring(0, 80) + '...' });

        const extraInfoEl = infoEl.createDiv('storyteller-list-item-extra');
        const ownerNames = getOwners(item);
        if (ownerNames.length > 0) extraInfoEl.createSpan({ text: t('itemOwner', ownerNames.join(', ')) });
        if (item.currentLocation) {
            if (ownerNames.length > 0) extraInfoEl.appendText(' • ');
            extraInfoEl.createSpan({ text: t('itemLocationLabel', context.resolveLocationName(item.currentLocation, locations)) });
        }
        if (item.economicValue) {
            if (ownerNames.length > 0 || item.currentLocation) extraInfoEl.appendText(' • ');
            extraInfoEl.createSpan({ cls: 'storyteller-item-value-badge', text: item.economicValue });
        }
        const tagCount = (item.magicSystems?.length ?? 0) + (item.linkedCultures?.length ?? 0);
        if (tagCount > 0) {
            const parts: string[] = [];
            if (item.magicSystems?.length) parts.push(t('itemMagicCount', item.magicSystems.length));
            if (item.linkedCultures?.length) parts.push(tPlural('cultureCountOne', 'cultureCountOther', item.linkedCultures.length));
            if (ownerNames.length > 0 || item.currentLocation || item.economicValue) extraInfoEl.appendText(' • ');
            extraInfoEl.createSpan({ cls: 'storyteller-item-tags', text: parts.join(' · ') });
        }

        const actionsEl = itemEl.createDiv('storyteller-list-item-actions');
        context.addEditButton(actionsEl, () => {
            new PlotItemModal(context.app, context.plugin, item, async (updatedData: PlotItem) => {
                await context.mutationRunner.runUpdate({
                    action: async () => {
                        await context.plugin.savePlotItem(updatedData);
                    },
                    successNotice: t('updated', t('item'), updatedData.name),
                    refreshMode: 'immediate',
                    refreshDetail: 'plot-item-updated',
                });
            }).open();
        });
        context.addDeleteButton(actionsEl, async () => {
            if (item.filePath) {
                await context.mutationRunner.runDelete({
                    confirmMessage: t('deleteConfirm', item.name),
                    action: async () => {
                        await context.plugin.deletePlotItem(item.filePath!);
                    },
                    refreshMode: 'immediate',
                    refreshDetail: 'plot-item-deleted',
                });
            }
        });
        context.addOpenFileButton(actionsEl, item.filePath);
    });
}
