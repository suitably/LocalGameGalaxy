package com.localgamegalaxy.melodiq;

import static org.junit.Assert.assertArrayEquals;

import java.io.File;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class CapturedPhotosTest {

    @Rule
    public final TemporaryFolder folder = new TemporaryFolder();

    @Test
    public void deletesThePhotosOfTheCameraAndNothingElse() throws Exception {
        // As Capacitor names them
        File.createTempFile("JPEG_20261231_181500_", ".jpg", folder.getRoot());
        File.createTempFile("JPEG_20261231_181600_", ".jpg", folder.getRoot());
        folder.newFile("other.jpg");
        CapturedPhotos.deleteAll(folder.getRoot());
        assertArrayEquals(new String[] { "other.jpg" }, folder.getRoot().list());
    }

    @Test
    public void toleratesAMissingFolder() {
        CapturedPhotos.deleteAll(null);
        CapturedPhotos.deleteAll(new File(folder.getRoot(), "missing"));
    }
}
