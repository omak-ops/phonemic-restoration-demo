const artwork = require('./class-waveforms.json');

function overlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width &&
    a.y < b.y + b.height && b.y < a.y + a.height;
}

function displayChoices(displays, participant) {
  return displays.filter(d => d.id !== -1 && d.id !== -10 && !overlaps(d.bounds, participant) &&
    !displays.some(other => other !== d && overlaps(other.bounds, d.bounds)));
}

const locations = { init: 'Beginning', mid: 'Middle', fin: 'End', unsure: "Couldn't tell" };
const examples = { b: 'ball', d: 'dog', g: 'go', 'ɡ': 'go', k: 'key', p: 'pen', t: 'top' };

// The marked spellings correspond to the recorded beginning, middle and end sounds.
// Practice words have one recorded condition, so only its spelling is marked.
const spellings = new Map([
  '(t)rum(p)e(t)', '(b)ag(p)i(p)e', '(t)ar(g)e(t)', '(d)art(b)oar(d)',
  '(d)u(g)ou(t)', '(b)ack(b)oar(d)', '(k)icks(t)an(d)', '(t)ug(b)oa(t)',
  '(c)ock(p)i(t)', '(t)i(ck)e(t)', '(t)ea(p)o(t)', '(t)ea(c)u(p)',
  '(c)up(b)oar(d)', '(c)ook(b)oo(k)', '(g)o(b)le(t)', '(b)as(k)e(t)',
  '(b)u(ck)e(t)', '(c)ar(p)e(t)', '(d)ead(b)ol(t)', '(b)ath(t)u(b)',
  '(t)ooth(p)as(t)e', '(p)o(ck)e(t)', '(p)u(pp)e(t)', '(p)ea(c)o(ck)',
  '(c)ri(ck)e(t)', '(b)ed(b)u(g)', '(b)is(c)ui(t)', '(p)ick(p)ocke(t)',
  '(c)o(p)yca(t)', '(c)a(d)e(t)', '(C)u(p)i(d)', '(c)o(c)onu(t)',
  '(c)up(c)a(k)e', '(b)ack(p)a(ck)', '(k)ey(b)oar(d)', '(d)esk(t)o(p)',
  'ra(bb)it', 'magne(t)', 'nap(k)in', 'helme(t)', '(g)arden', '(d)inosaur'
].map(pattern => {
  const parts = pattern.split(/[()]/);
  return [parts.join(''), parts];
}));

function reveal(row) {
  if (row.task !== 'location_q' || !['main', 'practice'].includes(row.phase) ||
      typeof row.said_complete !== 'boolean' || !Object.hasOwn(locations, row.loc_response) ||
      !Object.hasOwn(artwork, row.file)) return null;
  const clip = artwork[row.file];
  const parts = spellings.get(clip.word);
  const index = parts?.length === 3 ? 1 : { init: 1, mid: 3, fin: 5 }[clip.position];
  const spelling = parts && [parts.slice(0, index).join(''), parts[index], parts.slice(index + 1).join('')];
  return { ...clip, spelling, exampleWord: examples[clip.phoneme], phase: row.phase, actualLocation: locations[clip.position],
    heard: row.said_complete ? 'Whole word was there' : 'A sound was replaced',
    placed: locations[row.loc_response] };
}

module.exports = { displayChoices, reveal };
