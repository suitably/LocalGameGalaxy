package com.localgamegalaxy.melodiq;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** What {@link VideoTool} tells yt-dlp, and how it reads the answer. Knows nothing of Android. */
final class VideoArguments {

    static final class Video {

        final String id;
        final String title;
        final double duration;
        final String uploader;

        Video(String id, double duration, String uploader, String title) {
            this.id = id;
            this.duration = duration;
            this.uploader = uploader;
            this.title = title;
        }
    }

    /** One video per line; the title is last because it can contain anything. */
    private static final String FIELDS = "%(id)s\t%(duration|0)s\t%(uploader,channel|)s\t%(title|)s";

    private VideoArguments() {}

    static boolean isVideoId(String id) {
        return id != null && id.matches("[\\w-]{11}");
    }

    static String watchUrl(String videoId) {
        if (!isVideoId(videoId)) throw new IllegalArgumentException("not a YouTube video");
        return "https://www.youtube.com/watch?v=" + videoId;
    }

    static String coverUrl(String videoId) {
        if (!isVideoId(videoId)) throw new IllegalArgumentException("not a YouTube video");
        return "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg";
    }

    static String searchUrl(String query, int limit) {
        return "ytsearch" + Math.max(1, Math.min(limit, 20)) + ":" + query;
    }

    /** AAC in MP4, which the WebView plays: the app has no ffmpeg to convert anything. */
    static List<String> forAudio(String target) {
        return Arrays.asList(
            "--ignore-config",
            "--no-playlist",
            "--no-mtime",
            "--fixup",
            "never",
            "--retries",
            "3",
            "--socket-timeout",
            "20",
            "-f",
            "bestaudio[ext=m4a]/140",
            "-o",
            target
        );
    }

    static List<String> forSearch() {
        return Arrays.asList("--ignore-config", "--flat-playlist", "--socket-timeout", "20", "--print", FIELDS);
    }

    static List<Video> readSearch(String output) {
        List<Video> videos = new ArrayList<>();
        for (String line : output.split("\r?\n")) {
            String[] fields = line.split("\t", 4);
            if (fields.length < 4 || !isVideoId(fields[0])) continue; // a channel, or a message
            videos.add(new Video(fields[0], secondsOf(fields[1]), fields[2], fields[3]));
        }
        return videos;
    }

    private static double secondsOf(String text) {
        try {
            return Double.parseDouble(text);
        } catch (NumberFormatException e) {
            return 0; // a live stream has no duration
        }
    }

    /** The line of yt-dlp's error output that says what went wrong. */
    static String reasonOf(String errors) {
        String reason = null;
        for (String line : (errors == null ? "" : errors).split("\r?\n")) {
            if (line.startsWith("ERROR:")) reason = line.substring("ERROR:".length()).trim();
        }
        return reason == null ? "yt-dlp failed" : reason;
    }
}
