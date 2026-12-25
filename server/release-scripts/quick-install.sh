#!/usr/bin/env bash
set -e

INSTALL_DIR="${INSTALL_DIR:-$HOME/nexumia-server}"
REPO="suitably/LocalGameGalaxy"

echo "============================================"
echo "      🚀 Nexumia Server Quick Installer      "
echo "============================================"
echo "Target directory: $INSTALL_DIR"

mkdir -p "$INSTALL_DIR"
cd "$INSTALL_DIR"

# Detect OS
OS="linux"
if [[ "$OSTYPE" == "darwin"* ]]; then
    OS="macos"
fi

# Apple Silicon and ARM boards (Raspberry Pi) get their own build
case "$(uname -m)" in
    arm64|aarch64) ARCH_SUFFIX="-arm64" ;;
    *) ARCH_SUFFIX="" ;;
esac

ARCHIVE="nexumia-server-${OS}${ARCH_SUFFIX}.tar.gz"
DOWNLOAD_URL="https://github.com/${REPO}/releases/latest/download/${ARCHIVE}"

echo "⬇️  Downloading latest ${OS} server binary from GitHub..."
if command -v curl >/dev/null 2>&1; then
    curl -fsSL "$DOWNLOAD_URL" -o "$ARCHIVE"
elif command -v wget >/dev/null 2>&1; then
    wget -q "$DOWNLOAD_URL" -O "$ARCHIVE"
else
    echo "❌ Error: Neither curl nor wget found. Please install one of them."
    exit 1
fi

echo "📦 Extracting $ARCHIVE..."
tar -xzf "$ARCHIVE"
rm "$ARCHIVE"

# Create default config.json if not present. Without TOKEN the server creates a random token on its
# first start and prints a pairing link. The file holds secrets: only this user may read it.
if [ ! -f "config.json" ]; then
    TOKEN_LINE=""
    if [ -n "${TOKEN:-}" ]; then
        TOKEN_LINE="
  \"token\": \"${TOKEN}\","
    fi
    (
        umask 077
        cat << CFG > config.json
{
  "port": 3000,${TOKEN_LINE}
  "directories": ["./music"],
  "allowedOrigins": ["*"]
}
CFG
    )
fi

# one data folder per plugin: songs, Tabletop games, Melodiq Notes library
mkdir -p music tabletop notes
chmod +x nexumia-server-* start-server.* 2>/dev/null || true

echo "✅ Installation completed successfully!"
echo "🚀 Starting Nexumia Server now..."
if [ -f "./start-server.sh" ]; then
    exec ./start-server.sh
elif [ -f "./start-server.command" ]; then
    exec ./start-server.command
else
    exec ./nexumia-server-*
fi
