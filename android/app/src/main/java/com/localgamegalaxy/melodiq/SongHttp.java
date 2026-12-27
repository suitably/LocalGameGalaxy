package com.localgamegalaxy.melodiq;

import android.webkit.CookieManager;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** The HTTP requests of {@link SongStorePlugin}, with the limits of the companion server's. */
final class SongHttp implements UsdbSession.Transport {

    private static final int TIMEOUT_MS = 20_000;
    private static final int MAX_BYTES = 5 * 1024 * 1024;

    /** Address of the app's own page, which Capacitor copies received cookies to as well. */
    private final String pageUrl;

    SongHttp(String pageUrl) {
        this.pageUrl = pageUrl;
    }

    @Override
    public UsdbSession.Answer post(String url, String form, String cookie) throws IOException {
        // Capacitor makes the WebView's cookies the default for every connection of the app: a
        // session left there would go along with a login, and USDB would then not give a new one.
        clearCookies(url);
        HttpURLConnection connection = open(url);
        try {
            connection.setRequestMethod("POST");
            connection.setInstanceFollowRedirects(false);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
            if (cookie != null) connection.setRequestProperty("Cookie", cookie);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(form.getBytes(StandardCharsets.UTF_8));
            }
            int status = connection.getResponseCode();
            List<String> cookies = new ArrayList<>();
            for (Map.Entry<String, List<String>> header : connection.getHeaderFields().entrySet()) {
                if ("Set-Cookie".equalsIgnoreCase(header.getKey())) cookies.addAll(header.getValue());
            }
            InputStream body = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            return new UsdbSession.Answer(status, new String(read(body), StandardCharsets.UTF_8), cookies);
        } finally {
            connection.disconnect();
            clearCookies(url);
            expire(pageUrl, "PHPSESSID");
        }
    }

    /** Saves a file; throws when there is none. */
    void download(String url, File target) throws IOException {
        HttpURLConnection connection = open(url);
        try {
            int status = connection.getResponseCode();
            if (status != 200) throw new IOException("HTTP " + status);
            byte[] bytes = read(connection.getInputStream());
            try (FileOutputStream out = new FileOutputStream(target)) {
                out.write(bytes);
            }
        } finally {
            connection.disconnect();
        }
    }

    private static HttpURLConnection open(String url) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(TIMEOUT_MS);
        connection.setReadTimeout(TIMEOUT_MS);
        connection.setRequestProperty("User-Agent", "Mozilla/5.0 (compatible)");
        return connection;
    }

    private static byte[] read(InputStream stream) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        if (stream == null) return bytes.toByteArray();
        try (InputStream in = stream) {
            byte[] buffer = new byte[16 * 1024];
            for (int count = in.read(buffer); count >= 0; count = in.read(buffer)) {
                bytes.write(buffer, 0, count);
                if (bytes.size() > MAX_BYTES) throw new IOException("the answer is too large");
            }
        }
        return bytes.toByteArray();
    }

    private static void clearCookies(String url) {
        String cookies = CookieManager.getInstance().getCookie(url);
        if (cookies == null) return;
        for (String pair : cookies.split(";")) expire(url, pair.split("=", 2)[0].trim());
    }

    /** A cookie set for a domain and one set for the host alone are two different ones. */
    private static void expire(String url, String name) {
        CookieManager manager = CookieManager.getInstance();
        String expired = name + "=; Max-Age=0; Path=/";
        manager.setCookie(url, expired);
        String host = android.net.Uri.parse(url).getHost();
        if (host != null && host.contains(".")) manager.setCookie(url, expired + "; Domain=" + host);
    }
}
