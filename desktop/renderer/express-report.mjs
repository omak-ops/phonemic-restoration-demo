import { answerFeedback, showFeedback } from './answer-feedback.mjs';

// Shared by the participant's recap and the local results browser.
function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

const conditions = { replaced: 'Sound replaced by static', added: 'Static over intact sound' };

export function renderExpressReport(container, attempts) {
  if (!document.querySelector('link[data-express-report]')) {
    const style = element('link');
    style.rel = 'stylesheet';
    style.href = new URL('express-report.css', import.meta.url).href;
    style.dataset.expressReport = '';
    document.head.append(style);
  }
  container.classList.add('express-report');
  const figure = element('figure');
  figure.append(element('figcaption', 'How often the word sounded complete'));
  const tests = attempts.flatMap(run => run.answers.filter(a => a.phase === 'main'));
  for (const [kind, label] of Object.entries(conditions)) {
    const trials = tests.filter(a => a.kind === kind);
    const whole = trials.filter(a => a.heard === 'Whole word was there').length;
    const row = element('div');
    row.className = 'report-bar-row';
    const bar = element('progress');
    bar.setAttribute('aria-label', label);
    bar.max = trials.length || 1;
    bar.value = whole;
    const count = trials.length ? whole + ' of ' + trials.length : 'No test answers';
    bar.setAttribute('aria-valuetext', count);
    row.append(element('span', label), bar, element('strong', count));
    figure.append(row);
  }
  figure.append(element('small', 'Test clips only. Each bar shows the share answered “Whole word was there.”'));
  const wrap = element('div');
  wrap.className = 'report-table-scroll';
  const table = element('table');
  table.createCaption().textContent = 'Answers in playback order';
  const head = table.createTHead().insertRow();
  for (const title of ['Clip', 'Word / sound', 'Recording', 'Word judgment', 'Actual location', 'Location chosen']) {
    const th = element('th', title);
    th.scope = 'col';
    head.append(th);
  }
  for (const run of attempts) {
    const body = table.createTBody();
    if (attempts.length > 1) {
      const header = element('th', new Date(run.start).toLocaleString() + ' · List ' + run.list);
      header.colSpan = head.cells.length;
      header.scope = 'rowgroup';
      body.insertRow().append(header);
    }
    let practice = 0, test = 0;
    for (const a of run.answers) {
      const tr = body.insertRow();
      const clip = a.phase === 'main' ? 'Test ' + (++test) : 'Practice ' + (++practice);
      for (const value of [clip, a.word + ' /' + a.phoneme + '/', conditions[a.kind], a.heard, a.actualLocation, a.placed]) {
        tr.insertCell().textContent = value;
      }
      const feedback = answerFeedback(a);
      for (const [cell, status] of [[tr.cells[3], feedback.word], [tr.cells[5], feedback.location]]) {
        const badge = element('span');
        showFeedback(badge, status);
        cell.append(badge);
      }
    }
  }
  wrap.append(table);
  container.replaceChildren(figure, wrap);
}
