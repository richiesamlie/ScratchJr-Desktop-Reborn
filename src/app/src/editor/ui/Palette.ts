///////////////////////////////////
//  Blocks Categories Palettes
///////////////////////////////////

import ScratchJr from '../ScratchJr';
import Block from '../blocks/Block';
import BlockSpecs from '../blocks/BlockSpecs';
import { normalizeNote } from '../blocks/Notes';
import ScriptsPane from './ScriptsPane';
import Undo from './Undo';
import { getModelRefAs, hasModelRef } from '../modelRegistry';
import PlatformBridge from '../../platform/PlatformBridge';
import MediaLib from '../../platform/MediaLib';
import Events from '../../utils/Events';
import type Scripts from '../ui/Scripts.js';
import type Sprite from '../engine/Sprite';
import type Page from '../engine/Page';
import type {EncodedStrip} from './Project';
import Rectangle from '../../geom/Rectangle';
import DrawPath from '../../utils/DrawPath';
import ScratchAudio from '../../utils/ScratchAudio';
import XylophoneSynth from '../../utils/XylophoneSynth';
import Record from './Record';
import SoundPicker from './SoundPicker';
import {frame, gn, localx, newHTML, scaleMultiplier, newDiv,
    setProps, globalx, localy, globaly, drawScaled, newCanvas,
    setCanvasSize, hitRect, writeText, getStringSize} from '../../utils/lib';


let blockscale = 0.75;
let numcat = 0; // getter
let betweenblocks: number | null = null; // Set in setup()
let blockdy = 5;
let timeoutid: NodeJS.Timeout | null = null;
let helpballoon: (HTMLCanvasElement & { icon?: unknown }) | null = null;
let dxblocks = 10;

export default class Palette {
    static blockdx: number;

    static get numcat () {
        return numcat;
    }

    static get helpballoon () {
        return helpballoon;
    }

    static set helpballoon (newHelpballoon) {
        helpballoon = newHelpballoon;
    }

    static setup (parent: HTMLElement) {
        blockscale *= scaleMultiplier;
        blockdy *= scaleMultiplier;
        Palette.blockdx *= scaleMultiplier; // XXX
        betweenblocks = 90 * blockscale;
        Palette.createCategorySelectors(parent);
        var div = newHTML('div', 'palette', parent);
        div.setAttribute('id', 'palette');
        div.onmousedown = function (evt: MouseEvent) {
            Palette.paletteMouseDown(evt);
        };
        div.onpointerdown = function (evt: PointerEvent) {
            if (evt.isPrimary && (evt.pointerType === 'touch' || evt.pointerType === 'pen')) {
                if ((evt.target as HTMLElement | null)?.closest?.('.recordslot')) {
                    return;
                }
                evt.preventDefault();
                Palette.paletteMouseDown(evt);
            }
        };
        var pc = newHTML('div', 'papercut', parent);
        newHTML('div', 'withstyle', pc);
    }

    static createCategorySelectors (parent: HTMLElement) {
        var sel = newHTML('div', 'categoryselector', parent);
        sel.setAttribute('id', 'selectors');
        sel.setAttribute('role', 'tablist');
        sel.setAttribute('aria-label', 'Block Categories');
        var bkg = newHTML('div', 'catbkg', sel);
        newHTML('div', 'catimage', bkg);
        var leftPx = 15 * scaleMultiplier;
        var widthPx = 54 * scaleMultiplier;
        for (var i = 0; i < BlockSpecs.categories.length; i++) {
            Palette.createSelector(sel, i, leftPx + i * widthPx, 0, BlockSpecs.categories[i]);
        }
    }

    static paletteMouseDown (e: MouseEvent & { touches?: TouchList }) {
        if (('isPrimary' in e && !(e as PointerEvent).isPrimary) || (e.touches && e.touches.length > 1)) {
            return;
        }
        if (ScratchJr.onHold) {
            return;
        }
        e.preventDefault();
        ScratchJr.blur();
        var pal = gn('palette')!;
        var spt = Events.getTargetPoint(e);
        var pt = {
            x: localx(pal, spt.x),
            y: localy(pal, spt.y)
        };
        for (var i = 0; i < pal.childElementCount; i++) {
            var ths = pal.childNodes[i] as HTMLElement;
            if (!hitRect(ths, pt)) {
                continue;
            }
            if (ths.id === 'addsoundslot') {
                if (typeof e.stopPropagation === 'function') {
                    e.stopPropagation();
                }
                ScratchJr.clearSelection();
                SoundPicker.open();
                return;
            }
            if (ths.id === 'recordslot' || ths.className === 'recordslot') {
                Palette.recordSound(e);
                return;
            }
            if (!hasModelRef(ths)) {
                continue;
            }
            if (ScratchJr.shaking && (ScratchJr.shaking == ths)) {
                Palette.removeSound(ths);
            } else {
                Events.startDrag(e, ths, Palette.prepareForDrag, Palette.dropBlockFromPalette, ScriptsPane.draggingBlock, Palette.showHelp, Palette.startShaking);
            }
        }
        ScratchJr.clearSelection();
    }

    static removeSound (ths: HTMLElement) {
        ScratchAudio.sndFX('cut.wav');
        var blk = getModelRefAs<Block>(ths, 'block')!;
        var arg = blk.getArgValue();
        var spr = ScratchJr.getSprite() as Sprite;
        if (!spr) {
            return;
        }
        var page = getModelRefAs<Page>(spr.div.parentNode as HTMLElement, 'page')!;
        var sounds = spr.sounds.concat();
        var indx = (typeof arg === 'number' && !Number.isNaN(arg)) ? arg : sounds.indexOf(String(arg));
        if (indx < 0 || indx >= sounds.length) {
            return;
        }
        var deletedSound = sounds[indx];
        sounds.splice(indx, 1);
        spr.sounds = sounds;
        // recreate the sprite scripts to make sure deleted sound is properly treated
        var sprdata = spr.getData();
        var div = gn(spr.id + '_scripts')!;
        while (div.childElementCount > 0) {
            div.removeChild(div.childNodes[0]);
        }
        var sc = getModelRefAs<Scripts>(div, 'scripts')!;
        var list = sprdata.scripts as EncodedStrip[];
        for (var j = 0; j < list.length; j++) {
            sc.recreateStrip(list[j]);
        }
        Undo.record({
            action: 'deletesound',
            who: spr.id,
            where: page.id,
            sound: deletedSound
        });
        ScratchJr.storyStart('Palette.removeSound'); // Record a change for sample projects in story-starter mode

        Palette.selectCategory(3);
    }

    static showHelp (e: Event | null, b: HTMLElement) {
        var block = getModelRefAs<Block>(b, 'block')!;
        if (block.blocktype === 'playnote') {
            XylophoneSynth.playNote(normalizeNote(block.getArgValue()));
        }
        var help = BlockSpecs.blockDesc(block, ScratchJr.getSprite()) as { [key: string]: string };
        var str = help[block.blocktype];
        if (!str) {
            return;
        }
        Palette.openPaletteBalloon(b, str);
        timeoutid = setTimeout(Palette.closeHelpBalloon, 2000);
    }

    static startShaking (b: HTMLElement) {
        if (!hasModelRef(b)) {
            return;
        }
        var blk = getModelRefAs<Block>(b, 'block')!;
        var isCustomSound = blk.blocktype == 'playusersnd' || (blk.blocktype == 'playsnd' && blk.getArgValue() != 'pop.mp3');
        if (!isCustomSound) {
            Palette.showHelp(null, b); return;
        }
        ScratchJr.shaking = b;
        ScratchJr.stopShaking = Palette.stopShaking;
        b.setAttribute('class', 'shakeme');
        newHTML('div', 'deletesound', b);
    }

    static stopShaking (b: HTMLElement) {
        if (!hasModelRef(b)) {
            return;
        }
        ScratchJr.shaking = undefined;
        ScratchJr.stopShaking = undefined;
        b.setAttribute('class', '');
        var ic = b.childNodes[b.childElementCount - 1] as HTMLElement;
        if (ic.getAttribute('class') == 'deletesound') {
            b.removeChild(ic);
        }
    }

    static openPaletteBalloon (obj: HTMLElement, label: string) {
        if (helpballoon) {
            Palette.closeHelpBalloon();
        }
        var fontSize = Math.floor(14 * window.devicePixelRatio * scaleMultiplier);
        var w = window.devicePixelRatio * 80 * scaleMultiplier;
        var h = window.devicePixelRatio * 36 * scaleMultiplier;
        var dy = globaly(obj) - 36 * scaleMultiplier;
        helpballoon = newCanvas(frame, 0, dy, w, h, {
            position: 'absolute',
            zIndex: 1000
        });
        helpballoon!.icon = obj;
        var ctx = helpballoon!.getContext('2d')!;
        w = 16 * window.devicePixelRatio * scaleMultiplier
            + getStringSize(ctx, 'bold ' + fontSize + 'px ' + window.Settings!.paletteBalloonFont, label).width;
        if (w < 36 * scaleMultiplier) {
            w = 36 * scaleMultiplier;
        }
        var dx = (globalx(obj) + (obj.offsetWidth / 2)) * window.devicePixelRatio - (w / 2);
        setCanvasSize(helpballoon, w, h);
        setProps(helpballoon!.style, {
            position: 'absolute',
            webkitTransform: 'translate(' + (-w / 2) + 'px, ' + (-h / 2) + 'px) '
                + 'scale(' + (1 / window.devicePixelRatio) + ') translate(' + (dx + (w / 2)) + 'px, ' + (h / 2) + 'px)'
        });
        Palette.drawBalloon(helpballoon!.getContext('2d')!, w, h);
        writeText(ctx, 'bold ' + fontSize + 'px ' + window.Settings!.paletteBalloonFont, 'white', label, 21 * window.devicePixelRatio * scaleMultiplier, 8 * window.devicePixelRatio * scaleMultiplier);
    }

    static hide () {
        const blocksPaletteFirst = gn('blockspalette')!.childNodes[0] as HTMLElement;
        const blocksPaletteSecond = gn('blockspalette')!.childNodes[1] as HTMLElement;
        blocksPaletteFirst.style.display = 'none';
        blocksPaletteSecond.style.display = 'none';
    }

    static show () {
        const showFirst = gn('blockspalette')!.childNodes[0] as HTMLElement;
        const showSecond = gn('blockspalette')!.childNodes[1] as HTMLElement;
        showFirst.style.display = 'inline-block';
        showSecond.style.display = 'inline-block';
    }


    static closeHelpBalloon () {
        if (timeoutid) {
            clearTimeout(timeoutid);
        }
        if (helpballoon) {
            helpballoon.parentNode!.removeChild(helpballoon);
        }
        helpballoon = null;
        timeoutid = null;
    }

    static drawBalloon (ctx: CanvasRenderingContext2D, w: number, h: number) {
        var curve = 4;
        var path = [
            ['M', 0, curve], ['q', 0, -curve, curve, -curve], ['h', w - curve * 2],
            ['q', curve, 0, curve, curve], ['v', h - 11 - curve * 2], ['q', 0, curve, -curve, curve],
            ['h', -(w / 2) + curve + 11], ['l', -11, 11], ['l', -11, -11], ['h', -(w / 2) + curve + 11],
            ['q', -curve, 0, -curve, -curve], ['z']
        ];
        ctx.clearRect(0, 0, Math.max(ctx.canvas.width, w), Math.max(ctx.canvas.height, h));
        ctx.fillStyle = '#4682B5';
        ctx.lineWidth = 2;
        //ctx.strokeStyle = 'rgba(242,243,242,0.4)';
        ctx.beginPath();
        DrawPath.render(ctx, path);
        ctx.fill();
    //  ctx.stroke();
    }

    static prepareForDrag (e: MouseEvent) {
        e.preventDefault();
        ScratchAudio.sndFX('grab.wav');
        if (!ScratchJr.runtime.inactive()) {
            ScratchJr.stopStrips();
        }
        var sc = getModelRefAs<Scripts>(ScratchJr.getActiveScript(), 'scripts')!;
        sc.flowCaret = null;
        var pt = Events.getTargetPoint(e);
        Events.dragmousex = pt.x;
        Events.dragmousey = pt.y;
        if (!Events.dragthumbnail.parentNode) { // palette has been removed programatically
            Events.dragthumbnail = Palette.getBlockNamed(getModelRefAs<Block>(Events.dragthumbnail, 'block')!.blocktype) as HTMLElement;
            if (!Events.dragthumbnail) {
                Events.cancelAll();
                return;
            }
        }
        var mx = Events.dragmousex - frame.offsetLeft - localx(Events.dragthumbnail, Events.dragmousex);
        var my = Events.dragmousey - frame.offsetTop - localy(Events.dragthumbnail, Events.dragmousey);
        const dragOwner = getModelRefAs<Block>(Events.dragthumbnail, 'block')!;
        Events.dragcanvas = dragOwner.duplicateBlock(mx, my, sc.spr).div;
        Events.dragcanvas.style.zIndex = String(ScratchJr.dragginLayer);
        Events.dragDiv.appendChild(Events.dragcanvas);
        // Events.dragcanvas.owner.lift();
        sc.dragList = [getModelRefAs<Block>(Events.dragcanvas, 'block')!];
        sc.prepareCaret(getModelRefAs<Block>(Events.dragcanvas, 'block')!);
    }

    static getBlockNamed (str: string) {
        var pal = gn('palette')!;
        for (var i = 0; i < pal.childElementCount; i++) {
            const owner = getModelRefAs<Block>(pal.childNodes[i] as HTMLElement, 'block')!;
            if (owner.blocktype == str) {
                return pal.childNodes[i];
            }
        }
        return null;
    }

    static createSelector (parent: HTMLElement, n: number, dx: number, dy: number, spec: (HTMLImageElement | string)[]) {
        var pxWidth = 51 * scaleMultiplier;
        var pxHeight = 57 * scaleMultiplier;
        var div = newDiv(parent, dx, dy, pxWidth, pxHeight, {
            position: 'absolute'
        });
        div.index = n;
        div.setAttribute('role', 'tab');
        div.setAttribute('tabindex', n === 0 ? '0' : '-1');
        div.setAttribute('aria-selected', n === 0 ? 'true' : 'false');
        var catNames = ['Start', 'Motion', 'Looks', 'Sound', 'Flow', 'End'];
        if (catNames[n]) {
            div.setAttribute('aria-label', catNames[n]);
        }
        var officon = (spec[1] as HTMLImageElement).cloneNode(true) as HTMLImageElement;
        officon.width = pxWidth;
        officon.height = pxHeight;
        div.appendChild(officon);
        setProps(officon.style, {
            position: 'absolute',
            zIndex: 6,
            visibility: 'visible'
        });
        var onicon = (spec[0] as HTMLImageElement).cloneNode(true) as HTMLImageElement;
        onicon.width = pxWidth;
        onicon.height = pxHeight;
        div.appendChild(onicon);
        div.bkg = spec[2] as string;
        setProps(onicon.style, {
            position: 'absolute',
            zIndex: 8,
            visibility: 'hidden'
        });
        div.onmousedown = function (evt) {
            Palette.clickOnCategory(evt);
        };
        div.onpointerdown = function (evt: PointerEvent) {
            if (evt.isPrimary && (evt.pointerType === 'touch' || evt.pointerType === 'pen')) {
                evt.preventDefault();
                Palette.clickOnCategory(evt);
            }
        };
        div.onkeydown = function (evt: KeyboardEvent) {
            if (evt.key === 'ArrowRight' || evt.key === 'ArrowLeft') {
                evt.preventDefault();
                var delta = evt.key === 'ArrowRight' ? 1 : -1;
                var count = BlockSpecs.categories.length;
                var nextIdx = (n + delta + count) % count;
                var nextDiv = parent.childNodes[nextIdx + 1] as HTMLElement;
                if (nextDiv) {
                    nextDiv.focus();
                    Palette.selectCategory(nextIdx);
                }
            } else if (evt.key === 'Enter' || evt.key === ' ') {
                evt.preventDefault();
                Palette.selectCategory(n);
            }
        };
    }

    static clickOnCategory (e: Event) {
        if (!e) {
            return;
        }
        e.preventDefault();
        ScratchJr.unfocus(e);
        var t = e.target as HTMLElement;
        ScratchAudio.sndFX('keydown.wav');
        var index = t.parentNode ? (t.parentNode as HTMLElement).index! : 2;
        Palette.selectCategory(index);
    }

    static selectCategory (n: number) {
        var div = gn('selectors')!;
        // set the icons for text or sprite
        numcat = n;
        var currentSel = div.childNodes[n + 1];
        for (var i = 1; i < div.childElementCount; i++) {
            var sel = div.childNodes[i] as HTMLElement;
            const selFirst = sel.childNodes[0] as HTMLElement;
            const selSecond = sel.childNodes[1] as HTMLElement;
            var isCurrent = (sel.index == n);
            selFirst.style.visibility = isCurrent ? 'hidden' : 'visible';
            selSecond.style.visibility = isCurrent ? 'visible' : 'hidden';
            sel.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
            sel.setAttribute('tabindex', isCurrent ? '0' : '-1');
        }
        var pal = gn('palette')!;
        var isClassic = typeof document !== 'undefined' && document.documentElement?.dataset?.theme === 'classic';
        var catColor = (currentSel as HTMLElement).bkg!;
        if (isClassic) {
            gn('blockspalette')!.style.background = catColor;
            pal.style.background = '';
        } else {
            gn('blockspalette')!.style.background = '';
            pal.style.background = catColor;
        }
        while (pal.childElementCount > 0) {
            pal.removeChild(pal.childNodes[0]);
        }
        if (!ScratchJr.stage || !ScratchJr.stage.currentPage || !ScratchJr.getSprite()) {
            return;
        }
        var list = (BlockSpecs.palettes[n]).concat();
        var sprSounds = (n == 3) ? ((ScratchJr.getSprite() as Sprite).sounds || []) : [];
        var extraSlots = (n == 3)
            ? (sprSounds.length + (sprSounds.length < 6 ? ((Record.available ? 1 : 0) + 1) : 0))
            : 0;
        var bpWidth = gn('blockspalette')?.offsetWidth || 0;
        var availWidth = bpWidth > 500
            ? Math.max(380, (pal.offsetWidth || (bpWidth - (498 * scaleMultiplier))) - (28 * scaleMultiplier))
            : 9999;
        var dxStart = isClassic ? dxblocks : Math.round(18 * scaleMultiplier);
        var activeBlockY = isClassic ? blockdy : Math.round(5 * scaleMultiplier);
        var rawSpan = dxStart;
        for (var m = 0; m < list.length; m++) {
            rawSpan += (list[m] == 'space') ? (30 * blockscale) : betweenblocks!;
        }
        rawSpan += extraSlots * betweenblocks!;
        var minFitRatio = (n == 3) ? 0.68 : 0.75;
        var fitRatio = (rawSpan > availWidth) ? Math.max(minFitRatio, availWidth / rawSpan) : 1;
        var comfortRatio = (!isClassic && rawSpan < availWidth)
            ? Math.min(1.16, Math.max(1.0, (availWidth * 0.82) / Math.max(1, rawSpan)))
            : fitRatio;
        var stepBetween = betweenblocks! * comfortRatio;
        var activeBlockScale = blockscale * Math.max(n == 3 ? 0.72 : 0.84, fitRatio);
        var dx = dxStart;
        for (var k = 0; k < list.length; k++) {
            if (list[k] == 'space') {
                dx += 30 * blockscale * comfortRatio;
            } else {
                var newb = Palette.newScaledBlock(pal, list[k],
                    ((list[k] == 'repeat') ? 0.65 * scaleMultiplier * Math.max(0.84, fitRatio) : activeBlockScale), dx, activeBlockY);
                newb.lift();
                dx += stepBetween;
            }
        }
        if ((n == (BlockSpecs.categories.length - 1)) && (ScratchJr.stage.pages.length > 1)) {
            dx += 30;
            Palette.addPagesBlocks(dx);
        }
        if (n == 3) {
            Palette.addSoundsBlocks(dx, stepBetween, activeBlockScale, activeBlockY);
        }
    }

    static reset () {
        if (numcat == (BlockSpecs.categories.length - 1)) {
            Palette.selectCategory(BlockSpecs.categories.length - 1);
        }
        if (numcat == 3) {
            Palette.selectCategory(3);
        }
    }

    static addPagesBlocks (dx: number) {
        var pal = gn('palette')!;
        var spec = BlockSpecs.defs.gotopage as unknown[];
        for (var i = 0; i < ScratchJr.stage.pages.length; i++) {
            if (ScratchJr.stage.pages[i].id == ScratchJr.stage.currentPage.id) {
                continue;
            }
            spec[4] = i + 1;
            var newb = Palette.newScaledBlock(pal, 'gotopage', blockscale, dx, blockdy);
            newb.lift();
            dx += betweenblocks! + 5;
        }
    }

    static addSoundsBlocks (dx: number, step = betweenblocks!, bscale = blockscale, by = blockdy) {
        var pal = gn('palette')!;
        var spr = ScratchJr.getSprite() as Sprite;
        var list = spr ? spr.sounds : [];
        var libSounds = Array.isArray(MediaLib.sounds) ? MediaLib.sounds : [];
        var newb;
        
        for (var i = 0; i < list.length; i++) {
            var op = (libSounds.indexOf(list[i]) < 0) ? 'playusersnd' : 'playsnd';
            var val = (libSounds.indexOf(list[i]) < 0) ? i : list[i];
            newb = Palette.addBlockSound(pal, op, val, dx, by, bscale);
            newb.lift();
            dx += step;
        }
        if (list.length < 6) {
            var slotW = newb ? newb.div.offsetWidth : Math.round(76 * bscale);
            var slotH = newb ? newb.div.offsetHeight : Math.round(66 * bscale);
            if (Record.available) {
                Palette.drawRecordSound(slotW, slotH, dx, by);
                dx += step;
            }
            Palette.drawAddSound(slotW, slotH, dx, by);
        }
    }

    static addBlockSound (parent: HTMLElement, op: string, val: string | number, dx: number, dy: number, bscale = blockscale) {
        var spec = BlockSpecs.defs[op] as unknown[];
        var old = spec[4];
        spec[4] = val;
        var newb = Palette.newScaledBlock(parent, op, bscale, dx, dy);
        spec[4] = old;
        return newb;
    }

    static drawRecordSound (w: number, h: number, dx: number, dy = 6 * scaleMultiplier) {
        var pal = gn('palette')!;
        var div = newDiv(pal, dx, 0, w, h, {
            top: dy + 'px'
        });
        div.setAttribute('id', 'recordslot');
        div.className = 'recordslot';
        div.style.cursor = 'pointer';
        div.setAttribute('title', 'Record or import sound');
        var cnv = newCanvas(div, 0, 0, div.offsetWidth * window.devicePixelRatio, div.offsetHeight * window.devicePixelRatio, {
                webkitTransform: 'translate('
                + (-div.offsetWidth * window.devicePixelRatio / 2) + 'px, '
                + (-div.offsetHeight * window.devicePixelRatio / 2) + 'px) '
                + 'scale(' + (1 / window.devicePixelRatio) + ') translate('
                + (div.offsetWidth * window.devicePixelRatio / 2) + 'px, '
                + (div.offsetHeight * window.devicePixelRatio / 2) + 'px)'
            }
        );
        if (BlockSpecs.mic && BlockSpecs.mic.complete) {
            drawScaled(BlockSpecs.mic, cnv);
        } else if (BlockSpecs.mic) {
            BlockSpecs.mic.onload = function () {
                drawScaled(BlockSpecs.mic, cnv);
            };
        }
        div.onmousedown = function (evt: MouseEvent) {
            Palette.recordSound(evt);
        };
        div.ontouchend = function (evt: TouchEvent) {
            Palette.recordSound(evt);
        };
    }

    static drawAddSound (w: number, h: number, dx: number, dy = 6 * scaleMultiplier) {
        var pal = gn('palette')!;
        var div = newDiv(pal, dx, 0, w, h, {
            top: dy + 'px'
        });
        div.setAttribute('id', 'addsoundslot');
        div.className = 'recordslot';
        div.style.cursor = 'pointer';
        div.setAttribute('title', 'Choose sound from library');
        var cnv = newCanvas(div, 0, 0, div.offsetWidth * window.devicePixelRatio, div.offsetHeight * window.devicePixelRatio, {
                webkitTransform: 'translate('
                + (-div.offsetWidth * window.devicePixelRatio / 2) + 'px, '
                + (-div.offsetHeight * window.devicePixelRatio / 2) + 'px) '
                + 'scale(' + (1 / window.devicePixelRatio) + ') translate('
                + (div.offsetWidth * window.devicePixelRatio / 2) + 'px, '
                + (div.offsetHeight * window.devicePixelRatio / 2) + 'px)'
            }
        );
        if (BlockSpecs.addsound && BlockSpecs.addsound.complete) {
            drawScaled(BlockSpecs.addsound, cnv);
        } else if (BlockSpecs.addsound) {
            BlockSpecs.addsound.addEventListener('load', function () {
                drawScaled(BlockSpecs.addsound, cnv);
            }, { once: true });
        }
        div.onmousedown = function (evt: MouseEvent) {
            if (evt) {
                evt.preventDefault();
                evt.stopPropagation();
            }
            ScratchJr.clearSelection();
            SoundPicker.open();
        };
        div.ontouchend = function (evt: TouchEvent) {
            if (evt) {
                evt.preventDefault();
                evt.stopPropagation();
            }
            ScratchJr.clearSelection();
            SoundPicker.open();
        };
    }

    static recordSound (e?: MouseEvent | TouchEvent) {
        if (e) {
            if (typeof e.preventDefault === 'function') {
                e.preventDefault();
            }
            if (typeof e.stopPropagation === 'function') {
                e.stopPropagation();
            }
        }
        ScratchJr.clearSelection();
        Record.appear();
    }

    // move to scratch jr app
    static getLandingPlace (el: HTMLElement, e: MouseEvent | TouchEvent | null, scale?: number) {
        scale = typeof scale !== 'undefined' ? scale : 1;
        var sc = getModelRefAs<Scripts>(ScratchJr.getActiveScript(), 'scripts')!;
        var pt = e ? Events.getTargetPoint(e) : null;
        if (pt && !pt.x) {
            pt = null;
        }
        var box = new Rectangle(el.left! / scale, el.top! / scale, el.offsetWidth / scale, el.offsetHeight / scale);
        var box2 = new Rectangle(globalx(gn('palette')!), globaly(gn('palette')!), gn('palette')!.offsetWidth, gn('palette')!.offsetHeight);
        if ((sc.flowCaret != null) && ((sc.flowCaret.prev != null)
            || (sc.flowCaret.next != null) || (sc.flowCaret.inside != null))) {
            return 'scripts';
        }
        if (box2.overlapElemBy(box, 0.66) && box2.hitRect({x: el.left! / scale, y: el.top! / scale})) {
            return 'palette';
        }
        if (pt && box2.hitRect(pt)) {
            return 'palette';
        }
        var scriptsEl = gn('scripts')!;
        var scriptsBox = new Rectangle(globalx(scriptsEl), globaly(scriptsEl), scriptsEl.offsetWidth, scriptsEl.offsetHeight);
        if (pt && scriptsBox.hitRect(pt)) {
            return 'scripts';
        }
        if (Palette.overlapsWith(gn('blockspalette')!, box)) { /*bugfix - returning to blocks palette should delete block*/
            var blockCenterY = (el.top! / scale) + (el.offsetHeight / scale) / 2;
            if (blockCenterY < globaly(scriptsEl)) {
                return 'palette';
            }
            return 'scripts';
        }
        if (Palette.overlapsWith(gn('scripts')!, box)) {
            return 'scripts';
        }
        if (Palette.overlapsWith(gn('library')!, box)) {
            return 'library';
        }
        if (Palette.overlapsWith(gn('pages')!, box)) {
            return 'pages';
        }
        return null;
    }

    static overlapsWith (el: HTMLElement, box: Rectangle) {
        var box2 = new Rectangle(globalx(el), globaly(el), el.offsetWidth, el.offsetHeight);
        return box.intersects(box2);
    }

    static getHittedThumb (el: HTMLElement, div: HTMLElement, scale?: number) {
        scale = typeof scale !== 'undefined' ? scale : 1;
        var box1 = new Rectangle(el.left! / scale, el.top! / scale, el.offsetWidth / scale, el.offsetHeight / scale);
        var area = 0;
        var res = null;
        var dh = (div.parentNode as HTMLElement).scrollTop;
        for (var i = 0; i < div.childElementCount; i++) {
            var node = div.childNodes[i] as HTMLElement;
            if (node.nodeName == 'FORM') {
                continue;
            }
            var box2 = new Rectangle(globalx(node), globaly(node) - dh, node.offsetWidth, node.offsetHeight);
            var boxi = box1.intersection(box2);
            var a = boxi.width * boxi.height;
            if (a > area) {
                area = a;
                res = node;
            }
        }
        return res;
    }

    //////////////////////////////////////
    //  Palette Block
    /////////////////////////////////////

    static newScaledBlock (parent: HTMLElement, op: string, scale: number, dx: number, dy: number) {
        var bbx = new Block(BlockSpecs.defs[op], true, scale);
        setProps(bbx.div.style, {
            position: 'absolute',
            left: dx + 'px',
            top: dy + 'px'
        });
        parent.appendChild(bbx.div);
        return bbx;
    }

    static dropBlockFromPalette (e: MouseEvent | TouchEvent, element: HTMLElement) {
        e.preventDefault();
        switch (Palette.getLandingPlace(element, e)) {
        case 'scripts':
            PlatformBridge.analyticsEvent('editor', 'new_block', getModelRefAs<Block>(element, 'block')!.blocktype);
            var sc = ScratchJr.getActiveScript();
            var dx = localx(sc, element.left!);
            var dy = localy(sc, element.top!);
            ScriptsPane.blockDropped(sc, dx, dy);
            const activeScripts = getModelRefAs<Scripts>(ScratchJr.getActiveScript(), 'scripts')!;
            var spr = activeScripts.spr;
            const parentPage = getModelRefAs<Page>(spr.div.parentNode as HTMLElement, 'page')!;
            Undo.record({
                action: 'scripts',
                where: parentPage.id,
                who: spr.id
            });
            // Record a change for sample projects in story-starter mode
            ScratchJr.storyStart('Palette.dropBlockFromPalette');
            break;
        default:
            getModelRefAs<Scripts>(ScratchJr.getActiveScript(), 'scripts')!.deleteBlocks();
            break;
        }
        getModelRefAs<Scripts>(ScratchJr.getActiveScript(), 'scripts')!.dragList = [];
    }
}