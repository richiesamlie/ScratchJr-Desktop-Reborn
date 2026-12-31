import { getNoteSpec, normalizeNote, type NoteId } from '../editor/blocks/Notes';

interface ActiveVoice {
    oscillators: OscillatorNode[];
    gain: GainNode;
    cleanupTimer: ReturnType<typeof setTimeout> | null;
    stopped: boolean;
}

const MAX_ACTIVE_VOICES = 24;
const NOTE_DURATION_SEC = 0.62;
const DEFAULT_FADE_SEC = 0.03;

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let masterOut: AudioNode | null = null;
const activeVoices = new Set<ActiveVoice>();

function getAudioContextConstructor (): (typeof AudioContext) | null {
    if (typeof window === 'undefined') {
        return null;
    }
    const win = window as unknown as {
        AudioContext?: typeof AudioContext;
        webkitAudioContext?: typeof AudioContext;
    };
    return win.AudioContext || win.webkitAudioContext || null;
}

function ensureContext (): AudioContext | null {
    if (audioCtx) {
        return audioCtx;
    }
    const Ctor = getAudioContextConstructor();
    if (!Ctor) {
        return null;
    }
    try {
        const ctx = new Ctor();
        const gain = ctx.createGain();
        gain.gain.value = 0.72;
        if (typeof ctx.createDynamicsCompressor === 'function') {
            const compressor = ctx.createDynamicsCompressor();
            compressor.threshold.value = -12;
            compressor.knee.value = 18;
            compressor.ratio.value = 6;
            compressor.attack.value = 0.003;
            compressor.release.value = 0.15;
            gain.connect(compressor);
            compressor.connect(ctx.destination);
            masterOut = compressor;
        } else {
            gain.connect(ctx.destination);
            masterOut = gain;
        }
        audioCtx = ctx;
        masterGain = gain;
        return ctx;
    } catch (_) {
        return null;
    }
}

function stopVoice (voice: ActiveVoice, fadeSeconds: number) {
    if (voice.stopped) {
        return;
    }
    voice.stopped = true;
    activeVoices.delete(voice);
    if (voice.cleanupTimer !== null) {
        clearTimeout(voice.cleanupTimer);
        voice.cleanupTimer = null;
    }
    const ctx = audioCtx;
    if (!ctx) {
        return;
    }
    const now = ctx.currentTime || 0;
    const fade = Math.max(0.005, fadeSeconds);
    try {
        const g = voice.gain.gain;
        if (typeof g.cancelScheduledValues === 'function') {
            g.cancelScheduledValues(now);
        }
        if (typeof g.setValueAtTime === 'function') {
            g.setValueAtTime(Math.max(0.0001, g.value || 0.0001), now);
        }
        if (typeof g.linearRampToValueAtTime === 'function') {
            g.linearRampToValueAtTime(0.0001, now + fade);
        } else {
            g.value = 0.0001;
        }
    } catch (_) {
        // Ignore AudioParam scheduling issues on mock/suspended contexts
    }
    for (let i = 0; i < voice.oscillators.length; i++) {
        try {
            voice.oscillators[i].stop(now + fade + 0.01);
        } catch (_) {
            // Oscillator may already be stopped
        }
    }
}

function scheduleTone (
    ctx: AudioContext,
    type: OscillatorType,
    freq: number,
    peakGain: number,
    attackSec: number,
    decaySec: number,
    stopAtSec: number,
    destination: AudioNode,
): OscillatorNode {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;

    const env = ctx.createGain();
    const now = ctx.currentTime || 0;
    const g = env.gain;
    if (typeof g.setValueAtTime === 'function') {
        g.setValueAtTime(0.0001, now);
    } else {
        g.value = 0.0001;
    }
    if (typeof g.linearRampToValueAtTime === 'function') {
        g.linearRampToValueAtTime(peakGain, now + attackSec);
    } else {
        g.value = peakGain;
    }
    if (typeof g.exponentialRampToValueAtTime === 'function') {
        g.exponentialRampToValueAtTime(0.0005, now + attackSec + decaySec);
    }

    osc.connect(env);
    env.connect(destination);
    osc.start(now);
    osc.stop(stopAtSec);
    return osc;
}

export default class XylophoneSynth {
    static unlock (): AudioContext | null {
        const ctx = ensureContext();
        if (!ctx) {
            return null;
        }
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
            try {
                const res = ctx.resume();
                if (res && typeof res.catch === 'function') {
                    res.catch(() => {});
                }
            } catch (_) {
                // Ignore resume failures outside user gestures
            }
        }
        return ctx;
    }

    static playNote (note: unknown): NoteId {
        const id = normalizeNote(note);
        const spec = getNoteSpec(id);
        const ctx = XylophoneSynth.unlock();
        if (!ctx || !masterGain) {
            return id;
        }

        // Enforce soft polyphony ceiling by fading the oldest active voice.
        if (activeVoices.size >= MAX_ACTIVE_VOICES) {
            const oldest = activeVoices.values().next().value;
            if (oldest) {
                stopVoice(oldest, 0.02);
            }
        }

        try {
            const now = ctx.currentTime || 0;
            const voiceGain = ctx.createGain();
            voiceGain.gain.value = 1;
            voiceGain.connect(masterGain);

            const stopAt = now + NOTE_DURATION_SEC;
            const fundamental = scheduleTone(ctx, 'sine', spec.frequency, 0.55, 0.004, 0.58, stopAt, voiceGain);
            const overtone = scheduleTone(ctx, 'triangle', spec.frequency * 3.0, 0.16, 0.002, 0.18, stopAt, voiceGain);
            const mallet = scheduleTone(ctx, 'sine', spec.frequency * 4.0, 0.10, 0.0015, 0.035, stopAt, voiceGain);

            const voice: ActiveVoice = {
                oscillators: [fundamental, overtone, mallet],
                gain: voiceGain,
                cleanupTimer: null,
                stopped: false,
            };
            activeVoices.add(voice);

            const finish = () => {
                if (voice.stopped) {
                    return;
                }
                voice.stopped = true;
                activeVoices.delete(voice);
                if (voice.cleanupTimer !== null) {
                    clearTimeout(voice.cleanupTimer);
                    voice.cleanupTimer = null;
                }
                try {
                    voiceGain.disconnect();
                } catch (_) {
                    // Ignore disconnect errors on torn-down contexts
                }
            };

            if ('onended' in fundamental) {
                fundamental.onended = finish;
            }
            voice.cleanupTimer = setTimeout(finish, Math.ceil((NOTE_DURATION_SEC + 0.08) * 1000));
        } catch (_) {
            // Safe no-op if the Web Audio implementation rejects voice creation
        }

        return id;
    }

    static stopAll (fadeSeconds = DEFAULT_FADE_SEC): void {
        const snapshot = Array.from(activeVoices);
        for (let i = 0; i < snapshot.length; i++) {
            stopVoice(snapshot[i], fadeSeconds);
        }
        activeVoices.clear();
    }

    static getActiveVoiceCount (): number {
        return activeVoices.size;
    }

    static resetForTests (): void {
        for (const voice of activeVoices) {
            if (voice.cleanupTimer !== null) {
                clearTimeout(voice.cleanupTimer);
            }
        }
        activeVoices.clear();
        audioCtx = null;
        masterGain = null;
        masterOut = null;
        void masterOut;
    }
}
