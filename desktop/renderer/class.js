import { answerFeedback, showFeedback } from './answer-feedback.mjs';
import { renderExpressReport } from './express-report.mjs';

const $ = id => document.getElementById(id);
const plot = $('wave');
let current;

function draw() {
  if (!current || !plot.clientWidth || !plot.clientHeight) return;
  const w = plot.width = Math.round(plot.clientWidth * devicePixelRatio);
  const h = plot.height = Math.round(plot.clientHeight * devicePixelRatio);
  const ctx = plot.getContext('2d');
  const { peaks, start, duration, wordMs } = current;
  const left = w * start / wordMs, right = w * (start + duration) / wordMs;
  ctx.fillStyle = '#e8eee2';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffd78b';
  ctx.fillRect(left, 0, right-left, h);
  ctx.fillStyle = '#849a8e';
  ctx.fillRect(0, h/2, w, devicePixelRatio);
  function trace(color) {
    ctx.fillStyle = color;
    for (let i = 0; i < peaks.length; i++) {
      const height = Math.max(devicePixelRatio, peaks[i] * h / 110);
      ctx.fillRect(i*w/peaks.length, (h-height)/2, Math.max(1,.8*w/peaks.length), height);
    }
  }
  trace('#286358');
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, 0, right-left, h);
  ctx.clip();
  trace('#794000');
  ctx.restore();
  ctx.fillStyle='#794000';
  for (const x of [left,right]) ctx.fillRect(x,0,Math.max(1,devicePixelRatio),h);
}

window.classDisplay.onReveal(card => {
  current = card;
  const { word, spelling, phoneme, exampleWord, position, kind, start, duration, wordMs, phase, ordinal } = card;
  $('stage').textContent = phase === 'practice' ? 'Practice ' + ordinal + ' of 2' : 'Test ' + ordinal + ' of ' + card.testTotal;
  const heading = $('word');
  heading.setAttribute('aria-label', word);
  if (spelling) {
    const mark = document.createElement('mark');
    mark.textContent = spelling[1];
    heading.replaceChildren(spelling[0], mark, spelling[2]);
  } else {
    heading.textContent = word;
  }
  const where = { init: 'first', mid: 'middle', fin: 'final' }[position];
  const example = exampleWord ? ' (as in “' + exampleWord + '”)' : '';
  const sound = 'The ' + where + ' /' + phoneme + '/ sound' + example;
  $('truth').textContent = sound + (kind === 'replaced'
    ? ' was cut out and replaced by static.'
    : ' was still there under the static.');
  $('heard').textContent = card.heard;
  $('placed').textContent = card.placed;
  const feedback = answerFeedback(card);
  showFeedback($('heard-feedback'), feedback.word);
  showFeedback($('placed-feedback'), feedback.location);
  const range = Math.round(start) + '–' + Math.round(start + duration) + ' ms';
  $('span').textContent = 'Static · ' + range;
  $('end').textContent = Math.round(wordMs) + ' ms';
  plot.setAttribute('aria-label', 'Amplitude of the recorded word ' + word + ' with static highlighted from ' + range + ' into the word.');
  $('waiting').hidden = true;
  $('card').hidden = false;
  draw();
});
new ResizeObserver(draw).observe(plot);

window.classDisplay.onResults(answers => {
  renderExpressReport($('class-report'), [{ answers }]);
  $('card').querySelector('.eyebrow').textContent = 'Final clip';
  $('recap').hidden = false;
  document.body.classList.add('showing-results');
});
