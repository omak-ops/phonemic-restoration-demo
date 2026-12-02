const $ = id => document.getElementById(id);
const api = window.desk;
const lists = Array.from({length:18}, (_, i) => i + 1);
for (const id of ['list','starting']) {
  for (const list of lists) $(id).add(new Option(list, list));
}
function show(name) {
  for (const screen of ['home','admin','express-results','finished']) $(screen).hidden = name !== screen;
  $('bar').hidden = name === 'finished';
  for (const view of ['home','admin','express-results']) $('nav-' + view).setAttribute('aria-current', view === name ? 'page' : 'false');
  $('message').textContent = '';
}
const autoIPad = 'auto-ipad';
let displayPreference = localStorage.getItem('class-display') || '';
const connectedIPad = 'connected-ipad';
let ipadDisplay;
function describeDisplay() {
  const value = $('class-display').value;
  let hint;
  if (!value) hint = ipadDisplay
    ? 'Your iPad is connected. Choose “Use connected iPad” to show the class screen.'
    : 'The class screen is off.';
  else if (value === autoIPad) hint = 'Each demo or session opens the class screen on the iPad. If needed, the app tries to reconnect it.';
  else if (value === connectedIPad && !ipadDisplay) hint = 'Waiting for an extended iPad. Connect it in macOS Displays before starting.';
  else hint = 'Express shows each reveal after both answers. A full session shows “Session in progress.”';
  $('display-help').textContent = hint;
}
let displayRequest = 0;
async function refreshDisplays() {
  const request = ++displayRequest;
  const displays = await api.displays();
  if (request !== displayRequest) return;
  const picker = $('class-display');
  ipadDisplay = displays.find(d => d.isIPad);
  const options = [new Option('Off · participant only', '')];
  if (api.supportsSidecar) {
    const ipad = new Option('Use connected iPad', connectedIPad);
    if (ipadDisplay) {
      ipad.dataset.displayId = ipadDisplay.id;
      if (displayPreference === ipadDisplay.id) {
        displayPreference = connectedIPad;
        localStorage.setItem('class-display', connectedIPad);
      }
    }
    options.push(ipad, new Option('On · automatically reconnect Oliver’s iPad', autoIPad));
  }
  for (const display of displays.filter(d => !d.isIPad)) options.push(new Option(display.label, display.id));
  picker.replaceChildren(...options);
  picker.value = options.some(o => o.value === displayPreference) ? displayPreference : '';
  describeDisplay();
}
$('class-display').addEventListener('change', () => {
  displayPreference = $('class-display').value;
  localStorage.setItem('class-display', displayPreference);
  describeDisplay();
});
api.onDisplaysChanged(() => refreshDisplays().catch(report));
async function refresh(screen) {
  const s = await api.summary();
  $('list').value = s.nextList;
  $('list-help').textContent = 'List ' + s.nextList + ' is next in rotation. You can choose another list.';
  $('starting').value = s.startingList;
  $('simulate').checked = s.simulateNext;
  $('simulation-warning').hidden = !s.simulateNext;
  $('balance-caption').textContent = s.resetAt ? 'Completed sessions since the last reset. Lifetime totals appear in parentheses.' : 'Completed sessions per list.';
  $('balance').replaceChildren(...lists.map(n => {
    const cell = document.createElement('div');
    cell.textContent = 'List ' + n;
    const count = document.createElement('b');
    count.textContent = s.counts[n-1] + (s.resetAt ? ' (' + s.lifetime[n-1] + ')' : '');
    cell.append(count);
    return cell;
  }));
  const tbody = $('sessions');
  tbody.replaceChildren();
  for (const row of s.sessions.slice().reverse()) {
    const seconds = Math.max(0, Math.round((Date.parse(row.end) - Date.parse(row.start)) / 1000));
    const duration = Math.floor(seconds / 60) + 'm ' + (seconds % 60) + 's';
    const tr = tbody.insertRow();
    for (const val of [row.id, row.list, new Date(row.start).toLocaleString(), duration,
      row.status + (row.simulated ? ' · simulated' : ''), row.mainTrials]) tr.insertCell().textContent = val;
  }
  if (!s.sessions.length) {
    const cell = tbody.insertRow().insertCell();
    cell.colSpan = 6;
    cell.textContent = 'No sessions recorded yet.';
  }
  if (screen === 'home') await refreshDisplays();
  show(screen);
}

function report(error) {
  $('message').textContent = error.message.replace(/^Error invoking remote method '[^']+': Error: /, '');
}
function on(id, event, action) {
  $(id).addEventListener(event, e => {
    e.preventDefault();
    Promise.resolve().then(() => action(e)).catch(report);
  });
}
let starting = false;
async function start(mode) {
  if (starting) return;
  starting = true;
  try {
    const input = mode === 'express' ? $('express-name') : $('code');
    if (mode === 'express' && !input.value.trim()) {
      input.focus();
      throw new Error('Enter an Express username.');
    }
    const checking = $('class-display').value === autoIPad && mode !== 'practice';
    if (checking) $('connection-status').textContent = 'Checking for Oliver’s iPad…';
    for (const control of document.querySelectorAll('#home button, #home select, #bar button')) control.disabled = true;
    await api.start({ participantCode: input.value, list: Number($('list').value), mode, classDisplay: $('class-display').value });
  }
  finally {
    starting = false;
    $('connection-status').textContent = '';
    for (const control of document.querySelectorAll('#home button, #home select, #bar button')) control.disabled = false;
  }
}
let expressHistory = [];
function selectedAttempts() {
  return expressHistory.filter(run => run.username === $('result-person').value);
}
async function drawReport() {
  const { renderExpressReport } = await import('./express-report.mjs');
  const key = $('result-attempt').value;
  renderExpressReport($('saved-report'), selectedAttempts().filter(run => !key || run.key === key));
}
function selectPerson() {
  const runs = selectedAttempts();
  $('result-attempt').replaceChildren(new Option('All attempts (' + runs.length + ')', ''),
    ...runs.map((run, i) => {
      const tests = run.answers.filter(a => a.phase === 'main').length;
      return new Option('Attempt ' + (runs.length - i) + ' · ' + new Date(run.start).toLocaleString() +
        ' · ' + tests + '/' + (run.testTotal ?? 4) + ' test clips', run.key);
    }));
  return drawReport();
}
on('nav-express-results', 'click', async () => {
  expressHistory = await api.expressHistory();
  const names = [...new Set(expressHistory.map(run => run.username))];
  const previous = $('result-person').value;
  $('result-person').replaceChildren(...names.map(name => new Option(name, name)));
  if (names.includes(previous)) $('result-person').value = previous;
  $('express-controls').hidden = !names.length;
  $('express-empty').hidden = Boolean(names.length);
  if (names.length) await selectPerson();
  show('express-results');
});
on('result-person','change', selectPerson);
on('result-attempt','change', drawReport);
on('setup','submit', () => start('study'));
on('practice','click', () => start('practice'));
on('express','click', () => start('express'));
on('nav-home','click', () => refresh('home'));
on('nav-admin','click', () => refresh('admin'));
on('return','click', () => api.home());
on('open','click', () => api.openData());
on('export','click', async () => {
  const name = await api.export();
  if (name) $('message').textContent = 'Exported ' + name;
});
on('starting','change', async () => { await api.setStartingList(Number($('starting').value)); await refresh('admin'); });
on('reset','click', async () => { await api.reset(); await refresh('admin'); });
on('simulate','change', async () => { await api.simulate($('simulate').checked); await refresh('admin'); });
if (location.hash === '#finished') show('finished');
else refresh('home').catch(report);
