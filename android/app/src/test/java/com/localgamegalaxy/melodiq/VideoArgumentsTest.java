package com.localgamegalaxy.melodiq;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

import java.util.List;
import org.junit.Test;

public class VideoArgumentsTest {

    @Test
    public void takesNothingButAVideoId() {
        assertEquals("https://www.youtube.com/watch?v=Sj_9CiNkkn4", VideoArguments.watchUrl("Sj_9CiNkkn4"));
        for (String id : new String[] { null, "", "short", "Sj_9CiNkkn4&list=x", "https://example.com/v" }) {
            assertThrows(IllegalArgumentException.class, () -> VideoArguments.watchUrl(id));
            assertThrows(IllegalArgumentException.class, () -> VideoArguments.coverUrl(id));
        }
    }

    @Test
    public void readsTheVideosOfASearch() {
        List<VideoArguments.Video> videos = VideoArguments.readSearch(
            "Sj_9CiNkkn4\t164.0\tABBA\tWaterloo\t(Official)\nWARNING: x\r\nabcdefghijk\t\t\tLive\n"
        );
        assertEquals(2, videos.size());
        assertEquals("Waterloo\t(Official)", videos.get(0).title);
        assertEquals("ABBA", videos.get(0).uploader);
        assertEquals(164, videos.get(0).duration, 0);
        assertEquals(0, videos.get(1).duration, 0);
        assertEquals(List.of(), VideoArguments.readSearch(""));
    }

    @Test
    public void limitsASearch() {
        assertEquals("ytsearch1:-x", VideoArguments.searchUrl("-x", 0));
        assertEquals("ytsearch20:a b", VideoArguments.searchUrl("a b", 500));
    }

    @Test
    public void namesTheReasonOfAFailure() {
        assertEquals(
            "[youtube] x: Video unavailable",
            VideoArguments.reasonOf("WARNING: a\nERROR: [youtube] x: Video unavailable\n")
        );
        assertEquals("yt-dlp failed", VideoArguments.reasonOf(null));
    }
}
