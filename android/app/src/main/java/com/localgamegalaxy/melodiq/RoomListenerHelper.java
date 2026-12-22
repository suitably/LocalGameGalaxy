package com.localgamegalaxy.melodiq;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.Charset;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * The room listener as a child process (listener/, ADR-0014 path A), spoken to in lines: the
 * first line of its output says it is ready, every later line is a frame for the host page
 * (listener/stdio.go). Closing its input ends it, so it never outlives the app. No Android
 * classes here, so the unit tests run it on a computer.
 */
final class RoomListenerHelper {

    interface Events {
        /** A frame for the host page. Called on the reader thread, in order. */
        void onFrame(RoomListenerHelper helper, String frame);

        /** The process ended by itself; not called after {@link #stop()}. */
        void onExit(RoomListenerHelper helper);

        /** A line of the process's log. */
        void onLog(String line);
    }

    private static final Charset UTF_8 = Charset.forName("UTF-8");

    private final Process process;
    private final Events events;
    private final CountDownLatch firstLine = new CountDownLatch(1);
    private volatile String readyLine;
    private volatile boolean stopped;

    RoomListenerHelper(List<String> command, Events events) throws IOException {
        this.events = events;
        process = new ProcessBuilder(command).start();
        startThread("RoomListenerOut", this::readFrames);
        startThread("RoomListenerLog", this::readLog);
    }

    /** The ready line, or null if the process ended or did not become ready in time. */
    String awaitReady(long timeoutMs) throws InterruptedException {
        return firstLine.await(timeoutMs, TimeUnit.MILLISECONDS) ? readyLine : null;
    }

    /** Writes one frame; a frame is one line. */
    void send(String frame) throws IOException {
        if (frame.indexOf('\n') >= 0 || frame.indexOf('\r') >= 0) {
            throw new IOException("frame with a line break");
        }
        OutputStream in = process.getOutputStream();
        in.write((frame + "\n").getBytes(UTF_8));
        in.flush();
    }

    /** Ends the process and waits for it, so its UDP port is free afterwards. */
    void stop() {
        stopped = true;
        process.destroy();
        try {
            process.waitFor();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private void readFrames() {
        try (BufferedReader lines = reader(process.getInputStream())) {
            readyLine = lines.readLine();
            firstLine.countDown();
            for (String line = lines.readLine(); line != null; line = lines.readLine()) {
                if (!stopped) events.onFrame(this, line);
            }
        } catch (IOException e) {
            // the process is gone
        }
        firstLine.countDown();
        if (!stopped) events.onExit(this);
    }

    private void readLog() {
        try (BufferedReader lines = reader(process.getErrorStream())) {
            for (String line = lines.readLine(); line != null; line = lines.readLine()) {
                events.onLog(line);
            }
        } catch (IOException e) {
            // the process is gone
        }
    }

    private static BufferedReader reader(InputStream stream) {
        return new BufferedReader(new InputStreamReader(stream, UTF_8));
    }

    private static void startThread(String name, Runnable body) {
        Thread thread = new Thread(body, name);
        thread.setDaemon(true);
        thread.start();
    }
}
