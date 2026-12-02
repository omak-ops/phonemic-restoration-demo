const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { displayChoices, reveal } = require('../class-display');
const expressTiming = require('./express-timing');

const bounds = (x, y = 0) => ({ x, y, width: 1000, height: 700 });
const laptop = { id: 1, bounds: bounds(0) };
const ipad = { id: 2, bounds: bounds(-1000) };
const projector = { id: 3, bounds: bounds(0, -700) };

test('only separate extended displays qualify, including when the iPad holds the participant window', () => {
  assert.deepEqual(displayChoices([laptop, ipad, projector], laptop.bounds), [ipad, projector]);
  assert.deepEqual(displayChoices([laptop, ipad, projector], ipad.bounds), [laptop, projector]);
  assert.deepEqual(displayChoices([laptop], laptop.bounds), []);
  assert.deepEqual(displayChoices([laptop, { ...ipad, bounds: laptop.bounds }], laptop.bounds), []);
  assert.deepEqual(displayChoices([laptop, ipad], bounds(-10)), []);
});

test('waiting and first answers have no reveal, even with a valid clip and participant data', () => {
  for (const task of ['consent','soundcheck','instructions','complete_q','practice_feedback','demo_results']) {
    assert.equal(reveal({ task, phase: 'main', file: 'P1_rabbit_added_mid.wav', said_complete: true, loc_response: 'mid' }), null);
  }
  assert.equal(reveal({ task: 'location_q', phase: 'practice', file: 'P1_rabbit_added_mid.wav', said_complete: true }), null);
});

test('completed responses show the sound and word-relative interval across all 18 lists', () => {
  const js = fs.readFileSync(path.resolve(__dirname, '../../experiment/stimuli/manifest.js'), 'utf8');
  const m = JSON.parse(js.split('window.MANIFEST = ')[1].trim().replace(/;$/, ''));
  for (const row of [...m.lists.flat(), ...m.practice]) {
    const card = reveal({ ...row, phase: 'main', task: 'location_q', said_complete: false, loc_response: 'unsure', subject_id: 'private' });
    assert(card);
    assert.equal(card.spelling.join(''), card.word);
    const letters = card.spelling[1].toLowerCase();
    const spellings = { p:['p','pp'], b:['b','bb'], t:['t'], d:['d'], g:['g'], 'ɡ':['g'], k:['k','c','ck'] };
    assert(spellings[card.phoneme].includes(letters), row.file);
    assert(card.exampleWord, row.file);
    assert.deepEqual([card.word,card.position,card.kind,card.start,card.duration], [row.target,row.position,row.type,...expressTiming(row)]);
    assert(card.start >= 0 && card.duration > 0 && card.start + card.duration <= card.wordMs);
    assert.equal(card.peaks.length, 240);
    assert.equal(card.placed, "Couldn't tell");
    assert.equal(card.heard, 'A sound was replaced');
    assert(!Object.hasOwn(card, 'subject_id') && !Object.hasOwn(card, 'file'));
    if (row.phoneme) assert.equal(card.phoneme, row.phoneme);
  }
  for (const [file, sound] of [['P1_rabbit_added_mid.wav','b'], ['P2_magnet_replaced_fin.wav','t']]) {
    const card = reveal({ file, task:'location_q', phase:'practice', said_complete:true, loc_response:'fin' });
    assert.equal(card.phoneme, sound);
  }
});

test('the highlighted spelling follows the recorded sound even when a letter occurs twice', () => {
  for (const [file,spelling] of [
    ['03_target_sentence_mid_replaced.wav',['tar','g','et']],
    ['15_goblet_sentence_fin_added.wav',['goble','t','']],
    ['15_goblet_sentence_mid_replaced.wav',['go','b','let']],
    ['10_ticket_sentence_mid_replaced.wav',['ti','ck','et']],
    ['20_bathtub_sentence_mid_replaced.wav',['bath','t','ub']],
    ['P1_rabbit_added_mid.wav',['ra','bb','it']]
  ]) {
    const card = reveal({file, task:'location_q', phase:'main', said_complete:true, loc_response:'mid'});
    assert.deepEqual(card.spelling, spelling, file);
  }
});

test('each Express list has seven distinct targets and covers both recordings at all three locations', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../../experiment/stimuli/manifest.js'), 'utf8');
  const manifest = JSON.parse(source.split('window.MANIFEST = ')[1].trim().replace(/;$/, ''));
  for (const list of manifest.lists) {
    const clips = manifest.express_cells.map(([context, position, type]) =>
      list.find(t => t.context === context && t.position === position && t.type === type));
    assert.equal(clips.length, 7);
    assert.equal(new Set(clips.map(t => t.target)).size, 7);
    assert.equal(clips.filter(t => t.type === 'replaced').length, 4);
    assert.equal(new Set(clips.map(t => t.position + t.type)).size, 6);
  }
});
