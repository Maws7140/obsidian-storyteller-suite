import { TFile } from 'obsidian';
import type StorytellerSuitePlugin from '../main';
import type { StoryMap } from '../types';
import { removeFrontmatterEntryById } from '../utils/FrontmatterFields';

const linkedFields: Record<string, string> = {
    location: 'linkedLocations', character: 'linkedCharacters', event: 'linkedEvents',
    item: 'linkedItems', scene: 'linkedScenes', group: 'linkedGroups', culture: 'linkedCultures',
    economy: 'linkedEconomies', magicsystem: 'linkedMagicSystems', reference: 'linkedReferences',
};
const membershipFields = ['removedMapEntities', 'placementGrid', 'markers', ...Object.values(linkedFields)];

export const mapEntityKey = (type: string, id: string): string => `${type.toLowerCase().replace(/[-_ ]/g, '')}:${id}`;

/** Remove map representation, not the underlying entity or story relationships. */
export function removeMapMembership(map: StoryMap, type: string, id: string, name?: string): StoryMap {
    const next = structuredClone(map);
    next.removedMapEntities = [...new Set([...(next.removedMapEntities ?? []), mapEntityKey(type, id)])];
    if (type === 'location' && next.placementGrid) {
        next.placementGrid.areas = next.placementGrid.areas.filter(area => area.locationId !== id);
        next.placementGrid.agreements = next.placementGrid.agreements.filter(agreement => agreement.a !== id && agreement.b !== id);
    }
    next.markers = (next.markers ?? [])
        .filter(marker => !(type === 'location' && (marker.linkedLocationId === id || (!marker.linkedLocationId && marker.locationName === name))) &&
            !(type === 'event' && marker.eventName === name))
        .map(marker => ({ ...marker, linkedEntityRefs: marker.linkedEntityRefs?.filter(ref => !(ref.entityId === id && ref.entityType === type)) }));
    const record = next as unknown as Record<string, unknown>;
    const field = linkedFields[type];
    const links = record[field];
    if (field && Array.isArray(links)) record[field] = links.filter((value: unknown) => value !== id && value !== name);
    return next;
}

export async function detachFromMaps(plugin: StorytellerSuitePlugin, type: string, id: string, name?: string, mapId?: string): Promise<void> {
    for (const map of await plugin.listMaps()) {
        if (mapId && (map.id || map.name) !== mapId) continue;
        const file = map.filePath ? plugin.app.vault.getAbstractFileByPath(map.filePath) : null;
        if (!(file instanceof TFile)) continue;
        await plugin.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
            const next = removeMapMembership({ ...map, ...fm }, type, id, name);
            const record = next as unknown as Record<string, unknown>;
            for (const key of membershipFields) {
                if (record[key] !== undefined) fm[key] = record[key];
            }
        });
    }
    if (type !== 'location') return;
    const location = (await plugin.listLocations()).find(entry => (entry.id || entry.name) === id);
    const file = location?.filePath ? plugin.app.vault.getAbstractFileByPath(location.filePath) : null;
    if (!(file instanceof TFile)) return;
    await plugin.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
        if (mapId) removeFrontmatterEntryById(fm, 'mapBindings', mapId, 'mapId');
        else if (Array.isArray(fm.mapBindings)) fm.mapBindings = [];
        if (!mapId || fm.mapId === mapId) {
            delete fm.mapId;
            delete fm.mapCoordinates;
            delete fm.markerId;
        }
        if (Array.isArray(fm.relatedMapIds)) fm.relatedMapIds = fm.relatedMapIds.filter((related: unknown) => mapId && related !== mapId);
    });
}

export async function restoreMapMembership(plugin: StorytellerSuitePlugin, mapId: string, type: string, id: string): Promise<void> {
    const map = (await plugin.listMaps()).find(entry => (entry.id || entry.name) === mapId);
    const file = map?.filePath ? plugin.app.vault.getAbstractFileByPath(map.filePath) : null;
    if (file instanceof TFile) await plugin.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
        const target = mapEntityKey(type, id);
        if (Array.isArray(fm.removedMapEntities)) fm.removedMapEntities = fm.removedMapEntities.filter((key: unknown) => key !== target);
    });
}
