/**
 * Path containment utilities for ScratchJr Desktop.
 *
 * Prevents path traversal attacks in file operations.
 */

import fs from 'fs';
import path from 'path';

export function isParentFolder(parent: string, dir: string) {
    const relative = path.relative(parent, dir);
    return !!relative && !relative.startsWith('..') && !path.isAbsolute(relative);
}

export function validateFilePath(appRoot: string, requestedFile: string) {
    if (!requestedFile || requestedFile === '') {
        throw new Error('File cannot be null or empty');
    }
    // Resolve to absolute paths first to prevent Windows root-relative tricks
    // (e.g., path.join('/app', '\etc\passwd') treats '\etc' as root-relative on Windows)
    const resolvedRoot = path.resolve(appRoot);
    const resolvedFile = path.resolve(appRoot, requestedFile);
    if (!isParentFolder(resolvedRoot, resolvedFile)) {
        throw new Error(`safe resolve path - file outside app folder.${resolvedFile}`);
    }
    // Prevent symlink escapes when both paths exist on disk
    if (fs.existsSync(resolvedRoot) && fs.existsSync(resolvedFile)) {
        const realRoot = fs.realpathSync(resolvedRoot);
        const realFile = fs.realpathSync(resolvedFile);
        if (!isParentFolder(realRoot, realFile)) {
            throw new Error(`safe resolve path - symlink outside app folder.${resolvedFile}`);
        }
    }
    return resolvedFile;
}
