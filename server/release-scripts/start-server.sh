#!/bin/bash
cd "$(dirname "$0")"

# Check if we are running in a terminal
if [ ! -t 0 ]; then
  # Try to launch a terminal emulator
  if command -v konsole >/dev/null 2>&1; then
    exec konsole -e "$0" "$@"
  elif command -v gnome-terminal >/dev/null 2>&1; then
    exec gnome-terminal -- "$0" "$@"
  elif command -v xterm >/dev/null 2>&1; then
    exec xterm -e "$0" "$@"
  fi
  # If no known terminal is found, we might be in an environment that doesn't support it or just fallback to running without one (though user won't see output)
fi

echo "Starting Nexumia Server..."
./nexumia-server-linux
EXIT_CODE=$?
echo "Server exited with code $EXIT_CODE"
echo "Press Enter to close this window..."
read
exit $EXIT_CODE
