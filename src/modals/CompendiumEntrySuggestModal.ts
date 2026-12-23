import { App, FuzzySuggestModal, Notice, prepareFuzzySearch, FuzzyMatch } from 'obsidian';
import { CompendiumEntry } from '../types';
import StorytellerSuitePlugin from '../main';
import { scheduleSuggestRefresh } from './utils/SuggestModalRefresh';
import { t } from '../i18n/strings';

export class CompendiumEntrySuggestModal extends FuzzySuggestModal<CompendiumEntry> {
    plugin: StorytellerSuitePlugin;
    onChoose: (entry: CompendiumEntry) => void;
    entries: CompendiumEntry[] = [];

    constructor(app: App, plugin: StorytellerSuitePlugin, onChoose: (entry: CompendiumEntry) => void) {
        super(app);
        this.plugin = plugin;
        this.onChoose = onChoose;
        this.setPlaceholder(t('compendiumEntrySuggestModalSelectCompendiumEntry'));
    }

    getSuggestions(query: string): FuzzyMatch<CompendiumEntry>[] {
        const items = this.getItems();
        if (!query) {
            return items.map(e => ({ item: e, match: { score: 0, matches: [] } }));
        }
        const fuzzy = prepareFuzzySearch(query);
        return items
            .map(e => {
                const match = fuzzy(this.getItemText(e));
                return match ? ({ item: e, match }) : null;
            })
            .filter((fm): fm is FuzzyMatch<CompendiumEntry> => !!fm);
    }

    async onOpen() {
        void super.onOpen();
        try {
            this.entries = await this.plugin.listCompendiumEntries();
        } catch {
            
            new Notice(t('compendiumEntrySuggestModalErrorLoadingCompendiumEntries'));
            this.entries = [];
        }
        scheduleSuggestRefresh(this);
    }

    getItems(): CompendiumEntry[] {
        return this.entries;
    }

    getItemText(item: CompendiumEntry): string {
        return item.name || t('compendiumEntrySuggestModalUnnamedEntry');
    }

    onChooseItem(item: CompendiumEntry, evt: MouseEvent | KeyboardEvent): void {
        this.onChoose(item);
    }
}
