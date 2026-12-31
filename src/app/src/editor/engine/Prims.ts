import { enginePorts } from './ports';
import ScratchAudio from '../../utils/ScratchAudio';
import XylophoneSynth from '../../utils/XylophoneSynth';
import type Sound from '../../utils/Sound';
import { getNoteBeatTicks, normalizeNote } from '../blocks/Notes';
import { GRID_SIZE } from './stageMetrics';
import { getModelRefAs } from '../modelRegistry';
import Vector from '../../geom/Vector';
import {gn} from '../../utils/lib';
import type Thread from './Thread';
import type {BlockLike} from './Thread';
import type Sprite from './Sprite';
import type Scripts from '../ui/Scripts';
let tinterval = 1;
let hopList = [-48, -30, -22, -14, -6, 0, 6, 14, 22, 30, 48];
export default class Prims {
    // Attached by ScratchJr.js at startup (block implementations)
    static Bigger: (strip: Thread) => void;
    static Smaller: (strip: Thread) => void;
    static SetColor: (strip: Thread) => void;
    static time: number;
    static table: Record<string, (strip: Thread) => void>;
    static get hopList () {
        return hopList;
    }
    static init () {
        Prims.table = {
            done: Prims.Done,
            missing: Prims.Ignore,
            onflag: Prims.Ignore,
            onmessage: Prims.Ignore,
            onclick: Prims.Ignore,
            ontouch: Prims.OnTouch,
            ontouchsprite: Prims.OnTouch,
            ontouchcolor: Prims.OnTouchColor,
            onchat: Prims.Ignore,
            repeat: Prims.Repeat,
            forward: Prims.Forward,
            back: Prims.Back,
            up: Prims.Up,
            down: Prims.Down,
            left: Prims.Left,
            right: Prims.Right,
            flipX: Prims.FlipX,
            home: Prims.Home,
            randompos: Prims.RandomPos,
            setspeed: Prims.SetSpeed,
            message: Prims.Message,
            setcolor: Prims.SetColor,
            bigger: Prims.Bigger,
            smaller: Prims.Smaller,
            wait: Prims.Wait,
            waitrandom: Prims.WaitRandom,
            caretcmd: Prims.Ignore,
            caretstart: Prims.Ignore,
            caretend: Prims.Ignore,
            caretrepeat: Prims.Ignore,
            gotopage: Prims.GotoPage,
            randompage: Prims.RandomPage,
            endstack: Prims.DoNextBlock,
            stopall: Prims.StopAll,
            stopmine: Prims.StopMine,
            forever: Prims.Forever,
            hop: Prims.Hop,
            show: Prims.Show,
            hide: Prims.Hide,
            playsnd: Prims.playSound,
            playusersnd: Prims.playSound,
            playnote: Prims.PlayNote,
            grow: Prims.Grow,
            shrink: Prims.Shrink,
            same: Prims.Same,
            say: Prims.Say,
            emote: Prims.Emote,
            crayon: Prims.Crayon,
            color: Prims.Color,
            fade: Prims.Fade
        };
    }
    static Done (strip: Thread) {
        if (strip.oldblock != null) {
            strip.oldblock.unhighlight();
        }
        strip.oldblock = null;
        strip.isRunning = false;
    }
    static setTime (strip: Thread) {
        strip.time = Date.now();
    }
    static showTime (_strip?: Thread) {
        //var time = ((new Date()) - strip.time) / 1000;
        // 	ScratchJr.log (strip.thisblock.blocktype, time, "sec") ;
    }
    static DoNextBlock (strip: Thread) {
        strip.waitTimer = tinterval * 10;
        strip.thisblock = strip.thisblock.next!;
    }
    static StopAll () {
        enginePorts().stopStrips();
    }
    static StopMine (strip: Thread) {
        var spr = strip.spr;
        for (var i = 0; i < enginePorts().getRuntime().threadsRunning.length; i++) {
            if ((enginePorts().getRuntime().threadsRunning[i].spr == spr)
                 && (enginePorts().getRuntime().threadsRunning[i].thisblock != strip.thisblock)) {
                enginePorts().getRuntime().threadsRunning[i].stop(true);
            }
        }
        strip.thisblock = strip.thisblock.next!;
        enginePorts().getRuntime().yield = true;
    }
    static playSound (strip: Thread) {
        var b = strip.thisblock;
        var name = b.getSoundName(strip.spr.sounds) as string;
        //	console.log ('playSound', name);
        if (!strip.audio) {
            var snd = (ScratchAudio.projectSounds as Record<string, Sound>)[name];
            if (!snd) {
                strip.thisblock = strip.thisblock.next!;
                return;
            }
            strip.audio = snd;
            snd.play();
        //	console.log ("playSound", snd, strip.audio, snd.source.playbackState);
        }
        if (strip.audio && strip.audio.done()) {
            strip.audio.clear();
            strip.thisblock = strip.thisblock.next!;
            strip.audio = undefined;
        }
        strip.waitTimer = tinterval * 4;
    }
    static PlayNote (strip: Thread) {
        var b = strip.thisblock;
        var s = strip.spr;
        var note = normalizeNote(b.getArgValue());
        XylophoneSynth.playNote(note);
        if (s.shown !== false) {
            s.playNoteVisual(note);
        }
        strip.waitTimer = getNoteBeatTicks(s.speed);
        Prims.setTime(strip);
        strip.thisblock = strip.thisblock.next!;
    }
    static Say (strip: Thread) {
        var b = strip.thisblock;
        var s = strip.spr;
        var str = b.getArgValue() as string;
        if (strip.count < 0) {
            strip.count = Math.max(30, Math.round(str.length / 8) * 30); // 7 chars per seconds;
            s.openBalloon(str);
            Prims.setTime(strip);
        } else {
            var count = strip.count;
            count--;
            if (count < 0) {
                strip.count = -1;
                s.closeBalloon();
                Prims.showTime(strip);
                strip.thisblock = strip.thisblock.next!;
            } else {
                strip.waitTimer = tinterval;
                strip.count = count;
            }
        }
    }
    static Emote (strip: Thread) {
        var b = strip.thisblock;
        var s = strip.spr;
        var emote = b.getArgValue();
        if (strip.count < 0) {
            // Fixed ~1.8s beat-by-beat duration (28 ticks * 2 * 32ms ~ 1.8s, matching Say("hi"))
            strip.count = 28;
            s.openEmoteBalloon(emote);
            Prims.setTime(strip);
        } else {
            var count = strip.count;
            count--;
            if (count < 0) {
                strip.count = -1;
                s.closeBalloon();
                Prims.showTime(strip);
                strip.thisblock = strip.thisblock.next!;
            } else {
                strip.waitTimer = tinterval;
                strip.count = count;
            }
        }
    }
    static Crayon (strip: Thread) {
        var b = strip.thisblock;
        var s = strip.spr;
        s.setTrailMode(b.getArgValue());
        Prims.showTime(strip);
        strip.waitTimer = tinterval;
        strip.thisblock = strip.thisblock.next!;
    }
    static GotoPage (strip: Thread) {
        var b = strip.thisblock;
        var n = Number(b.getArgValue());
        if (strip.count < 0) {
            strip.count = 2; // delay for a 10th of a second
            Prims.setTime(strip);
        } else {
            var count = strip.count;
            count--;
            if (count < 0) {
                strip.count = -1;
                Prims.showTime(strip);
                enginePorts().getStage().gotoPage(n);
            } else {
                strip.waitTimer = tinterval;
                strip.count = count;
            }
        }
    }
    static RandomPage (strip: Thread) {
        if (strip.count < 0) {
            strip.count = 2; // delay for a 10th of a second
            Prims.setTime(strip);
        } else {
            var count = strip.count;
            count--;
            if (count < 0) {
                strip.count = -1;
                Prims.showTime(strip);
                var stage = enginePorts().getStage();
                if (stage && stage.pages && stage.pages.length > 1) {
                    var curIdx = stage.pages.indexOf(stage.currentPage);
                    var candidates: number[] = [];
                    for (var i = 0; i < stage.pages.length; i++) {
                        if (i !== curIdx) {
                            candidates.push(i + 1); // 1-based page number
                        }
                    }
                    if (candidates.length > 0) {
                        var randPageNum = candidates[Math.floor(Math.random() * candidates.length)];
                        stage.gotoPage(randPageNum);
                    }
                }
            } else {
                strip.waitTimer = tinterval;
                strip.count = count;
            }
        }
    }
    static Forever (strip: Thread) {
        strip.thisblock = strip.firstBlock.aStart ? strip.firstBlock.next! : strip.firstBlock;
        enginePorts().getRuntime().yield = true;
    }
    static Repeat (strip: Thread) {
        var b = strip.thisblock;
        var n = Number(b.getArgValue());
        if (n < 1) {
            n = 1;
        }
        if (b.repeatCounter! < 0) {
            b.repeatCounter = n;
        }
        if (b.repeatCounter == 0) {
            b.repeatCounter = -1;
            strip.thisblock = strip.thisblock.next!;
            strip.waitTimer = tinterval;
        } else {
            strip.stack.push(strip.thisblock);
            b.repeatCounter!--;
            strip.thisblock = strip.thisblock.inside!;
            enginePorts().getRuntime().yield = true;
        }
    }
    static Ignore (strip: Thread) {
        strip.thisblock = strip.thisblock.next!;
    }
    static Wait (strip: Thread) {
        var n = Number(strip.thisblock.getArgValue());
        strip.waitTimer = Math.round(n * 3.125); // thenth of a second
        Prims.setTime(strip);
        strip.thisblock = strip.thisblock.next!;
    }
    static WaitRandom (strip: Thread) {
        const value = Number(strip.thisblock.getArgValue());
        const maximum = Number.isFinite(value) ? Math.max(0, Math.min(50, Math.floor(value))) : 0;
        const delay = Math.floor(Math.random() * (maximum + 1));
        strip.waitTimer = Math.round(delay * 3.125);
        Prims.setTime(strip);
        strip.thisblock = strip.thisblock.next!;
    }
    static FlipX (strip: Thread) {
        var spr = strip.spr;
        spr.flipX();
        strip.waitTimer = tinterval;
        strip.thisblock = strip.thisblock.next!;
    }
    static Home (strip: Thread) {
        var spr = strip.spr;
        spr.goHome();
        strip.waitTimer = tinterval;
        strip.thisblock = strip.thisblock.next!;
    }
    static RandomPos (strip: Thread) {
        var s = strip.spr;
        if (strip.distance == null || strip.distance < 0) {
            var col = Math.floor(Math.random() * 20); // 0..19
            var row = Math.floor(Math.random() * 15); // 0..14
            var target = { x: col * GRID_SIZE, y: row * GRID_SIZE };
            (strip as any).randomTarget = target;
            var diff = Vector.diff(target, { x: s.xcoor, y: s.ycoor });
            var dist = Vector.len(diff);
            if (dist < 1) {
                s.setPos(target.x, target.y);
                strip.distance = -1;
                (strip as any).randomTarget = null;
                strip.thisblock = strip.thisblock.next!;
                return;
            }
            strip.distance = dist;
            strip.vector = Vector.norm(diff);
            Prims.setTime(strip);
        }
        var step = s.speed * 2;
        if (strip.distance <= step) {
            var targetPos = (strip as any).randomTarget;
            if (targetPos) {
                s.setPos(targetPos.x, targetPos.y);
            } else {
                var finalDiff = Vector.scale(strip.vector, strip.distance);
                s.setPos(s.xcoor + finalDiff.x, s.ycoor + finalDiff.y);
            }
            strip.distance = -1;
            strip.vector = { x: 0, y: 0 };
            (strip as any).randomTarget = null;
            Prims.showTime(strip);
            strip.thisblock = strip.thisblock.next!;
        } else {
            var dVector = Vector.scale(strip.vector, step);
            s.setPos(s.xcoor + dVector.x, s.ycoor + dVector.y);
            strip.distance -= step;
            strip.waitTimer = tinterval;
        }
    }
    static SetSpeed (strip: Thread) {
        var s = strip.spr;
        var num = Number(strip.thisblock.getArgValue()); // 0 - 1 - 2
        s.speed = 2 ** num; // eslint-disable-line no-restricted-properties
        strip.waitTimer = tinterval;
        strip.thisblock = strip.thisblock.next!;
    }
    static Hop (strip: Thread) {
        if (strip.count < 0) { // setup the hop
            strip.count = hopList.length;
            Prims.setTime(strip);
        }
        Prims.hopTo(strip);
    }
    static hopTo (strip: Thread) {
        var s = strip.spr;
        var b = strip.thisblock;
        var n = Number(b.getArgValue());
        var count = strip.count;
        count--;
        if (count < 0) {
            strip.count = -1;
            strip.vector = {
                x: 0,
                y: 0
            };
            Prims.showTime(strip);
            strip.thisblock = strip.thisblock.next!;
        } else {
            strip.vector = {
                x: 0,
                y: hopList[count]
            };
            var dy = s.ycoor - strip.vector.y / 5 * n;
            if (dy < 0) {
                dy = 0;
            }
            if (dy >= (360 - GRID_SIZE)) {
                dy = (360 - GRID_SIZE);
            }
            s.setPos(s.xcoor + strip.vector.x, dy);
            strip.waitTimer = tinterval + Math.floor(2 ** (2 - Math.floor(s.speed / 2)) / 2); // eslint-disable-line no-restricted-properties
            strip.count = count;
        }
    }
    static moveInDirection (strip: Thread, vec: {x: number; y: number}, flip?: 'forward' | 'back') {
        var s = strip.spr;
        var num = Number(strip.thisblock.getArgValue()) * 24;
        var distance = Math.abs(num);
        if (flip === 'forward' && s.flip) {
            s.flip = false;
            s.render();
        } else if (flip === 'back' && !s.flip) {
            s.flip = true;
            s.render();
        }
        if (num == 0) {
            strip.thisblock = strip.thisblock.next!;
            strip.waitTimer = flip ? tinterval * 2 ** (2 - Math.floor(s.speed / 2)) : tinterval; // eslint-disable-line no-restricted-properties
            strip.vector = { x: 0, y: 0 };
            strip.distance = -1;
            return;
        }
        if (strip.distance < 0) {
            strip.distance = distance;
            strip.vector = vec;
            Prims.setTime(strip);
        }
        Prims.moveAtSpeed(strip);
    }
    static Down (strip: Thread) {
        Prims.moveInDirection(strip, { x: 0, y: 2 });
    }
    static Up (strip: Thread) {
        Prims.moveInDirection(strip, { x: 0, y: -2 });
    }
    static Forward (strip: Thread) {
        Prims.moveInDirection(strip, { x: 2, y: 0 }, 'forward');
    }
    static Back (strip: Thread) {
        Prims.moveInDirection(strip, { x: -2, y: 0 }, 'back');
    }
    static moveAtSpeed (strip: Thread) {
        var s = strip.spr;
        var distance = strip.distance;
        var num = Number(strip.thisblock.getArgValue()) * 12; // 1/2 cell size since vector is double
        var vector = Vector.scale(strip.vector, s.speed * Math.abs(num) / num);
        distance -= Math.abs(Vector.len(vector));
        if (distance < 0) {
            vector = Vector.scale(strip.vector, strip.distance);
            s.setPos(s.xcoor + vector.x, s.ycoor + vector.y);
            strip.distance = -1;
            strip.vector = {
                x: 0,
                y: 0
            };
            Prims.showTime(strip);
            strip.thisblock = strip.thisblock.next!;
        } else {
            s.setPos(s.xcoor + vector.x, s.ycoor + vector.y);
            strip.waitTimer = tinterval;
            strip.distance = distance;
        }
    }
    static turn (strip: Thread, direction: number) {
        var s = strip.spr;
        var num = Number(strip.thisblock.getArgValue()) * 30;
        if (strip.count < 0) {
            strip.count = Math.floor(Math.abs(num) / s.speed * 0.25);
            strip.angleStep = direction * s.speed * 4 * Math.abs(num) / num;
            strip.finalAngle = s.angle + direction * num;
            strip.finalAngle = strip.finalAngle % 360;
            if (strip.finalAngle < 0) {
                strip.finalAngle += 360;
            }
            if (strip.finalAngle > 360) {
                strip.finalAngle -= 360;
            }
            Prims.setTime(strip);
        }
        Prims.turning(strip);
    }
    static Right (strip: Thread) {
        Prims.turn(strip, 1);
    }
    static Left (strip: Thread) {
        Prims.turn(strip, -1);
    }
    static turning (strip: Thread) {
        var s = strip.spr;
        var count = strip.count;
        count--;
        if (count < 0) {
            strip.count = -1;
            s.setHeading(strip.finalAngle);
            Prims.showTime(strip);
            strip.thisblock = strip.thisblock.next!;
        } else {
            s.setHeading(s.angle + strip.angleStep);
            strip.waitTimer = tinterval;
            strip.count = count;
        }
    }
    static Same (strip: Thread) {
        var s = strip.spr;
        s.clearEffects();
        var n = (s.defaultScale - s.scale) / s.defaultScale * 10;
        if (n == 0) {
            strip.waitTimer = tinterval;
            strip.thisblock = strip.thisblock.next!;
            strip.count = -1;
            strip.distance = -1;
            if (!strip.firstBlock.aStart) {
                s.homescale = s.defaultScale;
            }
            return;
        }
        if (strip.count < 0) {
            strip.distance = s.defaultScale * Math.abs(n) / n * s.speed;
            strip.count = Math.floor(5 * Math.floor(Math.abs(n)) / s.speed);
            Prims.setTime(strip);
            if (!strip.firstBlock.aStart) {
                s.homescale = s.defaultScale;
            }
        }
        if (strip.count == 0) {
            strip.count = -1;
            s.noScaleFor();
            strip.distance = -1;
            Prims.showTime(strip);
            strip.thisblock = strip.thisblock.next!;
        } else {
            s.changeSizeBy(strip.distance * 2);
            strip.waitTimer = tinterval;
            strip.count = strip.count - 1;
        }
    }
    static resizeSprite (strip: Thread, direction: number) {
        var s = strip.spr;
        var n = Number(strip.thisblock.getArgValue());
        if (strip.count < 0) {
            strip.distance = s.scale + direction * (10 * n * s.defaultScale) / 100;
            strip.distance = Math.round(strip.distance * 1000) / 1000;
            strip.count = Math.floor(5 * Math.abs(n) / s.speed);
            Prims.setTime(strip);
        }
        if (strip.count == 0) {
            strip.count = -1;
            s.setScaleTo(strip.distance);
            if (!strip.firstBlock.aStart) {
                s.homescale = s.scale;
            }
            strip.distance = -1;
            Prims.showTime(strip);
            strip.thisblock = strip.thisblock.next!;
        } else {
            s.changeSizeBy(direction * s.defaultScale * 2 * s.speed * Math.abs(n) / n);
            strip.waitTimer = tinterval;
            strip.count = strip.count - 1;
        }
    }
    static Grow (strip: Thread) {
        Prims.resizeSprite(strip, 1);
    }
    static Shrink (strip: Thread) {
        Prims.resizeSprite(strip, -1);
    }
    static Color (strip: Thread) {
        var s = strip.spr;
        var n = Number(strip.thisblock.getArgValue());
        if (isNaN(n)) {
            n = 1;
        }
        s.changeColorBy(n);
        Prims.showTime(strip);
        strip.waitTimer = tinterval;
        strip.thisblock = strip.thisblock.next!;
    }
    static Fade (strip: Thread) {
        var s = strip.spr;
        var n = Number(strip.thisblock.getArgValue());
        if (isNaN(n)) {
            n = 1;
        }
        s.changeFadeBy(n);
        Prims.showTime(strip);
        strip.waitTimer = tinterval;
        strip.thisblock = strip.thisblock.next!;
    }
    static fadeSprite (strip: Thread, shown: boolean) {
        var s = strip.spr;
        s.shown = shown;
        if (strip.count < 0) {
            strip.count = s.speed == 4 ? 0 : Math.floor(15 / s.speed);
            Prims.setTime(strip);
        }
        if (strip.count == 0) {
            strip.count = -1;
            s.div.style.opacity = shown ? '1' : '0';
            Prims.showTime(strip);
            strip.thisblock = strip.thisblock.next!;
            if (!strip.firstBlock.aStart) {
                s.homeshown = shown;
            }
        } else {
            var current = Number(s.div.style.opacity);
            var delta = s.speed / 15;
            s.div.style.opacity = String(shown ? Math.min(1, current + delta) : Math.max(0, current - delta));
            strip.waitTimer = tinterval * 2;
            strip.count = strip.count - 1;
        }
    }
    static Show (strip: Thread) {
        Prims.fadeSprite(strip, true);
    }
    static Hide (strip: Thread) {
        Prims.fadeSprite(strip, false);
    }
    static OnTouch (strip: Thread) {
        var isRunning = false;
        try {
            isRunning = enginePorts().isUserStart();
        } catch (_) {
            isRunning = true;
        }
        if (!isRunning) {
            strip.waitTimer = tinterval * 4;
            return;
        }
        var s = strip.spr;
        const target = strip.thisblock.blocktype === 'ontouchsprite' ? String(strip.thisblock.getArgValue() || '') : undefined;
        if (s.touchingAny(target)) {
            strip.stack.push(strip.firstBlock);
            strip.thisblock = strip.thisblock.next!;
        }
        strip.waitTimer = tinterval;
    }
    static OnTouchColor (strip: Thread) {
        var isRunning = false;
        try {
            isRunning = enginePorts().isUserStart();
        } catch (_) {
            isRunning = true;
        }
        if (!isRunning) {
            strip.waitTimer = tinterval * 4;
            return;
        }
        var s = strip.spr;
        var colorVal = strip.thisblock.getArgValue();
        if (s.touchingColor(colorVal as string)) {
            strip.stack.push(strip.firstBlock);
            strip.thisblock = strip.thisblock.next!;
        }
        strip.waitTimer = tinterval;
    }
    static Message (strip: Thread) {
        var b = strip.thisblock;
        var pair;
        if (strip.firstTime) {
            var receivers: Array<[Sprite, BlockLike]> = [];
            var msg = b.getArgValue();
            var findReceivers = function (block: BlockLike, s: Sprite) {
                if ((block.blocktype == 'onmessage') && (block.getArgValue() == msg)) {
                    receivers.push([s, block]);
                }
            };
            Prims.applyToAllStrips(['onmessage'], findReceivers);
            var newthreads: Thread[] = [];
            for (var i = 0; i < receivers.length; i++) {
                pair = receivers[i];
                newthreads.push(enginePorts().getRuntime().restartThread(pair[0], pair[1], true));
            }
            strip.firstTime = false;
            strip.called = newthreads;
        }
        // after first time
        var done = true;
        for (var j = 0; j < strip.called!.length; j++) {
            if (strip.called![j].isRunning) {
                done = false;
            }
        }
        if (done) {
            strip.called = null;
            strip.firstTime = true;
            strip.thisblock = strip.thisblock.next!;
            strip.waitTimer = tinterval * 2;
        } else {
            enginePorts().getRuntime().yield = true;
        }
    }
    static applyToAllStrips (list: string[], fcn: (block: BlockLike, s: Sprite) => void) {
        if (!enginePorts().getStage()) {
            return;
        }
        var page = enginePorts().getStage().currentPage;
        if (!page) {
            return;
        }
        if (!page.div) {
            return;
        }
        for (var i = 0; i < page.div.childElementCount; i++) {
            var spr = getModelRefAs<Sprite>(page.div.childNodes[i] as HTMLElement, 'sprite')!;
            if (!spr) {
                continue;
            }
            var sc = gn(spr.id + '_scripts')!;
            if (!sc) {
                continue;
            }
            const scriptsOwner = getModelRefAs<Scripts>(sc, 'scripts')!;
            var topblocks = scriptsOwner.getBlocksType(list);
            for (var j = 0; j < topblocks.length; j++) {
                fcn(topblocks[j], spr);
            }
        }
    }
}
