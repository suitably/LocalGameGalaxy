package com.localgamegalaxy.melodiq;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;

import java.io.IOException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import org.junit.Test;

public class UsdbSessionTest {

    private static final String LIST = UsdbSession.addressOf("list", null);

    private String[] stored;
    private final Deque<UsdbSession.Answer> answers = new ArrayDeque<>();
    /** `url|form|cookie` of every request. */
    private final List<String> sent = new ArrayList<>();
    private final UsdbSession session = new UsdbSession(
        (url, form, cookie) -> {
            sent.add(url.substring(url.indexOf(".de/") + 4) + "|" + form + "|" + cookie);
            return answers.remove();
        },
        new UsdbSession.Account() {
            @Override
            public String[] load() {
                return stored;
            }

            @Override
            public void save(String username, String password) {
                stored = new String[] { username, password };
            }

            @Override
            public void clear() {
                stored = null;
            }
        }
    );

    private void answer(int status, String body, String... cookies) {
        answers.add(new UsdbSession.Answer(status, body, List.of(cookies)));
    }

    @Test
    public void signsInOnceAndKeepsTheSession() throws Exception {
        answer(200, "<a>logout</a>", "PHPSESSID=s1; path=/", "lang=en; path=/");
        answer(200, "page 1");
        answer(200, "page 2");
        session.signIn("sing er", "p&ss=ä");
        assertEquals("page 1", session.request(LIST, "a=1", false).body);
        assertEquals("page 2", session.request(LIST, "a=2", false).body);
        assertEquals(
            List.of(
                "index.php?link=login|user=sing+er&pass=p%26ss%3D%C3%A4&login=Login|null",
                "?link=list|a=1|PHPSESSID=s1; lang=en",
                "?link=list|a=2|PHPSESSID=s1; lang=en"
            ),
            sent
        );
        assertEquals("sing er", session.username());
        session.signOut();
        assertNull(session.username());
    }

    @Test
    public void signsInAgainWhenTheSessionExpired() throws Exception {
        stored = new String[] { "u", "p" };
        answer(200, "logout", "PHPSESSID=old");
        answer(200, "You are not logged in");
        answer(200, "logout", "PHPSESSID=new");
        answer(200, "page");
        assertEquals("page", session.request(LIST, "", false).body);
        assertEquals("?link=list||PHPSESSID=new", sent.get(3));
    }

    @Test
    public void keepsNoLoginThatUsdbRefuses() {
        answer(200, "wrong password", "PHPSESSID=x");
        assertThrows(UsdbSession.LoginRequired.class, () -> session.signIn("u", "p"));
        assertNull(stored);
    }

    @Test
    public void tellsAMissingLoginFromAnUnreachableUsdb() {
        assertThrows(UsdbSession.LoginRequired.class, () -> session.request(LIST, "", false));
        stored = new String[] { "u", "p" };
        answer(503, "down");
        assertThrows(IOException.class, () -> session.request(LIST, "", false));
        answer(200, "logout"); // no session cookie
        assertThrows(IOException.class, () -> session.request(LIST, "", false));
    }

    @Test
    public void asksNoOtherAddress() {
        assertEquals("https://usdb.animux.de/?link=gettxt&id=123", UsdbSession.addressOf("gettxt", "123"));
        for (String id : new String[] { null, "", "1&x=2", "../1" }) {
            assertThrows(IllegalArgumentException.class, () -> UsdbSession.addressOf("gettxt", id));
        }
        assertThrows(IllegalArgumentException.class, () -> UsdbSession.addressOf("https://example.com", null));
    }
}
