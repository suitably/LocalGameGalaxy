package com.localgamegalaxy.melodiq;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Saves a text where the user wants it (src/lib/saveTextFile.ts); needs no permission.
 *
 * The text comes in a call of its own: Capacitor puts the data of the call that opened another
 * activity into the saved state, which Android limits to about 1 MB.
 */
@CapacitorPlugin(name = "TextFile")
public class TextFilePlugin extends Plugin {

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

    @PluginMethod
    public void write(PluginCall call) {
        Uri uri = Uri.parse(call.getString("uri", ""));
        String text = call.getString("text", "");
        if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) {
            call.reject("Not a document");
            return;
        }
        // "wt": the user may have picked a longer file to replace.
        try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            if (out == null) throw new FileNotFoundException(uri.toString());
            out.write(text.getBytes(StandardCharsets.UTF_8));
        } catch (IOException | SecurityException e) {
            call.reject("The file could not be written", e);
            return;
        }
        call.resolve();
    }
}
