#!/usr/bin/env bash
# Builds the desktop app's download for one system from a folder made by stage-server.sh.
# Usage: build.sh <goos> <goarch> <server folder> <version>
# Result in desktop/build/: nexumia-host-windows-setup.exe, nexumia-host-macos[-arm64].dmg or
# nexumia-host-linux[-arm64].AppImage; next to it app/, the unpacked app for the self-test.
# Windows can be built on Linux too (needs makensis); macOS needs a Mac (cgo, codesign, hdiutil).
set -euo pipefail

goos="${1:?goos}" goarch="${2:?goarch}" server="${3:?server folder}" version="${4:?version}"
desktop="$(cd "$(dirname "$0")/.." && pwd)"
server="$(cd "$server" && pwd)"
build="$desktop/build"
app="$build/app"
suffix=""
[ "$goarch" = arm64 ] && suffix="-arm64"
# digits only for the systems' version fields: v1.5.0-rc.1 -> 1.5.0
numeric="$(printf '%s' "${version#v}" | sed -E 's/[^0-9.].*$//')"
[ -n "$numeric" ] || numeric=0.0.0

rm -rf "$app"
mkdir -p "$app"
cd "$desktop"

compile() {
  GOOS="$goos" GOARCH="$goarch" go build -trimpath -ldflags "-s -w -X main.version=${version#v} ${2:-}" -o "$1" .
}

build_windows() {
  # icon, version and the manifest that makes dialogs sharp on high-resolution screens
  env -u GOOS -u GOARCH go run github.com/tc-hib/go-winres@v0.3.3 simply --arch "$goarch" --manifest gui \
    --icon ../public/pwa/android-chrome-512x512.png --product-name "Nexumia Host" \
    --file-description "Nexumia Host" --product-version "$numeric" --file-version "$numeric"
  # windowsgui: no black console window
  CGO_ENABLED=0 compile "$app/nexumia-host.exe" "-H=windowsgui"
  rm -f rsrc_windows_*.syso
  cp -R "$server" "$app/server"
  # relative names: makensis on Windows does not know Git Bash's /c/ paths
  (cd packaging/windows && makensis -V2 -DVERSION="$numeric" installer.nsi)
  mv packaging/windows/nexumia-host-windows-setup.exe "$build/"
}

build_macos() {
  local bundle="$app/Nexumia Host.app"
  mkdir -p "$bundle/Contents/MacOS" "$bundle/Contents/Resources"
  CGO_ENABLED=1 MACOSX_DEPLOYMENT_TARGET=13.5 compile "$bundle/Contents/MacOS/nexumia-host"
  cp -R "$server" "$bundle/Contents/Resources/server"
  sed "s/@VERSION@/$numeric/" packaging/macos/Info.plist >"$bundle/Contents/Info.plist"
  local icons="$build/icon.iconset"
  rm -rf "$icons"
  mkdir -p "$icons"
  for size in 16 32 128 256; do
    sips -z "$size" "$size" ../public/pwa/icon_full.png --out "$icons/icon_${size}x${size}.png" >/dev/null
    sips -z $((size * 2)) $((size * 2)) ../public/pwa/icon_full.png --out "$icons/icon_${size}x${size}@2x.png" >/dev/null
  done
  iconutil -c icns -o "$bundle/Contents/Resources/icon.icns" "$icons"
  # Ad-hoc signature: it only seals the bundle. It is no Developer ID and no notarisation, so
  # Gatekeeper still blocks the first start (docs/tech/desktop-host-app.md §6).
  codesign --force --sign - "$bundle"
  codesign --verify --strict "$bundle"
  local image="$build/image"
  rm -rf "$image"
  mkdir -p "$image"
  cp -R "$bundle" "$image/"
  ln -s /Applications "$image/Applications"
  create_image "$image" "$build/nexumia-host-macos$suffix.dmg"
}

# hdiutil fails now and then on GitHub's runners although the same build passes minutes later
# (#2513). Without -quiet: that option hides the reason too.
create_image() {
  local attempt
  for attempt in 1 2 3; do
    if hdiutil create -ov -volname "Nexumia Host" -srcfolder "$1" -format UDZO "$2"; then return; fi
    echo "build: hdiutil create failed (attempt $attempt of 3)" >&2
    [ "$attempt" = 3 ] || sleep $((attempt * 5))
  done
  return 1
}

# checksums of the release files this script downloads; the tool version is fixed with them
fetch() {
  curl -fsSL --retry 3 -o "$build/tools/$1" "$2"
  echo "$3  $build/tools/$1" | sha256sum -c - >/dev/null
}

build_linux() {
  mkdir -p "$app/usr/bin" "$build/tools"
  CGO_ENABLED=0 compile "$app/usr/bin/nexumia-host"
  cp -R "$server" "$app/usr/bin/server"
  ln -s usr/bin/nexumia-host "$app/AppRun"
  cp packaging/linux/de.nexumia.Host.desktop "$app/"
  cp ../public/pwa/android-chrome-512x512.png "$app/de.nexumia.Host.png"
  ln -s de.nexumia.Host.png "$app/.DirIcon"

  local machine tool_sum runtime_sum
  case "$(uname -m)" in
    x86_64) tool_sum=46fdd785094c7f6e545b61afcfb0f3d98d8eab243f644b4b17698c01d06083d1 ;;
    aarch64) tool_sum=04f45ea45b5aa07bb2b071aed9dbf7a5185d3953b11b47358c1311f11ea94a96 ;;
  esac
  case "$goarch" in
    amd64) machine=x86_64 runtime_sum=2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d ;;
    arm64) machine=aarch64 runtime_sum=00cbdfcf917cc6c0ff6d3347d59e0ca1f7f45a6df1a428a0d6d8a78664d87444 ;;
  esac
  local github=https://github.com/AppImage
  fetch appimagetool "$github/appimagetool/releases/download/1.9.0/appimagetool-$(uname -m).AppImage" "$tool_sum"
  fetch runtime "$github/type2-runtime/releases/download/20251108/runtime-$machine" "$runtime_sum"
  chmod +x "$build/tools/appimagetool"
  # extract-and-run: CI runners and containers have no FUSE
  ARCH="$machine" APPIMAGE_EXTRACT_AND_RUN=1 "$build/tools/appimagetool" --no-appstream \
    --runtime-file "$build/tools/runtime" "$app" "$build/nexumia-host-linux$suffix.AppImage"
}

case "$goos" in
  windows) build_windows ;;
  darwin) build_macos ;;
  linux) build_linux ;;
  *) echo "build: unknown system $goos" >&2; exit 2 ;;
esac
ls -l "$build"
