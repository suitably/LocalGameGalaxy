package com.localgamegalaxy.melodiq;

import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;
import java.util.Arrays;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The room listener for the host page in the app (ADR-0014 path A; web side:
 * src/lib/companion/nativeRoomListener.ts). A connection takes the place of the WebSocket to the
 * listener that a page next to a companion server uses. The listener process and
 * {@link RoomListenerService} run while a connection is open.
 */
@CapacitorPlugin(name = "RoomListener")
public class RoomListenerPlugin extends Plugin implements RoomListenerHelper.Events {

    private static final String TAG = "RoomListener";
    /** jniLibs name: Android 10+ runs executables only from the app's native library folder. */
    private static final String BINARY = "libnexumia_listener.so";
    /** Fixed, so join data (QR code, standby announcement) stays valid; as the server's default. */
    private static final int UDP_PORT = 47800;
    private static final long READY_TIMEOUT_MS = 5000;
    /** How long guests wait for the host page after it reloaded or the listener crashed. */
    private static final long IDLE_STOP_MS = 60_000;

    /** From Android 17 an app that targets it needs this permission to reach guests in the LAN. */
    private static final int LOCAL_NETWORK_API = 37;
    private static final String LOCAL_NETWORK = "android.permission.ACCESS_LOCAL_NETWORK";

    /** Everything about the process happens on this thread, in the order of the page's calls. */
    private final ScheduledExecutorService worker = Executors.newSingleThreadScheduledExecutor();

    private RoomListenerHelper helper;
    private JSONObject ready;
    private ScheduledFuture<?> idleStop;
    /** The page's name for the open connection; null without one. */
    private volatile String connection;

    /**
     * Join data of this device: { available, udpPort, certHash, addresses }. A device that only
     * could host (standby host) asks too, so the listener does not keep running for this.
     */
    @PluginMethod
    public void describe(PluginCall call) {
        run(() -> {
            JSObject result = new JSObject();
            boolean startedHere = false;
            try {
                // Otherwise the QR code would offer a connection that cannot work.
                if (!mayReachGuests()) throw new IOException("no permission for the local network");
                if (ready == null) startedHere = launch();
                result.put("available", true);
                result.put("udpPort", ready.getInt("udp"));
                result.put("certHash", ready.getString("certHash"));
                result.put("addresses", new JSArray(LanAddresses.current()));
            } catch (IOException | JSONException e) {
                Log.w(TAG, "not available: " + e.getMessage());
                result = new JSObject();
                result.put("available", false);
            }
            if (startedHere) stopHelper();
            call.resolve(result);
        });
    }

    /** Makes the page the host page under the name it chose; replaces an earlier connection. */
    @PluginMethod
    public void connect(PluginCall call) {
        String name = call.getString("connection");
        if (name == null) {
            call.reject("connection missing");
            return;
        }
        run(() -> {
            try {
                launch();
                connection = name;
                helper.send("{\"t\":\"connect\"}");
            } catch (IOException e) {
                // The page tries again. After a crash the service is still there and has to stay for
                // that (see onExit); the first failure starts the clock, later ones do not reset it.
                connection = null;
                stopHelper();
                if (idleStop == null) stopWhenIdle();
                call.reject("room listener: " + e.getMessage());
                return;
            }
            cancelIdleStop();
            RoomListenerService.start(getContext());
            call.resolve();
        });
    }

    @PluginMethod
    public void send(PluginCall call) {
        String name = call.getString("connection");
        String data = call.getString("data");
        if (name == null || data == null) {
            call.reject("connection or data missing");
            return;
        }
        run(() -> {
            if (helper == null || !name.equals(connection)) {
                call.reject("not connected");
                return;
            }
            try {
                helper.send(data);
                call.resolve();
            } catch (IOException e) {
                call.reject("room listener: " + e.getMessage()); // a dead process ends in onExit
            }
        });
    }

    /** The page stopped hosting: guests are let go. */
    @PluginMethod
    public void disconnect(PluginCall call) {
        String name = call.getString("connection");
        run(() -> {
            if (name != null && name.equals(connection)) stopHosting();
            call.resolve();
        });
    }

    /** Capacitor calls this when the page is loaded anew: its connection is gone. */
    @Override
    public void removeAllListeners() {
        super.removeAllListeners();
        run(() -> {
            connection = null;
            stopWhenIdle();
        });
    }

    @Override
    protected void handleOnDestroy() {
        run(this::stopHosting);
        worker.shutdown();
    }

    @Override
    public void onFrame(RoomListenerHelper source, String frame) {
        String name = connection;
        if (name != null) notifyListeners("frame", event(name).put("data", frame));
    }

    @Override
    public void onExit(RoomListenerHelper source) {
        run(() -> {
            if (helper != source) return;
            Log.w(TAG, "the listener ended by itself");
            helper = null;
            String name = connection;
            connection = null;
            // The page connects again after a moment; until then the service stays, because
            // Android would not let it start again from the background.
            stopWhenIdle();
            if (name != null) notifyListeners("closed", event(name));
        });
    }

    @Override
    public void onLog(String line) {
        Log.i(TAG, line);
    }

    private static JSObject event(String connection) {
        return new JSObject().put("connection", connection);
    }

    private boolean mayReachGuests() {
        Context context = getContext();
        return (
            Build.VERSION.SDK_INT < LOCAL_NETWORK_API ||
            context.getApplicationInfo().targetSdkVersion < LOCAL_NETWORK_API ||
            context.checkSelfPermission(LOCAL_NETWORK) == PackageManager.PERMISSION_GRANTED
        );
    }

    /** Starts the listener if it does not run; true if this call started it. */
    private boolean launch() throws IOException {
        if (helper != null) return false;
        Context context = getContext();
        File binary = new File(context.getApplicationInfo().nativeLibraryDir, BINARY);
        if (!binary.exists()) throw new IOException("no listener for this device in the app");
        // Holds the private key of the certificate: not part of a device backup.
        File data = new File(context.getNoBackupFilesDir(), "room-listener");
        RoomListenerHelper started = new RoomListenerHelper(
            Arrays.asList(
                binary.getPath(),
                "--stdio",
                "--udp",
                String.valueOf(UDP_PORT),
                "--data",
                data.getPath(),
                "--android-sdk",
                String.valueOf(Build.VERSION.SDK_INT)
            ),
            this
        );
        try {
            String line = started.awaitReady(READY_TIMEOUT_MS);
            if (line == null) throw new IOException("did not start (port in use?)");
            ready = new JSONObject(line);
        } catch (JSONException e) {
            started.stop();
            throw new IOException("unexpected answer");
        } catch (InterruptedException e) {
            started.stop();
            Thread.currentThread().interrupt();
            throw new IOException("interrupted");
        } catch (IOException e) {
            started.stop();
            throw e;
        }
        helper = started;
        return true;
    }

    private void stopHelper() {
        if (helper != null) helper.stop();
        helper = null;
    }

    private void stopHosting() {
        cancelIdleStop();
        connection = null;
        stopHelper();
        RoomListenerService.stop(getContext());
    }

    private void stopWhenIdle() {
        cancelIdleStop();
        idleStop = worker.schedule(
            () -> {
                idleStop = null;
                if (connection == null) stopHosting();
            },
            IDLE_STOP_MS,
            TimeUnit.MILLISECONDS
        );
    }

    private void cancelIdleStop() {
        if (idleStop != null) idleStop.cancel(false);
        idleStop = null;
    }

    private void run(Runnable task) {
        try {
            worker.execute(task);
        } catch (RejectedExecutionException e) {
            // the app is closing
        }
    }
}
