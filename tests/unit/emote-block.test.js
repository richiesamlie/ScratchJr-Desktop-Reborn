// @vitest-environment jsdom
import './renderer-harness.js';
import './engine-port-adapter.js';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
    EMOTE_NAMES,
    DEFAULT_EMOTE,
    EMOTE_BLOCK_ICONS,
    EMOTE_ANIMATIONS,
    normalizeEmote,
    getEmoteStageIconPath,
} from '../../src/app/src/editor/blocks/Emotes';
import BlockSpecs from '../../src/app/src/editor/blocks/BlockSpecs';
import Block from '../../src/app/src/editor/blocks/Block';
import Menu from '../../src/app/src/editor/blocks/Menu';
import Prims from '../../src/app/src/editor/engine/Prims';
import Sprite from '../../src/app/src/editor/engine/Sprite';
import ScratchJr from '../../src/app/src/editor/ScratchJr';
import Project from '../../src/app/src/editor/ui/Project';
import IO from '../../src/app/src/platform/IO';
import { setModelRef } from '../../src/app/src/editor/modelRegistry';
import { libInit } from '../../src/app/src/utils/lib';
import Localization from '../../src/app/src/utils/Localization';
import enJson from '../../src/app/localizations/en.json';
import { sanitizeSvgElement } from '../../src/app/src/utils/svgSanitizer';
import { resetGoldenDom, stubMedia, makePage } from './helpers/editor-fixtures.js';

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const REAL_BALLOON_SVG = fs.readFileSync(path.join(ROOT_DIR, 'src', 'app', 'assets', 'balloon.svg'), 'utf8');

function createCharacter (page, id) {
    const spr = new Sprite({ type: 'sprite', page, md5: 'm1', id, name: id, sounds: [] });
    spr.img = document.createElement('img');
    spr.div.appendChild(spr.img);
    return spr;
}

describe('Pre-Reader Storytelling Emote Block (emote)', () => {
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
        vi.spyOn(IO, 'requestFromServer').mockImplementation((url, fcn) => {
            if (url === 'assets/balloon.svg' && typeof fcn === 'function') {
                fcn(REAL_BALLOON_SVG);
            }
        });
        Localization.setMessages(enJson, 'en');
        BlockSpecs.initBlocks();
        Prims.init();
        ScratchJr.userStart = true;
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        Menu.closeMyOpenMenu();
    });

    describe('Emotes metadata & security allowlist', () => {
        it('exposes all 9 storytelling emotes and safely normalizes untrusted values', () => {
            expect(EMOTE_NAMES).toEqual([
                'Happy',
                'Love',
                'Laugh',
                'Surprised',
                'Sad',
                'Sleepy',
                'Idea',
                'Question',
                'Celebrate',
            ]);
            expect(DEFAULT_EMOTE).toBe('Happy');
            expect(EMOTE_BLOCK_ICONS).toHaveLength(9);

            for (const name of EMOTE_NAMES) {
                expect(normalizeEmote(name)).toBe(name);
                expect(normalizeEmote(`  ${name.toLowerCase()}  `)).toBe(name);
                expect(EMOTE_ANIMATIONS[name]).toBeDefined();
                expect(getEmoteStageIconPath(name)).toBe(`assets/emotes/${name}.svg`);
            }

            expect(normalizeEmote('')).toBe('Happy');
            expect(normalizeEmote(null)).toBe('Happy');
            expect(normalizeEmote(42)).toBe('Happy');
            expect(normalizeEmote('../etc/passwd')).toBe('Happy');
            expect(normalizeEmote('javascript:alert(1)')).toBe('Happy');
            expect(getEmoteStageIconPath('../evil')).toBe('assets/emotes/Happy.svg');
        });
    });

    describe('BlockSpecs & palette registration', () => {
        it('places emote right next to say in Looks palette and configures pink picture menu', () => {
            const palettes = BlockSpecs.setupPalettesDef();
            const looksPalette = palettes[2];
            const sayIdx = looksPalette.indexOf('say');
            expect(sayIdx).toBeGreaterThanOrEqual(0);
            expect(looksPalette[sayIdx + 1]).toBe('emote');

            const specs = BlockSpecs.setupBlocksSpecs();
            const spec = specs.emote;
            expect(spec).toBeDefined();
            expect(spec[0]).toBe('emote');
            expect(spec[1]).toEqual(EMOTE_BLOCK_ICONS);
            expect(spec[2]).toBe(BlockSpecs.pinkCmd);
            expect(spec[3]).toBe('m');
            expect(spec[4]).toBe('Happy');

            const desc = BlockSpecs.blockDesc({ getArgValue: () => 'Happy', blocktype: 'emote' }, { name: 'Cat' });
            expect(desc.emote).toBe('SHOW FEELING');
        });
    });

    describe('SVG assets integrity & sanitization', () => {
        it('ships valid, sanitizer-clean SVGs for all 9 stage emotes and 9 block icons', () => {
            const rootDir = path.resolve(__dirname, '..', '..');
            for (const name of EMOTE_NAMES) {
                const stageSvgPath = path.join(rootDir, 'src', 'app', 'assets', 'emotes', `${name}.svg`);
                const blockSvgPath = path.join(rootDir, 'src', 'app', 'assets', 'blockicons', `Emote_${name}.svg`);

                expect(fs.existsSync(stageSvgPath), `Missing ${stageSvgPath}`).toBe(true);
                expect(fs.existsSync(blockSvgPath), `Missing ${blockSvgPath}`).toBe(true);

                for (const [filePath, expectedViewBox] of [
                    [stageSvgPath, '0 0 48 48'],
                    [blockSvgPath, '0 0 76 66'],
                ]) {
                    const raw = fs.readFileSync(filePath, 'utf8');
                    const doc = new DOMParser().parseFromString(raw, 'text/xml');
                    const root = doc.documentElement;
                    expect(root.tagName.toLowerCase()).toBe('svg');
                    expect(root.getAttribute('viewBox')).toBe(expectedViewBox);
                    expect(root.getElementsByTagName('script').length).toBe(0);
                    expect(root.getElementsByTagName('style').length).toBe(0);
                    sanitizeSvgElement(root);
                    expect(root.childElementCount).toBeGreaterThan(0);
                }
            }
        });
    });

    describe('Prims.Emote runtime execution & Sprite bubble lifecycle', () => {
        it('opens white picture bubble, animates sprite.img without moving coordinates, and advances after beat duration', () => {
            expect(Prims.table.emote).toBe(Prims.Emote);
            const page = makePage();
            ScratchJr.stage.currentPage = page;
            const spr = createCharacter(page, 'cat1');
            spr.xcoor = 200;
            spr.ycoor = 180;
            spr.scale = 0.5;
            spr.angle = 15;
            spr.flip = false;
            spr.cx = 40;
            spr.cy = 40;
            spr.div.style.webkitTransform = 'translate3d(160px,140px, 0px)';

            const nextBlock = { blocktype: 'endstack', next: null };
            const strip = {
                spr,
                count: -1,
                waitTimer: 0,
                thisblock: { blocktype: 'emote', getArgValue: () => 'Celebrate', next: nextBlock },
            };

            Prims.Emote(strip);
            expect(strip.count).toBe(28);
            expect(spr.balloon).not.toBeNull();
            expect(spr.balloon.dataset.kind).toBe('emote');
            expect(spr.balloon.className).toBe('emote-balloon');

            const bgImg = spr.balloon.childNodes[0];
            expect(bgImg.src.startsWith('data:image/svg+xml;base64,')).toBe(true);
            const decodedSvg = Buffer.from(bgImg.src.split(',')[1], 'base64').toString('utf8');
            expect(decodedSvg).toContain('fill="#FFFFFF"');
            expect(decodedSvg).toContain('stroke="#C88ED6"');

            const iconImg = spr.balloon.querySelector('.emote-balloon-icon');
            expect(iconImg).not.toBeNull();
            expect(iconImg.src).toContain('assets/emotes/Celebrate.svg');
            expect(iconImg.classList.contains('emote-icon-celebrate')).toBe(true);

            // Reaction class lives strictly on sprite.img; coordinates and div transform stay intact
            expect(spr.img.classList.contains('emote-sprite-celebrate')).toBe(true);
            expect(spr.xcoor).toBe(200);
            expect(spr.ycoor).toBe(180);
            expect(spr.angle).toBe(15);
            expect(spr.div.style.webkitTransform).toBe('translate3d(160px,140px, 0px)');

            // Step through remaining ticks until completion
            for (let i = 0; i < 29; i++) {
                Prims.Emote(strip);
            }
            expect(strip.count).toBe(-1);
            expect(strip.thisblock).toBe(nextBlock);
            expect(spr.balloon).toBeNull();
            expect(spr.img.classList.contains('emote-sprite-celebrate')).toBe(false);
        });

        it('clears active emote reaction when openBalloon (Say), goHome, clearEffects, or previewEmote cancellation runs', () => {
            vi.useFakeTimers();
            const page = makePage();
            ScratchJr.stage.currentPage = page;
            const spr = createCharacter(page, 'cat2');
            spr.xcoor = 100;
            spr.ycoor = 150;
            spr.scale = 0.5;
            spr.cx = 30;
            spr.cy = 30;
            spr.homex = 100;
            spr.homey = 150;
            spr.homescale = 0.5;
            spr.homeshown = true;
            spr.homeflip = false;

            // 1. Live preview auto-closes after duration
            spr.previewEmote('Love', 900);
            expect(spr.balloon).not.toBeNull();
            expect(spr.img.classList.contains('emote-sprite-love')).toBe(true);
            vi.advanceTimersByTime(900);
            expect(spr.balloon).toBeNull();
            expect(spr.img.classList.contains('emote-sprite-love')).toBe(false);

            // 2. openBalloon replaces active emote and cancels preview timer
            spr.previewEmote('Sleepy', 900);
            expect(spr.img.classList.contains('emote-sprite-sleepy')).toBe(true);
            spr.openBalloon('Hello!');
            expect(spr.img.classList.contains('emote-sprite-sleepy')).toBe(false);
            expect(spr.balloon.dataset.kind).toBeUndefined();
            vi.advanceTimersByTime(1000);
            expect(spr.balloon).not.toBeNull();

            // 3. goHome closes balloon & clears emote class
            spr.openEmoteBalloon('Idea');
            expect(spr.img.classList.contains('emote-sprite-idea')).toBe(true);
            spr.goHome();
            expect(spr.balloon).toBeNull();
            expect(spr.img.classList.contains('emote-sprite-idea')).toBe(false);

            // 4. Partial Object.create(Sprite.prototype) mocks remain safe
            const partial = Object.create(Sprite.prototype);
            expect(() => partial.closeBalloon()).not.toThrow();
            expect(() => partial.clearEmoteReaction()).not.toThrow();
        });
    });

    describe('3x3 Pink Menu, idle preview on pick, and serialization', () => {
        it('opens a pink 3x3 menu for emote blocks and previews only when idle', () => {
            const page = makePage();
            ScratchJr.stage.currentPage = page;
            const spr = createCharacter(page, 'cat3');
            const previewSpy = vi.spyOn(spr, 'previewEmote').mockImplementation(() => {});

            const block = spr.code.recreateStrip([['emote', 'Happy', 0, 0]])[0];
            expect(block).toBeInstanceOf(Block);
            expect(block.arg.argValue).toBe('Happy');

            Menu.openDropDown(block.div, block.arg.closePictureMenu);
            expect(Menu.openMenu).not.toBeNull();
            expect(Menu.openMenu.className).toBe('menustyle pink');
            expect(Menu.openMenu.style.width).toBe('150px');
            expect(Menu.openMenu.style.height).toBe('150px');
            expect(Menu.openMenu.querySelectorAll('.ddchoice')).toHaveLength(9);

            // When userStart is true (running), selecting an emote updates value without idle preview
            ScratchJr.userStart = true;
            const evt1 = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
            block.arg.closePictureMenu(evt1, Menu.openMenu, block.div, 'Emote_Love');
            expect(block.arg.argValue).toBe('Love');
            expect(block.arg.icon).toBe('Emote_Love');
            expect(previewSpy).not.toHaveBeenCalled();

            // When idle (userStart false and runtime inactive), selecting triggers live preview
            ScratchJr.userStart = false;
            Menu.openDropDown(block.div, block.arg.closePictureMenu);
            const evt2 = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
            block.arg.closePictureMenu(evt2, Menu.openMenu, block.div, 'Emote_Idea');
            expect(block.arg.argValue).toBe('Idea');
            expect(previewSpy).toHaveBeenCalledTimes(1);
            expect(previewSpy).toHaveBeenCalledWith('Idea');

            // Serialization round-trip via Project.encodeStrip & Scripts.recreateBlock
            const encoded = Project.encodeStrip(block);
            expect(encoded[0][0]).toBe('emote');
            expect(encoded[0][1]).toBe('Idea');

            const restored = spr.code.recreateBlock(encoded[0]);
            expect(restored.arg.argValue).toBe('Idea');
            expect(restored.arg.icon).toBe('Emote_Idea');
        });
    });
});
