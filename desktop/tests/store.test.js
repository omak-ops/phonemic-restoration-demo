const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {StudyStore, ExpressStore} = require('../store');

test('Express keeps exact usernames, repeat attempts and interrupted pairs across restarts', t => {
  const {root, store} = fixture(t);
  const express = new ExpressStore(root);
  const card = {phase:'main', word:'target', phoneme:'g', kind:'replaced', heard:'Whole word was there',
    actualLocation:'Middle', placed:"Couldn't tell"};
  for (const name of ['', ' ', ' Robin', 'Robin ']) assert.throws(() => express.start(name,1,'now'));
  for (const name of ['Robin','robin','Robin','../Rōbin & <音>','__proto__']) {
    const attempt = express.start(name, 2, new Date().toISOString());
    const row = {subject_id:name,list:2,trial_index:9};
    express.append(attempt,row,card);
    express.append(attempt,row,card);
  }
  const restored = new ExpressStore(root).history();
  assert.equal(restored.length,5);
  assert.equal(restored.filter(r => r.username === 'Robin').length,2);
  assert.equal(restored.filter(r => r.username === 'robin').length,1);
  assert(restored.every(r => r.answers.length === 1 && r.answers[0].placed === "Couldn't tell"));
  assert.equal(store.summary().sessions.length,0);
});

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'listening-store-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  return {root, store:new StudyStore(root)};
}
function begin(store,id='P01') {
  store.begin({id, start:new Date().toISOString(), list:1, simulated:false});
}
function answer(store,id,i) {
  store.append({subject_id:id, list:1, trial_index:i, time_elapsed:i*1000,
    task:'location_q', phase:'main', response:{text:'He said "yes", twice.\nThen left.'}});
}

test('preserve free text, protect filenames and reject duplicate codes', t=>{
  const {store} = fixture(t);
  const id = '../P / Ω';
  begin(store,id);
  answer(store,id,0);
  store.abort();
  const p = store.paths(id);
  assert.equal(path.dirname(p.abortedCsv),store.aborted);
  assert.equal(JSON.parse(fs.readFileSync(p.abortedJournal)).subject_id,id);
  assert.throws(()=>store.checkId(id),/already been used/);
  begin(store,'Demo');store.abort();
  assert.throws(()=>store.checkId('demo'),/already been used/);
  assert.equal(store.summary().nextList,1);
});

test('retain a torn tail and recover exactly the durable rows', t=>{
  const {root,store} = fixture(t);
  begin(store); answer(store,'P01',0);
  fs.appendFileSync(store.paths('P01').journal,'{"trial_');
  const recovered = new StudyStore(root);
  assert.equal(recovered.state.sessions[0].mainTrials,1);
  assert.equal(recovered.state.sessions[0].status,'aborted');
  assert(fs.readFileSync(recovered.paths('P01').abortedJournal,'utf8').endsWith('{"trial_'));
  assert.equal(new StudyStore(root).state.sessions.length,1);
});

test('a crash between final CSV and ledger commits counts the completed session once', t=>{
  const {root,store} = fixture(t);
  begin(store);
  for (let i=0;i<36;i++) answer(store,'P01',i);
  store.settle = () => { throw new Error('Interrupted'); };
  assert.throws(()=>store.finish('subject_id\r\nP01\r\n'),/Interrupted/);
  for (let i=0;i<2;i++) {
    const recovered = new StudyStore(root);
    assert.equal(recovered.summary().counts[0],1);
    assert.equal(recovered.state.sessions[0].mainTrials,36);
    assert(!fs.existsSync(recovered.paths('P01').journal));
  }
});

test('unexpected rows and a premature finish cannot mark a session complete', t=>{
  const {store} = fixture(t);
  begin(store);
  assert.throws(()=>answer(store,'Other',0),/Unexpected/);
  assert.throws(()=>answer(store,'P01',1),/Unexpected/);
  answer(store,'P01',0);
  assert.throws(()=>answer(store,'P01',0),/Unexpected/);
  assert.throws(()=>store.finish('csv'),/main trials/);
  assert.equal(store.summary().counts[0],0);
  assert(!fs.existsSync(store.paths('P01').csv));
});
