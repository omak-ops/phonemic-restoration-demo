const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { zipSync } = require('fflate');

function syncDirectory(dir) {
  if (process.platform === 'win32') return;
  const fd = fs.openSync(dir, 'r');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

function atomicWrite(file, contents) {
  const dir = path.dirname(file);
  const temp = path.join(dir, '.' + randomUUID() + '.tmp');
  const fd = fs.openSync(temp, 'wx', 0o600);
  try {
    try {
      fs.writeFileSync(fd, contents);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    fs.renameSync(temp, file);
    syncDirectory(dir);
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}

// Keep ordinary codes readable and encode other free text reversibly for the filesystem.
function filename(id) {
  if (typeof id !== 'string' || !id.trim() || Buffer.byteLength(id) > 96) {
    throw new Error('Enter a shorter participant code (up to 96 UTF-8 bytes).');
  }
  if (/^[a-z0-9_-]+$/i.test(id) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(id)) return id;
  return '~' + Buffer.from(id).toString('hex');
}

function readRows(file) {
  if (!fs.existsSync(file)) return [];
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const rows = [];
  for (const [index, line] of lines.entries()) {
    if (!line) continue;
    try { rows.push(JSON.parse(line)); }
    catch (error) {
      // A power loss may tear the last append. Preserve the original journal for inspection.
      if (index !== lines.length - 1) throw error;
    }
  }
  return rows;
}

function rowsToCsv(rows) {
  const columns = [...new Set(rows.flatMap(Object.keys))];
  function field(value) {
    const text = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');
    return '"' + text.replaceAll('"', '""') + '"';
  }
  if (!rows.length) return 'subject_id,list,trial_index,task\r\n';
  return [columns, ...rows.map(row => columns.map(key => row[key]))]
    .map(row => row.map(field).join(',')).join('\r\n') + '\r\n';
}

function validList(list) {
  if (!Number.isInteger(list) || list < 1 || list > 18) throw new Error('Choose a list from 1 to 18.');
  return list;
}

class StudyStore {
  constructor(root) {
    this.data = path.join(root, 'data');
    this.aborted = path.join(this.data, 'aborted');
    fs.mkdirSync(this.aborted, { recursive: true, mode: 0o700 });
    this.ledger = path.join(root, 'state.json');
    this.state = fs.existsSync(this.ledger) ? JSON.parse(fs.readFileSync(this.ledger, 'utf8')) :
      { sessions: [], startingList: 1, resetAt: 0 };
    this.active = null;
    this.recover();
  }

  save(state) {
    atomicWrite(this.ledger, JSON.stringify(state, null, 2));
    this.state = state;
  }

  summary() {
    const counts = Array(18).fill(0);
    const lifetime = Array(18).fill(0);
    this.state.sessions.forEach((s, i) => {
      if (s.status !== 'complete') return;
      lifetime[s.list - 1]++;
      if (i >= this.state.resetAt) counts[s.list - 1]++;
    });
    const order = Array.from({length: 18}, (_, i) => (this.state.startingList - 1 + i) % 18);
    const nextList = order.find(i => counts[i] === Math.min(...counts)) + 1;
    return { ...this.state, counts, lifetime, nextList };
  }

  setStartingList(list) { this.save({ ...this.state, startingList: validList(list) }); }
  reset() { this.save({ ...this.state, resetAt: this.state.sessions.length }); }

  paths(id) {
    const stem = filename(id);
    return {
      csv: path.join(this.data, stem + '.csv'),
      journal: path.join(this.data, stem + '.partial.jsonl'),
      abortedCsv: path.join(this.aborted, stem + '.ABORTED.csv'),
      abortedJournal: path.join(this.aborted, stem + '.partial.jsonl')
    };
  }

  checkId(id) {
    const key = filename(id).toLowerCase();
    if (this.state.sessions.some(s => filename(s.id).toLowerCase() === key) ||
        Object.values(this.paths(id)).some(file => fs.existsSync(file))) {
      throw new Error('This participant code has already been used. Choose another code.');
    }
  }

  begin(info) {
    if (this.active) throw new Error('Another session is in progress.');
    this.checkId(info.id);
    validList(info.list);
    const record = { ...info, status: 'in progress', mainTrials: 0, end: null };
    this.save({ ...this.state, sessions: [...this.state.sessions, record] });
    this.active = { record, nextIndex: 0, mainTrials: 0 };
    atomicWrite(this.paths(info.id).journal, '');
  }

  append(row) {
    const a = this.active;
    if (!a || row.subject_id !== a.record.id || row.list !== a.record.list ||
        row.trial_index !== a.nextIndex) throw new Error('Unexpected trial or session.');
    const file = this.paths(a.record.id).journal;
    const fd = fs.openSync(file, 'a');
    const offset = fs.fstatSync(fd).size;
    try {
      fs.writeFileSync(fd, JSON.stringify(row) + '\n');
      fs.fsyncSync(fd);
    } catch (error) {
      fs.ftruncateSync(fd, offset);
      fs.fsyncSync(fd);
      throw error;
    } finally { fs.closeSync(fd); }
    a.nextIndex++;
    if (row.task === 'location_q' && row.phase === 'main') a.mainTrials++;
  }

  settle(record, status, end, mainTrials) {
    this.save({ ...this.state, sessions: this.state.sessions.map(s =>
      s.id === record.id ? { ...s, status, end, mainTrials } : s) });
  }

  finish(csv) {
    const a = this.active;
    if (!a || a.mainTrials !== 36 || typeof csv !== 'string' || !csv.length) {
      throw new Error('The complete set of main trials has not been saved.');
    }
    const p = this.paths(a.record.id);
    atomicWrite(p.csv, csv);
    this.settle(a.record, 'complete', new Date().toISOString(), a.mainTrials);
    fs.rmSync(p.journal, {force: true});
    this.active = null;
  }

  reconcile(record, stoppedAt) {
    const p = this.paths(record.id);
    const completed = fs.existsSync(p.csv);
    let journal = p.journal;
    if (!completed) {
      if (fs.existsSync(journal)) {
        fs.renameSync(journal, p.abortedJournal);
        syncDirectory(this.aborted);
        syncDirectory(this.data);
      }
      journal = p.abortedJournal;
    }
    const rows = readRows(journal);
    const end = stoppedAt || (completed ? fs.statSync(p.csv).mtime.toISOString() :
      new Date(Date.parse(record.start) + (rows.at(-1)?.time_elapsed || 0)).toISOString());
    if (!completed) atomicWrite(p.abortedCsv, rowsToCsv(rows));
    this.settle(record, completed ? 'complete' : 'aborted', end,
      rows.filter(r => r.task === 'location_q' && r.phase === 'main').length);
    if (completed) fs.rmSync(journal, { force: true });
  }

  abort() {
    if (!this.active) return;
    this.reconcile(this.active.record, new Date().toISOString());
    this.active = null;
  }

  recover() {
    for (const record of this.state.sessions) {
      if (record.status === 'in progress') this.reconcile(record);
      if (record.status === 'complete') fs.rmSync(this.paths(record.id).journal, { force: true });
    }
  }

  exportTo(file) {
    const entries = Object.create(null);
    for (const s of this.state.sessions) {
      const p = this.paths(s.id);
      const source = s.status === 'complete' ? p.csv : p.abortedCsv;
      const name = (s.status === 'complete' ? '' : 'aborted/') + path.basename(source);
      entries[name] = fs.readFileSync(source);
    }
    atomicWrite(file, zipSync(entries));
  }
}

class ExpressStore {
  constructor(root) {
    this.directory = path.join(root, 'express-results');
  }

  start(username, list, start) {
    if (typeof username !== 'string' || !username.trim()) throw new Error('Enter an Express username.');
    if (username !== username.trim() || /[\x00-\x1f\x7f]/u.test(username) || username.length > 96) {
      throw new Error('Use up to 96 characters, with no spaces at the start or end or control characters.');
    }
    return { key: randomUUID(), username, list: validList(list), start, answers: [] };
  }

  append(attempt, row, card) {
    if (!card || row.subject_id !== attempt.username || row.list !== attempt.list ||
        !Number.isInteger(row.trial_index)) throw new Error('Unexpected Express answer.');
    if (attempt.answers.some(a => a.index === row.trial_index)) return;
    const answer = { index: row.trial_index, phase: card.phase, word: card.word, phoneme: card.phoneme,
      kind: card.kind, heard: card.heard, placed: card.placed, actualLocation: card.actualLocation };
    const answers = [...attempt.answers, answer];
    fs.mkdirSync(this.directory, { recursive: true, mode: 0o700 });
    atomicWrite(path.join(this.directory, attempt.key + '.json'), JSON.stringify({ ...attempt, answers }));
    attempt.answers = answers;
  }

  history() {
    if (!fs.existsSync(this.directory)) return [];
    return fs.readdirSync(this.directory).filter(file => file.endsWith('.json'))
      .map(file => JSON.parse(fs.readFileSync(path.join(this.directory, file), 'utf8')))
      .sort((a, b) => b.start.localeCompare(a.start) || b.key.localeCompare(a.key));
  }
}

module.exports = { StudyStore, ExpressStore, validList };
