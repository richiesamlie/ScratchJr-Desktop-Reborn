import {gn} from '../utils/lib';
import Localization from '../utils/Localization';

export function inappAbout () {
    gn('aboutScratchjrTitle')!.textContent = Localization.localize('ABOUT_SCRATCHJR');
    gn('aboutWhatIs')!.textContent = Localization.localize('ABOUT_WHAT_IS');
    gn('aboutDescription')!.innerHTML = Localization.localize('ABOUT_DESCRIPTION') + '<br/><br/>'
        + Localization.localize('ABOUT_INSPIRED_BY');
    gn('aboutWhyCreate')!.textContent = Localization.localize('ABOUT_WHY_CREATE');
    gn('aboutWhyCreateDescription')!.innerHTML = Localization.localize('ABOUT_WHY_CREATE_DESCRIPTION');
    gn('aboutWhoCreated')!.textContent = Localization.localize('ABOUT_WHO_CREATED');
    gn('aboutWhoCreatedDescription')!.innerHTML = (
        Localization.localize('ABOUT_WHO_CREATED_DESCRIPTION'));
    gn('aboutWhoSupported')!.textContent = Localization.localize('ABOUT_WHO_SUPPORTED');
    gn('aboutWhoSupportedDescription')!.innerHTML = (
        Localization.localize('ABOUT_WHO_SUPPORTED_DESCRIPTION')
    );

    // PBS-only
    if (window.Settings!.edition == 'PBS') {
        gn('aboutWhatIsPbs')!.innerHTML = Localization.localize('ABOUT_WHAT_IS_PBS');
        gn('aboutWhatIsPbsDescription')!.innerHTML = Localization.localize('ABOUT_WHAT_IS_PBS_DESCRIPTION');
        gn('aboutPbsShows')!.innerHTML = Localization.localize('ABOUT_PBS_SHOWS');
        gn('aboutPbsShowsDescription')!.innerHTML = Localization.localize('ABOUT_PBS_SHOWS_DESCRIPTION');
    }
}

let activeGuideListener: ((e: MouseEvent) => void) | null = null;

function setGuideListener (listener: (e: MouseEvent) => void) {
    if (activeGuideListener) {
        document.removeEventListener('mousedown', activeGuideListener, false);
    }
    activeGuideListener = listener;
    document.addEventListener('mousedown', listener, false);
}

export function inappInterfaceGuide () {
    var interfaceKeyHeaderNode = gn('interface-key-header')!;
    var interfaceKeyDescriptionNode = gn('interface-key-description')!;

    interfaceKeyHeaderNode.textContent = Localization.localize('INTERFACE_GUIDE_SAVE', {N: 1});
    interfaceKeyDescriptionNode.textContent = Localization.localize('INTERFACE_GUIDE_SAVE_DESCRIPTION');

    var interfaceKeys = [
        'SAVE',
        'STAGE',
        'PRESENTATION_MODE',
        'GRID',
        'CHANGE_BG',
        'ADD_TEXT',
        'RESET_CHAR',
        'GREEN_FLAG',
        'PAGES',
        'PROJECT_INFO',
        'UNDO_REDO',
        'PROGRAMMING_SCRIPT',
        'PROGRAMMING_AREA',
        'BLOCKS_PALETTE',
        'BLOCKS_CATEGORIES',
        'CHARACTERS'
    ];

    var interfaceDescriptions: string[][] = [];
    for (var i = 0; i < interfaceKeys.length; i++) {
        var key = interfaceKeys[i];
        interfaceDescriptions.push([
            Localization.localize('INTERFACE_GUIDE_' + key, { N: i + 1 }),
            Localization.localize('INTERFACE_GUIDE_' + key + '_DESCRIPTION')
        ]);
    }


    var currentButton = document.getElementById('interface-button-save');

    var switchHelp = function (e: MouseEvent) {
        var target = e.target as HTMLElement;
        if (target.className == 'interface-button-text') {
            var descriptionId = parseInt(target.innerText, 10) - 1;
            interfaceKeyHeaderNode.textContent = interfaceDescriptions[descriptionId][0];
            interfaceKeyDescriptionNode.textContent = interfaceDescriptions[descriptionId][1];
            currentButton!.className = 'interface-button';
            currentButton = target.parentNode as HTMLElement;
            currentButton!.className = currentButton!.className + ' interface-button-selected';
            window.parent.ScratchAudio!.sndFXWithVolume('keydown.wav', 0.3);
        }
    };
    setGuideListener(switchHelp);
}

export function inappPaintEditorGuide () {
    var paintKeyHeaderNode = gn('paint-key-header')!;
    var paintKeyDescriptionNode = gn('paint-key-description')!;

    paintKeyHeaderNode.textContent = Localization.localize('PAINT_GUIDE_UNDO', { N: 1 });
    paintKeyDescriptionNode.textContent = Localization.localize('PAINT_GUIDE_UNDO_DESCRIPTION');

    var paintKeys = [
        'UNDO',
        'REDO',
        'SHAPE',
        'CHARACTER_NAME',
        'CUT',
        'DUPLICATE',
        'ROTATE',
        'DRAG',
        'SAVE',
        'FILL',
        'CAMERA',
        'COLOR',
        'LINE_WIDTH'
    ];

    var paintDescriptions: string[][] = [];
    for (var i = 0; i < paintKeys.length; i++) {
        var key = paintKeys[i];
        paintDescriptions.push([
            Localization.localize('PAINT_GUIDE_' + key, { N: i + 1 }),
            Localization.localize('PAINT_GUIDE_' + key + '_DESCRIPTION')
        ]);
    }


    var currentButton = document.getElementById('paint-button-undo');

    var switchHelp = function (e: MouseEvent) {
        var target = e.target as HTMLElement;
        if (target.className == 'paint-button-text') {
            var descriptionId = parseInt(target.innerText, 10) - 1;
            paintKeyHeaderNode.textContent = paintDescriptions[descriptionId][0];
            paintKeyDescriptionNode.textContent = paintDescriptions[descriptionId][1];
            currentButton!.className = 'paint-button';
            currentButton = target.parentNode as HTMLElement;
            currentButton!.className = currentButton!.className + ' paint-button-selected';
            window.parent.ScratchAudio!.sndFXWithVolume('keydown.wav', 0.3);
        }
    };
    setGuideListener(switchHelp);
}

export function inappBlocksGuide () {
    const reborn = {
        BLOCKS_REBORN: 'ScratchJr Reborn blocks',
        BLOCKS_FLIP_REBORN: 'Flip horizontally',
        BLOCKS_FLIP_REBORN_DESCRIPTION: 'Mirrors the character left to right. Use it to make a character face the other way.',
        BLOCKS_RANDOM_POS: 'Go to Random Position',
        BLOCKS_RANDOM_POS_DESCRIPTION: 'Moves the character to a random square on the grid.',
        BLOCKS_TOUCH_COLOR: 'Start on touching color',
        BLOCKS_TOUCH_COLOR_DESCRIPTION: 'Starts the script when the character touches the selected stage color during play. Choose a color or use the eyedropper. For example, react when reaching a red area.',
        BLOCKS_RANDOM_WAIT: 'Random wait',
        BLOCKS_RANDOM_WAIT_DESCRIPTION: 'Waits a random time from zero to the number shown, in tenths of a second, then continues. 10 means up to one second; 50 means up to five seconds. A new delay is chosen each time the block runs.',
        BLOCKS_TOUCH_CHARACTER: 'Start on touching character',
        BLOCKS_TOUCH_CHARACTER_DESCRIPTION: 'Choose another character on this page using the picture button. During play, starts when they touch, like Start on Bump but only for that character. It can repeat while they remain touching. A missing target does nothing; choose again after deleting the target or copying the script to another page.',
        BLOCKS_RANDOM_PAGE: 'Go to random page',
        BLOCKS_RANDOM_PAGE_DESCRIPTION: 'Changes to a random page in the project.',
        BLOCKS_EMOTE: 'Show Feeling',
        BLOCKS_EMOTE_DESCRIPTION: 'Shows a picture bubble above the character with a playful reaction—no typing needed.',
        BLOCKS_CRAYON: 'Crayon Trail',
        BLOCKS_CRAYON_DESCRIPTION: 'Draws a colorful trail behind the character as it moves. Pick a color, rainbow, lift the crayon off, or erase the page.',
        BLOCKS_PLAY_NOTE: 'Play Note',
        BLOCKS_PLAY_NOTE_DESCRIPTION: 'Plays a musical note on the rainbow xylophone. Tap the bars to pick a note and change speed to play slower or faster.'
    };
    for (const [key, fallback] of Object.entries(reborn)) {
        const el = gn(key);
        if (el) {
            el.textContent = Localization.localizeWithFallback(key, fallback);
        }
    }
    // Localized category names
    const categoryHeaders: Array<[string, string]> = [
        ['yellow-block-category-header', 'BLOCKS_TRIGGERING_BLOCKS'],
        ['blue-block-category-header', 'BLOCKS_MOTION_BLOCKS'],
        ['purple-block-category-header', 'BLOCKS_LOOKS_BLOCKS'],
        ['green-block-category-header', 'BLOCKS_SOUND_BLOCKS'],
        ['orange-block-category-header', 'BLOCKS_CONTROL_BLOCKS'],
        ['red-block-category-header', 'BLOCKS_END_BLOCKS'],
    ];
    for (const [id, key] of categoryHeaders) {
        const el = gn(id);
        if (el) {
            el.textContent = Localization.localize(key);
        }
    }

    var blockDescriptionKeys = [
        'BLOCKS_GREEN_FLAG',
        'BLOCKS_GREEN_FLAG_DESCRIPTION',
        'BLOCKS_ON_TAP',
        'BLOCKS_ON_TAP_DESCRIPTION',
        'BLOCKS_ON_TOUCH',
        'BLOCKS_ON_TOUCH_DESCRIPTION',
        'BLOCKS_ON_MESSAGE',
        'BLOCKS_ON_MESSAGE_DESCRIPTION',
        'BLOCKS_SEND_MESSAGE',
        'BLOCKS_SEND_MESSAGE_DESCRIPTION',
        'BLOCKS_MOVE_RIGHT',
        'BLOCKS_MOVE_RIGHT_DESCRIPTION',
        'BLOCKS_MOVE_LEFT',
        'BLOCKS_MOVE_LEFT_DESCRIPTION',
        'BLOCKS_MOVE_UP',
        'BLOCKS_MOVE_UP_DESCRIPTION',
        'BLOCKS_MOVE_DOWN',
        'BLOCKS_MOVE_DOWN_DESCRIPTION',
        'BLOCKS_TURN_RIGHT',
        'BLOCKS_TURN_RIGHT_DESCRIPTION',
        'BLOCKS_TURN_LEFT',
        'BLOCKS_TURN_LEFT_DESCRIPTION',
        'BLOCKS_HOP',
        'BLOCKS_HOP_DESCRIPTION',
        'BLOCKS_GO_HOME',
        'BLOCKS_GO_HOME_DESCRIPTION',
        'BLOCKS_SAY',
        'BLOCKS_SAY_DESCRIPTION',
        'BLOCKS_GROW',
        'BLOCKS_GROW_DESCRIPTION',
        'BLOCKS_SHRINK',
        'BLOCKS_SHRINK_DESCRIPTION',
        'BLOCKS_RESET_SIZE',
        'BLOCKS_RESET_SIZE_DESCRIPTION',
        'BLOCKS_HIDE',
        'BLOCKS_HIDE_DESCRIPTION',
        'BLOCKS_SHOW',
        'BLOCKS_SHOW_DESCRIPTION',
        'BLOCKS_COLOR',
        'BLOCKS_COLOR_DESCRIPTION',
        'BLOCKS_FADE',
        'BLOCKS_FADE_DESCRIPTION',
        'BLOCKS_POP',
        'BLOCKS_POP_DESCRIPTION',
        'BLOCKS_PLAY_RECORDED',
        'BLOCKS_PLAY_RECORDED_DESCRIPTION',
        'BLOCKS_WAIT',
        'BLOCKS_WAIT_DESCRIPTION',
        'BLOCKS_STOP',
        'BLOCKS_STOP_DESCRIPTION',
        'BLOCKS_SET_SPEED',
        'BLOCKS_SET_SPEED_DESCRIPTION',
        'BLOCKS_REPEAT',
        'BLOCKS_REPEAT_DESCRIPTION',
        'BLOCKS_END',
        'BLOCKS_END_DESCRIPTION',
        'BLOCKS_REPEAT_FOREVER',
        'BLOCKS_REPEAT_FOREVER_DESCRIPTION',
        'BLOCKS_GO_TO_PAGE',
        'BLOCKS_GO_TO_PAGE_DESCRIPTION'
    ];

    for (let i = 0; i < blockDescriptionKeys.length; i++) {
        const el = gn(blockDescriptionKeys[i]);
        if (el) {
            el.textContent = Localization.localize(blockDescriptionKeys[i]);
        }
    }
}
