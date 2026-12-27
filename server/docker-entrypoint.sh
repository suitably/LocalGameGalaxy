#!/bin/sh
# Entrypoint of the server image (#1473): the server and the programs it starts (yt-dlp, ffmpeg,
# Python, the room listener) never run as root. The container starts as root only to hand over the
# data folders, as Docker creates missing bind mount folders as root and older images wrote as root.
# With `user:` in compose none of this happens: the server runs as that user, nothing is changed.
set -eu

# Data folders, one per line: config.json and its folder, what else the operator set, then the standard
# mounts. Folders that are only in config.json are left out on purpose: the app can write that file, so
# root must not trust it.
data_folders() {
  {
    config=${CONFIG_PATH:-/app/config/config.json}
    printf '%s\n' "$config" "$(dirname "$config")"
    printf '%s' "${MUSIC_DIR:-},${DIRECTORIES:-},${TABLETOP_DIR:-}" | tr ',' '\n'
    printf '\n%s\n' "${NOTES_DIR:-}" "${DRAWPOT_DIR:-}" "${MODELS_DIR:-}" "${TORCH_HOME:-}" \
      "${WHISPER_MODELS_DIR:-}"
    printf '%s\n' /app/music /app/config /app/tabletop /app/notes /app/models
  } | sed 's/^[[:space:]]*//; s/[[:space:]]*$//; /^$/d' | while IFS= read -r folder; do
    folder=$(realpath -ms -- "$folder")
    # Never the system or the program itself, whatever the settings say.
    case "$folder" in / | /app) continue ;; esac
    if [ -e "$folder" ]; then printf '%s\n' "$folder"; fi
  done | awk '!seen[$0]++'
}

# "uid:gid" to run as: whoever owns config.json or its folder, else another data folder, so that people
# keep access to their own songs, else `node` (1000). The config comes first because only its owner can
# read config.json (0600): a library that changes hands later must not keep the server from starting.
# 65534 stands for a host user this container does not know.
pick_owner() {
  data_folders | while IFS= read -r folder; do
    uid=$(stat -c %u -- "$folder")
    gid=$(stat -c %g -- "$folder")
    case "$uid" in 0 | 65534) continue ;; esac
    case "$gid" in 0 | 65534) gid=$uid ;; esac
    printf '%s\n' "$uid:$gid"
    break
  done
}

# Only what belongs to root changes its owner; files of other people stay theirs.
hand_over() {
  data_folders | while IFS= read -r folder; do
    [ -w "$folder" ] || continue # mounted read-only
    [ -n "$(find "$folder" -uid 0 -print -quit 2>/dev/null)" ] || continue
    echo "[Entrypoint] Giving the files of root in $folder to $1"
    find "$folder" -uid 0 -exec chown -h "$1" {} + 2>/dev/null ||
      echo "[Entrypoint] WARNING: not every file in $folder could be given to $1" >&2
  done
}

# Rootless Docker/Podman: root in the container is the user who started it (a mapping of one id), and
# has no more rights than they do. Another uid would take their files away from them.
is_rootless() {
  read -r _ _ count </proc/self/uid_map && [ "$count" = 1 ]
}

if [ "$(id -u)" = 0 ] && ! is_rootless; then
  owner=$(pick_owner)
  owner=${owner:-1000:1000}
  hand_over "$owner"
  export HOME=/home/node
  chown "$owner" "$HOME" 2>/dev/null || true
  exec setpriv --reuid "${owner%:*}" --regid "${owner#*:}" --clear-groups --no-new-privs \
    sh "$0" "$@"
fi

# yt-dlp, pip and librosa keep caches and packages in the home folder.
[ -w "${HOME:-/}" ] || export HOME=/tmp
export PATH="$PATH:$HOME/.local/bin"

exec "$@"
