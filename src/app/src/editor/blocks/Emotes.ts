export const EMOTE_NAMES = [
    'Happy',
    'Love',
    'Laugh',
    'Surprised',
    'Sad',
    'Sleepy',
    'Idea',
    'Question',
    'Celebrate',
] as const;

export type EmoteName = (typeof EMOTE_NAMES)[number];

export const DEFAULT_EMOTE: EmoteName = 'Happy';

export const EMOTE_BLOCK_ICONS: string[] = EMOTE_NAMES.map((name) => 'Emote_' + name);

export const EMOTE_ANIMATIONS: Record<EmoteName, { spriteClass: string; iconClass: string }> = {
    Happy: { spriteClass: 'emote-sprite-happy', iconClass: 'emote-icon-happy' },
    Love: { spriteClass: 'emote-sprite-love', iconClass: 'emote-icon-love' },
    Laugh: { spriteClass: 'emote-sprite-laugh', iconClass: 'emote-icon-laugh' },
    Surprised: { spriteClass: 'emote-sprite-surprised', iconClass: 'emote-icon-surprised' },
    Sad: { spriteClass: 'emote-sprite-sad', iconClass: 'emote-icon-sad' },
    Sleepy: { spriteClass: 'emote-sprite-sleepy', iconClass: 'emote-icon-sleepy' },
    Idea: { spriteClass: 'emote-sprite-idea', iconClass: 'emote-icon-idea' },
    Question: { spriteClass: 'emote-sprite-question', iconClass: 'emote-icon-question' },
    Celebrate: { spriteClass: 'emote-sprite-celebrate', iconClass: 'emote-icon-celebrate' },
};

/**
 * Normalizes untrusted project/arg input against the 9-emote allowlist.
 * Always falls back to DEFAULT_EMOTE ('Happy') to block invalid or traversal values.
 */
export function normalizeEmote (value: unknown): EmoteName {
    if (typeof value !== 'string') {
        return DEFAULT_EMOTE;
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return DEFAULT_EMOTE;
    }
    for (let i = 0; i < EMOTE_NAMES.length; i++) {
        if (EMOTE_NAMES[i] === trimmed) {
            return EMOTE_NAMES[i];
        }
    }
    const lower = trimmed.toLowerCase();
    for (let i = 0; i < EMOTE_NAMES.length; i++) {
        if (EMOTE_NAMES[i].toLowerCase() === lower) {
            return EMOTE_NAMES[i];
        }
    }
    return DEFAULT_EMOTE;
}

/**
 * Returns the relative asset path for a borderless stage emote SVG.
 */
export function getEmoteStageIconPath (value: unknown): string {
    return 'assets/emotes/' + normalizeEmote(value) + '.svg';
}
