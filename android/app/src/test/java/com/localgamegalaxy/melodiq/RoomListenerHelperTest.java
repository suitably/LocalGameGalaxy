package com.localgamegalaxy.melodiq;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.After;
import org.junit.Assume;
import org.junit.Test;

/** Runs small shell scripts as the listener, and the real one if NEXUMIA_LISTENER_BIN names it. */
public class RoomListenerHelperTest {

    private static final long WAIT_MS = 10_000;

    private final BlockingQueue<String> frames = new LinkedBlockingQueue<>();
    private final CountDownLatch exited = new CountDownLatch(1);
    private RoomListenerHelper helper;

    private RoomListenerHelper start(List<String> command) throws IOException {
        helper = new RoomListenerHelper(
            command,
            new RoomListenerHelper.Events() {
                @Override
                public void onFrame(RoomListenerHelper source, String frame) {
                    frames.add(frame);
                }

                @Override
                public void onExit(RoomListenerHelper source) {
                    exited.countDown();
                }

                @Override
                public void onLog(String line) {}
            }
        );
        return helper;
    }

    private RoomListenerHelper script(String body) throws IOException {
        return start(Arrays.asList("/bin/sh", "-c", body));
    }

    private String nextFrame() throws InterruptedException {
        return frames.poll(WAIT_MS, TimeUnit.MILLISECONDS);
    }

    @After
    public void stop() {
        if (helper != null) helper.stop();
    }

    @Test
    public void readsTheReadyLineAndThenFramesInOrder() throws Exception {
        script("echo ready; while read -r line; do echo \"got $line\"; done");
        assertEquals("ready", helper.awaitReady(WAIT_MS));
        helper.send("one");
        helper.send("zwei \u00fc");
        assertEquals("got one", nextFrame());
        assertEquals("got zwei \u00fc", nextFrame());
    }

    @Test
    public void refusesAFrameWithALineBreak() throws Exception {
        script("echo ready; cat");
        try {
            helper.send("one\ntwo");
            fail("sent");
        } catch (IOException expected) {
            assertTrue(frames.isEmpty());
        }
    }

    @Test
    public void tellsWhenTheProcessEndsByItself() throws Exception {
        script("echo ready; read -r line; exit 3");
        helper.awaitReady(WAIT_MS);
        helper.send("go");
        assertTrue(exited.await(WAIT_MS, TimeUnit.MILLISECONDS));
    }

    @Test
    public void hasNoReadyLineWhenTheStartFails() throws Exception {
        script("echo 'port in use' >&2; exit 1");
        assertNull(helper.awaitReady(WAIT_MS));
    }

    @Test
    public void staysSilentAfterStop() throws Exception {
        script("echo ready; cat");
        helper.awaitReady(WAIT_MS);
        helper.stop();
        assertEquals(false, exited.await(300, TimeUnit.MILLISECONDS));
    }

    @Test
    public void runsTheRealListener() throws Exception {
        String binary = System.getenv("NEXUMIA_LISTENER_BIN");
        Assume.assumeNotNull(binary);
        File data = Files.createTempDirectory("room-listener").toFile();
        List<String> command = Arrays.asList(binary, "--stdio", "--udp", "0", "--data", data.getPath());
        start(command);
        String ready = helper.awaitReady(WAIT_MS);
        assertNotNull(ready);
        assertTrue(ready, ready.matches("\\{\"ready\":true,\"udp\":\\d+,\"certHash\":\"[\\w-]{43}\"\\}"));
        helper.send("{\"t\":\"connect\"}");
        assertEquals("{\"t\":\"roster\",\"ids\":[]}", nextFrame());
        assertEquals(Collections.singletonList("listener-cert.pem"), Arrays.asList(data.list()));
        String port = ready.replaceAll(".*\"udp\":(\\d+).*", "$1");
        helper.stop();
        // The port is free at once and the certificate stays: the join data is still valid.
        start(Arrays.asList(binary, "--stdio", "--udp", port, "--data", data.getPath()));
        assertEquals(ready, helper.awaitReady(WAIT_MS));
    }
}
