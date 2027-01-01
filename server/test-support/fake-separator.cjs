// Stand-ins for the ML stack of separation tests: `audio-separator` writes two stems next to the
// audio, `python3` (the whisper check) succeeds. `<dir>/mode` steers a run: `fail` or `wait`; a
// song with `Broken` in its file name always fails.
const fs = require('node:fs');
const path = require('node:path');

exports.installFakeSeparator = (dir) => {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'audio-separator'),
    [
      '#!/bin/sh',
      '[ "$1" = "--version" ] && exit 0',
      'mode=$(cat "$(dirname "$0")/mode" 2>/dev/null)',
      '[ "$mode" = "wait" ] && exec sleep 30',
      '[ "$mode" = "fail" ] && exit 1',
      'case "$1" in *Broken*) exit 1 ;; esac',
      'name=$(basename "$1"); name="${name%.*}"',
      'echo vocals > "$7/${name}_(Vocals)_fake.mp3"',
      'echo instrumental > "$7/${name}_(Instrumental)_fake.mp3"',
      '',
    ].join('\n'),
    { mode: 0o755 },
  );
  fs.writeFileSync(path.join(dir, 'python3'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  return {
    path: `${dir}${path.delimiter}${process.env.PATH}`,
    setMode: (mode) => fs.writeFileSync(path.join(dir, 'mode'), mode),
  };
};
