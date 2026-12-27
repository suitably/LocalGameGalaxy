package com.localgamegalaxy.melodiq;

import java.io.IOException;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.List;

/**
 * Signs in to usdb.animux.de and asks its pages, as the companion server does
 * (server/src/plugins/melodiq/services/usdb.ts). The session lives as long as the app.
 */
final class UsdbSession {

    static final class Answer {

        final int status;
        final String body;
        /** Values of `Set-Cookie`. */
        final List<String> cookies;

        Answer(int status, String body, List<String> cookies) {
            this.status = status;
            this.body = body;
            this.cookies = cookies;
        }
    }

    /** Posts a form; `cookie` is null before the login. */
    interface Transport {
        Answer post(String url, String form, String cookie) throws IOException;
    }

    /** The stored login: { username, password }, or null. */
    interface Account {
        String[] load();
        void save(String username, String password) throws IOException;
        void clear();
    }

    /** No login stored, or USDB refuses it. */
    static final class LoginRequired extends Exception {

        LoginRequired(String message) {
            super(message);
        }
    }

    private static final String SITE = "https://usdb.animux.de/";
    private static final String NOT_LOGGED_IN = "You are not logged in";

    private final Transport transport;
    private final Account account;
    private String cookie;

    UsdbSession(Transport transport, Account account) {
        this.transport = transport;
        this.account = account;
    }

    /** Address of a page the web side may ask for; no other address is reachable. */
    static String addressOf(String page, String songId) {
        if ("list".equals(page)) return SITE + "?link=list";
        if ("gettxt".equals(page) && songId != null && songId.matches("[0-9]{1,10}")) {
            return SITE + "?link=gettxt&id=" + songId;
        }
        throw new IllegalArgumentException("unknown USDB page");
    }

    /** Null when nobody is signed in. */
    String username() {
        String[] login = account.load();
        return login == null ? null : login[0];
    }

    /** Keeps the login only when USDB accepts it. */
    synchronized void signIn(String username, String password) throws IOException, LoginRequired {
        cookie = login(username, password);
        account.save(username, password);
    }

    synchronized void signOut() {
        cookie = null;
        account.clear();
    }

    synchronized Answer request(String url, String form, boolean freshLogin) throws IOException, LoginRequired {
        if (cookie == null || freshLogin) cookie = loginWithAccount();
        Answer answer = transport.post(url, form, cookie);
        if (answer.body.contains(NOT_LOGGED_IN)) {
            cookie = loginWithAccount();
            answer = transport.post(url, form, cookie);
        }
        if (answer.body.contains(NOT_LOGGED_IN)) throw new LoginRequired("USDB does not accept the login");
        return answer;
    }

    private String loginWithAccount() throws IOException, LoginRequired {
        String[] login = account.load();
        if (login == null) throw new LoginRequired("no USDB login stored");
        return login(login[0], login[1]);
    }

    private String login(String username, String password) throws IOException, LoginRequired {
        String form = "user=" + encode(username) + "&pass=" + encode(password) + "&login=Login";
        Answer answer = transport.post(SITE + "index.php?link=login", form, null);
        if (answer.status >= 500) throw new IOException("USDB HTTP " + answer.status);
        if (!answer.body.contains("logout")) throw new LoginRequired("USDB does not accept the login");
        List<String> pairs = new ArrayList<>();
        for (String value : answer.cookies) pairs.add(value.split(";", 2)[0].trim());
        String session = String.join("; ", pairs);
        if (!session.contains("PHPSESSID")) throw new IOException("USDB gave no session");
        return session;
    }

    private static String encode(String text) throws IOException {
        return URLEncoder.encode(text, "UTF-8");
    }
}
