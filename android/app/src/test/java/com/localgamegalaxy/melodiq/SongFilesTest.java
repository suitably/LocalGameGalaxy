package com.localgamegalaxy.melodiq;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;
import java.util.stream.Collectors;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class SongFilesTest {

    @Rule
    public final TemporaryFolder folder = new TemporaryFolder();

    private SongFiles files;

    @Before
    public void openFolder() {
        files = new SongFiles(new File(folder.getRoot(), "songs"));
    }

    private List<String> paths() {
        return files.list().stream().map(entry -> entry.path).sorted().collect(Collectors.toList());
    }

    @Test
    public void listsWrittenSongsButNotUnfinishedOnes() throws Exception {
        assertEquals(List.of(), paths());
        files.writeText("ABBA - Waterloo/ABBA - Waterloo.txt", "old");
        files.writeText("ABBA - Waterloo/ABBA - Waterloo.txt", "Süßer");
        Files.write(files.startDownload("ab12").toPath().resolve("audio.m4a"), new byte[3]);

        assertEquals(List.of("ABBA - Waterloo/ABBA - Waterloo.txt"), paths());
        byte[] text = Files.readAllBytes(files.resolve("ABBA - Waterloo/ABBA - Waterloo.txt").toPath());
        assertArrayEquals("Süßer".getBytes(StandardCharsets.UTF_8), text);
    }

    @Test
    public void publishesADownloadAndDropsTheRest() throws Exception {
        File download = files.startDownload("ab12");
        File audio = new File(download, "audio.m4a");
        Files.write(audio.toPath(), new byte[3]);
        Files.write(new File(download, "audio.m4a.part").toPath(), new byte[3]);
        files.publish(audio, "Song #1/Song #1.m4a");
        files.discard(download);

        assertEquals(List.of("Song #1/Song #1.m4a"), paths());
        assertFalse(download.exists());
    }

    @Test
    public void cleansUpAfterAnInterruptedDownload() throws Exception {
        files.writeText("Song/Song.txt", "x");
        File download = files.startDownload("ab12");
        files.removeUnfinished();
        assertFalse(download.exists());
        assertEquals(List.of("Song/Song.txt"), paths());
    }

    @Test
    public void removesOneSong() throws Exception {
        files.writeText("A/A.txt", "x");
        files.writeText("B/B.txt", "x");
        files.remove("A");
        files.remove("A"); // gone already
        assertEquals(List.of("B/B.txt"), paths());
    }

    @Test
    public void refusesPathsThatLeaveTheSongsFolder() throws Exception {
        File outside = folder.newFile("secret.txt");
        for (String path : new String[] {
            null, "", ".", "..", "../secret.txt", "A/../../secret.txt", "/etc/hosts", "A//B", "A/", "A\\..\\B", ".hidden", "A/.x", "A\0B",
        }) {
            assertThrows(String.valueOf(path), IOException.class, () -> files.remove(path));
            assertThrows(String.valueOf(path), IOException.class, () -> files.writeText(path, "x"));
        }
        assertTrue(outside.exists());
    }

    @Test
    public void doesNotFollowLinksWhenItDeletes() throws Exception {
        File outside = folder.newFolder("outside");
        Files.write(new File(outside, "keep").toPath(), new byte[1]);
        files.writeText("A/A.txt", "x");
        Files.createSymbolicLink(files.resolve("A/link").toPath(), outside.toPath());
        files.remove("A");
        assertTrue(new File(outside, "keep").exists());
    }
}
