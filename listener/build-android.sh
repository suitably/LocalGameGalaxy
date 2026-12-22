#!/usr/bin/env bash
# Builds the room listener for the Android app, into android/app/src/main/ (git-ignored):
#   jniLibs/<abi>/libnexumia_listener.so   the executable; Android runs only files named like this
#   assets/licences/room-listener/         licence texts of what is linked into it
# Usage: listener/build-android.sh [abi...]   (default: all)
# Every ABI except arm64-v8a needs the Android NDK: ANDROID_NDK_HOME, ANDROID_NDK_ROOT or
# ANDROID_NDK_LATEST_HOME. An APK with native code installs only on devices with one of its ABIs,
# and many TVs are 32-bit: build a subset for your own test device, never for a release.
set -euo pipefail

cd "$(dirname "$0")"
main=../android/app/src/main
min_sdk="$(sed -n 's/^ *minSdkVersion = \([0-9]*\).*/\1/p' ../android/variables.gradle)"
[ -n "$min_sdk" ] || { echo "minSdkVersion not found in android/variables.gradle" >&2; exit 1; }
ndk="${ANDROID_NDK_HOME:-${ANDROID_NDK_ROOT:-${ANDROID_NDK_LATEST_HOME:-}}}"

abis=("$@")
[ "${#abis[@]}" -gt 0 ] || abis=(arm64-v8a armeabi-v7a x86_64)

# What an earlier run left must not end up in the APK next to a new subset.
rm -f "$main"/jniLibs/*/libnexumia_listener.so
rm -rf "$main/assets/licences/room-listener"

for abi in "${abis[@]}"; do
  case "$abi" in
    arm64-v8a) env=(GOARCH=arm64 CGO_ENABLED=0) clang="" ;;
    armeabi-v7a) env=(GOARCH=arm GOARM=7 CGO_ENABLED=1) clang="armv7a-linux-androideabi$min_sdk-clang" ;;
    x86_64) env=(GOARCH=amd64 CGO_ENABLED=1) clang="x86_64-linux-android$min_sdk-clang" ;;
    *) echo "unknown ABI $abi" >&2; exit 2 ;;
  esac
  # checklinkname: github.com/wlynxg/anet reaches into Go's net package.
  ldflags="-s -w -checklinkname=0"
  if [ -n "$clang" ]; then
    clang="$(echo "$ndk"/toolchains/llvm/prebuilt/*/bin/"$clang")"
    [ -x "$clang" ] || { echo "$abi needs the Android NDK (ANDROID_NDK_HOME); not found: $clang" >&2; exit 1; }
    env+=("CC=$clang")
    # 16 KB memory pages (Android 15+); Go's own linker aligns to 64 KB already.
    ldflags+=" -extldflags=-Wl,-z,max-page-size=16384"
  fi
  out="$main/jniLibs/$abi/libnexumia_listener.so"
  mkdir -p "$(dirname "$out")"
  env GOOS=android "${env[@]}" go build -trimpath -ldflags "$ldflags" -o "$out" .
  echo "$abi: $(stat -c %s "$out") bytes, $(gzip -9c "$out" | wc -c) compressed"
done

GOOS=android GOARCH=arm64 CGO_ENABLED=0 \
  sh ../linux/flatpak/collect-go-licences.sh "$main/assets/licences/room-listener"
