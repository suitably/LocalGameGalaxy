---
type: Runbook
title: Android App (Capacitor) Packaging & Release Runbook
description: Workflow for compiling, signing, testing, and releasing the LocalGameGalaxy Android app via Capacitor.
resource: android/
tags: [runbook, android, capacitor, release]
status: stable
generated:
  at: 2026-09-27T10:00:00Z
  by: previous-agent
verified:
  by: claude-code
  at: 2026-12-07T00:00:00Z
  method: '2026-12-07: §6 written with the APK built locally (aapt2 dump badging: leanback-launchable-activity, banner, no required features), not yet run on a TV; 2026-10-18 audit: paths, links and identifiers resolved against code, content spot-checked; prose not re-verified line by line'
---

# Android App (Capacitor) Packaging & Release Runbook [ID: OPS-ANDROID-RELEASE]

This runbook outlines the workflow for compiling, signing, testing, and releasing the LocalGameGalaxy Android app via Capacitor.

---

## 1. Prerequisites & Environment Setup

Before building the Android package, ensure the host machine has the following dependencies:

1. **Java Development Kit (JDK)**: JDK 21 (required by Capacitor 9).
   - Check version: `java -version`
2. **Android Studio & SDK**: Install Android Studio and compile-tools. Ensure `$ANDROID_HOME` is exported in your environment:
   ```bash
   export ANDROID_HOME=$HOME/Android/Sdk
   export PATH=$PATH:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools
   ```

---

## 2. Synchronization Workflow

Capacitor requires copying Vite web assets into the native Android folder structure before compiling.

```bash
# Step 1: Compile Vite production web bundle
npm run build

# Step 2: Sync web assets and plugin bindings to the android folder
npx cap sync

# Step 3: Room listener (Go, Android NDK in ANDROID_NDK_HOME); again only when listener/ changed
listener/build-android.sh
```

_Note: Run `npx cap sync` every time you modify files in `src/` to ensure changes compile in Android._

---

## 3. Creating Release Keystores (Signing)

A signed release build is required to install the app on devices or publish to Google Play.

1. **Generate a keystore file**:
   ```bash
   keytool -genkey -v -keystore localgamegalaxy.keystore -alias lgg-alias -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Save this keystore file safely. Do **not** commit the keystore file to Git.

---

## 4. Compiling a Release APK/AAB

### Method A: Gradle CLI (Recommended for CI/CD)

To compile a signed release APK directly from terminal:

```bash
cd android/
./gradlew assembleRelease
```

Outputs: `android/app/build/outputs/apk/release/app-release.apk` when the `release` signing config is active (env `ANDROID_KEYSTORE_PASSWORD` + `android/app/release.jks`), otherwise `app-release-unsigned.apk`.

To align and sign the APK:

```bash
apksigner sign --ks localgamegalaxy.keystore --ks-key-alias lgg-alias --out release.apk app-release-unsigned.apk
```

### Method B: Android Studio GUI

1. Run `npx cap open android` to launch Android Studio.
2. Select **Build > Generate Signed Bundle / APK...**
3. Select **APK** or **Android App Bundle (AAB)**.
4. Input keystore path, password, and alias.
5. Select **release** build variant and click **Finish**.

---

## 5. Device Verification & Native Controls

### Testing hardware back button:

Android devices have a hardware back button (or gesture navigation swipe). In `Capacitor` apps, pressing the back button by default exits the application. LocalGameGalaxy overrides this behavior to close overlays, drawer views, and active modals:

1. Connect phone via USB with developer mode enabled.
2. Compile and run in debug mode: `npx cap run android`.
3. Open a modal dialog (e.g. settings panel or custom role editor).
4. Tap the hardware back button.
5. **Expected result**: The dialog closes. The main application remains active.
6. Verify back button events listener registration in `App.tsx` (using `@capacitor/app` package):
   ```typescript
   import { App } from '@capacitor/app';
   App.addListener('backButton', ({ canGoBack }) => {
     // Close modal or router back
   });
   ```

### Testing the room listener (#1144)

Artifact `nexumia-test-apks` of the workflow run "Android Build": install `app-release.apk` (R8, debug-signed); `app-debug.apk` for debugging. On Android 17 allow the local network when the app asks at its start. Phone A has the app, phone B only its browser; both in the same Wi-Fi.

1. A: open a party room and show the QR code. **Expected:** the QR content contains `wd=<A's Wi-Fi address>:47800:` and starts with `https://games.nexumia.de`; the notification "Party room open" appears if notifications are allowed for the app.
2. B: scan it with the camera app. **Expected:** B is in the lobby after one scan. Start a game and make moves on both.
3. A and B without internet (router without uplink, page already cached on B): repeat 1 and 2.
4. B: reload the page. **Expected:** B is back within seconds. A: swipe to another app for 5 minutes, then screen off for 5 minutes. **Expected:** B stays connected, or reconnects when A is back.
5. A as hotspot, B in it: repeat 1 and 2.
6. A: leave the room. **Expected:** the notification disappears. Open a room again and swipe the app away. **Expected:** it disappears too.
7. Log: `adb logcat -s RoomListener RoomListenerService`; process: `adb shell ps -A | grep nexumia_listener`.
8. Install the same APK on a 32-bit Android TV. **Expected:** it installs and starts.

### Testing backup and transfer (#1478)

Rules and reasons: [deployment §3](../tech/deployment.md#3-android-capacitor). Not tried on a device yet. Set a player name in the app first.

1. Cloud backup: `adb shell bmgr enable true`, then `adb shell bmgr backupnow com.localgamegalaxy.melodiq`; uninstall and install the app again. **Expected:** it starts empty.
2. Direct transfer: set up a new or reset phone from the old one with Android's own transfer (cable or Wi-Fi), then install the same APK there if it was not installed along. **Expected** (Android 9+): the name is there.

---

## 6. SSL Certificate Handshake Errors in WebView

The Android WebView blocks self-signed certificates by default, preventing the phone app from connecting to local servers serving local SSL keys.

- **For local testing**: Ensure the developer phone trusts the local certificate authority, or use local developer settings to bypass SSL check (see [troubleshooting.md](troubleshooting.md)).

---

## 6. Install on an Android TV (sideload)

The release APK (`nexumia.apk` on the GitHub Release, `release.yml`) is the same for phones and TVs (#917). There is no Play Store listing, so install it by hand:

1. **With a USB stick or a file manager app:** copy `nexumia.apk` to the TV (USB stick, or a downloader app such as "Downloader" with the release URL), open it in a file manager and allow "Install unknown apps" for that app when Android asks.
2. **With adb over the network:** on the TV, Settings → Device preferences → About → press "Build" seven times, then Developer options → "USB debugging" / "Network debugging" on. From a computer in the same network: `adb connect <tv-ip>:5555`, confirm the prompt on the TV, then `adb install -r nexumia.apk`.

Nexumia then appears in the TV launcher (banner `res/drawable-xhdpi/banner.png`). It opens on "Use as screen": a code and a QR code. On the host phone, open the game, choose "Show on TV" and under "Nexumia app on the TV" enter the code or scan the QR code; the TV opens the screen view (Melodiq network screen or the card table `role=screen`). The remote's Back key leaves the screen view to the code page; Back there closes the app. "Open the game hub" opens the normal hub; Back on the hub returns to the code page. Pairing needs the public signaling trackers (`DEFAULT_PUBLIC_TRACKERS`) on both devices.
