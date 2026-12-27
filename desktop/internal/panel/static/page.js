// The control page of the Nexumia Host app. The app's Go side decides everything; this file
// shows its state and sends the user's choices.

const POLL_MS = 1000;
const element = (id) => document.getElementById(id);

const german = (navigator.languages?.[0] ?? navigator.language ?? 'en')
  .toLowerCase()
  .startsWith('de');
const texts = await (await fetch(`/locales/${german ? 'de' : 'en'}.json`)).json();
const text = (key, values = {}) =>
  (texts[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');

document.documentElement.lang = german ? 'de' : 'en';
for (const node of document.querySelectorAll('[data-text]')) {
  node.textContent = text(node.dataset.text);
}

let state = null;
let closed = false;
let failures = 0;

/** Which button is the big one in each state. */
const MAIN_ACTION = {
  running: { label: 'action.open_game', send: 'open-game' },
  stopped: { label: 'action.start', send: 'start' },
  failed: { label: 'action.retry', send: 'start' },
};

function showError(key) {
  element('error').hidden = !key;
  element('error').textContent = key ? text(`error.${key}`) : '';
}

function showClosed() {
  closed = true;
  document.body.dataset.state = 'closed';
  element('state').textContent = text('state.closed');
  element('hint').textContent = text('hint.closed');
  for (const node of document.querySelectorAll('button, .card, .error, footer')) node.hidden = true;
}

function show(next) {
  state = next;
  const failed = state.state === 'failed';
  document.body.dataset.state = state.state;
  element('state').textContent = text(
    failed && state.reason === 'stopped_by_itself' ? 'state.stopped' : `state.${state.state}`,
  );
  element('hint').textContent = failed
    ? text(`reason.${state.reason}`, { port: state.port })
    : text(`hint.${state.state}`);

  const main = MAIN_ACTION[state.state];
  element('main-action').hidden = !main;
  if (main) element('main-action').textContent = text(main.label);
  element('stop').hidden = !['running', 'starting'].includes(state.state);

  element('music-dir').textContent = state.musicDir;
  element('rooms-row').hidden = state.state !== 'running';
  element('rooms').textContent = text(state.rooms ? 'rooms.on' : 'rooms.off');
  element('login').checked = state.startsAtLogin;
  if (document.activeElement !== element('port')) element('port').value = state.port;
  element('version').textContent = state.version;
}

async function send(action, body = {}) {
  showError('');
  try {
    const response = await fetch(`/api/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Nexumia-Host': '1' },
      body: JSON.stringify(body),
    });
    const answer = await response.json();
    if (response.ok) {
      show(answer);
      return '';
    }
    showError(answer.error);
    return answer.error;
  } catch {
    showError('other');
    return 'other';
  }
}

/** Runs one action at a time per button. */
function onPress(id, run) {
  element(id).addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await run();
    } finally {
      button.disabled = false;
    }
  });
}

function showFolderForm(open) {
  element('folder-form').hidden = !open;
  if (!open) return;
  element('folder-path').value = state.musicDir;
  element('folder-path').focus();
}

async function refreshLog() {
  const lines = await (await fetch('/api/log')).json();
  const log = element('log');
  const next = lines.join('\n') || text('label.log_empty');
  if (log.textContent === next) return;
  // Follow new lines only while the end is on screen.
  const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 24;
  log.textContent = next;
  if (atEnd) log.scrollTop = log.scrollHeight;
}

onPress('main-action', () => send(MAIN_ACTION[state.state]?.send ?? 'start'));
onPress('stop', () => send('stop'));
onPress('pick', async () => {
  const error = await send('pick-folder', { title: text('label.songs') });
  if (error === 'no_dialog') showFolderForm(true);
});
onPress('folder-cancel', () => {
  showError('');
  showFolderForm(false);
});
onPress('copy', async () => {
  await navigator.clipboard.writeText(element('log').textContent);
  const button = element('copy');
  button.textContent = text('notice.copied');
  setTimeout(() => (button.textContent = text('action.copy_log')), 2000);
});
onPress('quit', async () => {
  if (!(await send('quit'))) showClosed();
});
element('folder-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!(await send('folder', { path: element('folder-path').value.trim() }))) showFolderForm(false);
});
element('port-form').addEventListener('submit', (event) => {
  event.preventDefault();
  send('port', { port: Number(element('port').value) });
});
element('login').addEventListener('change', (event) =>
  send('login', { enabled: event.target.checked }),
);
element('log-card').addEventListener('toggle', () => {
  if (element('log-card').open) refreshLog();
});

async function poll() {
  if (closed) return;
  try {
    const response = await fetch('/api/state');
    if (!response.ok) throw new Error('not signed in');
    show(await response.json());
    if (element('log-card').open) await refreshLog();
    failures = 0;
  } catch {
    // The app has ended, or a new one took over with another address.
    failures += 1;
    if (failures >= 3) {
      showClosed();
      return;
    }
  }
  setTimeout(poll, document.hidden ? POLL_MS * 5 : POLL_MS);
}

poll();
