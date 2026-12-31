package com.localgamegalaxy.melodiq;

import java.io.File;

/**
 * The photos a file field with `capture` takes (TuneTrace reads a card from one, #2496). Capacitor's
 * BridgeWebChromeClient lets the camera app write them into the app's own picture folder and never
 * deletes them.
 */
final class CapturedPhotos {

    private CapturedPhotos() {}

    /** Only for the start of the app, when no page can still be reading one. */
    static void deleteAll(File folder) {
        // No folder: the external storage is not there right now.
        File[] photos = folder == null ? null : folder.listFiles((dir, name) -> name.matches("JPEG_.*\\.jpg"));
        if (photos == null) return;
        for (File photo : photos) photo.delete();
    }
}
