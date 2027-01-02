// This file lives in the client side and has access to the dom
// It communicates with the main process through the preload bridge (window.scratchjr).
// Direct require('electron') is no longer allowed — nodeIntegration is off.
//
// AudioCapture/VideoCapture/CameraPickerDialog now live in webav.js (loaded
// before this file by every root page) so the Android WebView host can share
// them; this file only wires them to the Electron bridge.
/* global AudioCapture, CameraPickerDialog */

const bridge = /** @type {ScratchJrBridge} */ (window.scratchjr);


const DEBUG = false;

/** @param {...unknown} args */
function debugLog(...args) {
    if (DEBUG) {
        console.log(...args); // eslint-disable-line no-console
    }
    return true;
}


// reload the projects if the database has been reloaded off disk.
if (bridge && typeof bridge.onDatabaseRestored === 'function') {
    bridge.onDatabaseRestored(function() {
        // same as homeGoBack - reload the projects
        window.location.href = 'index.html?back=yes';
    });
}
if (bridge && typeof bridge.onDatabaseCorruptedReset === 'function') {
    bridge.onDatabaseCorruptedReset(function() {
        window.location.href = 'index.html?back=yes';
    });
}




class ElectronDesktopInterface {


    constructor () {
        /** @type {Record<string, HTMLAudioElement>} */
        this.currentAudio = {};
        /** @type {AudioCapture | null} */
        this.audioCaptureElement = null;
        /** @type {CameraPickerDialog | null} */
        this.cameraPickerDialog = null;
    }

    /** @param {any} json */
    async database_stmt(json) {
        return await bridge.database_stmt(json);

    }
    /** @param {any} json */
    async database_query(json) {
        debugLog('beginning database_query', json);
        let res = await bridge.database_query(json);
        debugLog('end database_query', res);
        return res;

    }

    async database_flush() {
        return Promise.resolve();
    }

    async io_getsettings(){

        debugLog('io_getsettings');
        let settings = await bridge.io_getsettings();
        return settings;


    }

    /** @param {string} file */
    async io_getmedia(file){

        debugLog('io_getmedia', file);
        return await bridge.io_getmedia(file);

    }

    /** @param {string} str @param {string} ext */
    async io_setmedia(str,  ext){
        debugLog('io_setmedia', str, ext);
        return await bridge.io_setmedia(str, ext);

    }

    /** @param {string} str @param {string} name @param {string} ext */
    async io_setmedianame(str, name, ext){
        debugLog('io_setmedianame', name, ext);

        return await bridge.io_setmedianame(str, name, ext);
    }

    /** @param {string} str */
    async io_getmd5(str){
        debugLog('io_getmd5', str);
        return (str) ? await bridge.io_getmd5(str) : null;
    }


    /** @param {string} str */
    async io_remove(str){
        debugLog('io_remove - NYI', str);
        return await bridge.io_remove(str);

    }

    /** @param {string} str */
    async io_cleanassets(str){
        debugLog('io_cleanassets - NYI', str);
        return await bridge.io_cleanassets(str);

    }


    /** @param {string} dir @param {string} name */
    async io_registersound(dir, name) {
        if (!this.currentAudio[name]) {
            let dataUri = await bridge.io_getAudioData(name);
            this.loadSoundFromDataURI(name, dataUri || '');

        }

    }

    /** @param {string} name @param {string} dataUri */
    loadSoundFromDataURI(name, dataUri) {
        if (dataUri && name) {
            let audio = new window.Audio(dataUri);
            audio.volume = 0.8;  // don't oversaturate the speakers
            audio.onended = function() {
                // we need to tell ScratchJR the sound is done
                // so that it will progress to the next block.
                const hostBridge = /** @type {any} */ (window).PlatformBridge || /** @type {any} */ (window).iOS;
                if (hostBridge) hostBridge.soundDone(name);
            };
            
            this.currentAudio[name] = audio;
        }
    }

    /** @param {string} str */
    async io_getfile(str){
        debugLog('io_getfile', str);

        // returns a file from the scratch jr documents folder
        return await bridge.io_getfile(str);

    }

    /** @param {string} filename */
    async io_gettextresource(filename){
        debugLog('io_gettextresource', filename);

        // returns a file from the app resource folder
        return await bridge.io_gettextresource(filename);
    }




    /** @param {string} name @param {string} btoa_str */
    async io_setfile(name, btoa_str){
        debugLog('io_setfile', name, btoa_str);

        return await bridge.io_setfile(name, btoa_str);
    }




    getAudioCaptureElement() {
        if (!this.audioCaptureElement) {
            this.audioCaptureElement = new AudioCapture();
            // this is mainly used for debugging purposes
            // so we can test when there is no microphone.
            /** @type {any} */ (this.audioCaptureElement).isRecordingPermitted = true;
             
        }
        return this.audioCaptureElement;
    }

    // sounds
    /** @param {string} name */
    io_playsound(name){
        debugLog('io_playsound', name);

		let audioElement = this.currentAudio[name];
        if (!audioElement) {
            debugLog('io_playsound: unable to play unregistered sound - skipping', name);
         
         	// tell scratch the empty sound has finished - otherwise
         	// the green blocks will not progress
         	setTimeout(function() {
         		const hostBridge = /** @type {any} */ (window).PlatformBridge || /** @type {any} */ (window).iOS;
         		if (hostBridge) hostBridge.soundDone(name);
         	}, 1);
         
            return;
        }

        //https://medium.com/@Jeff_Duke_io/working-with-html5-audio-in-electron-645b2d2202bd

        try {
            audioElement.currentTime = 0;
            let playPromise = audioElement.play();

            // In browsers that don’t yet support this functionality,
            // playPromise won’t be defined.
            if (playPromise !== undefined) {
				  playPromise.then(
				  	function() {
					// Automatic playback started!
					}).catch(function(error) {
					// Automatic playback failed.
					// Show a UI element to let the user manually start playback.
					debugLog(error);
				  });
            }
        }  catch (e) {
            debugLog('could not play sound', e);
        }
    }


    /** @param {string} name */
    io_stopsound(name){
        debugLog('io_stopsound', name);

		let audioElement = this.currentAudio[name];
    
        if (audioElement) {
          audioElement.pause();  
        }
        
    }



    /** called when the record button is pressed*/
    recordsound_recordstart(){
        return this.getAudioCaptureElement().startRecord();
    }

    /** called when the stop button is pressed or the tickmark is pressed during the record operation*/
    recordsound_recordstop(){

        this.getAudioCaptureElement().stopRecord();

    }

    /** called during recording to display volume on the volume meter */
    recordsound_volume (){

        return this.getAudioCaptureElement().getVolume();

    }

    /** called when the tickmark is chosen in the record dialog @param {string} keep */
    recordsound_recordclose(keep) {
        try {
            const electronDesktopInterface = this;
            const audioCaptureElement = this.getAudioCaptureElement();

            if (keep === 'YES') {
                return audioCaptureElement.waitForStop().then(function () {
                    const blob = audioCaptureElement.captureRecordingAsBlob();
                    if (!blob) return undefined;
                    const filename = audioCaptureElement.getId();
                    return new Promise(function (resolve, reject) {
                        const fileReader = new FileReader();
                        fileReader.onload = function () {
                            // saving new sound... will save as a webm file.
                            const dataUrl = /** @type {string} */ (fileReader.result);
                            electronDesktopInterface.io_setmedianame(dataUrl, filename, 'webm')
                                .then(function () {
                                    electronDesktopInterface.loadSoundFromDataURI(filename + '.webm', dataUrl);
                                    resolve(undefined);
                                })
                                .catch(function (err) {
                                    debugLog('Failed to persist recording:', err);
                                    reject(err);
                                });
                        };
                        fileReader.onerror = function (err) {
                            debugLog('Failed to read recorded sound blob:', err);
                            reject(err);
                        };
                        fileReader.readAsDataURL(blob);
                    });
                });
            }
            return audioCaptureElement.stopRecord();
        } catch (e) {
            debugLog('Error saving sound', e);
            return Promise.resolve();
        }
    }


    recordsound_startplay (){
        debugLog('recordsound_recordstart');
        return this.getAudioCaptureElement().startPlay();
    }
    recordsound_stopplay(){
        debugLog('recordsound_stopplay');
        this.getAudioCaptureElement().stopPlay();

    }


    deviceName(){
        return 'desktop';
    }

    /** @param {string} category @param {string} action @param {string} usageLabel @param {number} value */
    analyticsEvent(category, action, usageLabel, value) {
        debugLog('Analytics Event!', category, action, usageLabel, value);
    }

    /**
     * Called by PlatformBridge.sendSjrToShareDialog (e.g. from Info modal).
     * Forward to bridge.sendExportedSjr to trigger native Save File dialog.
     * @param {string} fileName
     * @param {string} _emailSubject
     * @param {string} _emailBody
     * @param {string} _shareType
     * @param {string} b64data
     */
    sendSjrUsingShareDialog(fileName, _emailSubject, _emailBody, _shareType, b64data) {
        return bridge.sendExportedSjr(b64data, fileName);
    }


    scratchjr_stopfeed() {
        debugLog('scratchjr_stopfeed NYI');
        if (this.cameraPickerDialog) {
            this.cameraPickerDialog.hide();
            this.cameraPickerDialog = null;

        }

    }
    /** @param {string} mode */
    scratchjr_choosecamera(mode) {
        debugLog('scratchjr_choosecamera NYI', mode);
    }

    /** @param {() => void} whenDone */
    scratchjr_captureimage(whenDone) {
        debugLog('scratchjr_captureimage', whenDone);
        var cam = /** @type {any} */ (window).Camera;
        if (this.cameraPickerDialog) {
            let imgData = this.cameraPickerDialog.snapshot();
            if (imgData) {
                let base64resultNoDataPrefix = imgData.split(',')[1];
                if (cam && cam.processimage) {
                    cam.processimage(base64resultNoDataPrefix);
                }
            } else {
                if (cam && cam.processimage) {
                    cam.processimage('error getting a still');
                }
            }
        } else {
            if (cam && cam.processimage) {
                cam.processimage('error getting a still');
            }
        }
        if (whenDone) {
            whenDone();
        }
    }

    /** @param {...unknown} args */
    scratchjr_cameracheck(...args) {
        debugLog('scratchjr_cameracheck', args);

        return true;
    }
    /** @param {string} str */
    scratchjr_startfeed(str) {
        debugLog('scratchjr_startfeed', str);
        let data = JSON.parse(str);

        if (!this.cameraPickerDialog) {

            this.cameraPickerDialog = new CameraPickerDialog(data);
            this.cameraPickerDialog.show();

        }




    }

    async io_getLang() {
        debugLog('io_getLang');
        return await bridge.io_getLang();
    }

    /** @param {string} name */
    async io_getAudioData(name) {
        debugLog('io_getAudioData', name);
        return await bridge.io_getAudioData(name);
    }

    /** @param {string} dataB64 @param {string} suggestedName */
    async sendExportedSjr(dataB64, suggestedName) {
        debugLog('sendExportedSjr', suggestedName);
        return await bridge.sendExportedSjr(dataB64, suggestedName);
    }

    /** @param {string} dataUrl @param {string} suggestedName */
    async sendExportedPng(dataUrl, suggestedName) {
        debugLog('sendExportedPng', suggestedName);
        return await bridge.sendExportedPng(dataUrl, suggestedName);
    }

    /** @param {() => void} callback */
    onAppClose(callback) {
        if (bridge.onAppClose) {
            return bridge.onAppClose(callback);
        }
        return undefined;
    }

    sendAppClosedAcked() {
        if (bridge.sendAppClosedAcked) {
            bridge.sendAppClosedAcked();
        }
    }

    /** @param {() => void} callback */
    onDatabaseRestored(callback) {
        if (bridge.onDatabaseRestored) {
            return bridge.onDatabaseRestored(callback);
        }
        return undefined;
    }

    /** @param {() => void} callback */
    onDatabaseCorruptedReset(callback) {
        if (bridge.onDatabaseCorruptedReset) {
            return bridge.onDatabaseCorruptedReset(callback);
        }
        return undefined;
    }

    /** @param {(action: string) => void} callback */
    onKeyboardShortcut(callback) {
        if (bridge.onKeyboardShortcut) {
            return bridge.onKeyboardShortcut(callback);
        }
        return undefined;
    }

    /** @param {() => void} callback */
    onImportProjectRequest(callback) {
        if (bridge.onImportProjectRequest) {
            return bridge.onImportProjectRequest(callback);
        }
        return undefined;
    }

    /** @param {() => void} callback */
    onExportProjectRequest(callback) {
        if (bridge.onExportProjectRequest) {
            return bridge.onExportProjectRequest(callback);
        }
        return undefined;
    }

    /** @param {() => void} callback */
    onExportStageRequest(callback) {
        if (bridge.onExportStageRequest) {
            return bridge.onExportStageRequest(callback);
        }
        return undefined;
    }

} // class ElectronDesktopInterface










if (bridge && typeof bridge.onKeyboardShortcut === 'function') {
  bridge.onKeyboardShortcut(function(action) {
    // The ESM bundle exposes ScratchJr/Undo/Home on window (globals.d.ts).
    // Undo.prevStep/nextStep normally receive real MouseEvents; shortcuts pass a
    // minimal stand-in since there is nothing to preventDefault here.
    var syntheticEvt = {
      preventDefault: function () {},
      stopPropagation: function () {},
      timeStamp: performance.now(),
      touches: undefined
    };
    switch (action) {
      case 'save':
        if (typeof ScratchJr !== 'undefined' && ScratchJr.saveProject) { // eslint-disable-line no-undef
          ScratchJr.saveProject(null, function() {}); // eslint-disable-line no-undef
        }
        break;
      case 'undo':
        if (typeof Undo !== 'undefined' && Undo.prevStep) { // eslint-disable-line no-undef
          Undo.prevStep(syntheticEvt); // eslint-disable-line no-undef
        }
        break;
      case 'redo':
        if (typeof Undo !== 'undefined' && Undo.nextStep) { // eslint-disable-line no-undef
          Undo.nextStep(syntheticEvt); // eslint-disable-line no-undef
        }
        break;
      case 'new':
        if (typeof Home !== 'undefined' && Home.createNewProject) { // eslint-disable-line no-undef
          Home.createNewProject(); // eslint-disable-line no-undef
        }
        break;
      case 'import':
        if (typeof Home !== 'undefined' && Home.openFileDialog) { // eslint-disable-line no-undef
          Home.openFileDialog(); // eslint-disable-line no-undef
        }
        break;
      default:
        break;
    }
  });
}

/** @type {any} */ (window).tablet = new ElectronDesktopInterface();
if (typeof module !== 'undefined' && module.exports) {
    module.exports = ElectronDesktopInterface;
}
