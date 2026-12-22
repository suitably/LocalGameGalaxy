#!/usr/bin/env bash
# Checks that an APK carries the room listener for every ABI it must install on (#1144).
# Usage: scripts/pipeline/check-apk-listener.sh <apk>
# With only some ABIs in it the APK would not install on the devices of the others (32-bit TVs).
set -euo pipefail
apk="${1:?apk missing}"
list="$(unzip -v "$apk")"
for abi in arm64-v8a armeabi-v7a x86_64; do
  line="$(grep "lib/$abi/libnexumia_listener.so" <<<"$list")" || {
    echo "check-apk-listener: $apk has no listener for $abi" >&2
    exit 1
  }
  awk -v abi="$abi" '{ printf "%s: %.1f MB, %.1f MB in the APK\n", abi, $1 / 1e6, $3 / 1e6 }' <<<"$line"
done
grep -q "assets/licences/room-listener/MODULES.txt" <<<"$list" || {
  echo "check-apk-listener: $apk has no licence texts for the listener" >&2
  exit 1
}
awk -v bytes="$(stat -c %s "$apk")" 'BEGIN { printf "APK: %.1f MB\n", bytes / 1e6 }'
