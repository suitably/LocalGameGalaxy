package com.localgamegalaxy.melodiq;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assume.assumeTrue;

import android.app.ActivityManager;
import android.app.Instrumentation;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Process;
import android.os.SystemClock;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.DatagramSocket;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.After;
import org.junit.Before;
import org.junit.FixMethodOrder;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.junit.runners.MethodSorters;

/**
 * The room listener on Android: the app's web view hosts over the plugin and is at the same time
 * a guest that knows only address, port and certificate hash (assets/room-listener-test.js).
 */
@RunWith(AndroidJUnit4.class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
public class RoomListenerDeviceTest {

    private static final long WAIT_MS = 60_000;
    private static final int PORT = 47800;
    private static final int LOCAL_NETWORK_API = 37;
    private static final String LOCAL_NETWORK = "android.permission.ACCESS_LOCAL_NETWORK";

    private ActivityScenario<MainActivity> app;

    @Before
    public void open() throws Exception {
        app = ActivityScenario.launch(MainActivity.class);
        waitFor("typeof window.Capacitor?.registerPlugin === 'function' && document.readyState === 'complete'", "true");
        InputStream script = InstrumentationRegistry.getInstrumentation()
            .getContext()
            .getAssets()
            .open("room-listener-test.js");
        evaluate(readAll(script));
    }

    @After
    public void close() {
        app.close();
    }

    /** Runs first (name order): a granted permission cannot be taken back without ending the app. */
    @Test
    public void deniedLocalNetworkMeansNoListener() throws Exception {
        assumeTrue("no such permission before Android 17", Build.VERSION.SDK_INT >= LOCAL_NETWORK_API);
        assertFalse("already allowed", localNetworkAllowed());
        step("describeUnavailable");

        allowLocalNetwork();
        step("describeOnly");
    }

    @Test
    public void guestJoinsAndTheServiceRunsWhileTheRoomIsOpen() throws Exception {
        allowLocalNetwork();
        step("describeOnly");
        assertFalse("runs only for asking", serviceInForeground());

        step("hostAndJoin");
        assertTrue("no foreground service", serviceInForeground());

        step("reconnectHost");
        leave();
    }

    /** A crash in the background: Android would not let a stopped service start again there. */
    @Test
    public void serviceSurvivesACrashAndAFailedReconnect() throws Exception {
        allowLocalNetwork();
        step("describeOnly");
        step("hostAndJoin");

        Process.killProcess(listenerPid());
        waitFor("roomTest.closed", "true");
        try (DatagramSocket portInUse = new DatagramSocket(PORT)) {
            step("reconnectFails");
        }
        assertTrue("service gone after a failed reconnect", serviceInForeground());

        step("hostAndJoin");
        assertTrue("service gone after the reconnect", serviceInForeground());
        leave();
    }

    private static boolean localNetworkAllowed() {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        return context.checkSelfPermission(LOCAL_NETWORK) == PackageManager.PERMISSION_GRANTED;
    }

    private static void allowLocalNetwork() {
        if (Build.VERSION.SDK_INT < LOCAL_NETWORK_API) return;
        Instrumentation test = InstrumentationRegistry.getInstrumentation();
        test.getUiAutomation().grantRuntimePermission(test.getTargetContext().getPackageName(), LOCAL_NETWORK);
        assertTrue("permission not granted", localNetworkAllowed());
    }

    private void step(String name) throws InterruptedException {
        evaluate("roomTest.start(() => roomTest." + name + "())");
        waitFor("roomTest.result", "\"ok\"");
    }

    private void leave() throws InterruptedException {
        step("leave");
        long end = SystemClock.elapsedRealtime() + WAIT_MS;
        while (serviceRunning() && SystemClock.elapsedRealtime() < end) SystemClock.sleep(200);
        assertFalse("service still runs", serviceRunning());
    }

    /** The app sees only its own processes in /proc. */
    private static int listenerPid() throws IOException {
        File[] entries = new File("/proc").listFiles((dir, name) -> name.matches("\\d+"));
        for (File entry : entries == null ? new File[0] : entries) {
            try (InputStream in = new FileInputStream(new File(entry, "cmdline"))) {
                if (readAll(in).contains("libnexumia_listener.so")) return Integer.parseInt(entry.getName());
            } catch (IOException e) {
                // ended meanwhile
            }
        }
        throw new IOException("no listener process");
    }

    private String evaluate(String script) throws InterruptedException {
        BlockingQueue<String> answer = new ArrayBlockingQueue<>(1);
        app.onActivity(activity -> {
            WebView page = activity.getBridge().getWebView();
            page.evaluateJavascript(script, (value) -> answer.add(String.valueOf(value)));
        });
        String value = answer.poll(WAIT_MS, TimeUnit.MILLISECONDS);
        return value == null ? "no answer" : value;
    }

    private void waitFor(String expression, String expected) throws InterruptedException {
        long end = SystemClock.elapsedRealtime() + WAIT_MS;
        String value = evaluate(expression);
        while (!expected.equals(value) && !value.startsWith("\"failed") && SystemClock.elapsedRealtime() < end) {
            SystemClock.sleep(200);
            value = evaluate(expression);
        }
        assertEquals(expression, expected, value);
    }

    private ActivityManager.RunningServiceInfo service() {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        ActivityManager manager = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
        for (ActivityManager.RunningServiceInfo info : manager.getRunningServices(Integer.MAX_VALUE)) {
            if (RoomListenerService.class.getName().equals(info.service.getClassName())) return info;
        }
        return null;
    }

    private boolean serviceRunning() {
        return service() != null;
    }

    private boolean serviceInForeground() {
        ActivityManager.RunningServiceInfo info = service();
        return info != null && info.foreground;
    }

    private static String readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        for (int n = in.read(buffer); n >= 0; n = in.read(buffer)) out.write(buffer, 0, n);
        in.close();
        return out.toString("UTF-8");
    }
}
