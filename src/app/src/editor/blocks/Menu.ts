import BlockSpecs from './BlockSpecs';
import { NOTE_IDS, getNoteSpec, normalizeNote, type NoteId } from './Notes';
import { enginePorts } from '../engine/ports';
import { getModelRefAs } from '../modelRegistry';
import XylophoneSynth from '../../utils/XylophoneSynth';
import type Block from './Block';
import type Page from '../engine/Page';
import type Scripts from '../ui/Scripts';
import {scaleMultiplier, setProps, setCanvasSize, newHTML,
    newDiv, getDocumentHeight, drawThumbnail, frame, globalx, globaly,
    dprCenterTransform} from '../../utils/lib';

export type DropDownCallback = (
    e: MouseEvent | PointerEvent,
    mu: HTMLElement,
    b: HTMLElement,
    c: string,
    opts?: { keepOpen?: boolean }
) => void;

let openMenu: HTMLElement | null = null;
let openMenuOnClose: (() => void) | null = null;

export default class Menu {
    // Referenced by the dropdown hover path but never defined anywhere in the
    // codebase (pre-existing broken hover); declared so the calls typecheck.
    static highlightdot: (evt: unknown) => void;
    static unhighlightdot: (evt: unknown) => void;

    static get openMenu () {
        return openMenu;
    }

    static set openMenu (newOpenMenu: HTMLElement | null) {
        openMenu = newOpenMenu;
    }

    static openDropDown (b: HTMLElement, fcn: DropDownCallback) {
        const block = getModelRefAs<Block>(b, 'block')!;
        if (block.blocktype === 'playnote') {
            Menu.openXylophoneMenu(b, fcn);
            return;
        }
        Menu.closeMyOpenMenu();
        var size = 50;
        var color = block.blocktype == 'setspeed' ? 'orange' : ((block.blocktype == 'emote' || block.blocktype == 'crayon') ? 'pink' : 'yellow');
        var list = JSON.parse(block.arg.list);
        var num = block.arg.numperrow;
        var p = b.parentNode as HTMLElement & { width?: number };
        var dh = size * Math.round(list.length / num);
        var rows = list.length / num;
        var w = size * list.length / rows;
        var scaledWidth = w * scaleMultiplier;
        var dx = b.left! + (b.offsetWidth - scaledWidth) / 2;
        if ((dx + scaledWidth) > p.width!) {
            dx -= ((dx + scaledWidth) - p.width!);
        }
        if (dx < 5) {
            dx = 5;
        }
        dx += globalx(p);
        var dy = b.top! + b.offsetHeight - ((10 + 18) * scaleMultiplier) + globaly(p);
        if ((dy + ((10 + dh) * scaleMultiplier)) > getDocumentHeight()) {
            dy = getDocumentHeight() - ((15 + dh) * scaleMultiplier);
        }
        var mu = newDiv(frame, dx, dy, w, dh, {
            position: 'absolute',
            zIndex: 100000,
            webkitTransform: 'translate(' + (-w / 2) + 'px,' + (-dh / 2) + 'px) '
                + 'scale(' + scaleMultiplier + ', ' + scaleMultiplier + ') '
                + 'translate(' + (w / 2) + 'px, ' + (dh / 2) + 'px)'
        });
        mu.setAttribute('class', 'menustyle ' + color);
        mu.active = b;
        for (var i = 0; i < list.length; i++) {
            Menu.addImageToDropDown(mu, list[i], b, fcn);
        }
        openMenu = mu;
    }

    static openXylophoneMenu (b: HTMLElement, onSelect: DropDownCallback) {
        Menu.closeMyOpenMenu();
        const block = getModelRefAs<Block>(b, 'block')!;
        const initialValue = normalizeNote(block.arg.argValue);
        const p = b.parentNode as HTMLElement & { width?: number };
        const w = 328;
        const h = 128;
        const scaledWidth = w * scaleMultiplier;
        let dx = (b.left || 0) + (b.offsetWidth - scaledWidth) / 2;
        const parentWidth = typeof p?.width === 'number' ? p.width : (p?.offsetWidth || w);
        if ((dx + scaledWidth) > parentWidth) {
            dx -= ((dx + scaledWidth) - parentWidth);
        }
        if (dx < 5) {
            dx = 5;
        }
        dx += p ? globalx(p) : 0;
        let dy = (b.top || 0) + b.offsetHeight - (4 * scaleMultiplier) + (p ? globaly(p) : 0);
        if ((dy + ((10 + h) * scaleMultiplier)) > getDocumentHeight()) {
            dy = getDocumentHeight() - ((15 + h) * scaleMultiplier);
        }
        if (dy < 5) {
            dy = 5;
        }

        const mu = newDiv(frame, dx, dy, w, h, {
            position: 'absolute',
            zIndex: 100000,
            webkitTransform: 'translate(' + (-w / 2) + 'px,' + (-h / 2) + 'px) '
                + 'scale(' + scaleMultiplier + ', ' + scaleMultiplier + ') '
                + 'translate(' + (w / 2) + 'px, ' + (h / 2) + 'px)'
        });
        mu.setAttribute('class', 'menustyle green xylo-menu');
        mu.setAttribute('role', 'group');
        mu.setAttribute('aria-label', 'Rainbow Xylophone');
        mu.active = b;

        const rail = newHTML('div', 'xylo-rail', mu);
        rail.setAttribute('aria-hidden', 'true');

        const barsContainer = newHTML('div', 'xylo-bars', mu);
        const barEls: HTMLElement[] = [];
        const hitTimers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();

        for (let i = 0; i < NOTE_IDS.length; i++) {
            const noteId = NOTE_IDS[i];
            const spec = getNoteSpec(noteId);
            const bar = newHTML('div', 'xylo-bar', barsContainer);
            bar.dataset.note = spec.id;
            bar.dataset.choice = 'Note_' + spec.id;
            bar.setAttribute('role', 'button');
            bar.setAttribute('tabindex', '-1');
            bar.setAttribute('aria-label', spec.id);
            bar.style.height = Math.round(spec.barHeightRatio * 96) + 'px';
            bar.style.backgroundColor = spec.color;
            bar.style.borderColor = spec.darkColor;
            if (spec.id === initialValue) {
                bar.classList.add('xylo-bar-selected');
            }

            const dotTop = newHTML('span', 'xylo-bar-dot', bar);
            dotTop.setAttribute('aria-hidden', 'true');
            if (spec.isHighOctave) {
                const star = newHTML('span', 'xylo-bar-star', bar);
                star.setAttribute('aria-hidden', 'true');
                star.textContent = '★';
            }
            const dotBottom = newHTML('span', 'xylo-bar-dot', bar);
            dotBottom.setAttribute('aria-hidden', 'true');
            barEls.push(bar);
        }

        let lastTappedInSession: NoteId | null = null;
        let activePointerId: number | null = null;
        let swipedAcrossDifferentBar = false;
        let lastSwipedNote: NoteId | null = null;
        let pointerDownNote: NoteId | null = null;

        const triggerBar = (evt: MouseEvent | PointerEvent, barEl: HTMLElement) => {
            const noteId = normalizeNote(barEl.dataset.note);
            const choice = 'Note_' + noteId;
            XylophoneSynth.playNote(noteId);

            for (let i = 0; i < barEls.length; i++) {
                barEls[i].classList.toggle('xylo-bar-selected', barEls[i] === barEl);
            }

            const prevTimer = hitTimers.get(barEl);
            if (prevTimer) {
                clearTimeout(prevTimer);
            }
            barEl.classList.remove('xylo-bar-hit');
            void barEl.offsetWidth;
            barEl.classList.add('xylo-bar-hit');
            hitTimers.set(barEl, setTimeout(() => {
                barEl.classList.remove('xylo-bar-hit');
                hitTimers.delete(barEl);
            }, 220));

            onSelect(evt, mu, b, choice, { keepOpen: true });
        };

        const findBarAtPoint = (clientX: number, clientY: number): HTMLElement | null => {
            if (typeof document.elementFromPoint !== 'function') {
                return null;
            }
            const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
            if (!el) {
                return null;
            }
            const bar = el.closest ? (el.closest('.xylo-bar') as HTMLElement | null) : null;
            if (bar && mu.contains(bar)) {
                return bar;
            }
            return null;
        };

        // Always stop propagation on mouse/pointer down inside the xylophone tray
        // so tapping bars never bubbles to window.onmousedown (ScratchJr.unfocus).
        mu.onmousedown = function (evt: MouseEvent) {
            evt.stopPropagation();
        };
        mu.onpointerdown = function (evt: PointerEvent) {
            evt.stopPropagation();
            if (!evt.isPrimary) {
                return;
            }
            const target = evt.target as HTMLElement | null;
            const barEl = target && target.closest ? (target.closest('.xylo-bar') as HTMLElement | null) : null;
            if (!barEl || !mu.contains(barEl)) {
                return;
            }
            evt.preventDefault();
            const noteId = normalizeNote(barEl.dataset.note);
            activePointerId = evt.pointerId;
            pointerDownNote = noteId;
            lastSwipedNote = noteId;
            swipedAcrossDifferentBar = false;
            if (typeof mu.setPointerCapture === 'function') {
                try {
                    mu.setPointerCapture(evt.pointerId);
                } catch (_) {
                    // Ignore capture errors on synthetic events
                }
            }
            triggerBar(evt, barEl);
        };
        mu.onpointermove = function (evt: PointerEvent) {
            if (activePointerId === null || evt.pointerId !== activePointerId) {
                return;
            }
            const barEl = findBarAtPoint(evt.clientX, evt.clientY);
            if (!barEl) {
                return;
            }
            const noteId = normalizeNote(barEl.dataset.note);
            if (noteId !== lastSwipedNote) {
                swipedAcrossDifferentBar = true;
                lastSwipedNote = noteId;
                lastTappedInSession = noteId;
                triggerBar(evt, barEl);
            }
        };
        const endPointer = (evt: PointerEvent) => {
            if (activePointerId === null || evt.pointerId !== activePointerId) {
                return;
            }
            const wasSwipe = swipedAcrossDifferentBar;
            const downNote = pointerDownNote;
            activePointerId = null;
            pointerDownNote = null;
            swipedAcrossDifferentBar = false;
            lastSwipedNote = null;
            if (evt.type === 'pointerup' && !wasSwipe && downNote !== null) {
                if (lastTappedInSession === downNote) {
                    Menu.closeMyOpenMenu();
                } else {
                    lastTappedInSession = downNote;
                }
            }
        };
        mu.onpointerup = endPointer;
        mu.onpointercancel = endPointer;

        // Fallback for mouse-only environments without PointerEvent (e.g. older jsdom)
        if (typeof PointerEvent === 'undefined') {
            for (let i = 0; i < barEls.length; i++) {
                const barEl = barEls[i];
                barEl.onmousedown = function (evt: MouseEvent) {
                    evt.preventDefault();
                    evt.stopPropagation();
                    const noteId = normalizeNote(barEl.dataset.note);
                    if (lastTappedInSession === noteId) {
                        triggerBar(evt, barEl);
                        Menu.closeMyOpenMenu();
                        return;
                    }
                    lastTappedInSession = noteId;
                    triggerBar(evt, barEl);
                };
            }
        }

        const onKeyDown = (evt: KeyboardEvent) => {
            if (evt.key === 'Escape') {
                evt.preventDefault();
                evt.stopPropagation();
                Menu.closeMyOpenMenu();
            }
        };
        window.addEventListener('keydown', onKeyDown);

        openMenu = mu;
        openMenuOnClose = () => {
            window.removeEventListener('keydown', onKeyDown);
            for (const timer of hitTimers.values()) {
                clearTimeout(timer);
            }
            hitTimers.clear();
            const finalValue = normalizeNote(block.arg.argValue);
            if (finalValue !== initialValue) {
                try {
                    const parentScripts = b.parentNode ? getModelRefAs<Scripts>(b.parentNode as HTMLElement, 'scripts') : undefined;
                    const spr = parentScripts?.spr;
                    const pageEl = spr?.div?.parentNode as HTMLElement | null;
                    const page = pageEl ? getModelRefAs<Page>(pageEl, 'page') : undefined;
                    if (spr && page) {
                        enginePorts().undoRecord({
                            action: 'scripts',
                            where: page.id,
                            who: spr.id,
                        });
                        enginePorts().storyStart('BlockArg.prototype.closePictureMenu');
                    }
                } catch (_) {
                    // Ignore in isolated harnesses where engine ports are not installed
                }
            }
        };
    }

    static addImageToDropDown (mu: HTMLElement, c: string, block: HTMLElement, fcn: DropDownCallback) {
        var img = BlockSpecs.getImageFrom('assets/blockicons/' + c, 'svg');
        var cs = newHTML('div', 'ddchoice', mu);
        var micon = newHTML('canvas', undefined, cs) as HTMLCanvasElement;
        var iconSize = 42;
        var scaledIconSize = iconSize * window.devicePixelRatio;
        setCanvasSize(micon, scaledIconSize, scaledIconSize);
        setProps(micon.style, {
            webkitTransform: dprCenterTransform(scaledIconSize, scaledIconSize)
        });
        if (!img.complete) {
            img.addEventListener('load', function () {
                drawThumbnail(img, micon);
            }, { once: true });
        } else {
            drawThumbnail(img, micon);
        }
        cs.onmouseover = function (evt: MouseEvent) {
            if (Menu.highlightdot) {
                Menu.highlightdot(evt);
            }
        };
        cs.onmouseout = function (evt: MouseEvent) {
            if (Menu.unhighlightdot) {
                Menu.unhighlightdot(evt);
            }
        };
        cs.onmousedown = function (evt: MouseEvent & { touches?: TouchList }) {
            if (('isPrimary' in evt && !(evt as PointerEvent).isPrimary) || (evt.touches && evt.touches.length > 1)) {
                return;
            }
            evt.preventDefault();
            evt.stopPropagation();
            fcn(evt, mu, block, c);
        };
        cs.onpointerdown = function (evt: PointerEvent) {
            if (evt.isPrimary && (evt.pointerType === 'touch' || evt.pointerType === 'pen')) {
                evt.preventDefault();
                evt.stopPropagation();
                fcn(evt, mu, block, c);
            }
        };
    }

    static closeMyOpenMenu () {
        const menu = openMenu;
        const onClose = openMenuOnClose;
        openMenu = null;
        openMenuOnClose = null;
        if (menu && menu.parentNode) {
            menu.parentNode.removeChild(menu);
        }
        if (onClose) {
            onClose();
        }
    }
}
