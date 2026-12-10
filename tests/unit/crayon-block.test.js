// @vitest-environment jsdom
import './renderer-harness.js';
import './engine-port-adapter.js';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
    CRAYON_MODES,
    DEFAULT_CRAYON_MODE,
    CRAYON_BLOCK_ICONS,
    CRAYON_COLORS,
    CRAYON_BASE_WIDTH,
    CRAYON_MIN_WIDTH,
    CRAYON_MAX_WIDTH,
    normalizeCrayonMode,
    isDrawableCrayonMode,
    getCrayonStrokeWidth,
    getRainbowCssColor,
} from '../../src/app/src/editor/blocks/Crayons';
import BlockSpecs from '../../src/app/src/editor/blocks/BlockSpecs';
import Block from '../../src/app/src/editor/blocks/Block';
import Menu from '../../src/app/src/editor/blocks/Menu';
import Prims from '../../src/app/src/editor/engine/Prims';
import Sprite from '../../src/app/src/editor/engine/Sprite';
import Stage from '../../src/app/src/editor/engine/Stage';
import ScratchJr from '../../src/app/src/editor/ScratchJr';
import Project from '../../src/app/src/editor/ui/Project';
import IO from '../../src/app/src/platform/IO';
import { setModelRef } from '../../src/app/src/editor/modelRegistry';
import { libInit } from '../../src/app/src/utils/lib';
import Localization from '../../src/app/src/utils/Localization';
import enJson from '../../src/app/localizations/en.json';
import settingsJson from '../../src/app/settings.json';
import { sanitizeSvgElement } from '../../src/app/src/utils/svgSanitizer';
import { resetGoldenDom, stubMedia, makePage } from './helpers/editor-fixtures.js';

const ROOT_DIR = path.resolve(__dirname, '..', '..');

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

describe('Pre-Reader Crayon / Draw Trail Block (crayon)', () => {
    beforeEach(() => {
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
        vi.spyOn(IO, 'requestFromServer').mockImplementation(() => {});
        Localization.setMessages(enJson, 'en');
        BlockSpecs.initBlocks();
        Prims.init();
        ScratchJr.userStart = true;
    });

    afterEach(() => {
        vi.restoreAllMocks();
        Menu.closeMyOpenMenu();
    });

    describe('Crayons metadata, width scaling, color matching & security allowlist', () => {
        it('exposes all 9 modes, safely normalizes untrusted input, and clamps stroke width', () => {
            expect(CRAYON_MODES).toEqual([
                'Red',
                'Orange',
                'Yellow',
                'Green',
                'Blue',
                'Purple',
                'Rainbow',
                'Off',
                'Clear',
            ]);
            expect(DEFAULT_CRAYON_MODE).toBe('Red');
            expect(CRAYON_BLOCK_ICONS).toHaveLength(9);

            for (const mode of CRAYON_MODES) {
                expect(normalizeCrayonMode(mode)).toBe(mode);
                expect(normalizeCrayonMode(`  ${mode.toLowerCase()}  `)).toBe(mode);
            }

            expect(normalizeCrayonMode('')).toBe('Red');
            expect(normalizeCrayonMode(null)).toBe('Red');
            expect(normalizeCrayonMode(123)).toBe('Red');
            expect(normalizeCrayonMode('../etc/passwd')).toBe('Red');
            expect(normalizeCrayonMode('javascript:alert(1)')).toBe('Red');

            expect(isDrawableCrayonMode('Red')).toBe(true);
            expect(isDrawableCrayonMode('Rainbow')).toBe(true);
            expect(isDrawableCrayonMode('Off')).toBe(false);
            expect(isDrawableCrayonMode('Clear')).toBe(false);

            expect(getCrayonStrokeWidth(0.5, 0.5)).toBe(CRAYON_BASE_WIDTH);
            expect(getCrayonStrokeWidth(1.0, 0.5)).toBe(12);
            expect(getCrayonStrokeWidth(2.0, 0.5)).toBe(CRAYON_MAX_WIDTH);
            expect(getCrayonStrokeWidth(0.1, 0.5)).toBe(CRAYON_MIN_WIDTH);
            expect(getCrayonStrokeWidth(NaN, 0.5)).toBe(CRAYON_BASE_WIDTH);
            expect(getRainbowCssColor(380)).toBe('hsl(20, 92%, 52%)');
        });

        it('calibrates every solid crayon color to match Sprite.colorMatches for ontouchcolor', () => {
            for (const [name, hex] of Object.entries(CRAYON_COLORS)) {
                const rgb = Sprite.hexToRgb(hex);
                const target = Sprite.colorToRgb(name);
                expect(rgb).not.toBeNull();
                expect(target).not.toBeNull();
                expect(Sprite.colorMatches(rgb.r, rgb.g, rgb.b, target), `Crayon ${name} (${hex}) must match ontouchcolor(${name})`).toBe(true);
            }
        });
    });

    describe('SVG assets integrity & sanitization', () => {
        it('ships valid, sanitizer-clean 76x66 SVGs for all 9 Crayon modes', () => {
            for (const mode of CRAYON_MODES) {
                const svgPath = path.join(ROOT_DIR, 'src', 'app', 'assets', 'blockicons', `Crayon_${mode}.svg`);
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

    describe('BlockSpecs, Palette, Pink 3x3 Menu & Serialization', () => {
        it('places crayon after fade in Pink Looks palette and configures pink picture menu', () => {
            const palettes = BlockSpecs.setupPalettesDef();
            const looksPalette = palettes[2];
            const fadeIdx = looksPalette.indexOf('fade');
            expect(fadeIdx).toBeGreaterThanOrEqual(0);
            expect(looksPalette[fadeIdx + 1]).toBe('crayon');

            const specs = BlockSpecs.setupBlocksSpecs();
            const spec = specs.crayon;
            expect(spec).toBeDefined();
            expect(spec[0]).toBe('crayon');
            expect(spec[1]).toEqual(CRAYON_BLOCK_ICONS);
            expect(spec[2]).toBe(BlockSpecs.pinkCmd);
            expect(spec[3]).toBe('m');
            expect(spec[4]).toBe('Red');

            const desc = BlockSpecs.blockDesc({ getArgValue: () => 'Red', blocktype: 'crayon' }, { name: 'Cat' });
            expect(desc.crayon).toBe('CRAYON');
        });

        it('opens a pink 3x3 menu, supports mouse and touch selection, and round-trips serialization', () => {
            const page = makePage();
            ScratchJr.stage.currentPage = page;
            const spr = createCharacter(page, 'cat1');

            const block = spr.code.recreateStrip([['crayon', 'Red', 0, 0]])[0];
            expect(block).toBeInstanceOf(Block);
            expect(block.arg.argValue).toBe('Red');

            Menu.openDropDown(block.div, block.arg.closePictureMenu);
            expect(Menu.openMenu).not.toBeNull();
            expect(Menu.openMenu.className).toBe('menustyle pink');
            expect(Menu.openMenu.style.width).toBe('150px');
            expect(Menu.openMenu.style.height).toBe('150px');
            const choices = Menu.openMenu.querySelectorAll('.ddchoice');
            expect(choices).toHaveLength(9);

            // Simulate touch pointerdown on Rainbow tile (index 6)
            const rainbowTile = choices[6];
            if (typeof PointerEvent !== 'undefined') {
                const pe = new PointerEvent('pointerdown', {
                    bubbles: true,
                    cancelable: true,
                    isPrimary: true,
                    pointerType: 'touch',
                });
                rainbowTile.dispatchEvent(pe);
            } else {
                const evt = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
                block.arg.closePictureMenu(evt, Menu.openMenu, block.div, 'Crayon_Rainbow');
            }
            expect(block.arg.argValue).toBe('Rainbow');
            expect(block.arg.icon).toBe('Crayon_Rainbow');

            const encoded = Project.encodeStrip(block);
            expect(encoded[0][0]).toBe('crayon');
            expect(encoded[0][1]).toBe('Rainbow');

            const restored = spr.code.recreateStrip([['crayon', 'Rainbow', 0, 0]])[0];
            expect(restored.arg.argValue).toBe('Rainbow');
            expect(restored.arg.icon).toBe('Crayon_Rainbow');

            const sanitized = spr.code.recreateStrip([['crayon', '../evil', 0, 0]])[0];
            expect(sanitized.arg.argValue).toBe('Red');
        });

        it('does not clobber concurrent async load listeners across blocks and Menu dropdowns sharing cached icons', () => {
            const page = makePage();
            ScratchJr.stage.currentPage = page;
            const spr = createCharacter(page, 'catAsync');

            const pendingImg = BlockSpecs.getImageFrom('assets/blockicons/Crayon_Rainbow', 'svg');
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
                            const val = target[prop];
                            return typeof val === 'function' ? val.bind(target) : val;
                        },
                    });
                });

                const block1 = spr.code.recreateStrip([['crayon', 'Rainbow', 0, 0]])[0];
                const block2 = spr.code.recreateStrip([['crayon', 'Rainbow', 120, 0]])[0];
                Menu.openDropDown(block1.div, block1.arg.closePictureMenu);
                const rainbowMenuCanvas = Menu.openMenu.querySelectorAll('.ddchoice canvas')[6];

                expect(drawnCanvases.has(block1.blockicon)).toBe(false);
                expect(drawnCanvases.has(block2.blockicon)).toBe(false);
                expect(drawnCanvases.has(rainbowMenuCanvas)).toBe(false);

                loaded = true;
                pendingImg.dispatchEvent(new Event('load'));

                expect(drawnCanvases.has(block1.blockicon)).toBe(true);
                expect(drawnCanvases.has(block2.blockicon)).toBe(true);
                expect(drawnCanvases.has(rainbowMenuCanvas)).toBe(true);
            } finally {
                if (completeDesc) {
                    Object.defineProperty(pendingImg, 'complete', completeDesc);
                } else {
                    delete pendingImg.complete;
                }
            }
        });
    });

    describe('Runtime drawing, Grow/Shrink thickness, Rainbow, Hidden sprites, and Clear/Off', () => {
        it('drops a starting dot, draws segments on setPos, scales stroke width, and supports Rainbow & hidden sprites', () => {
            expect(Prims.table.crayon).toBe(Prims.Crayon);
            const page = makePage();
            ScratchJr.stage.currentPage = page;
            const spr = createCharacter(page, 'cat2', 100, 120);

            const dotSpy = vi.spyOn(page, 'drawTrailDot');
            const segSpy = vi.spyOn(page, 'drawTrailSegment');
            const clearSpy = vi.spyOn(page, 'clearTrails');

            const nextBlock = { blocktype: 'endstack', next: null };
            const strip = {
                spr,
                count: -1,
                waitTimer: 0,
                thisblock: { blocktype: 'crayon', getArgValue: () => 'Blue', next: nextBlock },
            };

            Prims.Crayon(strip);
            expect(spr.trailMode).toBe('Blue');
            expect(strip.thisblock).toBe(nextBlock);
            expect(dotSpy).toHaveBeenCalledWith(100, 120, CRAYON_COLORS.Blue, 6);
            expect(page.hasTrails).toBe(true);

            // Moving draws a segment
            spr.setPos(148, 120);
            expect(segSpy).toHaveBeenLastCalledWith(100, 120, 148, 120, CRAYON_COLORS.Blue, 6);

            // Grow scales stroke width up (clamped <= 14)
            spr.scale = 1.0;
            spr.setPos(148, 168);
            expect(segSpy).toHaveBeenLastCalledWith(148, 120, 148, 168, CRAYON_COLORS.Blue, 12);

            spr.scale = 3.0;
            spr.setPos(170, 168);
            expect(segSpy).toHaveBeenLastCalledWith(148, 168, 170, 168, CRAYON_COLORS.Blue, CRAYON_MAX_WIDTH);

            // Shrink scales stroke width down (clamped >= 3)
            spr.scale = 0.05;
            spr.setPos(180, 168);
            expect(segSpy).toHaveBeenLastCalledWith(170, 168, 180, 168, CRAYON_COLORS.Blue, CRAYON_MIN_WIDTH);
            spr.scale = 0.5;

            // Hidden sprites still draw
            spr.shown = false;
            spr.setPos(190, 168);
            expect(segSpy).toHaveBeenLastCalledWith(180, 168, 190, 168, CRAYON_COLORS.Blue, 6);

            // Rainbow advances hue smoothly on dot and movement
            spr.setTrailMode('Rainbow');
            const dotColor = dotSpy.mock.calls[dotSpy.mock.calls.length - 1][2];
            expect(dotColor).toBe('hsl(0, 92%, 52%)');
            spr.setPos(210, 168);
            const segColor = segSpy.mock.calls[segSpy.mock.calls.length - 1][4];
            expect(segColor).toMatch(/^hsl\(\d+, 92%, 52%\)$/);
            expect(segColor).not.toBe(dotColor);

            // Off stops drawing
            const segCountBeforeOff = segSpy.mock.calls.length;
            spr.setTrailMode('Off');
            expect(spr.trailMode).toBe('Off');
            spr.setPos(250, 168);
            expect(segSpy).toHaveBeenCalledTimes(segCountBeforeOff);

            // Clear wipes page trails AND lifts crayon Off
            spr.setTrailMode('Green');
            expect(page.hasTrails).toBe(true);
            spr.setTrailMode('Clear');
            expect(clearSpy).toHaveBeenCalledTimes(1);
            expect(page.hasTrails).toBe(false);
            expect(spr.trailMode).toBe('Off');
            const segCountAfterClear = segSpy.mock.calls.length;
            spr.setPos(280, 168);
            expect(segSpy).toHaveBeenCalledTimes(segCountAfterClear);
        });
    });

    describe('Edge-wrap splitting, Home teleport, Reset lifecycle, and Stage integrations', () => {
        it('splits edge-wrapping steps cleanly without drawing a cross-stage slash', () => {
            const page = makePage();
            ScratchJr.stage.currentPage = page;
            const spr = createCharacter(page, 'cat3', 476, 150);
            const segSpy = vi.spyOn(page, 'drawTrailSegment');

            spr.setTrailMode('Red');
            spr.setPos(484, 150); // wraps xcoor to 4

            expect(spr.xcoor).toBe(4);
            expect(segSpy).toHaveBeenCalledTimes(2);
            expect(segSpy).toHaveBeenNthCalledWith(1, 476, 150, 484, 150, CRAYON_COLORS.Red, 6);
            expect(segSpy).toHaveBeenNthCalledWith(2, -4, 150, 4, 150, CRAYON_COLORS.Red, 6);
        });

        it('keeps trails and active crayon across Blue Home teleport, but clears both on Green Flag / Reset', () => {
            const page = makePage();
            ScratchJr.stage.currentPage = page;
            const spr = createCharacter(page, 'cat4', 100, 100);
            const segSpy = vi.spyOn(page, 'drawTrailSegment');

            spr.setTrailMode('Purple');
            spr.setPos(220, 200);
            expect(segSpy).toHaveBeenCalledTimes(1);
            expect(page.hasTrails).toBe(true);

            // Blue Home block -> goHome(): teleports without slash, preserves trails & trailMode
            spr.goHome();
            expect(spr.xcoor).toBe(100);
            expect(spr.ycoor).toBe(100);
            expect(segSpy).toHaveBeenCalledTimes(1);
            expect(page.hasTrails).toBe(true);
            expect(spr.trailMode).toBe('Purple');

            // Reset / Green Flag -> resetPage(): clears trails and turns crayon Off
            Stage.prototype.resetPage(page);
            expect(page.hasTrails).toBe(false);
            expect(spr.trailMode).toBe('Off');

            // Page switch -> loadPageThreads(): also clears trails and turns crayon Off
            spr.setTrailMode('Orange');
            expect(page.hasTrails).toBe(true);
            Stage.prototype.loadPageThreads.call(ScratchJr.stage);
            expect(page.hasTrails).toBe(false);
            expect(spr.trailMode).toBe('Off');

            // Manual drag updates xcoor/ycoor + render() without setPos(), so no trail is drawn
            spr.setTrailMode('Red');
            const segsBeforeDrag = segSpy.mock.calls.length;
            spr.xcoor += 24;
            spr.ycoor += 24;
            spr.render();
            expect(segSpy).toHaveBeenCalledTimes(segsBeforeDrag);
        });

        it('keeps page.div.firstElementChild as page.bkg and composites trailCanvas into PNG export and ontouchcolor', () => {
            const page = makePage();
            ScratchJr.stage.currentPage = page;
            expect(page.div.firstElementChild).toBe(page.bkg);
            expect(page.trailCanvas.parentElement).toBe(page.div);
            expect(page.trailCanvas.style.pointerEvents).toBe('none');

            const spr = createCharacter(page, 'cat5', 200, 180);

            // Spy on canvas contexts created for renderStageToCanvas & touchingColor
            const origGetContext = HTMLCanvasElement.prototype.getContext;
            const drawImageCalls = [];
            vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (type, opts) {
                const ctx = origGetContext.call(this, type, opts);
                if (!ctx || type !== '2d') return ctx;
                return new Proxy(ctx, {
                    get (target, prop) {
                        if (prop === 'drawImage') {
                            return (...args) => {
                                drawImageCalls.push(args);
                                return target.drawImage(...args);
                            };
                        }
                        const val = target[prop];
                        return typeof val === 'function' ? val.bind(target) : val;
                    },
                });
            });

            // When hasTrails is false, trailCanvas is not composited
            page.renderStageToCanvas(2);
            spr.touchingColor('Red');
            expect(drawImageCalls.some((args) => args[0] === page.trailCanvas)).toBe(false);

            // Once a trail is drawn, both renderStageToCanvas and touchingColor composite trailCanvas
            spr.setTrailMode('Red');
            drawImageCalls.length = 0;

            page.renderStageToCanvas(2);
            expect(drawImageCalls.some((args) => args[0] === page.trailCanvas)).toBe(true);

            drawImageCalls.length = 0;
            spr.touchingColor('Red');
            expect(drawImageCalls.some((args) => args[0] === page.trailCanvas)).toBe(true);
        });
    });

    describe('12-language localization parity', () => {
        it('includes BLOCKS_CRAYON, BLOCKS_CRAYON_DESCRIPTION, and BLOCK_DESC_CRAYON in all 12 locales', () => {
            const localesDir = path.join(ROOT_DIR, 'src', 'app', 'localizations');
            const supportedLocales = Object.values(settingsJson.supportedLocales);
            expect(supportedLocales.length).toBeGreaterThanOrEqual(12);

            for (const loc of supportedLocales) {
                const locPath = path.join(localesDir, `${loc}.json`);
                const data = JSON.parse(fs.readFileSync(locPath, 'utf8'));
                for (const key of ['BLOCKS_CRAYON', 'BLOCKS_CRAYON_DESCRIPTION', 'BLOCK_DESC_CRAYON']) {
                    expect(data, `Locale ${loc} missing ${key}`).toHaveProperty(key);
                    expect(typeof data[key]).toBe('string');
                    expect(data[key].trim().length).toBeGreaterThan(0);
                }
            }
        });
    });
});
