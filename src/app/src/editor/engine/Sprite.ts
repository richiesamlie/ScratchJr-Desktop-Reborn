////////////////////////////////////////////////////////////
// Sprites
// Loading and Creation Strategy
//  a. Set data variables
//  b. Load SVG as IMG
//  c. Load SVG as text
//  d. Create Mask for pixel detection and cache it on the browser
////////////////////////////////////////////////////////////

import { enginePorts } from './ports';
import { getModelRefAs, setModelRef } from '../modelRegistry';
import BlockSpecs from '../blocks/BlockSpecs';
import { EMOTE_ANIMATIONS, getEmoteStageIconPath, normalizeEmote } from '../blocks/Emotes';
import {
    CRAYON_COLORS,
    RAINBOW_DEG_PER_PX,
    RAINBOW_DOT_STEP_DEG,
    type CrayonMode,
    getCrayonStrokeWidth,
    getRainbowCssColor,
    isDrawableCrayonMode,
    normalizeCrayonMode,
} from '../blocks/Crayons';
import { getNoteSpec, normalizeNote } from '../blocks/Notes';
import PlatformBridge from '../../platform/PlatformBridge';
import IO from '../../platform/IO';
import MediaLib from '../../platform/MediaLib';
import SVG2Canvas from '../../utils/SVG2Canvas';
import SVGTools from '../../painteditor/SVGTools';
import Rectangle from '../../geom/Rectangle';
import Events from '../../utils/Events';
import Localization from '../../utils/Localization';
import ScratchAudio from '../../utils/ScratchAudio';
import type Scripts from '../ui/Scripts';
import {newHTML, newDiv, newP, gn,
    DEGTOR, getIdFor, setProps, isDesktop,
    fitInRect, setCanvasSize,
    globaly, globalx, rgbToHex, utf8ToBase64, base64ToUtf8} from '../../utils/lib';
import { sanitizeSvgElement } from '../../utils/svgSanitizer';
import type Stage from './Stage';
import type Page from './Page';
import type Thread from './Thread';

// Named-form access: namedForms.activetextbox etc.
const namedForms = document.forms as unknown as {
    activetextbox: HTMLFormElement & { typing: HTMLInputElement };
};

export default class Sprite {
    // Instance state — populated from project attrs and during asset load
    div!: HTMLElement;
    img!: HTMLImageElement;
    originalImg!: HTMLImageElement;
    svg!: Element;
    code!: Scripts;
    id!: string;
    md5!: string;
    name!: string;
    type!: string;
    sounds!: string[];
    threads!: Thread[];
    borderOn!: boolean;
    outline!: HTMLCanvasElement;
    scale!: number;
    defaultScale!: number;
    xcoor!: number;
    ycoor!: number;
    w!: number;
    h!: number;
    cx!: number;
    cy!: number;
    angle!: number;
    dirx!: number;
    diry!: number;
    speed!: number;
    shown!: boolean;
    flip!: boolean;
    homex!: number;
    homey!: number;
    homescale!: number;
    homeshown!: boolean;
    homeflip!: boolean;
    colorEffect: number = 0;
    fadeEffect: number = 0;
    trailMode: CrayonMode = 'Off';
    trailHue: number = 0;
    str!: string;
    fontsize!: number;
    fontFamily?: string;
    color!: string;
    border!: HTMLCanvasElement;
    balloon: HTMLElement | null = null;
    emoteClass: string | null = null;
    emotePreviewTimer: ReturnType<typeof setTimeout> | null = null;
    noteParticles: HTMLElement[] = [];
    noteBopTimer: ReturnType<typeof setTimeout> | null = null;
    noteParticleToggle: number = 0;
    page!: Page;
    watermark!: Element;
    thumbnail!: HTMLElement;
    oldvalue!: string;
    readOnly!: boolean;

    constructor (attr: Record<string, unknown>, whenDone?: (spr: Sprite) => void) {
        if (attr.type == 'sprite') {
            this.createSprite(attr.page as Page, attr.md5 as string, attr.id as string, attr, whenDone);
        } else {
            this.createText(attr, whenDone);
        }
    }

    createSprite (page: Page, md5: string, id: string, attr: Record<string, unknown>, fcn?: (spr: Sprite) => void) {
        enginePorts().storyStart('Sprite.prototype.createSprite');
        this.div = document.createElement('div');
        setProps(this.div.style, {
            position: 'absolute',
            left: '0px',
            top: '0px'
        });
        //document.createElement('img');
        setModelRef(this.div, 'sprite', this);
        this.div.id = id;
        this.id = id;
        this.md5 = md5;
        this.borderOn = false;
        this.outline = document.createElement('canvas');
        this.code = enginePorts().scriptsCreate(this);
        setProps(this, attr);
        if (Localization.isSampleLocalizedKey(this.name) && enginePorts().isSampleOrStarter()) {
            this.name = Localization.localize('SAMPLE_TEXT_' + this.name);
        }
        for (var i = 0; i < this.sounds.length; i++) {
            ScratchAudio.loadProjectSound(this.sounds[i]);
        }
        var sprites = JSON.parse(page.sprites);
        // Idempotent: a sprite re-created with the same id (reload, undo, or a
        // re-entrant add) must not accumulate duplicate entries in page.sprites.
        if (sprites.indexOf(this.id) < 0) {
            sprites.push(this.id);
        }
        page.sprites = JSON.stringify(sprites);
        var me = this;
        page.div.appendChild(this.div);
        this.div.style.visibility = 'hidden';
        this.getAsset(gotImage); // sets the SVG and the image
        function gotImage (dataurl: string) {
            me.setCostume(dataurl, fcn);
        }
    }

    getAsset (whenDone: (dataurl: string) => void) {
        var md5 = this.md5;
        var spr = this;
        var keys = MediaLib.keys as Record<string, unknown>;
        md5 = (keys[md5]) ? MediaLib.path + md5 : md5;
        if (md5.indexOf('/') > -1) {
            IO.requestFromServer(md5, doNext);
        } else {
            PlatformBridge.getmedia(md5, nextStep);
        }
        function nextStep (base64: string) {
            if (!base64) {
                whenDone('');
                return;
            }
            var str = base64ToUtf8(base64);
            str = str.replace(/>\s*</g, '><');
            spr.setSVG(str);
            var dataUrl = IO.getImageDataURL(spr.md5, base64);
            if (str.indexOf('xlink:href') < 0 && str.indexOf('href=') < 0) {
                whenDone(dataUrl);
            } else {
                IO.getImagesInSVG(str, function () {
                    whenDone(dataUrl);
                });
            }
        }
        function doNext (str: string) {
            str = str.replace(/>\s*</g, '><');
            spr.setSVG(str);
            var dataUrl = IO.getImageDataURL(spr.md5, utf8ToBase64(str));
            if (str.indexOf('xlink:href') < 0 && str.indexOf('href=') < 0) {
                whenDone(dataUrl);
            } else {
                IO.getImagesInSVG(str, function () {
                    whenDone(dataUrl);
                });
            }
        }
    }

    setSVG (str: string) {
        var xmlDoc = new DOMParser().parseFromString(str, 'text/xml');
        sanitizeSvgElement(xmlDoc.documentElement);
        var extxml = document.importNode(xmlDoc.documentElement, true);
        if (extxml.childNodes[0] && extxml.childNodes[0].nodeName == '#comment') {
            extxml.removeChild(extxml.childNodes[0]);
        }
        this.svg = extxml as Element;
    }

    setCostume (dataurl: string, fcn?: (spr: Sprite) => void) {
        var img = document.createElement('img');
        img.src = dataurl;
        this.img = img;
        // Make a copy that is not affected by zoom transformation
        this.originalImg = img.cloneNode(false) as HTMLImageElement;
        setProps(this.img.style, {
            position: 'absolute',
            left: '0px',
            top: '0px'
        });
        this.div.appendChild(img);
        var sprite = this;
        if (!img.complete) {
            img.onload = function () {
                sprite.displaySprite(fcn);
            };
        } else {
            sprite.displaySprite(fcn);
        }
    }

    displaySprite (whenDone?: (spr: Sprite) => void) {
        var w = this.img.width;
        var h = this.img.height;
        this.div.style.width = this.img.width + 'px';
        this.div.style.height = this.img.height + 'px';
        this.cx = Math.floor(w / 2);
        this.cy = Math.floor(h / 2);
        this.w = w;
        this.h = h;
        this.setPos(this.xcoor, this.ycoor, false);
        this.doRender(whenDone);
    }

    doRender (whenDone?: (spr: Sprite) => void) {
        this.drawBorder(); // canvas draw border
        this.render();
        SVG2Canvas.drawInCanvas(this); // canvas draws mask for pixel detection
        this.readOnly = SVG2Canvas.svgerror;
        this.watermark = SVGTools.getWatermark(this.svg, '#B3B3B3') as Element; // svg for watermark
        if (whenDone) {
            whenDone(this);
        }
    }

    drawBorder () {
        var w = this.img.width;
        var h = this.img.height;
        var extxml = this.svg;
        this.border = document.createElement('canvas');
        setCanvasSize(this.border, w, h);
        var ctx = this.border.getContext('2d')!;
        if (SVG2Canvas.isRasterOnly(extxml) && this.img) {
            this.drawRasterBorder(ctx, w, h);
        } else {
            SVG2Canvas.drawBorder(extxml, ctx);
        }
    }

    drawRasterBorder (ctx: CanvasRenderingContext2D, w: number, h: number) {
        var outlineColor = (window.Settings && window.Settings.spriteOutlineColor) || '#66afe9';
        // Draw expanded silhouette around image alpha
        var offsets = [
            [-3, -3], [0, -4], [3, -3],
            [-4, 0],           [4, 0],
            [-3, 3],  [0, 4],  [3, 3]
        ];
        ctx.save();
        for (var i = 0; i < offsets.length; i++) {
            ctx.drawImage(this.img, offsets[i][0], offsets[i][1], w, h);
        }
        ctx.globalCompositeOperation = 'source-in';
        ctx.fillStyle = outlineColor;
        ctx.fillRect(0, 0, w, h);
        // Hollow out the interior so semi-transparent/faded sprites do not show solid border fill underneath
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(this.img, 0, 0, w, h);
        ctx.restore();
    }

    //////////////////////////////////////
    // sprite thumbnail
    /////////////////////////////////////

    spriteThumbnail (p: HTMLElement) {
        var tb = newHTML('div', 'spritethumb off', p);
        tb.setAttribute('id', getIdFor('spritethumb'));
        tb.type = 'spritethumb';
        setModelRef(tb, 'spritethumb', this.id);
        var c = newHTML('canvas', 'thumbcanvas', tb) as HTMLCanvasElement;
        setCanvasSize(c, 64, 64);
        this.drawMyImage(c, c.width, c.height);
        p = newHTML('p', 'sname', tb);
        p.textContent = this.name;
        newHTML('div', 'brush', tb);
        this.thumbnail = tb;
        return tb;
    }

    updateSpriteThumb () {
        var tb = this.thumbnail;
        if (!tb) {
            return;
        }
        var cnv = tb.childNodes[0] as HTMLCanvasElement;
        this.drawMyImage(cnv, cnv.width, cnv.height);
        tb.childNodes[1].textContent = this.name;
    }

    drawMyImage (cnv: HTMLCanvasElement, w: number, h: number) {
        if (!this.img) {
            return;
        }
        setCanvasSize(cnv, w, h);
        var img: HTMLImageElement = this.img;
        var imgw = img.naturalWidth ? img.naturalWidth : img.width;
        var imgh = img.naturalHeight ? img.naturalHeight : img.height;
        var scale = Math.min(w / imgw, h / imgh);
        var ctx = cnv.getContext('2d')!;
        var iw = Math.floor(scale * imgw);
        var ih = Math.floor(scale * imgh);
        var ix = Math.floor((w - (scale * imgw)) / 2);
        var iy = Math.floor((h - (scale * imgh)) / 2);
        ctx.drawImage(this.border, 0, 0, this.border.width, this.border.height, ix, iy, iw, ih);
        if (!img.complete) {
            img.onload = function () {
                ctx.drawImage(img, 0, 0, imgw, imgh, ix, iy, iw, ih);
            };
        } else {
            ctx.drawImage(img, 0, 0, imgw, imgh, ix, iy, iw, ih);
        }
    }

    ///////////////////////////////////////////////////////////////////////////////
    // sprite Primitives
    //////////////////////////////////////////////////////////////////////////////

    // Horizontal mirroring inspired by wangzongjun/ScratchJr (https://github.com/wangzongjun/ScratchJr)
    flipX () {
        this.flip = !this.flip;
        this.render();
    }

    applyEffects () {
        const filters: string[] = [];
        if (this.colorEffect) {
            filters.push(`hue-rotate(${this.colorEffect * 36}deg)`);
        }
        if (this.fadeEffect) {
            const opacityPct = Math.max(20, Math.min(100, 100 - this.fadeEffect * 10));
            filters.push(`opacity(${opacityPct}%)`);
        }
        const filterVal = filters.join(' ');
        if (this.img) {
            this.img.style.filter = filterVal;
            (this.img.style as unknown as Record<string, string>).webkitFilter = filterVal;
        }
    }

    changeColorBy (n: number) {
        this.colorEffect = ((this.colorEffect || 0) + n) % 10;
        if (this.colorEffect < 0) {
            this.colorEffect += 10;
        }
        this.applyEffects();
    }

    changeFadeBy (n: number) {
        // Capped between 0 (0% fade) and 8 (80% ghost)
        this.fadeEffect = Math.max(0, Math.min(8, (this.fadeEffect || 0) + n));
        this.applyEffects();
    }

    clearEffects () {
        this.colorEffect = 0;
        this.fadeEffect = 0;
        this.applyEffects();
        this.clearEmoteReaction();
        this.clearNoteEffects();
    }

    goHome () {
        this.closeBalloon();
        this.setPos(this.homex, this.homey, false);
        this.scale = this.homescale;
        this.shown = this.homeshown;
        this.flip = this.homeflip;
        this.div.style.opacity = this.shown ? '1' : '0';
        this.setHeading(0);
        this.clearEffects();
        this.render();
    }

    touchingAny (targetId?: string) {
        if (!this.shown) {
            return false;
        }
        setCanvasSize(enginePorts().getWorkingCanvas(), 480, 360);
        setCanvasSize(enginePorts().getWorkingCanvas2(), 480, 360);
        var page = this.div.parentNode;
        var box = this.getBoxWithEffects(); // box with effects is a scale  and 1.5 times to count for rotations
        for (var i = 0; i < page!.childElementCount; i++) {
            var other = getModelRefAs<Sprite>(page!.childNodes[i] as HTMLElement, 'sprite')!;
            if (!other) {
                continue;
            }
            if (targetId !== undefined && other.id !== targetId) {
                continue;
            }
            if (other.type == 'text') {
                continue;
            }
            if (!other.shown) {
                continue;
            }
            if (other.id == this.id) {
                continue;
            }
            if (Events.dragthumbnail && (other == getModelRefAs<Sprite>(Events.dragthumbnail, 'sprite'))) {
                continue;
            }
            var box2 = other.getBoxWithEffects();
            if (!box.intersects(box2)) {
                continue;
            }
            if (this.verifyHit(other)) {
                return true;
            }
        }
        return false;
    }

    verifyHit (other: Sprite) {
        var ctx = enginePorts().getWorkingCanvas().getContext('2d')!;
        var ctx2 = enginePorts().getWorkingCanvas2().getContext('2d')!;
        ctx.clearRect(0, 0, 480, 360);
        ctx2.clearRect(0, 0, 480, 360);
        var box = this.getBoxWithEffects();
        var box2 = other.getBoxWithEffects();
        var rect = box.intersection(box2);
        if (rect.width == 0) {
            return false;
        }
        if (rect.height == 0) {
            return false;
        }
        ctx.globalCompositeOperation = 'source-over';
        this.stamp(ctx);
        // Normally, we could do a source-over followed by a source-in to detect where the two images collide.
        // However, unfortunately, behavior on Android 4.2 and Android 4.4+ varies.
        // On Android 4.4+, we could potentially use this more efficient strategy,
        // but we opted for using a single strategy
        // that works on all platforms, despite it being less efficient.
        // A future optimization could detect the behavior and use
        // the right strategy.
        // On Android 4.2, source-in does not clear the full source image
        // - only the rectangle that the second image being drawn
        // occupies. Rotation, scaling, etc. makes this hard to isolate,
        // so we opted to just draw the transformed image to a second
        // canvas and do a source-in for the entire second canvas.
        ctx2.globalCompositeOperation = 'source-over';
        other.stamp(ctx2);
        ctx.globalCompositeOperation = 'source-in';
        ctx.drawImage(enginePorts().getWorkingCanvas2(), 0, 0);
        var pixels = ctx.getImageData(rect.x, rect.y, rect.width, rect.height).data;
        var max = Math.floor(pixels.length / 4);
        for (var i = 0; i < max; i++) {
            var pt = {
                x: i % rect.width,
                y: Math.floor(i / rect.width)
            };
            if (this.getAlpha(pixels, pt, rect.width) > 0) {
                return true;
            }
        }
        return false;
    }

    getAlpha (data: Uint8ClampedArray, node: {x: number; y: number}, w: number) {
        return data[(node.x * 4) + node.y * w * 4 + 3];
    }

    touchingColor (colorVal: string): boolean {
        if (!this.shown || !colorVal) {
            return false;
        }
        var targetRgb = Sprite.colorToRgb(colorVal);
        if (!targetRgb) {
            return false;
        }

        var box = this.getBoxWithEffects();
        var x = Math.max(0, Math.floor(box.x));
        var y = Math.max(0, Math.floor(box.y));
        var w = Math.min(480 - x, Math.ceil(box.width));
        var h = Math.min(360 - y, Math.ceil(box.height));
        if (w <= 0 || h <= 0) {
            return false;
        }

        var canvas = enginePorts().getWorkingCanvas();
        var canvas2 = enginePorts().getWorkingCanvas2();
        setCanvasSize(canvas, 480, 360);
        setCanvasSize(canvas2, 480, 360);
        var ctx = canvas.getContext('2d')!;
        var ctx2 = canvas2.getContext('2d')!;
        ctx.clearRect(0, 0, 480, 360);
        ctx2.clearRect(0, 0, 480, 360);

        var pageNode = this.div ? this.div.parentNode as HTMLElement : null;
        var page = (pageNode ? getModelRefAs<Page>(pageNode, 'page') : null)
            || (enginePorts().getStage() ? enginePorts().getStage().currentPage : null);
        ctx.fillStyle = enginePorts().getStageColor() || '#FFFFFF';
        ctx.fillRect(0, 0, 480, 360);

        var bkgImg: HTMLImageElement | HTMLCanvasElement | null = null;
        if (page && page.bkg) {
            if (page.bkg.childElementCount > 0 && page.bkg.childNodes[0]) {
                bkgImg = page.bkg.childNodes[0] as HTMLImageElement;
            } else if ((page.bkg as unknown as { originalImg?: HTMLImageElement }).originalImg) {
                bkgImg = (page.bkg as unknown as { originalImg: HTMLImageElement }).originalImg;
            } else if ((page.bkg as unknown as { img?: HTMLImageElement }).img) {
                bkgImg = (page.bkg as unknown as { img: HTMLImageElement }).img;
            }
        }
        if (bkgImg) {
            try {
                var imgw = (bkgImg as HTMLImageElement).naturalWidth || (bkgImg as HTMLImageElement).width || 480;
                var imgh = (bkgImg as HTMLImageElement).naturalHeight || (bkgImg as HTMLImageElement).height || 360;
                ctx.drawImage(bkgImg, 0, 0, imgw, imgh, 0, 0, 480, 360);
            } catch (_) {
                // Ignore draw error
            }
        }
        if (page && page.hasTrails && page.trailCanvas) {
            try {
                ctx.drawImage(page.trailCanvas, 0, 0, page.trailCanvas.width, page.trailCanvas.height, 0, 0, 480, 360);
            } catch (_) {
                // Ignore trail draw error
            }
        }

        if (page && page.div) {
            for (var i = 0; i < page.div.childElementCount; i++) {
                var other = getModelRefAs<Sprite>(page.div.childNodes[i] as HTMLElement, 'sprite');
                if (!other || other.id === this.id || !other.shown) {
                    continue;
                }
                if (other.type === 'text') {
                    continue;
                }
                var box2 = other.getBoxWithEffects();
                if (!box.intersects(box2)) {
                    continue;
                }
                other.stamp(ctx);
            }
        }

        this.stamp(ctx2);

        var bgPixels = ctx.getImageData(x, y, w, h).data;
        var myPixels = ctx2.getImageData(x, y, w, h).data;

        var total = w * h;
        for (var j = 0; j < total; j++) {
            var idx = j * 4;
            if (myPixels[idx + 3] === 0) {
                continue;
            }
            var r = bgPixels[idx];
            var g = bgPixels[idx + 1];
            var b = bgPixels[idx + 2];
            var a = bgPixels[idx + 3];
            if (a === 0) {
                continue;
            }
            if (Sprite.colorMatches(r, g, b, targetRgb)) {
                return true;
            }
        }
        return false;
    }

    static colorToRgb (val: string): { r: number; g: number; b: number; name?: string } | null {
        if (!val) {
            return null;
        }
        var lower = val.toLowerCase().trim();
        var namedColors: Record<string, { r: number; g: number; b: number; name: string }> = {
            'red': { r: 255, g: 0, b: 35, name: 'red' },
            'orange': { r: 255, g: 131, b: 0, name: 'orange' },
            'yellow': { r: 255, g: 215, b: 0, name: 'yellow' },
            'green': { r: 41, g: 193, b: 48, name: 'green' },
            'blue': { r: 29, g: 64, b: 237, name: 'blue' },
            'purple': { r: 161, g: 89, b: 211, name: 'purple' }
        };
        if (namedColors[lower]) {
            return namedColors[lower];
        }
        return Sprite.hexToRgb(val);
    }

    static hexToRgb (hex: string): { r: number; g: number; b: number } | null {
        var match = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return match ? {
            r: parseInt(match[1], 16),
            g: parseInt(match[2], 16),
            b: parseInt(match[3], 16)
        } : null;
    }

    static colorMatches (r: number, g: number, b: number, target: { r: number; g: number; b: number; name?: string }): boolean {
        if (target.name) {
            var max = Math.max(r, g, b), min = Math.min(r, g, b);
            var d = max - min;
            var s = max === 0 ? 0 : d / max;
            var v = max / 255;
            if (s < 0.20 || v < 0.20) {
                return false;
            }
            var h = 0;
            switch (max) {
                case r: h = ((g - b) / d + (g < b ? 6 : 0)) * 60; break;
                case g: h = ((b - r) / d + 2) * 60; break;
                case b: h = ((r - g) / d + 4) * 60; break;
                default: break;
            }
            switch (target.name) {
                case 'red': return (h >= 340 || h <= 20);
                case 'orange': return (h > 20 && h <= 45);
                case 'yellow': return (h > 45 && h <= 75);
                case 'green': return (h > 75 && h <= 165);
                case 'blue': return (h > 165 && h <= 255);
                case 'purple': return (h > 255 && h < 340);
                default: break;
            }
        }
        var diff = Math.abs(r - target.r) + Math.abs(g - target.g) + Math.abs(b - target.b);
        return diff < 80;
    }

    setHeading (angle: number) {
        this.angle = angle % 360;
        this.render();
    }

    isTrailActive (): boolean {
        return this.type === 'sprite' && isDrawableCrayonMode(this.trailMode);
    }

    getTrailWidth (): number {
        return getCrayonStrokeWidth(this.scale, this.defaultScale);
    }

    resolveTrailColor (distancePx: number): string {
        if (this.trailMode === 'Rainbow') {
            this.trailHue = (this.trailHue + distancePx * RAINBOW_DEG_PER_PX) % 360;
            return getRainbowCssColor(this.trailHue);
        }
        return CRAYON_COLORS[this.trailMode as keyof typeof CRAYON_COLORS] || CRAYON_COLORS.Red;
    }

    stampTrailDot () {
        if (!this.isTrailActive() || !this.page || !Number.isFinite(this.xcoor) || !Number.isFinite(this.ycoor)) {
            return;
        }
        let color: string;
        if (this.trailMode === 'Rainbow') {
            color = getRainbowCssColor(this.trailHue);
            this.trailHue = (this.trailHue + RAINBOW_DOT_STEP_DEG) % 360;
        } else {
            color = CRAYON_COLORS[this.trailMode as keyof typeof CRAYON_COLORS] || CRAYON_COLORS.Red;
        }
        this.page.drawTrailDot(this.xcoor, this.ycoor, color, this.getTrailWidth());
    }

    setTrailMode (value: unknown) {
        const mode = normalizeCrayonMode(value);
        if (mode === 'Clear') {
            this.trailMode = 'Off';
            if (this.page && typeof this.page.clearTrails === 'function') {
                this.page.clearTrails();
            }
            return;
        }
        if (mode === 'Off') {
            this.trailMode = 'Off';
            return;
        }
        this.trailMode = mode;
        this.stampTrailDot();
    }

    resetTrail () {
        this.trailMode = 'Off';
        this.trailHue = 0;
    }

    setPos (dx: number, dy: number, drawTrail = true) {
        const prevX = this.xcoor;
        const prevY = this.ycoor;
        this.dirx = ((dx - this.xcoor) == 0) ? 1 : (dx - this.xcoor) / Math.abs(dx - this.xcoor);
        this.diry = ((dy - this.ycoor) == 0) ? 1 : (dy - this.ycoor) / Math.abs(dy - this.ycoor);
        this.xcoor = dx;
        this.ycoor = dy;
        this.wrap();
        this.render();
        setProps(this.div.style, {
            position: 'absolute',
            left: '0px',
            top: '0px'
        });
        this.updateBubble();
        if (drawTrail && this.isTrailActive() && this.page && Number.isFinite(prevX) && Number.isFinite(prevY)) {
            const rawDeltaX = dx - prevX;
            const rawDeltaY = dy - prevY;
            const dist = Math.hypot(rawDeltaX, rawDeltaY);
            const wrapped = (this.xcoor !== dx) || (this.ycoor !== dy);
            if (dist > 0) {
                if (!wrapped) {
                    this.page.drawTrailSegment(prevX, prevY, this.xcoor, this.ycoor, this.resolveTrailColor(dist), this.getTrailWidth());
                } else if (Math.abs(rawDeltaX) <= 120 && Math.abs(rawDeltaY) <= 120) {
                    const color = this.resolveTrailColor(dist);
                    const width = this.getTrailWidth();
                    this.page.drawTrailSegment(prevX, prevY, dx, dy, color, width);
                    this.page.drawTrailSegment(this.xcoor - rawDeltaX, this.ycoor - rawDeltaY, this.xcoor, this.ycoor, color, width);
                }
            }
        }
    }

    wrap () {
        if (this.type == 'text') {
            this.wrapText();
        } else {
            this.wrapChar();
        }
    }

    wrapChar () {
        if (this.xcoor < 0) {
            this.xcoor = 480 + this.xcoor;
        }
        if (this.ycoor < 0) {
            this.ycoor = 360 + this.ycoor;
        }
        if (this.xcoor >= 480) {
            this.xcoor = this.xcoor - 480;
        }
        if (this.ycoor >= 360) {
            this.ycoor = this.ycoor - 360;
        }
    }

    wrapText () {
        var max = this.cx > 480 ? this.cx : 480;
        var min = this.cx > 480 ? 480 - this.cx : 0;
        if (this.xcoor < min) {
            this.xcoor = max + this.xcoor;
        }
        if (this.ycoor < 0) {
            this.ycoor = 360 + this.ycoor;
        }
        if (this.xcoor >= max) {
            this.xcoor = this.xcoor - max;
        }
        if (this.ycoor >= 360) {
            this.ycoor = this.ycoor - 360;
        }
    }

    render () {
        var dx = this.xcoor - this.cx;
        var dy = this.ycoor - this.cy;
        var mtx = 'translate3d(' + dx + 'px,' + dy + 'px, 0px)';
        if (this.img) {
            mtx += ' rotate(' + this.angle + 'deg)';
            if (this.flip) {
                mtx += 'scale(' + -this.scale + ', ' + this.scale + ')';
            } else {
                mtx += 'scale(' + this.scale + ', ' + this.scale + ')';
            }
        }
        this.setTransform(mtx);
        this.applyEffects();
    }

    select () {
        if (this.borderOn) {
            return;
        }
        if (!this.img) {
            return;
        }
        if (!this.border) {
            return;
        }
        this.div.appendChild(this.border);
        setProps(this.border.style, {
            position: 'absolute',
            left: '0px',
            top: '0px'
        });
        this.div.appendChild(this.img);
        setProps(this.img.style, {
            position: 'absolute',
            left: '0px',
            top: '0px'
        });
        this.borderOn = true;
        this.render();
    }

    unselect () {
        if (!this.borderOn) {
            return;
        }
        while (this.div.childElementCount > 0) {
            this.div.removeChild(this.div.childNodes[0]);
        }
        this.div.appendChild(this.img);
        this.borderOn = false;
    }

    setTransform (transform: string) {
        this.div.style.webkitTransform = transform;
    }

    screenLeft () {
        return Math.round(this.xcoor - this.cx * this.scale);
    }

    screenTop () {
        return Math.round(this.ycoor - this.cy * this.scale);
    }

    noScaleFor () {
        this.setScaleTo(this.defaultScale);
    }

    changeSizeBy (num: number) {
        var n = Number(num) + Number(this.scale) * 100;
        this.scale = this.getScale(n / 100);
        this.setPos(this.xcoor, this.ycoor);
        this.render();
    }

    setScaleTo (n: number) {
        n = this.getScale(n);
        if (n == this.scale) {
            return;
        }
        this.scale = n;
        this.setPos(this.xcoor, this.ycoor);
        this.render();
    }

    getScale (n: number) {
        var mins = Math.max(Math.max(this.w, this.h) * n, 36);
        var maxs = Math.min(Math.min(this.w, this.h) * n, 360);
        if (mins == 36) {
            return 36 / Math.max(this.w, this.h);
        }
        if (maxs == 360) {
            return 360 / Math.min(this.w, this.h);
        }
        return n;
    }

    getBox () {
        var box = {
            x: this.screenLeft(),
            y: this.screenTop(),
            width: this.w * this.scale,
            height: this.h * this.scale
        };
        return box;
    }

    getBoxWithEffects () {
        if (this.type == 'text') {
            return new Rectangle(this.screenLeft(), this.screenTop(), this.w * this.scale, this.h * this.scale);
        }
        var max = Math.max(this.outline.width, this.outline.height);
        var w = Math.floor(max * 1.5 * this.scale);
        var h = Math.floor(max * 1.5 * this.scale);
        return new Rectangle(Math.floor(this.xcoor - w / 2),
            Math.floor(this.ycoor - h / 2),
Math.floor(w),
Math.floor(h));
    }

    //////////////////////////////////////////////////
    // Balloon
    //////////////////////////////////////////////////

    clearEmoteReaction () {
        if (this.emotePreviewTimer != null) {
            clearTimeout(this.emotePreviewTimer);
            this.emotePreviewTimer = null;
        }
        if (this.emoteClass && this.img && this.img.classList) {
            this.img.classList.remove(this.emoteClass);
        }
        this.emoteClass = null;
    }

    closeBalloon () {
        this.clearEmoteReaction();
        if (!this.balloon) {
            return;
        }
        if (this.balloon.parentNode) {
            this.balloon.parentNode.removeChild(this.balloon);
        }
        this.balloon = null;
    }

    openBalloon (label: string) {
        if (this.balloon) {
            this.closeBalloon();
        } else {
            this.clearEmoteReaction();
        }
        var w = 200;
        var h = 36;
        var curve = 6;
        var dy = this.screenTop();
        this.balloon = newDiv(enginePorts().getStage().currentPage.div, 0, 0, w, h, {
            position: 'absolute',
            zIndex: 2,
            visibility: 'hidden'
        });
        var bimg = document.createElement('img');
        setProps(bimg.style, {
            position: 'absolute',
            zIndex: 2
        });
        this.balloon.appendChild(bimg);
        var p = newP(this.balloon, label, {});
        p.setAttribute('class', 'balloon');
        w = p.offsetWidth;
        if (w < 36) {
            w = 36;
        }
        if (w > 200) {
            w = 200;
        }
        // stage div owner is the Stage instance
        const stageOwner = getModelRefAs<Stage>(gn('stage') as HTMLElement, 'stage')!;
        w += (10 * stageOwner.currentZoom);
        setProps(p.style, {
            position: 'absolute',
            width: w + 'px'
        });
        w += 10;
        w = Math.round(w);
        var offset = (this.screenLeft() + (this.div.offsetWidth * this.scale / 2)) - (w / 2);
        var dx = (offset < 0) ? 0 : (offset + w) > 480 ? 478 - w : offset;
        dx = Math.round(dx);
        h = p.offsetHeight + curve * 2 + 7;
        setCanvasSize(this.balloon, w, h);
        dy -= h;
        if (dy < 2) {
            dy = 2;
        }
        this.balloon.style.webkitTransform = 'translate3d(' + dx + 'px,' + dy + 'px, 0px)';
        this.balloon.left = dx;
        this.balloon.top = dy;
        setProps(this.balloon.style, {
            position: 'absolute',
            left: '0px',
            top: '0px',
            visibility: 'visible'
        });
        this.drawBalloon();
    }

    openEmoteBalloon (emote: unknown) {
        const name = normalizeEmote(emote);
        const anim = EMOTE_ANIMATIONS[name];
        this.closeBalloon();

        const w = 58;
        const h = 54;
        const spriteWidth = (this.div && this.div.offsetWidth) ? this.div.offsetWidth : 0;
        const offset = (this.screenLeft() + (spriteWidth * this.scale / 2)) - (w / 2);
        const dx = Math.round((offset < 0) ? 0 : (offset + w) > 480 ? 478 - w : offset);
        let dy = this.screenTop() - h;
        if (dy < 2) {
            dy = 2;
        }

        const container = enginePorts().getStage().currentPage.div;
        this.balloon = newDiv(container, 0, 0, w, h, {
            position: 'absolute',
            left: '0px',
            top: '0px',
            zIndex: 2,
            visibility: 'visible'
        });
        this.balloon.dataset.kind = 'emote';
        this.balloon.className = 'emote-balloon';
        this.balloon.left = dx;
        this.balloon.top = dy;
        this.balloon.style.webkitTransform = 'translate3d(' + dx + 'px,' + dy + 'px, 0px)';

        const bimg = document.createElement('img');
        bimg.className = 'emote-balloon-bg';
        setProps(bimg.style, {
            position: 'absolute',
            left: '0px',
            top: '0px',
            zIndex: 2
        });
        this.balloon.appendChild(bimg);

        const content = document.createElement('div');
        content.className = 'emote-balloon-content';
        const iconImg = document.createElement('img');
        iconImg.className = 'emote-balloon-icon ' + anim.iconClass;
        iconImg.src = getEmoteStageIconPath(name);
        iconImg.alt = '';
        iconImg.draggable = false;
        content.appendChild(iconImg);
        this.balloon.appendChild(content);

        this.drawBalloon();

        if (this.img && this.img.classList) {
            this.clearNoteBop();
            this.img.classList.add(anim.spriteClass);
            this.emoteClass = anim.spriteClass;
        }
    }

    previewEmote (emote: unknown, durationMs = 900) {
        this.openEmoteBalloon(emote);
        this.emotePreviewTimer = setTimeout(() => {
            this.emotePreviewTimer = null;
            this.closeBalloon();
        }, durationMs);
    }

    clearNoteBop () {
        if (this.noteBopTimer != null) {
            clearTimeout(this.noteBopTimer);
            this.noteBopTimer = null;
        }
        if (this.img && this.img.classList) {
            this.img.classList.remove('note-sprite-bop');
        }
    }

    clearNoteEffects () {
        this.clearNoteBop();
        if (this.noteParticles && this.noteParticles.length > 0) {
            for (let i = 0; i < this.noteParticles.length; i++) {
                const el = this.noteParticles[i];
                if (el && el.parentNode) {
                    el.parentNode.removeChild(el);
                }
            }
            this.noteParticles = [];
        }
    }

    playNoteVisual (note: unknown) {
        const spec = getNoteSpec(note);
        if (typeof document !== 'undefined') {
            const container = (this.page && this.page.div)
                || (this.div && this.div.parentElement)
                || (() => {
                    try {
                        return enginePorts().getStage()?.currentPage?.div || null;
                    } catch (_) {
                        return null;
                    }
                })();
            if (container) {
                const spriteWidth = (this.div && this.div.offsetWidth) ? this.div.offsetWidth : 0;
                const toggle = this.noteParticleToggle % 3;
                this.noteParticleToggle++;
                const jitter = toggle === 0 ? -10 : (toggle === 1 ? 10 : 0);
                const centerX = this.screenLeft() + (spriteWidth * this.scale / 2) - 14 + jitter;
                const dx = Math.round(Math.max(4, Math.min(450, centerX)));
                const dy = Math.round(Math.max(4, Math.min(326, this.screenTop() - 18)));

                const particle = document.createElement('div');
                particle.className = 'note-float-particle';
                particle.dataset.note = spec.id;
                particle.style.left = dx + 'px';
                particle.style.top = dy + 'px';
                particle.style.pointerEvents = 'none';
                particle.style.zIndex = '3';

                const svgNS = 'http://www.w3.org/2000/svg';
                const svg = document.createElementNS(svgNS, 'svg');
                svg.setAttribute('viewBox', '0 0 28 28');
                svg.setAttribute('width', '28');
                svg.setAttribute('height', '28');
                svg.setAttribute('aria-hidden', 'true');

                if (spec.isHighOctave) {
                    const stem = document.createElementNS(svgNS, 'path');
                    stem.setAttribute('d', 'M10,20 L10,9 L21,6 L21,17');
                    stem.setAttribute('fill', 'none');
                    stem.setAttribute('stroke', '#FFFFFF');
                    stem.setAttribute('stroke-width', '4.2');
                    stem.setAttribute('stroke-linecap', 'round');
                    stem.setAttribute('stroke-linejoin', 'round');
                    svg.appendChild(stem);

                    const stemFill = document.createElementNS(svgNS, 'path');
                    stemFill.setAttribute('d', 'M10,20 L10,9 L21,6 L21,17');
                    stemFill.setAttribute('fill', 'none');
                    stemFill.setAttribute('stroke', spec.color);
                    stemFill.setAttribute('stroke-width', '2.3');
                    stemFill.setAttribute('stroke-linecap', 'round');
                    stemFill.setAttribute('stroke-linejoin', 'round');
                    svg.appendChild(stemFill);

                    const head1 = document.createElementNS(svgNS, 'ellipse');
                    head1.setAttribute('cx', '7.5');
                    head1.setAttribute('cy', '20.5');
                    head1.setAttribute('rx', '3.8');
                    head1.setAttribute('ry', '2.8');
                    head1.setAttribute('transform', 'rotate(-18 7.5 20.5)');
                    head1.setAttribute('fill', spec.color);
                    head1.setAttribute('stroke', '#FFFFFF');
                    head1.setAttribute('stroke-width', '1.6');
                    svg.appendChild(head1);

                    const head2 = document.createElementNS(svgNS, 'ellipse');
                    head2.setAttribute('cx', '18.5');
                    head2.setAttribute('cy', '17.5');
                    head2.setAttribute('rx', '3.8');
                    head2.setAttribute('ry', '2.8');
                    head2.setAttribute('transform', 'rotate(-18 18.5 17.5)');
                    head2.setAttribute('fill', spec.color);
                    head2.setAttribute('stroke', '#FFFFFF');
                    head2.setAttribute('stroke-width', '1.6');
                    svg.appendChild(head2);

                    const star = document.createElementNS(svgNS, 'path');
                    star.setAttribute('d', 'M24,2 L25,5 L28,6 L25,7 L24,10 L23,7 L20,6 L23,5 Z');
                    star.setAttribute('fill', '#FFD600');
                    star.setAttribute('stroke', '#FFFFFF');
                    star.setAttribute('stroke-width', '0.9');
                    svg.appendChild(star);
                } else {
                    const notePath = document.createElementNS(svgNS, 'path');
                    notePath.setAttribute('d', 'M14,19 L14,5 C18,7 22,9 21,14 C19,11.5 17,10.5 14,9.8');
                    notePath.setAttribute('fill', 'none');
                    notePath.setAttribute('stroke', '#FFFFFF');
                    notePath.setAttribute('stroke-width', '5');
                    notePath.setAttribute('stroke-linecap', 'round');
                    notePath.setAttribute('stroke-linejoin', 'round');
                    svg.appendChild(notePath);

                    const noteFill = document.createElementNS(svgNS, 'path');
                    noteFill.setAttribute('d', 'M14,19 L14,5 C18,7 22,9 21,14 C19,11.5 17,10.5 14,9.8');
                    noteFill.setAttribute('fill', 'none');
                    noteFill.setAttribute('stroke', spec.color);
                    noteFill.setAttribute('stroke-width', '2.6');
                    noteFill.setAttribute('stroke-linecap', 'round');
                    noteFill.setAttribute('stroke-linejoin', 'round');
                    svg.appendChild(noteFill);

                    const head = document.createElementNS(svgNS, 'ellipse');
                    head.setAttribute('cx', '10.2');
                    head.setAttribute('cy', '20');
                    head.setAttribute('rx', '5.2');
                    head.setAttribute('ry', '3.8');
                    head.setAttribute('transform', 'rotate(-18 10.2 20)');
                    head.setAttribute('fill', spec.color);
                    head.setAttribute('stroke', '#FFFFFF');
                    head.setAttribute('stroke-width', '1.8');
                    svg.appendChild(head);
                }

                particle.appendChild(svg);
                container.appendChild(particle);

                if (!this.noteParticles) {
                    this.noteParticles = [];
                }
                while (this.noteParticles.length >= 12) {
                    const oldest = this.noteParticles.shift();
                    if (oldest && oldest.parentNode) {
                        oldest.parentNode.removeChild(oldest);
                    }
                }
                this.noteParticles.push(particle);

                let removed = false;
                const removeParticle = () => {
                    if (removed) {
                        return;
                    }
                    removed = true;
                    clearTimeout(fallbackTimer);
                    if (particle.parentNode) {
                        particle.parentNode.removeChild(particle);
                    }
                    const idx = this.noteParticles.indexOf(particle);
                    if (idx >= 0) {
                        this.noteParticles.splice(idx, 1);
                    }
                };
                const fallbackTimer = setTimeout(removeParticle, 750);
                particle.addEventListener('animationend', removeParticle, { once: true });
            }
        }

        if (!this.emoteClass && this.img && this.img.classList) {
            this.clearNoteBop();
            void this.img.offsetWidth;
            this.img.classList.add('note-sprite-bop');
            this.noteBopTimer = setTimeout(() => {
                this.noteBopTimer = null;
                if (this.img && this.img.classList) {
                    this.img.classList.remove('note-sprite-bop');
                }
            }, 320);
        }
    }

    previewNote (note: unknown) {
        if (this.shown === false) {
            return;
        }
        this.playNoteVisual(normalizeNote(note));
    }

    updateBubble () {
        if (this.balloon == null) {
            return;
        }
        var w = this.balloon.offsetWidth;
        var h = this.balloon.offsetHeight;
        var dy = this.screenTop();
        var offset = (this.screenLeft() + (this.div.offsetWidth * this.scale / 2)) - (w / 2);
        var dx = (offset < 0) ? 0 : (offset + w) > 480 ? 478 - w : offset;
        dx = Math.round(dx);
        dy -= h;
        if (dy < 2) {
            dy = 2;
        }
        this.balloon.style.webkitTransform = 'translate3d(' + dx + 'px,' + dy + 'px, 0px)';
        this.balloon.left = dx;
        this.balloon.top = dy;
        this.drawBalloon();
    }

    drawBalloon () {
        if (!this.balloon || !BlockSpecs.balloon) {
            return;
        }
        var img = this.balloon.childNodes[0] as HTMLImageElement;
        if (!img) {
            return;
        }
        var w = this.balloon.offsetWidth || 58;
        var h = this.balloon.offsetHeight || 54;
        var curve = 6;
        var dx = this.balloon.left || 0;
        var x = this.xcoor;
        var h2 = h - 8;
        var w2 = w - 1;
        var side2 = x - dx;
        var margin = 20;
        if (side2 < margin) {
            side2 = margin;
        }
        if (side2 > (w2 - margin)) {
            side2 = w2 - margin;
        }
        var side1 = w2 - side2;
        var str = BlockSpecs.balloon.concat();
        str = str.replace('width="30px"', 'width="' + w + 'px"');
        str = str.replace('height="44px"', 'height="' + h + 'px"');
        str = str.replace('viewBox="0 0 30 44"', 'viewBox="0 0 ' + w + ' ' + h + '"');
        str = str.replace('h17', 'h' + (w2 - curve * 2));
        str = str.replace('v24', 'v' + (h2 - curve * 2));
        var a = str.split('h-2');
        var b = a[1].split('h-1');
        str = a[0] + 'h' + (-side1 + 7 + curve) + b[0] + 'h' + (-side2 + 7 + curve) + b[1];
        if (this.balloon.dataset && this.balloon.dataset.kind === 'emote') {
            str = str.replace('fill="#28A5DA" stroke="#FFFFFF"', 'fill="#FFFFFF" stroke="#C88ED6" stroke-width="2"');
        }
        img.src = 'data:image/svg+xml;base64,' + utf8ToBase64(str);
    }

    /////////////////////////////////////
    // Sprite rendering
    ////////////////////////////////////

    stamp (ctx: CanvasRenderingContext2D, deltax?: number, deltay?: number) {
        var src: HTMLCanvasElement | HTMLImageElement = (this.outline && this.outline.width > 0 && this.outline.height > 0)
            ? this.outline
            : this.originalImg;
        if (!src) {
            return;
        }
        var srcw = (src as HTMLImageElement).naturalWidth || src.width;
        var srch = (src as HTMLImageElement).naturalHeight || src.height;
        var w = srcw * this.scale;
        var h = srch * this.scale;
        var dx = deltax ? deltax : 0;
        var dy = deltay ? deltay : 0;
        ctx.save();
        ctx.translate(this.xcoor + dx, this.ycoor + dy);
        ctx.rotate(this.angle * DEGTOR);
        if (this.flip) {
            ctx.scale(-1, 1);
        }
        ctx.drawImage(src, -w / 2, -h / 2, w, h);
        ctx.restore();
    }

    /////////////////////////////////////
    // Text Creation
    /////////////////////////////////////

    createText (attr: Record<string, unknown>, whenDone?: (spr: Sprite) => void) {
        var page = attr.page as Page;
        setProps(this, attr);
        if (!this.fontFamily) {
            this.fontFamily = (window.Settings && window.Settings.textSpriteFont) || 'Roboto';
        }
        this.div = newHTML('p', 'textsprite', page.div);
        setProps(this.div.style, {
            fontSize: this.fontsize + 'px',
            color: this.color,
            fontFamily: this.fontFamily
        });
        setModelRef(this.div, 'sprite', this);
        this.div.id = this.id;
        this.scale = 1;
        this.homescale = 1;
        this.homeshown = true;
        this.homeflip = false;
        this.outline = document.createElement('canvas');
        var sprites = JSON.parse(page.sprites);
        if (sprites.indexOf(this.id) < 0) {
            sprites.push(this.id);
        }
        page.sprites = JSON.stringify(sprites);
        if ((this.str == '') && !whenDone) {
            this.setTextBox();
            this.activateInput();
            var delta = this.fontsize * 1.35;
            page.textstartat += delta;
            if ((page.textstartat + delta) > 360) {
                page.textstartat = 42;
            }
        } else {
            if (Localization.isSampleLocalizedKey(this.str) && enginePorts().isSampleOrStarter()) {
                this.str = Localization.localize('SAMPLE_TEXT_' + this.str);
            }
            this.recalculateText();
            if (whenDone) {
                whenDone(this);
            }
        }
    }

    setTextBox () {
        var sform = namedForms.activetextbox;
        sform.textsprite = this;
        var box = this.getBox();
        var ti = namedForms.activetextbox.typing;
        ti.value = this.str;

        const activeFont = this.fontFamily || (window.Settings && window.Settings.textSpriteFont) || 'Roboto';
        const styles = {
            color: this.color,
            fontSize: this.fontsize + 'px',
            fontFamily: activeFont
        };
        var ci = BlockSpecs.fontcolors.indexOf(rgbToHex(this.color));
        enginePorts().uiSetMenuTextColor(gn('textcolormenu')!.childNodes[(ci < 0) ? 9 : ci] as HTMLElement);
        setProps(ti.style, styles);

        var dy = box.y + globaly(gn('stage')!) - 10;
        var formsize = 470;
        gn('textbox')!.className = 'pagetext on';

        var dx = -10 + 240 - Math.round(formsize / 2) + globalx(gn('stage')!);
        setProps(gn('textbox')!.style, {
            top: dy + 'px',
            left: dx + 'px',
            zIndex: 10
        });
        setProps(sform.style, {
            height: (this.fontsize + 10) + 'px'
        });
    }

    unfocusText () {
        enginePorts().blur();
        document.body.scrollTop = 0;
        document.body.scrollLeft = 0;
        var form = namedForms.activetextbox;
        var changed = (this.oldvalue != form.typing.value);
        if (this.noChars(form.typing.value)) {
            this.deleteText(this.oldvalue != '');
        } else {
            this.contractText();
            this.div.style.visibility = 'visible';
            gn('textbox')!.className = 'pagetext off';
            gn('textcolormenu')!.className = 'textuicolormenu off';
            gn('textfontsizes')!.className = 'textuifont off';
            if (gn('textfontfamilies')) {
                gn('textfontfamilies')!.className = 'textuifont off';
            }
            gn('fontsizebutton')!.className = 'fontsizeText off';
            gn('fontcolorbutton')!.className = 'changecolorText off';
            if (gn('fontfamilybutton')) {
                gn('fontfamilybutton')!.className = 'fontfamilyText off';
            }
            form.textsprite = null;
            this.deactivateInput();
            if (changed) {
                const parentPage = getModelRefAs<Page>(this.div.parentNode as HTMLElement, 'page')!;
            enginePorts().undoRecord({
                    action: 'edittext',
                    where: parentPage.id,
                    who: this.id
                });
                enginePorts().storyStart('Sprite.prototype.unfocusText');
            }
        }
        enginePorts().thumbsUpdatePages();
    }

    deleteText (record: boolean) {
        var id = this.id;
        var page = enginePorts().getStage().currentPage;
        page.textstartat = (this.ycoor + (this.fontsize * 1.35)) > 360 ? 36 : this.ycoor;
        var list = JSON.parse(page.sprites);
        var n = list.indexOf(this.id);
        if (n < 0) {
            return;
        }
        list.splice(n, 1);
        this.div.parentNode!.removeChild(this.div);
        page.sprites = JSON.stringify(list);
        var form = namedForms.activetextbox;
        gn('textbox')!.style.visibility = 'hidden';
        form.textsprite = null;
        if (record) {
            enginePorts().undoRecord({
                action: 'deletesprite',
                who: id,
                where: enginePorts().getStage().currentPage.id
            });
            enginePorts().storyStart('Sprite.prototype.deleteText');
        }
    }

    noChars (str: string) {
        for (var i = 0; i < str.length; i++) {
            if (str[i] != ' ') {
                return false;
            }
        }
        return true;
    }

    contractText () {
        var form = namedForms.activetextbox;
        this.str = form.typing.value.substring(0, form.typing.maxLength);
        this.recalculateText();
    }

    clickOnText (e: Event) {
        e.stopPropagation();
        this.setTextBox();
        gn('textbox')!.style.visibility = 'visible';
        this.div.style.visibility = 'hidden';
        this.activateInput();
    }

    activateInput () {
        this.oldvalue = this.str;
        var ti = namedForms.activetextbox.typing;
        gn('textbox')!.style.visibility = 'visible';
        var me = this;
        ti.onblur = function () {
            me.unfocusText();
        };
        ti.onkeypress = function (evt) {
            me.handleWrite(evt);
        };
        ti.onkeyup = function (evt) {
            me.handleKeyUp(evt);
        };
        ti.onsubmit = function () {
            me.unfocusText();
        };
        ti.focus();
    }

    handleWrite (e: KeyboardEvent) {
        var key = e.keyCode || e.which;
        var ti = e.target as HTMLInputElement;
        if (key == 13) {
            e.preventDefault();
            ti.blur();
        } else {
            if (!(ti.parentNode as HTMLFormElement).textsprite) {
                gn('textbox')!.style.visibility = 'hidden';
                this.deactivateInput();
            }
        }
    }

    handleKeyUp (e: KeyboardEvent) {
        var ti = e.target as HTMLInputElement;
        var form = ti.parentNode as HTMLFormElement;
        if (!form.textsprite) {
            return;
        }
        // textsprite expando is the active text Sprite (setTextBox assigns `this`);
        // the globals.d.ts declaration only exposes a partial shape
        const sprite = form.textsprite as Sprite;
        sprite.str = ti.value;
    }

    deactivateInput () {
        var ti = namedForms.activetextbox.typing;
        ti.onblur = null;
        ti.onkeypress = null;
        ti.onsubmit = null;
    }

    activate () {
        var list = fitInRect(this.w, this.h, enginePorts().scriptsPaneWatermark().offsetWidth, enginePorts().scriptsPaneWatermark().offsetHeight);
        var div = enginePorts().scriptsPaneWatermark();
        while (div.childElementCount > 0) {
            div.removeChild(div.childNodes[0]);
        }
        var img = this.getSVGimage(this.watermark);
        div.appendChild(img);
        var attr = {
            width: this.w + 'px',
            height: this.h + 'px',
            left: list[0] + 'px',
            top: list[1] + 'px',
            zoom: Math.floor((list[2] / this.w) * 100) + '%'
        };
        setProps(img.style, attr);
    }

    getSVGimage (svg: Element) {
        var img = document.createElement('img');
        var str = (new XMLSerializer()).serializeToString(svg);
        str = str.replace(/ href="data:image/g, ' xlink:href="data:image');
        img.src = 'data:image/svg+xml;base64,' + utf8ToBase64(str);
        return img;
    }

    /////////////////////////////////////////////////
    // Text fcn
    ////////////////////////////////////////////////

    setColor (c: string) {
        this.color = c;
        this.div.style.color = this.color;
    }

    setFontSize (n: number) {
        if (n < 12) {
            n = 12;
        }
        if (n > 72) {
            n = 72;
        }
        this.fontsize = n;
    }

    setFontFamily (f: string) {
        this.fontFamily = f;
        if (this.div) {
            this.div.style.fontFamily = f;
        }
        this.recalculateText();
    }

    recalculateText () {
        const activeFont = this.fontFamily || (window.Settings && window.Settings.textSpriteFont) || 'Roboto';
        this.div.style.color = this.color;
        this.div.style.fontSize = this.fontsize + 'px';
        this.div.style.fontFamily = activeFont;
        this.div.textContent = this.str;
        var ctx = this.outline.getContext('2d')!;
        ctx.font = 'bold ' + this.fontsize + 'px ' + activeFont;
        var w = ctx.measureText(this.str).width;
        this.w = (Math.round(w) + 1);
        this.div.style.width = (this.w * 2) + 'px';
        this.h = this.div.offsetHeight;
        this.cx = this.w / 2;
        this.cy = this.h / 2;
        setCanvasSize(this.outline, this.w, this.h);
        ctx.clearRect(0, 0, this.outline.width, this.outline.height);
        ctx.font = 'bold ' + this.fontsize + 'px ' + activeFont;
        ctx.fillStyle = this.color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(this.str, 0, 0);
        this.setPos(this.xcoor, this.ycoor);
    }

    startShaking () {
        var p = this.div.parentNode;
        var shake = newHTML('div', 'shakeme', p as HTMLElement);
        shake.id = 'shakediv';
        setProps(shake.style, {
            position: 'absolute',
            left: (this.screenLeft() / this.scale) + 'px',
            top: (this.screenTop() / this.scale) + 'px',
            width: this.w + 'px',
            height: this.h + 'px',
            zoom: Math.floor(this.scale * 100) + '%'
        });
        var mtx = 'translate3d(0px, 0px, 0px)';
        if (this.img) {
            mtx += ' rotate(' + this.angle + 'deg)';
            if (this.flip) {
                mtx += 'scale(' + -1 + ', ' + 1 + ')';
            } else {
                mtx += 'scale(' + 1 + ', ' + 1 + ')';
            }
        }
        this.setTransform(mtx);
        shake.appendChild(this.div);
        var cb = newHTML('div', (this.type == 'sprite') ? 'deletesprite' : 'deletetext', shake);
        if (isDesktop && this.type == 'sprite') {
            cb.style.zoom = Math.floor((1 / this.scale) * 100) + '%';
        }
        if ((globalx(cb) - globalx(enginePorts().getStage().div)) < 0) {
            cb.style.left = Math.abs(globalx(cb) - globalx(enginePorts().getStage().div)) * this.scale + 'px';
        }
        if ((globaly(cb) - globaly(enginePorts().getStage().div)) < 0) {
            cb.style.top = Math.abs(globaly(cb) - globaly(enginePorts().getStage().div)) * this.scale + 'px';
        }
        cb.id = 'deletesprite';
        this.div = shake;
        setModelRef(this.div, 'sprite', this);
    }

    stopShaking () {
        if (this.div.id != 'shakediv') {
            return;
        }
        var p = this.div;
        this.div = this.div.childNodes[0] as HTMLElement;
        enginePorts().getStage().currentPage.div.appendChild(this.div);
        if (p.id == 'shakediv') {
            p.parentNode!.removeChild(p);
        }

        var mtx = 'translate3d(' + (this.xcoor - this.cx) + 'px,' + (this.ycoor - this.cy) + 'px, 0px)';
        if (this.img) {
            mtx += ' rotate(' + this.angle + 'deg)';
            if (this.flip) {
                mtx += 'scale(' + -this.scale + ', ' + this.scale + ')';
            } else {
                mtx += 'scale(' + this.scale + ', ' + this.scale + ')';
            }
        }
        this.setTransform(mtx);
    }

    //////////////////////////////////////////
    // Save data
    /////////////////////////////////////////

    getData () {
        var data = (this.type == 'sprite') ? this.getSpriteData() : this.getTextBoxData();
        if (this.type != 'sprite') {
            return data;
        }
        const scriptsOwner = getModelRefAs<Scripts>(gn(this.id + '_scripts')!, 'scripts')!;
        var res: unknown[][] = [];
        var topblocks = scriptsOwner.getEncodableBlocks();
        for (var i = 0; i < topblocks.length; i++) {
            res.push(enginePorts().projectEncodeStrip(topblocks[i]));
        }
        data.scripts = res;
        return data;
    }

    getSpriteData () {
        var data: Record<string, unknown> = {};
        data.shown = this.shown;
        data.type = this.type;
        data.md5 = this.md5;
        data.id = this.id;
        data.flip = this.flip;
        data.name = this.name;
        data.angle = this.angle;
        data.scale = this.scale;
        data.speed = this.speed;
        data.defaultScale = this.defaultScale;
        data.sounds = this.sounds;
        data.xcoor = this.xcoor;
        data.ycoor = this.ycoor;
        data.cx = this.cx;
        data.cy = this.cy;
        data.w = this.w;
        data.h = this.h;
        data.homex = this.homex;
        data.homey = this.homey;
        data.homescale = this.homescale;
        data.homeshown = this.homeshown;
        data.homeflip = this.homeflip;
        return data;
    }

    getTextBoxData () {
        var data: Record<string, unknown> = {};
        data.shown = this.shown;
        data.type = this.type;
        data.id = this.id;
        data.speed = this.speed;
        data.cx = this.cx;
        data.cy = this.cy;
        data.w = Math.floor(this.w);
        data.h = Math.floor(this.h);
        data.xcoor = this.xcoor;
        data.ycoor = this.ycoor;
        data.homex = this.homex;
        data.homey = this.homey;
        data.str = this.str;
        data.color = this.color;
        data.fontsize = this.fontsize;
        data.fontFamily = this.fontFamily || (window.Settings && window.Settings.textSpriteFont) || 'Roboto';
        return data;
    }
}
