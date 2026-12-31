package com.localgamegalaxy.melodiq;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * The USDB login, encrypted with a key that never leaves the Android Keystore. What cannot be
 * decrypted (a restored or damaged file) counts as no login.
 */
final class UsdbAccount implements UsdbSession.Account {

    private static final String TAG = "UsdbAccount";
    private static final String PREFERENCES = "usdb-account";
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String KEY = "usdb-account";
    private static final String CIPHER = "AES/GCM/NoPadding";
    private static final int TAG_BITS = 128;

    private final SharedPreferences preferences;

    UsdbAccount(Context context) {
        preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
    }

    @Override
    public String[] load() {
        String username = preferences.getString("username", null);
        String password = preferences.getString("password", null);
        if (username == null || password == null) return null;
        try {
            return new String[] { decrypt(username), decrypt(password) };
        } catch (GeneralSecurityException | IOException | RuntimeException e) {
            Log.w(TAG, "stored login not readable: " + e.getClass().getSimpleName());
            return null;
        }
    }

    @Override
    public void save(String username, String password) throws IOException {
        try {
            preferences
                .edit()
                .putString("username", encrypt(username))
                .putString("password", encrypt(password))
                .apply();
        } catch (GeneralSecurityException | RuntimeException e) {
            throw new IOException("the login could not be stored", e);
        }
    }

    @Override
    public void clear() {
        preferences.edit().clear().apply();
    }

    private static SecretKey key() throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance(KEYSTORE);
        store.load(null);
        SecretKey stored = (SecretKey) store.getKey(KEY, null);
        if (stored != null) return stored;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        generator.init(
            new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build()
        );
        return generator.generateKey();
    }

    /** `iv:text`, both Base64. */
    private static String encrypt(String text) throws GeneralSecurityException, IOException {
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.ENCRYPT_MODE, key());
        byte[] encrypted = cipher.doFinal(text.getBytes(StandardCharsets.UTF_8));
        return (
            Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) +
            ":" +
            Base64.encodeToString(encrypted, Base64.NO_WRAP)
        );
    }

    private static String decrypt(String stored) throws GeneralSecurityException, IOException {
        String[] parts = stored.split(":", 2);
        if (parts.length != 2) throw new IOException("unknown format");
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(
            Cipher.DECRYPT_MODE,
            key(),
            new GCMParameterSpec(TAG_BITS, Base64.decode(parts[0], Base64.NO_WRAP))
        );
        return new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
    }
}
