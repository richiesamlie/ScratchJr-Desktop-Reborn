// @vitest-environment jsdom
import './renderer-harness.js';
import './engine-port-adapter.js';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
    NOTE_IDS,
    DEFAULT_NOTE,
    NOTE_BLOCK_ICONS,
    NOTE_SPECS,
    normalizeNote,
    getNoteSpec,
    getNoteBeatTicks,
} from '../../src/app/src/editor/blocks/Notes';
import XylophoneSynth from '../../src/app/src/utils/XylophoneSynth';
import BlockSpecs from '../../src/app/src/editor/blocks/BlockSpecs';
import Block from '../../src/app/src/editor/blocks/Block';
import Menu from '../../src/app/src/editor/blocks/Menu';
import Palette from '../../src/app/src/editor/ui/Palette';
import Record from '../../src/app/src/editor/ui/Record';
import MediaLib from '../../src/app/src/platform/MediaLib';
import Prims from '../../src/app/src/editor/engine/Prims';
import Runtime from '../../src/app/src/editor/engine/Runtime';
import Sprite from '../../src/app/src/editor/engine/Sprite';
import Stage from '../../src/app/src/editor/engine/Stage';
import ScratchJr from '../../src/app/src/editor/ScratchJr';
import Project from '../../src/app/src/editor/ui/Project';
import IO from '../../src/app/src/platform/IO';
import { inappBlocksGuide } from '../../src/app/src/entry/inapp';
import { setModelRef } from '../../src/app/src/editor/modelRegistry';
import { libInit } from '../../src/app/src/utils/lib';
import Localization from '../../src/app/src/utils/Localization';
import enJson from '../../src/app/localizations/en.json';
import { sanitizeSvgElement } from '../../src/app/src/utils/svgSanitizer';
import { resetGoldenDom, stubMedia, makePage } from './helpers/editor-fixtures.js';

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const LOCALES = ['ca', 'de', 'en', 'es', 'fr', 'it', 'ja', 'nl', 'pt', 'sv', 'th', 'zh-cn'];

function createCharacter (page, id, x = 200, y = 180) {
    const spr = new Sprite({
        type: 'sprite',
        page,
        md5: 'm1',
        id,
        name: id,
        sounds: [],
        xcoor: x,
        ycoor: y,
        homex: x,
        homey: y,
        scale: 0.5,
        defaultScale: 0.5,
        homescale: 0.5,
        shown: true,
        homeshown: true,
        flip: false,
        homeflip: false,
    });
    spr.img = document.createElement('img');
    spr.div.appendChild(spr.img);
    return spr;
}

function createMockAudioContextClass () {
    const createdContexts = [];
    const createdOscillators = [];
    const createdGains = [];
    const createdCompressors = [];

    function makeParam (initial = 0) {
        return {
            value: initial,
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
            cancelScheduledValues: vi.fn(),
        };
    }

    class MockAudioContext {
        constructor () {
            this.state = 'suspended';
            this.currentTime = 1.0;
            this.destination = { kind: 'destination' };
            this.resume = vi.fn(() => {
                this.state = 'running';
                return Promise.resolve();
            });
            createdContexts.push(this);
        }

        createGain () {
            const node = {
                gain: makeParam(1),
                connect: vi.fn(),
                disconnect: vi.fn(),
            };
            createdGains.push(node);
            return node;
        }

        createDynamicsCompressor () {
            const node = {
                threshold: makeParam(0),
                knee: makeParam(0),
                ratio: makeParam(1),
                attack: makeParam(0),
                release: makeParam(0),
                connect: vi.fn(),
                disconnect: vi.fn(),
            };
            createdCompressors.push(node);
            return node;
        }

        createOscillator () {
            const osc = {
                type: 'sine',
                frequency: makeParam(440),
                connect: vi.fn(),
                disconnect: vi.fn(),
                start: vi.fn(),
                stop: vi.fn(),
                onended: null,
            };
            createdOscillators.push(osc);
            return osc;
        }
    }

    return {
        MockAudioContext,
        createdContexts,
        createdOscillators,
        createdGains,
        createdCompressors,
    };
}

describe('Pre-Reader Rainbow Xylophone / Play Note Block (playnote)', () => {
    let originalAudioContext;

    beforeEach(() => {
        originalAudioContext = window.AudioContext;
        XylophoneSynth.resetForTests();
        resetGoldenDom();

        const frameEl = document.createElement('div');
        frameEl.id = 'frame';
        document.body.appendChild(frameEl);

        const stageEl = document.createElement('div');
        stageEl.id = 'stage';
        document.body.appendChild(stageEl);
        setModelRef(stageEl, 'stage', { currentZoom: 1 });

        libInit();
        stubMedia();
        vi.spyOn(MediaLib, 'sounds', 'get').mockReturnValue(['pop.mp3']);
        globalThis.__enginePortCalls = [];
        vi.spyOn(IO, 'requestFromServer').mockImplementation(() => {});
        Localization.setMessages(enJson, 'en');
        BlockSpecs.initBlocks();
        Prims.init();
        ScratchJr.userStart = true;
    });

    afterEach(() => {
        XylophoneSynth.resetForTests();
        if (originalAudioContext === undefined) {
            delete window.AudioContext;
        } else {
            window.AudioContext = originalAudioContext;
        }
        vi.restoreAllMocks();
        Menu.closeMyOpenMenu();
        Palette.closeHelpBalloon();
    });

    describe('Notes metadata, colors, beat scaling & security allowlist', () => {
        it('defines 8 rainbow notes with distinct colors, graduated bars, and C5 high-octave marker', () => {
            expect(NOTE_IDS).toEqual(['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5']);
            expect(DEFAULT_NOTE).toBe('C4');
            expect(NOTE_BLOCK_ICONS).toEqual(NOTE_IDS.map((id) => 'Note_' + id));

            const colors = new Set();
            for (let i = 0; i < NOTE_IDS.length; i++) {
                const spec = NOTE_SPECS[NOTE_IDS[i]];
                expect(spec.id).toBe(NOTE_IDS[i]);
                expect(spec.frequency).toBeGreaterThan(200);
                colors.add(spec.color);
                if (i > 0) {
                    const prev = NOTE_SPECS[NOTE_IDS[i - 1]];
                    expect(spec.frequency).toBeGreaterThan(prev.frequency);
                    expect(spec.barHeightRatio).toBeLessThan(prev.barHeightRatio);
                }
                expect(spec.isHighOctave).toBe(spec.id === 'C5');
            }
            expect(colors.size).toBe(8);
        });

        it('strictly normalizes untrusted input back to C4 and scales beat ticks by setspeed', () => {
            for (const id of NOTE_IDS) {
                expect(normalizeNote(id)).toBe(id);
                expect(normalizeNote(`  ${id.toLowerCase()}  `)).toBe(id);
                expect(getNoteSpec(id).id).toBe(id);
            }
            expect(normalizeNote('')).toBe('C4');
            expect(normalizeNote(null)).toBe('C4');
            expect(normalizeNote(undefined)).toBe('C4');
            expect(normalizeNote(42)).toBe('C4');
            expect(normalizeNote('../evil')).toBe('C4');
            expect(normalizeNote('javascript:alert(1)')).toBe('C4');
            expect(normalizeNote('H9')).toBe('C4');

            // Exact 32ms Runtime tick counts per musical beat scaled by setspeed
            expect(getNoteBeatTicks(1)).toBe(24); // Slow: ~768ms
            expect(getNoteBeatTicks(2)).toBe(12); // Medium: ~384ms
            expect(getNoteBeatTicks(4)).toBe(6);  // Fast: ~192ms
            expect(getNoteBeatTicks(NaN)).toBe(12);
            expect(getNoteBeatTicks(0)).toBe(12);
            expect(getNoteBeatTicks(-2)).toBe(12);
        });
    });

    describe('SVG assets integrity & sanitization', () => {
        it('ships valid, sanitizer-clean 76x66 SVGs for all 8 notes', () => {
            for (const id of NOTE_IDS) {
                const svgPath = path.join(ROOT_DIR, 'src', 'app', 'assets', 'blockicons', `Note_${id}.svg`);
                expect(fs.existsSync(svgPath), `Missing ${svgPath}`).toBe(true);
                const raw = fs.readFileSync(svgPath, 'utf8');
                const doc = new DOMParser().parseFromString(raw, 'text/xml');
                const root = doc.documentElement;
                expect(root.tagName.toLowerCase()).toBe('svg');
                expect(root.getAttribute('viewBox')).toBe('0 0 76 66');
                expect(root.getElementsByTagName('script').length).toBe(0);
                expect(root.getElementsByTagName('style').length).toBe(0);
                expect(root.getElementsByTagName('foreignObject').length).toBe(0);
                sanitizeSvgElement(root);
                expect(root.childElementCount).toBeGreaterThan(0);
            }
        });
    });

    describe('XylophoneSynth Web Audio polyphony, limiter, stopAll & fallback', () => {
        it('synthesizes accurate frequencies through a master compressor, supports polyphony, and fades out on stopAll', () => {
            const mock = createMockAudioContextClass();
            window.AudioContext = mock.MockAudioContext;

            expect(XylophoneSynth.playNote('C4')).toBe('C4');
            expect(mock.createdContexts).toHaveLength(1);
            expect(mock.createdContexts[0].resume).toHaveBeenCalledTimes(1);
            expect(mock.createdCompressors).toHaveLength(1);
            expect(mock.createdOscillators[0].frequency.value).toBeCloseTo(261.63, 2);
            expect(XylophoneSynth.getActiveVoiceCount()).toBe(1);

            expect(XylophoneSynth.playNote('C5')).toBe('C5');
            expect(mock.createdOscillators[3].frequency.value).toBeCloseTo(523.25, 2);
            expect(XylophoneSynth.getActiveVoiceCount()).toBe(2);

            XylophoneSynth.stopAll(0.03);
            expect(XylophoneSynth.getActiveVoiceCount()).toBe(0);
            // Every oscillator should have stop() scheduled for fade-out
            expect(mock.createdOscillators.length).toBe(6);
            for (const osc of mock.createdOscillators) {
                expect(osc.stop).toHaveBeenCalled();
            }
        });

        it('degrades gracefully when AudioContext is unavailable', () => {
            delete window.AudioContext;
            expect(() => XylophoneSynth.playNote('E4')).not.toThrow();
            expect(XylophoneSynth.playNote('../bad')).toBe('C4');
            expect(XylophoneSynth.getActiveVoiceCount()).toBe(0);
            expect(() => XylophoneSynth.stopAll()).not.toThrow();
        });
    });

    describe('BlockSpecs, Green Sound Palette layout, mic decoupling & tap chime', () => {
        it('registers playnote first in Green Sound with limeCmd shape and NOTE_BLOCK_ICONS', () => {
            const palettes = BlockSpecs.setupPalettesDef();
            expect(palettes[3][0]).toBe('playnote');

            const specs = BlockSpecs.setupBlocksSpecs();
            const spec = specs.playnote;
            expect(spec).toBeDefined();
            expect(spec[0]).toBe('playnote');
            expect(spec[1]).toEqual(NOTE_BLOCK_ICONS);
            expect(spec[2]).toBe(BlockSpecs.limeCmd);
            expect(spec[3]).toBe('m');
            expect(spec[4]).toBe('C4');

            const desc = BlockSpecs.blockDesc({ getArgValue: () => 'C4', blocktype: 'playnote' }, { name: 'Cat' });
            expect(desc.playnote).toBe('PLAY NOTE');
        });

        it('renders playnote leftmost, decouples addsoundslot from Record.available, and scales cleanly with 6 sounds', () => {
            const page = makePage();
            const spr = createCharacter(page, 'catSound');
            spr.sounds = ['pop.mp3'];
            ScratchJr.stage = { currentPage: page, pages: [page], currentZoom: 1 };
            ScratchJr.getSprite = () => spr;

            const bp = document.createElement('div');
            bp.id = 'blockspalette';
            Object.defineProperty(bp, 'offsetWidth', { value: 1020, configurable: true });
            const selectors = document.createElement('div');
            selectors.id = 'selectors';
            selectors.appendChild(document.createElement('div')); // catbkg
            for (let i = 0; i < BlockSpecs.categories.length; i++) {
                const sel = document.createElement('div');
                sel.index = i;
                sel.bkg = String(BlockSpecs.categories[i][2]);
                sel.appendChild(document.createElement('div'));
                sel.appendChild(document.createElement('div'));
                selectors.appendChild(sel);
            }
            const pal = document.createElement('div');
            pal.id = 'palette';
            Object.defineProperty(pal, 'offsetWidth', { value: 522, configurable: true });
            bp.appendChild(selectors);
            bp.appendChild(pal);
            document.body.appendChild(bp);

            Palette.setup(bp);

            // Mic unavailable: #addsoundslot MUST still appear, #recordslot MUST NOT
            const prevAvail = Record.available;
            Record.available = false;
            try {
                Palette.selectCategory(3);
                expect(document.getElementById('recordslot')).toBeNull();
                expect(document.getElementById('addsoundslot')).not.toBeNull();
                const firstBlock = pal.childNodes[0];
                expect(firstBlock).toBeDefined();

                // With 6 sounds, neither record nor add slot renders, and no NaN positions occur
                Record.available = true;
                spr.sounds = ['pop.mp3', 'cat.wav', 'dog.wav', 'bird.wav', 'frog.wav', 'cow.wav'];
                Palette.selectCategory(3);
                expect(document.getElementById('recordslot')).toBeNull();
                expect(document.getElementById('addsoundslot')).toBeNull();
                expect(pal.children.length).toBe(7); // playnote + 6 sound blocks
                for (const child of Array.from(pal.children)) {
                    expect(child.style.left || '0px').not.toContain('NaN');
                }
            } finally {
                Record.available = prevAvail;
            }
        });

        it('plays C4 chime on Palette.showHelp and refuses deletion on Palette.startShaking', () => {
            const page = makePage();
            const spr = createCharacter(page, 'catTap');
            ScratchJr.stage = { currentPage: page, pages: [page], currentZoom: 1 };
            ScratchJr.getSprite = () => spr;

            const synthSpy = vi.spyOn(XylophoneSynth, 'playNote');
            const balloonSpy = vi.spyOn(Palette, 'openPaletteBalloon').mockImplementation(() => {});
            const block = new Block(BlockSpecs.defs.playnote.concat(), true, 1);

            Palette.showHelp(null, block.div);
            expect(synthSpy).toHaveBeenCalledWith('C4');
            expect(balloonSpy).toHaveBeenCalledWith(block.div, 'PLAY NOTE');

            ScratchJr.shaking = undefined;
            Palette.startShaking(block.div);
            expect(ScratchJr.shaking).toBeUndefined();
            expect(block.div.querySelector('.deletesound')).toBeNull();
        });
    });

    describe('Playable Mini-Xylophone Popover, Glissando, Live Preview, Single Undo & Serialization', () => {
        it('opens an 8-bar horizontal green xylophone, jams without closing, previews live, and records one undo on close', () => {
            const page = makePage();
            ScratchJr.stage.currentPage = page;
            const spr = createCharacter(page, 'catXylo');
            const previewSpy = vi.spyOn(spr, 'previewNote');
            const synthSpy = vi.spyOn(XylophoneSynth, 'playNote');
            ScratchJr.userStart = false;

            const block = spr.code.recreateStrip([['playnote', 'C4', 0, 0]])[0];
            expect(block).toBeInstanceOf(Block);
            expect(block.arg.argValue).toBe('C4');

            Menu.openDropDown(block.div, block.arg.closePictureMenu);
            expect(Menu.openMenu).not.toBeNull();
            expect(Menu.openMenu.className).toBe('menustyle green xylo-menu');
            const bars = Menu.openMenu.querySelectorAll('.xylo-bar');
            expect(bars).toHaveLength(8);
            for (const bar of bars) {
                expect(bar.textContent.replace('★', '').trim()).toBe('');
            }
            expect(parseFloat(bars[0].style.height)).toBeGreaterThan(parseFloat(bars[7].style.height));

            // Tap D4 and then G4 inside one session
            if (typeof PointerEvent !== 'undefined') {
                const downD4 = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1 });
                bars[1].dispatchEvent(downD4);
                const upD4 = new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1 });
                Menu.openMenu.dispatchEvent(upD4);
                expect(Menu.openMenu).not.toBeNull();

                const downG4 = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 2 });
                bars[4].dispatchEvent(downG4);
                const upG4 = new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 2 });
                Menu.openMenu.dispatchEvent(upG4);
                expect(Menu.openMenu).not.toBeNull();

                // Second tap on active bar G4 closes the popover cleanly
                const downG4Again = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 3 });
                bars[4].dispatchEvent(downG4Again);
                const upG4Again = new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 3 });
                Menu.openMenu.dispatchEvent(upG4Again);
                expect(Menu.openMenu).toBeNull();
            } else {
                bars[1].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
                expect(Menu.openMenu).not.toBeNull();
                bars[4].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
                expect(Menu.openMenu).not.toBeNull();
                bars[4].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
                expect(Menu.openMenu).toBeNull();
            }

            expect(block.arg.argValue).toBe('G4');
            expect(block.arg.icon).toBe('Note_G4');
            expect(synthSpy).toHaveBeenCalledWith('D4');
            expect(synthSpy).toHaveBeenCalledWith('G4');
            expect(previewSpy).toHaveBeenCalledWith('D4');
            expect(previewSpy).toHaveBeenCalledWith('G4');
            const undoCalls = globalThis.__enginePortCalls.filter((c) => c.port === 'undoRecord');
            expect(undoCalls).toHaveLength(1);
            expect(undoCalls[0].obj).toEqual({
                action: 'scripts',
                where: page.id,
                who: spr.id,
            });

            const encoded = Project.encodeStrip(block);
            expect(encoded[0][0]).toBe('playnote');
            expect(encoded[0][1]).toBe('G4');

            const restored = spr.code.recreateStrip([['playnote', 'G4', 0, 0]])[0];
            expect(restored.arg.argValue).toBe('G4');
            expect(restored.arg.icon).toBe('Note_G4');

            const sanitized = spr.code.recreateStrip([['playnote', '../bad', 0, 0]])[0];
            expect(sanitized.arg.argValue).toBe('C4');
        });

        it('supports glissando swipe across bars without closing', () => {
            const page = makePage();
            ScratchJr.stage.currentPage = page;
            const spr = createCharacter(page, 'catGliss');
            const synthSpy = vi.spyOn(XylophoneSynth, 'playNote');
            const block = spr.code.recreateStrip([['playnote', 'C4', 0, 0]])[0];

            Menu.openDropDown(block.div, block.arg.closePictureMenu);
            const bars = Menu.openMenu.querySelectorAll('.xylo-bar');

            const origElemFromPoint = document.elementFromPoint;
            document.elementFromPoint = vi.fn(() => bars[2]);
            try {
                if (typeof PointerEvent !== 'undefined') {
                    bars[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 7 }));
                    Menu.openMenu.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 7, clientX: 100, clientY: 50 }));
                    document.elementFromPoint.mockReturnValue(bars[5]);
                    Menu.openMenu.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 7, clientX: 200, clientY: 50 }));
                    Menu.openMenu.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 7 }));

                    expect(Menu.openMenu).not.toBeNull();
                    expect(synthSpy).toHaveBeenCalledWith('C4');
                    expect(synthSpy).toHaveBeenCalledWith('E4');
                    expect(synthSpy).toHaveBeenCalledWith('A4');
                    expect(block.arg.argValue).toBe('A4');
                }
            } finally {
                document.elementFromPoint = origElemFromPoint;
            }
        });

        it('does not clobber concurrent async load listeners across blocks sharing cached note icons', () => {
            const page = makePage();
            ScratchJr.stage.currentPage = page;
            const spr = createCharacter(page, 'catNoteAsync');

            const pendingImg = BlockSpecs.getImageFrom('assets/blockicons/Note_E4', 'svg');
            let loaded = false;
            const completeDesc = Object.getOwnPropertyDescriptor(pendingImg, 'complete');
            Object.defineProperty(pendingImg, 'complete', { get: () => loaded, configurable: true });

            try {
                const origGetContext = HTMLCanvasElement.prototype.getContext;
                const drawnCanvases = new Set();
                vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (type, opts) {
                    const ctx = origGetContext.call(this, type, opts);
                    if (!ctx || type !== '2d') return ctx;
                    const canvasEl = this;
                    return new Proxy(ctx, {
                        get (target, prop) {
                            if (prop === 'drawImage') {
                                return (...args) => {
                                    if (args[0] === pendingImg) {
                                        drawnCanvases.add(canvasEl);
                                    }
                                    return target.drawImage(...args);
                                };
                            }
                            const value = target[prop];
                            return typeof value === 'function' ? value.bind(target) : value;
                        }
                    });
                });

                const block1 = spr.code.recreateStrip([['playnote', 'E4', 0, 0]])[0];
                const block2 = spr.code.recreateStrip([['playnote', 'E4', 0, 0]])[0];
                expect(drawnCanvases.size).toBe(0);

                loaded = true;
                pendingImg.dispatchEvent(new Event('load'));
                expect(drawnCanvases.has(block1.blockicon)).toBe(true);
                expect(drawnCanvases.has(block2.blockicon)).toBe(true);
            } finally {
                if (completeDesc) {
                    Object.defineProperty(pendingImg, 'complete', completeDesc);
                } else {
                    delete pendingImg.complete;
                }
            }
        });
    });

    describe('Runtime execution (Prims.PlayNote), tempo scaling, hidden sprites & cleanup', () => {
        it('paces beats by setspeed via real Runtime, spawns non-clobbering floating note particles, and supports hidden background music', () => {
            const page = makePage();
            const spr = createCharacter(page, 'catPlay');
            const endBlock = { blocktype: 'endstack', next: null, getArgValue: () => null, highlight: () => {}, unhighlight: () => {} };
            const synthSpy = vi.spyOn(XylophoneSynth, 'playNote');

            for (const [speed, expectedInterval] of [[1, 24], [2, 12], [4, 6]]) {
                spr.speed = speed;
                spr.shown = true;
                const endBlock = { blocktype: 'endstack', next: null, getArgValue: () => null, highlight: () => {}, unhighlight: () => {}, findFirst: () => note1 };
                const note2 = { blocktype: 'playnote', next: endBlock, getArgValue: () => 'A4', highlight: () => {}, unhighlight: () => {}, findFirst: () => note1 };
                const note1 = { blocktype: 'playnote', next: note2, getArgValue: () => 'F4', highlight: () => {}, unhighlight: () => {}, findFirst: () => note1 };

                let currentTick = 0;
                const onsets = [];
                synthSpy.mockClear();
                synthSpy.mockImplementation((note) => {
                    onsets.push({ note, tick: currentTick });
                    return note;
                });

                const rt = new Runtime();
                rt.addRunScript(spr, note1);
                while (onsets.length < 2 && currentTick < 100) {
                    rt.step(0);
                    currentTick++;
                }
                expect(onsets.map((o) => o.note)).toEqual(['F4', 'A4']);
                expect(onsets[1].tick - onsets[0].tick).toBe(expectedInterval);
            }

            // Visible sprite spawned floating particles with pointer-events: none and bopped img
            const particles = page.div.querySelectorAll('.note-float-particle');
            expect(particles.length).toBe(6);
            expect(particles[0].style.pointerEvents).toBe('none');
            expect(particles[0].dataset.note).toBe('F4');
            expect(spr.img.classList.contains('note-sprite-bop')).toBe(true);

            // Hidden sprite plays audio without spawning particles
            spr.clearNoteEffects();
            expect(page.div.querySelectorAll('.note-float-particle')).toHaveLength(0);
            spr.shown = false;
            synthSpy.mockRestore();
            const hiddenSynthSpy = vi.spyOn(XylophoneSynth, 'playNote');
            const hiddenStrip = {
                spr,
                count: -1,
                waitTimer: 0,
                thisblock: { blocktype: 'playnote', next: endBlock, getArgValue: () => 'G4' },
            };
            Prims.PlayNote(hiddenStrip);
            expect(hiddenSynthSpy).toHaveBeenCalledWith('G4');
            expect(page.div.querySelectorAll('.note-float-particle')).toHaveLength(0);
        });

        it('does not clobber active emote balloon or emoteClass when playing a note', () => {
            const page = makePage();
            const spr = createCharacter(page, 'catSingEmote');
            spr.openEmoteBalloon('Happy');
            const emoteBalloon = spr.balloon;
            const emoteClass = spr.emoteClass;
            expect(emoteBalloon).not.toBeNull();
            expect(emoteClass).toBe('emote-sprite-happy');

            spr.playNoteVisual('A4');
            expect(spr.balloon).toBe(emoteBalloon);
            expect(spr.emoteClass).toBe(emoteClass);
            expect(spr.img.classList.contains('note-sprite-bop')).toBe(false);
            expect(page.div.querySelectorAll('.note-float-particle')).toHaveLength(1);
        });

        it('calls XylophoneSynth.stopAll and clears particles on ScratchJr.stopStrips and Stage.resetPage', () => {
            const page = makePage();
            const spr = createCharacter(page, 'catStop');
            ScratchJr.stage = { currentPage: page, pages: [page], currentZoom: 1 };
            const stopSpy = vi.spyOn(XylophoneSynth, 'stopAll');

            spr.playNoteVisual('C4');
            expect(page.div.querySelectorAll('.note-float-particle')).toHaveLength(1);
            ScratchJr.stopStrips();
            expect(stopSpy).toHaveBeenCalledTimes(1);
            expect(page.div.querySelectorAll('.note-float-particle')).toHaveLength(0);

            spr.playNoteVisual('D4');
            expect(page.div.querySelectorAll('.note-float-particle')).toHaveLength(1);
            Stage.prototype.resetPage(page);
            expect(stopSpy).toHaveBeenCalledTimes(2);
            expect(page.div.querySelectorAll('.note-float-particle')).toHaveLength(0);
        });
    });

    describe('Blocks Guide bugfix & 12-locale parity', () => {
        it('populates blocks.html cleanly with zero throws, fixed Color/Fade entries, Play Note, and zero duplicate IDs', () => {
            const htmlPath = path.join(ROOT_DIR, 'src', 'app', 'inapp', 'blocks.html');
            const html = fs.readFileSync(htmlPath, 'utf8');
            document.body.innerHTML = html;

            const ids = Array.from(document.querySelectorAll('[id]')).map((el) => el.id);
            const seen = new Set();
            const duplicates = [];
            for (const id of ids) {
                if (seen.has(id)) {
                    duplicates.push(id);
                }
                seen.add(id);
            }
            expect(duplicates).toEqual([]);

            expect(() => inappBlocksGuide()).not.toThrow();
            expect(document.getElementById('BLOCKS_COLOR').textContent.length).toBeGreaterThan(0);
            expect(document.getElementById('BLOCKS_FADE').textContent.length).toBeGreaterThan(0);
            expect(document.getElementById('BLOCKS_PLAY_NOTE').textContent).toBe('Play Note');
            expect(document.getElementById('BLOCKS_POP').textContent.length).toBeGreaterThan(0);
            expect(document.getElementById('BLOCKS_END').textContent.length).toBeGreaterThan(0);
        });

        it('ships non-empty playnote localization keys across all 12 locales', () => {
            for (const lang of LOCALES) {
                const filePath = path.join(ROOT_DIR, 'src', 'app', 'localizations', `${lang}.json`);
                const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
                expect(typeof data.BLOCKS_PLAY_NOTE, `${lang} BLOCKS_PLAY_NOTE`).toBe('string');
                expect(data.BLOCKS_PLAY_NOTE.trim().length, `${lang} BLOCKS_PLAY_NOTE non-empty`).toBeGreaterThan(0);
                expect(typeof data.BLOCKS_PLAY_NOTE_DESCRIPTION, `${lang} BLOCKS_PLAY_NOTE_DESCRIPTION`).toBe('string');
                expect(data.BLOCKS_PLAY_NOTE_DESCRIPTION.trim().length, `${lang} BLOCKS_PLAY_NOTE_DESCRIPTION non-empty`).toBeGreaterThan(0);
                expect(typeof data.BLOCK_DESC_PLAY_NOTE, `${lang} BLOCK_DESC_PLAY_NOTE`).toBe('string');
                expect(data.BLOCK_DESC_PLAY_NOTE.trim().length, `${lang} BLOCK_DESC_PLAY_NOTE non-empty`).toBeGreaterThan(0);
            }
        });
    });
});
