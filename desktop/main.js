const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, screen, session, shell, systemPreferences } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { StudyStore, ExpressStore, validList } = require('./store');
const { reveal } = require('./class-display');

app.setName('Listening Study');
const root = app.commandLine.getSwitchValue('user-data-dir') ||
  path.join(app.getPath('appData'), 'PhonemicRestoration');
app.setPath('userData', root);
app.commandLine.appendSwitch('disable-background-networking');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: {
  standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true
} }]);

const Projector = require('./projector');
const { resolveDisplay, currentIPad } = require('./sidecar');
const desk = 'app://desk/index.html';
const study = 'app://study/index.html';
let win, store, expressStore, run, stopItem, projector;
let simulateNext = false;
let inPrompt = false;
let preparing = false;

function serveFiles() {
  const roots = {
    desk: path.join(__dirname, 'renderer'),
    class: path.join(__dirname, 'renderer'),
    study: app.isPackaged ? path.join(process.resourcesPath, 'experiment') : path.resolve(__dirname, '../experiment')
  };
  protocol.handle('app', async request => {
    const url = new URL(request.url);
    // The participant recap and the researcher's history use the same report.
    const sharedReport = url.host === 'study' && ['/express-report.mjs', '/express-report.css', '/answer-feedback.mjs', '/answer-feedback.css'].includes(url.pathname);
    const base = sharedReport ? roots.desk : Object.hasOwn(roots, url.host) && roots[url.host];
    if (!base || request.method !== 'GET') return new Response(null, { status: 404 });
    const file = path.resolve(base, '.' + decodeURIComponent(url.pathname));
    if (!file.startsWith(base + path.sep)) return new Response(null, { status: 403 });
    const response = await net.fetch(pathToFileURL(file).href, { headers: request.headers });
    const headers = new Headers(response.headers);
    if (file.endsWith('.mjs')) headers.set('Content-Type', 'text/javascript');
    headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; media-src 'self' blob:; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'");
    return new Response(response.body, { status: response.status, headers });
  });
  session.defaultSession.webRequest.onBeforeRequest({urls: ['http://*/*','https://*/*','ws://*/*','wss://*/*']},
    (_details, callback) => callback({ cancel: true }));
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
}

function home() {
  return win.loadURL(desk);
}

function setRun(next) {
  if (!next) projector?.close();
  run = next;
  stopItem.enabled = Boolean(run);
}

function stopAndReturn() {
  if (run && confirmStop()) return home();
}

function abortRun() {
  if (run?.mode === 'study') store.abort();
  setRun(null);
}

function confirmStop() {
  if (!run) return true;
  if (inPrompt) return false;
  inPrompt = true;
  try {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question', message: 'Stop this session?',
      detail: {study: 'Responses collected so far will be saved as an aborted session.',
        express: 'Answers for clips with both questions completed are already saved on this Mac.',
        practice: 'This session will end without saving answers.'}[run.mode],
      buttons: ['Continue session', 'Abort session'], defaultId: 0, cancelId: 0, noLink: true
    });
    if (choice !== 1) return false;
    abortRun();
    return true;
  } catch (error) {
    dialog.showErrorBox('Could not close the session', error.message);
    return false;
  } finally { inPrompt = false; }
}

function createWindow() {
  const laptop = screen.getAllDisplays().find(d => d.internal) || screen.getPrimaryDisplay();
  const area = laptop.workArea;
  const width = Math.min(1020, area.width), height = Math.min(760, area.height);
  win = new BrowserWindow({
    x: area.x + Math.floor((area.width - width) / 2), y: area.y + Math.floor((area.height - height) / 2),
    width, height, minWidth: 640, minHeight: 480, title: 'Listening Study',
    backgroundColor: '#f5f6f2',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true,
      nodeIntegration: false, sandbox: true, autoplayPolicy: 'no-user-gesture-required' }
  });
  projector = new Projector(win);
  function displaysChanged() {
    if (win.isDestroyed()) return;
    projector.check();
    if (!run && win.webContents.getURL() === desk) win.webContents.send('displays-changed');
  }
  for (const name of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(name, displaysChanged);
  win.on('move', displaysChanged);
  win.on('resize', displaysChanged);
  win.on('will-move', (_event, bounds) => projector.check(bounds));
  win.on('closed', () => {
    projector.close();
    for (const name of ['display-added', 'display-removed', 'display-metrics-changed']) screen.off(name, displaysChanged);
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.on('will-attach-webview', event => event.preventDefault());
  win.webContents.on('before-input-event', (event, input) => {
    if (!run || input.type !== 'keyDown') return;
    const key = input.key.toLowerCase();
    if ((input.control || input.meta) && input.shift && key === 'e') {
      event.preventDefault();
      if (!input.isAutoRepeat) stopAndReturn();
    } else if ((input.meta && ['q','w'].includes(key)) || (input.alt && key === 'f4')) {
      event.preventDefault();
      if (!input.isAutoRepeat && confirmStop()) app.quit();
    } else if (key === 'escape' && win.isFullScreen()) {
      event.preventDefault();
      win.setFullScreen(false);
    } else if (key === 'f5' || ((input.meta || input.control) && key === 'r')) {
      event.preventDefault();
    }
  });
  win.on('close', event => { if (!confirmStop()) event.preventDefault(); });
  win.webContents.on('render-process-gone', (_event, details) => {
    if (!run) return;
    abortRun();
    dialog.showErrorBox('Session interrupted', 'The study window stopped (' + details.reason + '). Return to Home to start a new session.');
    home();
  });
  return home();
}

function checkPage(event, expected) {
  const frame = event.senderFrame;
  if (!win || event.sender !== win.webContents || frame !== win.webContents.mainFrame ||
      frame.url.split(/[?#]/)[0] !== expected) throw new Error('This action is unavailable on this screen.');
}

function handle(channel, page, action) {
  ipcMain.handle(channel, (event, ...args) => {
    checkPage(event, page);
    if ((page === desk && run) || (page === study && !run)) throw new Error('The session has changed.');
    return action(...args);
  });
}

async function displayForStart(selection, mode) {
  let result;
  let openedDisplays = false;
  try {
    result = await resolveDisplay(selection, mode, {
      isMac: process.platform === 'darwin',
      displays: () => screen.getAllDisplays(),
      choices: () => projector.choices(),
      trusted: () => systemPreferences.isTrustedAccessibilityClient(false),
      connect: async () => {
        const helper = require(app.isPackaged ? path.join(process.resourcesPath, 'sidecar.node') :
          path.join(__dirname, 'build/generated/sidecar.node'));
        await shell.openExternal('x-apple.systempreferences:com.apple.Displays-Settings.extension');
        openedDisplays = true;
        return helper.connectIPad();
      }
    });
  } catch (error) {
    console.warn('iPad connection:', error.message);
    result = {status:'unavailable'};
  }
  if (win.isDestroyed()) return null;
  if (openedDisplays) { app.focus({steal:true}); win.focus(); }
  if (result.status === 'ready') return result.id;
  const permission = result.status === 'permission';
  const detail = permission
    ? 'To reconnect Oliver’s iPad automatically, allow Listening Study in Privacy & Security → Accessibility, then start again.'
    : result.status === 'arrangement'
      ? 'In Displays, choose Extended Display for the iPad and keep the participant window on the MacBook.'
      : 'macOS could not confirm Oliver’s iPad as an extended display. Check the iPad connection or continue this run on the MacBook.';
  const buttons = ['Continue on MacBook', 'Back to setup'];
  if (permission) buttons.push('Open Accessibility Settings');
  const {response} = await dialog.showMessageBox(win, {type:'info', message:'iPad display unavailable',
    detail, buttons, defaultId:1, cancelId:1, noLink:true});
  if (permission && response === 2) {
    systemPreferences.isTrustedAccessibilityClient(true);
    await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
  }
  return response === 0 ? '' : null;
}

function handlers() {
  handle('displays', desk, () => {
    const displays = projector.choices();
    const ipad = currentIPad(screen.getAllDisplays(), displays);
    return displays.map(d => ({...d, isIPad: process.platform === 'darwin' && d.id === ipad.id}));
  });
  handle('summary', desk, () => ({ ...store.summary(), simulateNext }));
  handle('express-history', desk, () => expressStore.history());
  handle('starting-list', desk, n => store.setStartingList(n));
  handle('reset-counter', desk, () => {
    if (dialog.showMessageBoxSync(win, { type: 'question', message: 'Reset the list counter?',
      detail: 'Future assignments will start a new rotation. All session records and CSV files are kept.',
      buttons: ['Cancel','Reset counter'], defaultId: 0, cancelId: 0 }) === 1) store.reset();
  });
  handle('simulate-next', desk, value => { simulateNext = value === true; });
  handle('open-data', desk, async () => {
    const error = await shell.openPath(store.data);
    if (error) throw new Error(error);
  });
  handle('export', desk, async () => {
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Export study data', defaultPath: 'Listening-Study-data.zip', filters: [{name: 'ZIP archive', extensions: ['zip']}]
    });
    if (!canceled) { store.exportTo(filePath); return path.basename(filePath); }
  });
  handle('home', desk, () => home());
  handle('start', desk, async ({participantCode, list, mode, classDisplay}) => {
    if (run || preparing) throw new Error('Another session is starting or in progress.');
    if (!['study', 'practice', 'express'].includes(mode)) throw new Error('Unknown session type.');
    const code = mode === 'express' ? participantCode : participantCode.trim().normalize('NFC');
    validList(list);
    if (code && mode === 'study') store.checkId(code);
    const start = new Date().toISOString();
    const attempt = mode === 'express' ? expressStore.start(code, list, start) : undefined;
    preparing = true;
    try {
      const display = await displayForStart(classDisplay || '', mode);
      if (display === null) return;
      if (mode !== 'practice' && display) await projector.open(display, mode);
      setRun({ participantCode: code, list, mode, attempt, simulated: mode !== 'express' && simulateNext,
        start, appVersion: app.getVersion() });
      if (mode !== 'express') simulateNext = false;
      await win.loadURL(study + '?list=' + list + (run.simulated ? '&simulate' : ''));
    } catch (error) {
      abortRun();
      if (!win.isDestroyed() && win.webContents.getURL().split(/[?#]/)[0] !== desk) await home();
      throw error;
    } finally { preparing = false; }
  });
  handle('begin', study, (randomId, testTotal) => {
    if (run.id) throw new Error('This session has already started.');
    const id = run.participantCode || randomId;
    if (run.mode === 'study') store.begin({ id, list: run.list, start: run.start, simulated: run.simulated });
    if (run.attempt) run.attempt.testTotal = testTotal;
    run.id = id;
    return { id, mode: run.mode, participantCode: run.participantCode, appVersion: run.appVersion,
      start: run.start, simulated: run.simulated, projecting: Boolean(projector.view) };
  });
  handle('express-recap', study, () => {
    if (!run.attempt) throw new Error('No Express session is active.');
    const { answers, testTotal } = run.attempt;
    if (testTotal > 0 && answers.filter(a => a.phase === 'main').length === testTotal) {
      projector.send('class-results', answers);
    }
    return run.attempt;
  });
  // jsPsych does not await on_data_update. A synchronous acknowledgement guarantees
  // that a following answer cannot be accepted before the previous one is durable.
  ipcMain.on('trial', (event, row) => {
    try {
      checkPage(event, study);
      if (!run?.id) throw new Error('No active session.');
      if (run.mode === 'study') store.append(row);
      if (run.mode === 'express' && row.task === 'location_q') {
        const card = reveal(row);
        expressStore.append(run.attempt, row, card);
        projector.onAnswer(card, run.attempt.testTotal);
      }
      event.returnValue = null;
    } catch (error) { event.returnValue = error.message; }
  });
  handle('finish', study, csv => {
    if (run.mode === 'study') store.finish(csv);
    const destination = run.mode === 'express' ? desk : desk + '#finished';
    setRun(null);
    return win.loadURL(destination);
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('before-quit', event => { if (!confirmStop()) event.preventDefault(); });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(async () => {
    store = new StudyStore(root);
    expressStore = new ExpressStore(root);
    serveFiles();
    handlers();
    const menu = Menu.buildFromTemplate([
      process.platform === 'darwin' ? { role: 'appMenu' } : { label: 'Listening Study', submenu: [{ role: 'quit' }] },
      { label: 'Session', submenu: [
        { id: 'stop-session', label: 'Stop Session…', accelerator: 'CmdOrCtrl+Shift+E', enabled: false, click: stopAndReturn },
        { type: 'separator' }, { role: 'close' }
      ] },
      { role: 'editMenu' },
      { label: 'View', submenu: [{ role: 'togglefullscreen' }] },
      { role: 'windowMenu' }
    ]);
    stopItem = menu.getMenuItemById('stop-session');
    Menu.setApplicationMenu(menu);
    await createWindow();
  }).catch(error => {
    dialog.showErrorBox('Listening Study could not open', error.message);
    app.quit();
  });
}
