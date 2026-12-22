package com.localgamegalaxy.melodiq;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.app.ActivityManager;
import android.content.Context;
import android.os.SystemClock;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * The room listener on Android: the app's web view hosts over the plugin and is at the same time
 * a guest that knows only address, port and certificate hash (assets/room-listener-test.js).
 */
@RunWith(AndroidJUnit4.class)
public class RoomListenerDeviceTest {

    private static final long WAIT_MS = 60_000;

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

    @Test
    public void guestJoinsAndTheServiceRunsWhileTheRoomIsOpen() throws Exception {
        evaluate("roomTest.start(() => roomTest.describeOnly())");
        waitFor("roomTest.result", "\"ok\"");
        assertFalse("runs only for asking", serviceInForeground());

        evaluate("roomTest.start(() => roomTest.hostAndJoin())");
        waitFor("roomTest.result", "\"ok\"");
        assertTrue("no foreground service", serviceInForeground());

        evaluate("roomTest.start(() => roomTest.reconnectHost())");
        waitFor("roomTest.result", "\"ok\"");

        evaluate("roomTest.start(() => roomTest.leave())");
        waitFor("roomTest.result", "\"ok\"");
        long end = SystemClock.elapsedRealtime() + WAIT_MS;
        while (serviceRunning() && SystemClock.elapsedRealtime() < end) SystemClock.sleep(200);
        assertFalse("service still runs", serviceRunning());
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
