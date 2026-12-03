const { BrowserWindow, screen } = require('electron');
const path = require('node:path');
const { displayChoices } = require('./class-display');

class Projector {
  constructor(participant) {
    this.participant = participant;
    this.view = null;
    this.targetId = null;
    this.counts = { practice: 0, main: 0 };
  }

  available(bounds = this.participant.getBounds()) {
    return displayChoices(screen.getAllDisplays(), bounds);
  }

  choices() {
    return this.available().map(d => ({
      id: String(d.id), label: d.label || (d.internal ? 'Built-in display' : 'Display ' + d.id)
    }));
  }

  close() {
    const view = this.view;
    this.view = null;
    this.targetId = null;
    if (view && !view.isDestroyed()) {
      view.hide();
      view.destroy();
    }
  }

  check(bounds) {
    const view = this.view;
    if (!view) return;
    const target = this.available(bounds).find(d => d.id === this.targetId);
    if (!target) return this.close();
    // The OS can move a window back to the laptop when a cable is unplugged.
    const actual = view.getBounds();
    const area = target.bounds;
    if (actual.x < area.x || actual.y < area.y || actual.x + actual.width > area.x + area.width ||
        actual.y + actual.height > area.y + area.height) this.close();
  }

  async open(id, mode) {
    this.close();
    const target = this.available().find(d => String(d.id) === id);
    if (!target) throw new Error('The class display is unavailable. Choose an extended display or select Off.');
    this.counts = { practice: 0, main: 0 };
    this.targetId = target.id;
    const view = new BrowserWindow({
      ...target.workArea, title: 'Listening Study · Class display', frame: false, show: false,
      focusable: false, movable: false, resizable: false, minimizable: false, maximizable: false,
      fullscreenable: false, skipTaskbar: true, backgroundColor: '#f7f8ee',
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true,
        nodeIntegration: false, sandbox: true }
    });
    this.view = view;
    view.setMenu(null);
    view.webContents.setAudioMuted(true);
    view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    view.webContents.on('will-navigate', event => event.preventDefault());
    view.webContents.on('render-process-gone', () => { if (this.view === view) this.close(); });
    view.on('move', () => { if (this.view === view) this.check(); });
    view.on('closed', () => { if (this.view === view) { this.view = null; this.targetId = null; } });
    try {
      await view.loadURL(mode === 'study' ? 'app://class/session.html' : 'app://class/class.html');
      this.check();
      if (this.view !== view) throw new Error('The class display moved. Check the display arrangement and try again.');
      view.showInactive();
      if (process.platform === 'darwin') view.moveTop();
    } catch (error) {
      if (this.view === view) this.close();
      throw error;
    }
  }

  send(channel, payload) {
    if (!this.view) return;
    try {
      this.check();
      this.view?.webContents.send(channel, payload);
    } catch (error) {
      console.warn('Class display disconnected:', error.message);
      this.close();
    }
  }

  onAnswer(card, testTotal) {
    this.send('class-reveal', { ...card, testTotal, ordinal: ++this.counts[card.phase] });
  }
}

module.exports = Projector;
