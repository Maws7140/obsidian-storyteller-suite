import { describe, expect, it, vi } from 'vitest';
import { TFile } from 'obsidian';
import StorytellerSuitePlugin from '../../src/main';
import type { Group } from '../../src/types';

vi.mock('obsidian', async () => {
    const base = await import('../__mocks__/obsidian');
    class Stub { constructor(..._args: unknown[]) {} }
    return new Proxy(base, {
        get: (target, key) => Reflect.has(target, key) ? Reflect.get(target, key) : key === 'then' ? undefined : Stub,
        has: () => true,
    });
});

type StorytellerSuiteSettings = StorytellerSuitePlugin['settings'];

const groupFolder = (story: string) => `StorytellerSuite/Stories/${story}/Groups`;
const pathFor = (story: string, group: string) => `${groupFolder(story)}/${group}.md`;
const group = (id: string, storyId: string, name: string): Group => ({ id, storyId, name, members: [] });
const note = (id: string, storyId: string | undefined, name: string, body: string) => [
    '---', 'storyteller-type: group', `storyteller-id: ${id}`, ...(storyId ? [`storyteller-story-id: ${storyId}`] : []),
    `name: ${name}`, '---', '', '## Description', '', body, '',
].join('\n');

function load(notes: Map<string, string>, data?: StorytellerSuiteSettings) {
    const plugin = Object.create(StorytellerSuitePlugin.prototype) as StorytellerSuitePlugin;
    const settings = data ? JSON.parse(JSON.stringify(data)) as StorytellerSuiteSettings : {
        activeStoryId: 'b', enableCustomEntityFolders: false,
        stories: [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }], groups: [],
    } as StorytellerSuiteSettings;
    const saveSettings = vi.fn(async () => {});
    Object.assign(plugin, {
        settings, saveSettings, groupNotesRevision: 0, groupNotePaths: new Map(), emitGroupsChanged: vi.fn(), ensureFolder: async () => {},
        invalidateFrontmatterReferenceIndexes: () => {}, getCustomFieldDefinitions: () => [],
        app: {
            vault: {
                on: vi.fn(),
                adapter: { exists: async () => false },
                getMarkdownFiles: () => [...notes.keys()].sort().map(path => new TFile(path)),
                getAbstractFileByPath: (path: string) => notes.has(path) ? new TFile(path) : null,
                cachedRead: async (file: TFile) => notes.get(file.path) ?? '',
                read: async (file: TFile) => notes.get(file.path) ?? '',
                process: async (file: TFile, update: (current: string) => string) => {
                    const next = update(notes.get(file.path) ?? '');
                    notes.set(file.path, next);
                    return next;
                },
                create: async (path: string, content: string) => { notes.set(path, content); return new TFile(path); },
            },
            metadataCache: { getFileCache: () => null },
            fileManager: { trashFile: async (file: TFile) => { notes.delete(file.path); } },
        },
    });
    return { plugin, saveSettings };
}

const namesFor = (plugin: StorytellerSuitePlugin, storyId: string) => {
    plugin.settings.activeStoryId = storyId;
    return plugin.getGroups().map(g => `${g.id}:${g.description ?? ''}`).sort();
};

describe('group notes and story ownership', () => {
    it('loads both stories by identity, never rewrites existing copies, and never restores missing notes', async () => {
        const notes = new Map([
            [pathFor('Alpha', 'Council'), note('a1', 'a', 'Council', 'Alpha original')],
            [pathFor('Beta', 'Council'), note('b1', 'b', 'Council', 'Beta original')],
            [pathFor('Alpha', 'Trade'), note('a2', 'a', 'Trade', 'Trade original')],
            [pathFor('Beta', 'Trade'), note('a2', 'a', 'Trade', 'Trade duplicate to preserve')],
            [pathFor('Alpha', 'Accord'), note('a3', 'a', 'Accord', 'Accord original')],
            [pathFor('Beta', 'Accord'), note('a3', 'old-a', 'Accord', 'Stale duplicate to preserve')],
        ]);
        const before = new Map(notes);
        let { plugin } = load(notes);
        const missing = group('deleted', 'a', 'Deleted');
        plugin.settings.groups = [{...group('a1', 'a', 'Council'), description: 'stale cache'}, missing];

        await plugin.syncGroupsFromVault();
        expect(namesFor(plugin, 'a')).toEqual(['a1:Alpha original', 'a2:Trade original', 'a3:Accord original']);
        expect(namesFor(plugin, 'b')).toEqual(['b1:Beta original']);
        expect(plugin.settings.groupRecovery).toContainEqual(missing);
        expect(notes).toEqual(before);

        notes.delete(pathFor('Alpha', 'Trade'));
        notes.delete(pathFor('Alpha', 'Accord'));
        const afterDeletion = new Map(notes);
        await plugin.syncGroupsFromVault();
        expect(plugin.settings.groupRecovery?.map(g => g.id)).toContain('a3');
        for (let i = 0; i < 3; i++) {
            const restart = load(notes, plugin.settings);
            plugin = restart.plugin;
            await plugin.syncGroupsFromVault();
            expect(restart.saveSettings).not.toHaveBeenCalled();
            expect(namesFor(plugin, 'a')).toEqual(['a1:Alpha original']);
            expect(namesFor(plugin, 'b')).toEqual(['b1:Beta original']);
            expect(notes).toEqual(afterDeletion);
        }
    });

    it('does not archive based on an incomplete vault index', async () => {
        const { plugin, saveSettings } = load(new Map());
        const cached = group('a1', 'a', 'Council');
        plugin.settings.groups = [cached];
        vi.spyOn(plugin.app.vault.adapter, 'exists').mockImplementation(async path => path === groupFolder('Alpha'));
        await plugin.syncGroupsFromVault();
        expect(plugin.settings.groups).toEqual([cached]);
        expect(plugin.settings.groupRecovery).toBeUndefined();
        expect(saveSettings).not.toHaveBeenCalled();
    });

    it('discards an older scan that finishes after a newer scan', async () => {
        const path = pathFor('Alpha', 'Council');
        const old = note('a1', 'a', 'Council', 'Old');
        const notes = new Map([[path, old]]);
        const { plugin } = load(notes);
        let finishRead!: (value: string) => void;
        let startedRead!: () => void;
        const started = new Promise<void>(resolve => { startedRead = resolve; });
        vi.spyOn(plugin.app.vault, 'cachedRead').mockImplementationOnce(() => {
            startedRead();
            return new Promise<string>(resolve => { finishRead = resolve; });
        });
        const older = plugin.syncGroupsFromVault();
        await started;
        notes.set(path, note('a1', 'a', 'Council', 'New'));
        await plugin.syncGroupsFromVault();
        finishRead(old);
        await older;
        expect(namesFor(plugin, 'a')).toEqual(['a1:New']);
    });

    it('infers stale or missing owners only from a unique note in an unshared story folder', async () => {
        const notes = new Map([
            [pathFor('Alpha', 'Recovered'), note('recover', 'old-story-id', 'Recovered', 'Found in Alpha')],
            [pathFor('Beta', 'Unassigned'), note('unassigned', undefined, 'Unassigned', 'Found in Beta')],
            [pathFor('Alpha', 'Ambiguous'), note('duplicate', 'old-story-id', 'Ambiguous', 'First')],
            [pathFor('Beta', 'Ambiguous'), note('duplicate', 'old-story-id', 'Ambiguous', 'Second')],
            ['Shared groups/Shared.md', note('shared', 'old-story-id', 'Shared', 'No unique folder owner')],
        ]);
        const before = new Map(notes);
        const { plugin } = load(notes);
        await plugin.syncGroupsFromVault();
        expect(namesFor(plugin, 'a')).toEqual(['recover:Found in Alpha']);
        expect(namesFor(plugin, 'b')).toEqual(['unassigned:Found in Beta']);
        expect(notes).toEqual(before);
        expect(plugin.getGroupFilePath(plugin.settings.groups.find(g => g.id === 'recover')!)).toBe(pathFor('Alpha', 'Recovered'));

        plugin.settings.enableCustomEntityFolders = true;
        plugin.settings.groupFolderPath = 'Shared groups';
        await plugin.syncGroupsFromVault();
        expect(plugin.settings.groups).toEqual([]);
        expect(notes).toEqual(before);
    });

    it('writes in the owning folder, updates by actual path, and refuses a colliding filename', async () => {
        const before = note('other', 'b', 'Council', 'Beta note');
        const unrelated = '# A normal note\n';
        const notes = new Map([[pathFor('Beta', 'Council'), before], [pathFor('Alpha', 'Occupied'), unrelated]]);
        const { plugin } = load(notes);
        await plugin.syncGroupsFromVault();
        await plugin.saveGroupFull({...group('a1', 'a', 'Council'), description: 'Alpha note'});
        expect(notes.get(pathFor('Alpha', 'Council'))).toContain('Alpha note');
        expect(notes.get(pathFor('Beta', 'Council'))).toBe(before);
        await expect(plugin.saveGroupFull(group('different-id', 'a', 'Council'))).rejects.toThrow();
        await expect(plugin.saveGroupFull(group('occupied', 'a', 'Occupied'))).rejects.toThrow();
        await expect(plugin.saveGroupFull(group('stale', 'unknown', 'Ghost'))).rejects.toThrow();
        expect(notes.get(pathFor('Alpha', 'Occupied'))).toBe(unrelated);
        expect(notes.has(pathFor('Beta', 'Ghost'))).toBe(false);

        plugin.settings.activeStoryId = 'a';
        await plugin.updateGroup('a1', { name: 'New Council' });
        expect(notes.has(pathFor('Alpha', 'New Council'))).toBe(false);
        expect(notes.get(pathFor('Alpha', 'Council'))).toContain('name: New Council');
        expect(plugin.getGroupFilePath(plugin.getGroups()[0])).toBe(pathFor('Alpha', 'Council'));
        await plugin.deleteGroupFile(plugin.getGroups()[0]);
        await plugin.syncGroupsFromVault();
        expect(plugin.getGroups()).toEqual([]);
        expect(notes.get(pathFor('Beta', 'Council'))).toBe(before);
        expect(notes.get(pathFor('Alpha', 'Occupied'))).toBe(unrelated);
    });
});
