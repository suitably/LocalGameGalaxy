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
# From API 37 the images carry a minor version (android-37.0) and may exist only with 16 KB pages.
available="$(sdkmanager --list | grep -oE 'system-images;android-[0-9.]+;google_apis(_ps16k)?;x86_64' | sort -uV)"
image="$(grep -E "android-$api(\.[0-9]+)?;google_apis;" <<<"$available" | tail -n 1 || true)"
[ -n "$image" ] || image="$(grep -E "android-$api(\.[0-9]+)?;" <<<"$available" | tail -n 1 || true)"
if [ -z "$image" ]; then
  echo "with-android-emulator: no image for API $api; available:" >&2
  echo "$available" >&2
  exit 1
fi
echo "with-android-emulator: $image"
{ yes || true; } | sdkmanager --install "$image" >/dev/null
echo no | avdmanager create avd --force --name "$name" --package "$image" --device pixel_6 >/dev/null

emulator -avd "$name" -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect \
  -camera-back none -memory 3072 >"$log" 2>&1 &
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

booted=""
for _ in $(seq 1 150); do
  kill -0 "$pid" 2>/dev/null || break
  booted="$(timeout 10 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)"
  [ "$booted" = 1 ] && break
  sleep 2
done
if [ "$booted" != 1 ]; then
  echo "with-android-emulator: the emulator did not boot" >&2
  tail -n 40 "$log" >&2
  exit 1
fi
adb shell input keyevent 82
"$@"
