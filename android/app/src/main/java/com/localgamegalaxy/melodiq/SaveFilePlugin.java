package com.localgamegalaxy.melodiq;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Saves a file where the user wants it (src/lib/saveFile.ts); needs no permission.
 *
 * The content comes in calls of its own: Capacitor puts the data of the call that opened another
 * activity into the saved state, which Android limits to about 1 MB. It comes in pieces, so that a
 * large file is never in memory as a whole.
 */
@CapacitorPlugin(name = "SaveFile")
public class SaveFilePlugin extends Plugin {

    /** Files being written, by address. */
    private final Map<String, OutputStream> files = new ConcurrentHashMap<>();

    @PluginMethod
    public void create(PluginCall call) {
        // With a type of its own, Android may put another extension behind the name.
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/octet-stream")
            .putExtra(Intent.EXTRA_TITLE, call.getString("name"));
        try {
            startActivityForResult(call, intent, "created");
        } catch (ActivityNotFoundException e) {
            call.reject("No app on this device can save files", e);
        }
    }

    @ActivityCallback
    private void created(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        JSObject answer = new JSObject();
        if (result.getResultCode() == Activity.RESULT_OK && data != null && data.getData() != null) {
            answer.put("uri", data.getData().toString());
        }
        call.resolve(answer);
    }

    /** The next piece of a chosen file; it stays open until the last one or an error. */
    @PluginMethod
    public void write(PluginCall call) {
        String uri = call.getString("uri", "");
        try {
            if (call.getBoolean("isFirst", false)) open(uri);
            OutputStream out = files.get(uri);
            if (out == null) throw new FileNotFoundException(uri);
            out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            // Closing can fail too: some places store the file only then.
            if (call.getBoolean("isLast", false)) files.remove(uri).close();
        } catch (IOException | RuntimeException e) {
            close(uri);
            call.reject("The file could not be written", e);
            return;
        }
        call.resolve();
    }

    private void open(String uri) throws IOException {
        close(uri);
        Uri place = Uri.parse(uri);
        if (!ContentResolver.SCHEME_CONTENT.equals(place.getScheme())) throw new IOException("Not a document");
        // "wt": the user may have picked a longer file to replace.
        OutputStream out = getContext().getContentResolver().openOutputStream(place, "wt");
        if (out == null) throw new FileNotFoundException(uri);
        files.put(uri, out);
    }

    private void close(String uri) {
        try (OutputStream unfinished = files.remove(uri)) {
            // Only closes what an earlier piece left open.
        } catch (IOException e) {
            Logger.warn("SaveFile", "An unfinished file could not be closed");
        }
    }

    @Override
    protected void handleOnDestroy() {
        for (String uri : new ArrayList<>(files.keySet())) close(uri);
    }
}
