import { t } from '../i18n/strings';
/**
 * Curated emoji for the icon picker, grouped by theme. Every entry must parse as an
 * emoji with parseIconValue (see test/utils/IconEmojiCatalogue.test.ts).
 */

export interface EmojiGroup {
    id: string;
    name: string;
    emoji: readonly string[];
}

export const EMOJI_GROUPS: readonly EmojiGroup[] = [
    {
        id: 'fantasy',
        get name() { return t('iconEmojiCatalogueFantasyAndCreatures'); },
        emoji: [
            '🐉', '🐲', '🦄', '🧙', '🧝', '🧚', '🧛', '🧜', '🧞', '🧟', '👻', '👽', '👾', '🤖', '🦇',
            '🕷️', '🕸️', '🦂', '🐍', '🦎', '🐺', '🦅', '🦉', '🐗', '🐴', '🦖', '🦕', '🐙', '🦑', '🦀',
            '🧌', '👹', '👺', '🎃', '🔮', '🪄', '🧿', '🪬', '🦌', '🐻', '🦊', '🦁', '🐯', '🐸', '🐢',
            '🦋', '🐝', '🦜', '🐠', '🐋', '🦈', '🪲',
        ],
    },
    {
        id: 'people',
        get name() { return t('iconEmojiCataloguePeople'); },
        emoji: [
            '🧑', '👶', '👧', '👦', '👩', '👨', '🧔', '👵', '👴', '🧓', '👸', '🤴', '🥷', '💂', '🕵️',
            '👮', '🤺', '🧘', '🧎', '🏃', '🤹', '🎅', '🧕', '👳', '👲', '🙋', '🤡', '👤', '👥',
        ],
    },
    {
        id: 'places',
        get name() { return t('iconEmojiCataloguePlacesAndBuildings'); },
        emoji: [
            '🏰', '🏯', '🏛️', '⛪', '🕌', '🛕', '🛖', '🏠', '🏡', '🏚️', '🏘️', '🏗️', '🗼', '🗽', '🌉',
            '⛺', '🏕️', '🗻', '🌋', '⛰️', '🏔️', '🏝️', '🏜️', '🌊', '🏞️', '🚪', '🪦', '⛲', '🕳️', '⛩️',
            '🗿', '⚓', '🛶', '⛵', '🚢', '🌍', '🗺️', '🧭', '🧱', '🪨', '⛏️', '🏟️', '🛤️', '🏪', '🏨',
            '🏥', '🏦', '🏫', '🏬', '🏭', '🏢', '🏣', '🏤', '🌅', '🌄', '🌆', '🌇', '🌃', '🌌',
        ],
    },
    {
        id: 'nature',
        get name() { return t('iconEmojiCatalogueNatureAndWeather'); },
        emoji: [
            '🌲', '🌳', '🌴', '🌵', '🌿', '🍀', '🍄', '🌾', '🌸', '🌹', '🌻', '🌼', '🌺', '🍁', '🍂',
            '🌕', '🌑', '🌙', '🌟', '✨', '☀️', '🌤️', '⛅', '🌧️', '⛈️', '🌩️', '❄️', '☃️', '🔥', '💧',
            '🌪️', '🌈', '☁️', '🌫️', '⚡', '🌱', '🪵', '🍎', '🍇', '🌰', '🍃', '🌷', '🌠', '☄️', '🌬️',
            '🌀', '🧊',
        ],
    },
    {
        id: 'objects',
        get name() { return t('iconEmojiCatalogueObjectsAndWeapons'); },
        emoji: [
            '⚔️', '🗡️', '🛡️', '🏹', '🔱', '🪓', '🔨', '🔧', '🔑', '🗝️', '🔒', '🔓', '📜', '📖', '📚',
            '🕯️', '💰', '🪙', '💎', '🏺', '🧪', '⚗️', '💍', '📿', '🔔', '🎺', '🎻', '🥄', '🍷', '🍺',
            '⌛', '⏳', '🪞', '🎁', '📦', '🧳', '🎒', '🪔', '🔭', '🔬', '🧲', '⚱️', '🏮', '💡', '🔦',
            '🕰️', '🎲', '🎯', '🃏', '♟️', '🧶', '⚒️', '🪤', '🚩', '🏁', '🎭', '✉️', '📯', '🦴', '🪶',
            '🍞', '🧀', '🍖', '🥖', '🍯',
        ],
    },
    {
        id: 'symbols',
        get name() { return t('iconEmojiCatalogueSymbols'); },
        emoji: [
            '❗', '❓', '⚠️', '✅', '❌', '⛔', '🚫', '♻️', '➕', '➖', '➡️', '⬆️', '⬇️', '⬅️', '↩️',
            '🔁', '🔄', '♾️', '💠', '🔷', '🔶', '🔺', '🔻', '🔸', '🔹', '⚫', '⚪', '🟥', '🟧', '🟨',
            '🟩', '🟦', '🟪', '⬛', '⬜', '💯', '🆗', '🆘', '🔴', '🟢', '🔵', '🟡', '🟣', '🟤', '❤️',
            '🧡', '💜', '💙', '💚', '💛', '🖤', '🤍', '💀', '☠️', '⚜️', '🔰', '☯️', '☮️', '✝️', '☪️',
            '✡️', '🔯', '♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓', '🔆', '🔅',
            '🎵', '🎶',
        ],
    },
];

/** Every curated emoji in group order. */
export function allCuratedEmoji(): string[] {
    return EMOJI_GROUPS.flatMap(group => [...group.emoji]);
}
