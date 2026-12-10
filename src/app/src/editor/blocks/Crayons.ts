export const CRAYON_MODES = [
    'Red',
    'Orange',
    'Yellow',
    'Green',
    'Blue',
    'Purple',
    'Rainbow',
    'Off',
    'Clear',
] as const;

export type CrayonMode = (typeof CRAYON_MODES)[number];

export type CrayonSolidColor = 'Red' | 'Orange' | 'Yellow' | 'Green' | 'Blue' | 'Purple';

export const DEFAULT_CRAYON_MODE: CrayonMode = 'Red';

export const CRAYON_BLOCK_ICONS: string[] = CRAYON_MODES.map((mode) => 'Crayon_' + mode);

export const CRAYON_COLORS: Record<CrayonSolidColor, string> = {
    Red: '#FF2A3B',
    Orange: '#FF8A00',
    Yellow: '#FFD600',
    Green: '#28C745',
    Blue: '#246BFF',
    Purple: '#9B4DFF',
};

export const CRAYON_BASE_WIDTH = 6;
export const CRAYON_MIN_WIDTH = 3;
export const CRAYON_MAX_WIDTH = 14;
export const RAINBOW_DEG_PER_PX = 1.8;
export const RAINBOW_DOT_STEP_DEG = 40;

/**
 * Normalizes untrusted project/arg input against the 9-mode crayon allowlist.
 * Always falls back to DEFAULT_CRAYON_MODE ('Red') to block invalid or traversal values.
 */
export function normalizeCrayonMode (value: unknown): CrayonMode {
    if (typeof value !== 'string') {
        return DEFAULT_CRAYON_MODE;
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return DEFAULT_CRAYON_MODE;
    }
    for (let i = 0; i < CRAYON_MODES.length; i++) {
        if (CRAYON_MODES[i] === trimmed) {
            return CRAYON_MODES[i];
        }
    }
    const lower = trimmed.toLowerCase();
    for (let i = 0; i < CRAYON_MODES.length; i++) {
        if (CRAYON_MODES[i].toLowerCase() === lower) {
            return CRAYON_MODES[i];
        }
    }
    return DEFAULT_CRAYON_MODE;
}

export function isDrawableCrayonMode (mode: CrayonMode): boolean {
    return mode !== 'Off' && mode !== 'Clear';
}

export function getCrayonStrokeWidth (scale: number, defaultScale: number): number {
    const ratio = (Number.isFinite(defaultScale) && defaultScale > 0 && Number.isFinite(scale) && scale > 0)
        ? (scale / defaultScale)
        : 1;
    return Math.max(CRAYON_MIN_WIDTH, Math.min(CRAYON_MAX_WIDTH, CRAYON_BASE_WIDTH * ratio));
}

export function getRainbowCssColor (hue: number): string {
    const normalized = Math.round(((hue % 360) + 360) % 360);
    return `hsl(${normalized}, 92%, 52%)`;
}
