export const NOTE_IDS = [
    'C4',
    'D4',
    'E4',
    'F4',
    'G4',
    'A4',
    'B4',
    'C5',
] as const;

export type NoteId = (typeof NOTE_IDS)[number];

export const DEFAULT_NOTE: NoteId = 'C4';

export const NOTE_BLOCK_ICONS: string[] = NOTE_IDS.map((id) => 'Note_' + id);

export interface NoteSpec {
    id: NoteId;
    frequency: number;
    color: string;
    darkColor: string;
    barHeightRatio: number;
    isHighOctave: boolean;
}

export const NOTE_SPECS: Record<NoteId, NoteSpec> = {
    C4: {
        id: 'C4',
        frequency: 261.63,
        color: '#FF2A3B',
        darkColor: '#9E1320',
        barHeightRatio: 1.0,
        isHighOctave: false,
    },
    D4: {
        id: 'D4',
        frequency: 293.66,
        color: '#FF8A00',
        darkColor: '#A65300',
        barHeightRatio: 0.93,
        isHighOctave: false,
    },
    E4: {
        id: 'E4',
        frequency: 329.63,
        color: '#FFD600',
        darkColor: '#9E8200',
        barHeightRatio: 0.86,
        isHighOctave: false,
    },
    F4: {
        id: 'F4',
        frequency: 349.23,
        color: '#28C745',
        darkColor: '#167527',
        barHeightRatio: 0.79,
        isHighOctave: false,
    },
    G4: {
        id: 'G4',
        frequency: 392.0,
        color: '#00B8D9',
        darkColor: '#006E82',
        barHeightRatio: 0.72,
        isHighOctave: false,
    },
    A4: {
        id: 'A4',
        frequency: 440.0,
        color: '#246BFF',
        darkColor: '#123F9E',
        barHeightRatio: 0.65,
        isHighOctave: false,
    },
    B4: {
        id: 'B4',
        frequency: 493.88,
        color: '#9B4DFF',
        darkColor: '#5B22A3',
        barHeightRatio: 0.58,
        isHighOctave: false,
    },
    C5: {
        id: 'C5',
        frequency: 523.25,
        color: '#FF4FA3',
        darkColor: '#A31F5E',
        barHeightRatio: 0.51,
        isHighOctave: true,
    },
};

/**
 * Normalizes untrusted project/arg input against the 8-note allowlist.
 * Always falls back to DEFAULT_NOTE ('C4') to block invalid or traversal values.
 */
export function normalizeNote (value: unknown): NoteId {
    if (typeof value !== 'string') {
        return DEFAULT_NOTE;
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return DEFAULT_NOTE;
    }
    for (let i = 0; i < NOTE_IDS.length; i++) {
        if (NOTE_IDS[i] === trimmed) {
            return NOTE_IDS[i];
        }
    }
    const upper = trimmed.toUpperCase();
    for (let i = 0; i < NOTE_IDS.length; i++) {
        if (NOTE_IDS[i] === upper) {
            return NOTE_IDS[i];
        }
    }
    return DEFAULT_NOTE;
}

export function getNoteSpec (value: unknown): NoteSpec {
    return NOTE_SPECS[normalizeNote(value)];
}

/**
 * Computes the exact 32ms Runtime tick count for one musical beat scaled by setspeed:
 * Slow (speed=1) -> 24 ticks (~768ms), Medium (speed=2) -> 12 ticks (~384ms),
 * Fast (speed=4) -> 6 ticks (~192ms).
 */
export function getNoteBeatTicks (speed: unknown): number {
    const s = (typeof speed === 'number' && Number.isFinite(speed) && speed > 0) ? speed : 2;
    return Math.max(4, Math.round(24 / s));
}
