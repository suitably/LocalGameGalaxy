package com.localgamegalaxy.melodiq;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;
import com.yausername.youtubedl_android.YoutubeDL;
import com.yausername.youtubedl_android.YoutubeDLException;
import com.yausername.youtubedl_android.YoutubeDLRequest;
import java.io.File;
import java.io.IOException;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import kotlin.Unit;

/**
 * yt-dlp inside the app (youtubedl-android brings Python and yt-dlp; docs/tech/dependencies.md).
 * YouTube changes often, so yt-dlp renews itself from its GitHub releases once a week.
 */
final class VideoTool {

    interface Progress {
        void onPercent(int percent);
    }

    private static final String TAG = "VideoTool";
    private static final String LAST_UPDATE = "yt-dlp-checked";
    private static final long UPDATE_INTERVAL_MS = TimeUnit.DAYS.toMillis(7);

    private final Context context;
    private final SharedPreferences preferences;
    private final Set<String> cancelled = ConcurrentHashMap.newKeySet();
    private volatile String running;

    VideoTool(Context context) {
        this.context = context;
        preferences = context.getSharedPreferences("song-store", Context.MODE_PRIVATE);
    }

    List<VideoArguments.Video> search(String query, int limit) throws IOException {
        prepare();
        String output = execute(VideoArguments.searchUrl(query, limit), VideoArguments.forSearch(), null, percent -> {});
        return VideoArguments.readSearch(output);
    }

    /** Downloads the recording to `target`; one job at a time. */
    void downloadAudio(String jobId, String videoId, File target, Progress progress) throws IOException {
        String url = VideoArguments.watchUrl(videoId);
        running = jobId;
        try {
            prepare();
            if (isCancelled(jobId)) throw new IOException("cancelled");
            execute(url, VideoArguments.forAudio(target.getPath()), processOf(jobId), percent -> {
                // cancelled before the process could be found
                if (isCancelled(jobId)) stop(jobId);
                else progress.onPercent(percent);
            });
            if (isCancelled(jobId)) throw new IOException("cancelled");
            if (!target.isFile()) throw new IOException("this video has no recording the app can play");
        } finally {
            running = null;
            cancelled.remove(jobId);
        }
    }

    void cancel(String jobId) {
        if (!jobId.equals(running)) return;
        cancelled.add(jobId);
        stop(jobId);
    }

    private boolean isCancelled(String jobId) {
        return cancelled.contains(jobId);
    }

    private static void stop(String jobId) {
        YoutubeDL.getInstance().destroyProcessById(processOf(jobId));
    }

    /** The library puts this name into a shell command: job ids are checked by the plugin. */
    private static String processOf(String jobId) {
        return "song-" + jobId;
    }

    private String execute(String url, List<String> arguments, String process, Progress progress) throws IOException {
        YoutubeDLRequest request = new YoutubeDLRequest(url);
        request.addCommands(arguments);
        try {
            return YoutubeDL.getInstance()
                .execute(request, process, false, (percent, eta, line) -> {
                    progress.onPercent(Math.max(0, Math.min(100, Math.round(percent))));
                    return Unit.INSTANCE;
                })
                .getOut();
        } catch (YoutubeDL.CanceledException e) {
            throw new IOException("cancelled");
        } catch (YoutubeDLException e) {
            throw new IOException(VideoArguments.reasonOf(e.getMessage()), e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("interrupted");
        }
    }

    /** Unpacks Python and yt-dlp at the first use and looks for a newer yt-dlp now and then. */
    private synchronized void prepare() throws IOException {
        try {
            YoutubeDL.getInstance().init(context);
        } catch (YoutubeDLException e) {
            throw new IOException("yt-dlp does not start on this device", e);
        }
        long now = System.currentTimeMillis();
        long age = now - preferences.getLong(LAST_UPDATE, 0);
        if (age >= 0 && age < UPDATE_INTERVAL_MS) return;
        try {
            YoutubeDL.getInstance().updateYoutubeDL(context, YoutubeDL.UpdateChannel._STABLE);
            preferences.edit().putLong(LAST_UPDATE, now).apply();
        } catch (YoutubeDLException | RuntimeException e) {
            Log.w(TAG, "yt-dlp not updated: " + e.getMessage()); // the installed one goes on
        }
    }
}
