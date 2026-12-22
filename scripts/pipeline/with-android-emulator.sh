#!/usr/bin/env bash
# Boots a headless Android emulator, runs a command and shuts the emulator down (#1144).
# Usage: scripts/pipeline/with-android-emulator.sh <api level> <command> [args...]
# Needs ANDROID_HOME with cmdline-tools and /dev/kvm (GitHub's Linux runners have both).
set -euo pipefail
api="${1:?api level missing}"
shift
[ "$#" -gt 0 ] || { echo "with-android-emulator: command missing" >&2; exit 2; }
: "${ANDROID_HOME:?ANDROID_HOME missing}"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"
export ANDROID_AVD_HOME="${ANDROID_AVD_HOME:-$HOME/.android/avd}"
name="nexumia-test-$api"
log="$(mktemp)"

mkdir -p "$ANDROID_AVD_HOME"
# yes ends with SIGPIPE when sdkmanager has read enough
{ yes || true; } | sdkmanager --install emulator platform-tools >/dev/null
# From API 37 the images carry a minor version (android-37.2). Their normal google_apis image keeps
# crashing under emulator 37.3 (surfaceflinger: "!hasReadColorBufferDma", while it samples the
# colour behind the navigation bar); google_atd, made for automated tests, does not.
kind=google_apis
[ "$api" -lt 37 ] || kind=google_atd
available="$(sdkmanager --list | grep -oE 'system-images;android-[0-9.]+;[a-z0-9_]+;x86_64' | sort -uV)"
image="$(grep -E "android-$api(\.[0-9]+)?;$kind;" <<<"$available" | tail -n 1 || true)"
if [ -z "$image" ]; then
  echo "with-android-emulator: no $kind image for API $api; available:" >&2
  echo "$available" >&2
  exit 1
fi
echo "with-android-emulator: $image"
{ yes || true; } | sdkmanager --install "$image" >/dev/null
echo no | avdmanager create avd --force --name "$name" --package "$image" --device pixel_6 >/dev/null

emulator -avd "$name" -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect \
  -camera-back none -memory 4096 >"$log" 2>&1 &
pid=$!
# The emulator does not always end when asked; the next one must not find it still attached.
cleanup() {
  timeout 10 adb emu kill >/dev/null 2>&1 || true
  for _ in $(seq 1 30); do
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  kill -KILL "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  timeout 10 adb kill-server >/dev/null 2>&1 || true
}
trap cleanup EXIT

# sys.boot_completed alone is too early: on Android 17 the system process can restart after it, and
# then nothing can be installed. Booted means: the same system process answers for 20 seconds.
system_crashes() {
  timeout 30 adb logcat -b all -d 2>/dev/null |
    grep -E -A30 "FATAL EXCEPTION IN SYSTEM|WATCHDOG KILLING|Fatal signal|>>> system_server <<<|Exit zygote" | head -n "$1" >&2 || true
}
device() { timeout 10 adb shell "$@" 2>/dev/null | tr -d '\r' || true; }
system="" stable=0
for _ in $(seq 1 200); do
  kill -0 "$pid" 2>/dev/null || break
  now=""
  if [ "$(device getprop sys.boot_completed)" = 1 ] && [ -n "$(device pm path android)" ]; then
    now="$(device pidof system_server)"
  fi
  if [ -n "$now" ] && [ "$now" = "$system" ]; then
    stable=$((stable + 1))
  else
    [ -z "$system" ] || echo "with-android-emulator: the system process restarted"
    stable=0
  fi
  system="$now"
  [ "$stable" -ge 10 ] && break
  sleep 2
done
if [ "$stable" -lt 10 ]; then
  echo "with-android-emulator: the emulator did not boot" >&2
  tail -n 40 "$log" >&2
  system_crashes 200
  exit 1
fi
adb shell input keyevent 82
status=0
"$@" || status=$?
# Gradle reports success even if the APK could not be installed; this shows why.
if [ "$(device pidof system_server)" != "$system" ]; then
  echo "with-android-emulator: the system process restarted during the command" >&2
  system_crashes 100
  [ "$status" -ne 0 ] || status=1
fi
exit "$status"
