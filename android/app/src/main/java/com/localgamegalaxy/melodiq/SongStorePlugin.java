package com.localgamegalaxy.melodiq;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import org.json.JSONObject;

/**
 * The app as host for Melodiq songs, without a companion server (docs/tasks/ANDROID-SONG-HOST.md;
 * web side: src/lib/deviceSongs/songStorePlugin.ts, which describes the calls). The page decides
 * what to download; here are the parts it cannot do: files, yt-dlp and requests to USDB.
 */
@CapacitorPlugin(name = "SongStore")
public class SongStorePlugin extends Plugin {

    /** As USDB_LOGIN_REQUIRED on the web side. */
    private static final String LOGIN_REQUIRED = "LOGIN_REQUIRED";

    private interface Task {
        void run() throws IOException, UsdbSession.LoginRequired;
    }

    /** A download takes minutes and must not hold up the other calls. */
    private final ExecutorService downloads = Executors.newSingleThreadExecutor();
    private final ExecutorService requests = Executors.newCachedThreadPool();

    private SongFiles files;
    private SongHttp http;
    private UsdbSession usdb;
    private VideoTool videos;

    @Override
    public void load() {
        files = new SongFiles(new File(getContext().getFilesDir(), "songs"));
        http = new SongHttp(bridge.getLocalUrl());
        usdb = new UsdbSession(http, new UsdbAccount(getContext()));
        videos = new VideoTool(getContext().getApplicationContext());
        downloads.execute(files::removeUnfinished);
    }

    @PluginMethod
    public void list(PluginCall call) {
        run(requests, call, () -> {
            JSArray found = new JSArray();
            for (SongFiles.Entry entry : files.list()) {
                JSObject file = new JSObject();
                file.put("path", entry.path);
                file.put("size", entry.size);
                file.put("modified", entry.modified);
                found.put(file);
            }
            call.resolve(new JSObject().put("root", files.root().getPath()).put("files", found));
        });
    }

    @PluginMethod
    public void writeText(PluginCall call) {
        run(requests, call, () -> {
            files.writeText(call.getString("path"), required(call, "text"));
            call.resolve();
        });
    }

    @PluginMethod
    public void removeFolder(PluginCall call) {
        run(requests, call, () -> {
            files.remove(call.getString("folder"));
            call.resolve();
        });
    }

    @PluginMethod
    public void downloadAudio(PluginCall call) {
        run(downloads, call, () -> {
            String jobId = jobIdOf(call);
            String videoId = required(call, "videoId");
            String name = required(call, "name");
            String target = required(call, "folder") + "/" + name;
            files.resolve(target);
            File unfinished = files.startDownload(jobId);
            try {
                File audio = new File(unfinished, "audio.m4a");
                videos.downloadAudio(jobId, videoId, audio, percent -> notifyProgress(jobId, percent));
                String cover = downloadCover(videoId, unfinished, target) ? name + "-cover.jpg" : null;
                files.publish(audio, target + ".m4a");
                JSObject result = new JSObject().put("audio", name + ".m4a");
                call.resolve(result.put("cover", cover == null ? JSONObject.NULL : cover));
            } finally {
                files.discard(unfinished);
            }
        });
    }

    private void notifyProgress(String jobId, int percent) {
        notifyListeners("downloadProgress", new JSObject().put("jobId", jobId).put("percent", percent));
    }

    /** A song without a picture is still a song. */
    private boolean downloadCover(String videoId, File folder, String target) {
        try {
            File cover = new File(folder, "cover.jpg");
            http.download(VideoArguments.coverUrl(videoId), cover);
            files.publish(cover, target + "-cover.jpg");
            return true;
        } catch (IOException e) {
            return false;
        }
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        run(requests, call, () -> {
            videos.cancel(jobIdOf(call));
            call.resolve();
        });
    }

    @PluginMethod
    public void searchVideos(PluginCall call) {
        run(requests, call, () -> {
            JSArray found = new JSArray();
            for (VideoArguments.Video video : videos.search(required(call, "query"), call.getInt("limit", 1))) {
                JSObject entry = new JSObject();
                entry.put("id", video.id);
                entry.put("title", video.title);
                entry.put("duration", video.duration);
                entry.put("uploader", video.uploader);
                found.put(entry);
            }
            call.resolve(new JSObject().put("videos", found));
        });
    }

    @PluginMethod
    public void usdbAccount(PluginCall call) {
        run(requests, call, () -> {
            String username = usdb.username();
            call.resolve(new JSObject().put("username", username == null ? JSONObject.NULL : username));
        });
    }

    @PluginMethod
    public void usdbLogin(PluginCall call) {
        run(requests, call, () -> {
            usdb.signIn(required(call, "username"), required(call, "password"));
            call.resolve();
        });
    }

    @PluginMethod
    public void usdbLogout(PluginCall call) {
        run(requests, call, () -> {
            usdb.signOut();
            call.resolve();
        });
    }

    @PluginMethod
    public void usdbRequest(PluginCall call) {
        run(requests, call, () -> {
            String url = UsdbSession.addressOf(call.getString("page"), call.getString("songId"));
            boolean freshLogin = call.getBoolean("freshLogin", false);
            UsdbSession.Answer answer = usdb.request(url, required(call, "form"), freshLogin);
            call.resolve(new JSObject().put("status", answer.status).put("body", answer.body));
        });
    }

    @Override
    protected void handleOnDestroy() {
        downloads.shutdownNow();
        requests.shutdownNow();
    }

    private static String required(PluginCall call, String name) {
        String value = call.getString(name);
        if (value == null) throw new IllegalArgumentException(name + " missing");
        return value;
    }

    /** Part of a folder name and of a command (VideoTool): nothing but hex digits. */
    private static String jobIdOf(PluginCall call) {
        String jobId = required(call, "jobId");
        if (!jobId.matches("[0-9a-f]{1,64}")) throw new IllegalArgumentException("jobId not allowed");
        return jobId;
    }

    private static void run(ExecutorService executor, PluginCall call, Task task) {
        try {
            executor.execute(() -> {
                try {
                    task.run();
                } catch (UsdbSession.LoginRequired e) {
                    call.reject(e.getMessage(), LOGIN_REQUIRED);
                } catch (IOException | RuntimeException e) {
                    call.reject(e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
                }
            });
        } catch (RejectedExecutionException e) {
            // the app is closing
        }
    }
}
