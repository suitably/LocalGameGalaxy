package com.localgamegalaxy.melodiq;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;

/**
 * The song folders of {@link SongStorePlugin}. Paths come from the page: one that leaves the songs
 * folder, or names a hidden file, is refused. Hidden files are what is not finished yet.
 */
final class SongFiles {

    static final class Entry {

        /** Relative to the root, with `/`. */
        final String path;
        final long size;
        final long modified;

        Entry(String path, File file) {
            this.path = path;
            this.size = file.length();
            this.modified = file.lastModified();
        }
    }

    private static final String UNFINISHED = ".unfinished-";

    private final File root;

    SongFiles(File root) {
        this.root = root;
    }

    File root() {
        return root;
    }

    List<Entry> list() {
        List<Entry> entries = new ArrayList<>();
        collect(root, "", entries);
        return entries;
    }

    private static void collect(File folder, String prefix, List<Entry> entries) {
        File[] files = folder.listFiles();
        if (files == null) return;
        for (File file : files) {
            if (file.getName().startsWith(".")) continue;
            String path = prefix + file.getName();
            if (file.isDirectory()) collect(file, path + "/", entries);
            else entries.add(new Entry(path, file));
        }
    }

    /** The file or folder at a path from the page. */
    File resolve(String path) throws IOException {
        if (path == null || path.isEmpty()) throw new IOException("path missing");
        for (String name : path.split("/", -1)) {
            boolean isPlain = !name.isEmpty() && !name.startsWith(".") && name.indexOf('\\') < 0 && name.indexOf('\0') < 0;
            if (!isPlain) throw new IOException("path not allowed");
        }
        return new File(root, path);
    }

    /** Writes next to the target and renames, so nobody reads half a file. */
    void writeText(String path, String text) throws IOException {
        File target = resolve(path);
        File unfinished = new File(target.getParentFile(), UNFINISHED + "text");
        Files.createDirectories(target.getParentFile().toPath());
        try (FileOutputStream out = new FileOutputStream(unfinished)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        }
        move(unfinished, target);
    }

    void remove(String path) throws IOException {
        delete(resolve(path));
    }

    /** An empty folder for a download; {@link #discard} it in the end. */
    File startDownload(String jobId) throws IOException {
        File folder = new File(root, UNFINISHED + jobId);
        delete(folder);
        return Files.createDirectories(folder.toPath()).toFile();
    }

    void discard(File download) {
        try {
            delete(download);
        } catch (IOException e) {
            // hidden, and removed by the next removeUnfinished()
        }
    }

    /** Puts a downloaded file in its song folder. */
    void publish(File downloaded, String path) throws IOException {
        File target = resolve(path);
        Files.createDirectories(target.getParentFile().toPath());
        move(downloaded, target);
    }

    /** Leftovers of an app that was stopped during a download. */
    void removeUnfinished() {
        File[] files = root.listFiles((dir, name) -> name.startsWith(UNFINISHED));
        if (files == null) return;
        for (File file : files) discard(file);
    }

    private static void move(File from, File to) throws IOException {
        Files.move(from.toPath(), to.toPath(), StandardCopyOption.REPLACE_EXISTING);
    }

    private static void delete(File file) throws IOException {
        Path path = file.toPath();
        if (!Files.isSymbolicLink(path)) {
            File[] children = file.listFiles();
            if (children != null) for (File child : children) delete(child);
        }
        Files.deleteIfExists(path);
    }
}
