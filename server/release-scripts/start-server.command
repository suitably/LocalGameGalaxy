#!/bin/bash
cd "$(dirname "$0")"

echo "Starting Nexumia Server..."
./nexumia-server-macos
EXIT_CODE=$?
echo "Server exited with code $EXIT_CODE"
echo "Press Enter to close this window..."
read
exit $EXIT_CODE
