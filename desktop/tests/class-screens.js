const assert = require('node:assert/strict');
const expressTiming = require('./express-timing');

// Two nonoverlapping test displays within the real desktop. The packaged app runs
// its normal picker, placement and IPC. Only Electron's display enumeration is replaced.
async function arrangeScreens(app, page) {
  const physical = process.env.STUDY_CLASS_DISPLAY;
  const names = await app.evaluate(({ screen, BrowserWindow, ipcMain }, physical) => {
    ipcMain.on('trial', (_event, row) => {
      if (row.task === 'location_q') globalThis.lastDemoAnswer = row;
    });
    const devices = screen.getAllDisplays();
    if (physical) return devices.map(d => d.label);
    const area = screen.getPrimaryDisplay().workArea;
    if (area.width < 1040) throw new Error('This display test needs a desktop at least 1040 points wide.');
    const half = Math.max(640, Math.floor(area.width / 2));
    const left = { ...area, width: half };
    const right = { ...area, x: area.x + half, width: area.width - half };
    const participant = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().startsWith('app://desk/'));
    participant.setBounds(left);
    const desk = { id: 101, internal: true, bounds: left, workArea: left, label: 'Participant display' };
    const projector = { id: 102, internal: false, bounds: right, workArea: right, label: 'Rehearsal projector' };
    screen.getAllDisplays = () => [desk, projector];
    screen.emit('display-added', {}, projector);
    return devices.map(d => d.label);
  }, physical);
  console.log('Physical display enumeration:', names);
  if (physical) {
    const displays = await page.evaluate(() => window.desk.displays());
    const target = displays.find(d => d.label.includes(physical));
    assert(target, 'Requested class display must be connected as an extended display');
    const selection = target.isIPad ? 'connected-ipad' : target.id;
    await page.selectOption('#class-display', process.argv.includes('--auto-ipad') ? 'auto-ipad' : selection);
    return target.id;
  } else {
    await page.locator('#class-display option[value="102"]').waitFor({state:'attached'});
    assert.equal(await page.inputValue('#class-display'), '');
    await page.selectOption('#class-display', '102');
    return '102';
  }
}

async function checkReveal(view, participant, app, count, heard, placed) {
  const row = await app.evaluate(() => globalThis.lastDemoAnswer);
  const clip = await participant.evaluate(file => {
    const m = window.MANIFEST;
    return [...m.lists.flat(), ...m.practice].find(c => c.file === file);
  }, row.file);
  await view.waitForFunction(n => document.getElementById('stage').textContent === n, count);
  assert.equal(await view.textContent('#heard'), heard);
  assert.equal(await view.textContent('#placed'), placed);
  const correctWord = (clip.type === 'added') === (heard === 'Whole word was there');
  const actualLocation = {init:'Beginning', mid:'Middle', fin:'End'}[clip.position];
  const checks = [
    ['#heard-feedback', correctWord ? 'Matches recording' : 'Differs from recording', correctWord ? 'match' : 'different'],
    ['#placed-feedback', placed === "Couldn't tell" ? 'Unsure' : placed === actualLocation ? 'Correct location' : 'Incorrect location',
      placed === "Couldn't tell" ? 'unsure' : placed === actualLocation ? 'match' : 'different']
  ];
  for (const [id, label, state] of checks) {
    const badge = view.locator(id);
    assert.equal(await badge.textContent(), label);
    assert.equal(await badge.evaluate(b => getComputedStyle(b).backgroundColor),
      {match:'rgb(217, 239, 223)', different:'rgb(249, 222, 216)', unsure:'rgb(229, 232, 234)'}[state]);
  }
  assert(await view.locator('#wave').isVisible());
  assert.equal(await view.textContent('#word'), clip.target);
  assert.equal(await view.getAttribute('#word','aria-label'), clip.target);
  const sound = clip.phoneme || ({rabbit:'b',magnet:'t'})[clip.target];
  const location = { init:'first', mid:'middle', fin:'final' }[clip.position];
  const example = { p:'pen', b:'ball', t:'top', d:'dog', k:'key', g:'go' }[sound];
  const description = 'The ' + location + ' /' + sound + '/ sound (as in “' + example + '”)';
  assert.equal(await view.textContent('#truth'), description + (clip.type === 'replaced'
    ? ' was cut out and replaced by static.' : ' was still there under the static.'));
  const marked = view.locator('#word mark');
  assert(await marked.isVisible() && (await marked.textContent()).length > 0);
  const [start, duration] = expressTiming(clip);
  assert.equal(await view.textContent('#span'), 'Static · ' + Math.round(start) + '–' +
    Math.round(start + duration) + ' ms');
  if (clip.target === 'goblet' && clip.context === 'sentence') {
    assert.equal(await view.textContent('#end'), '560 ms');
    // Check the visible amber band on the actual canvas, including display scaling.
    const band = await view.locator('#wave').evaluate(canvas => {
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, 1).data;
      const amber = [];
      for (let x = 0; x < canvas.width; x++) {
        if (pixels[x*4] === 255 && pixels[x*4+1] === 215 && pixels[x*4+2] === 139) amber.push(x);
      }
      return { first: amber[0], last: amber.at(-1), width: canvas.width, scale: devicePixelRatio };
    });
    const tolerance = 2 + band.scale;
    assert(Math.abs(band.first - band.width * start / 560) <= tolerance);
    assert(Math.abs(band.last - band.width * (start + duration) / 560) <= tolerance);
    console.log('King reveal:', await view.textContent('#truth'), await view.textContent('#span'));
  }
  const layout = await view.evaluate(() => ({
    fits: document.querySelector('.choices').getBoundingClientRect().bottom <= innerHeight,
    scroll: document.documentElement.scrollWidth <= innerWidth,
    privateBridge: Boolean(window.labBridge || window.desk),
    audio: document.querySelectorAll('audio,video').length
  }));
  assert.deepEqual(layout, { fits: true, scroll: true, privateBridge: false, audio: 0 });
  return row.file;
}

async function checkUnplug(app, page) {
  await page.fill('#express-name','democase');
  await page.click('#express');
  await page.waitForURL('app://study/**');
  const button = name => page.getByRole('button', { name, exact:true });
  await button('I agree · my headphones are on').click();
  await button(await page.evaluate(() => window.MANIFEST.soundcheck.answer)).click();
  await button('Continue').click();
  await button('Start practice').click();
  await button('Whole word was there').click();
  await button('Beginning').click();
  const view = app.windows().find(w => w.url() === 'app://class/class.html');
  await view.waitForSelector('#card:visible');
  const closed = view.waitForEvent('close');
  await app.evaluate(({ screen }) => {
    const [laptop, projector] = screen.getAllDisplays();
    screen.getAllDisplays = () => [laptop];
    screen.emit('display-removed', {}, projector);
  });
  assert.equal(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().length), 1);
  await closed;
  await button('Next').click();
  await page.waitForSelector('#jspsych-audio-button-response-btngroup');
  await app.evaluate(({Menu, dialog}) => {
    const original = dialog.showMessageBoxSync;
    dialog.showMessageBoxSync = () => 1;
    try { Menu.getApplicationMenu().getMenuItemById('stop-session').click(); }
    finally { dialog.showMessageBoxSync = original; }
  });
  await page.waitForSelector('#express');
  assert.equal(await page.inputValue('#class-display'), '');
}
module.exports = { arrangeScreens, checkReveal, checkUnplug };
