const assert = require('node:assert/strict');
const { setTimeout: pause } = require('node:timers/promises');

const { arrangeScreens, checkReveal, checkUnplug } = require('./class-screens');

module.exports = async function checkExpress(page, app) {
  const displayId = await arrangeScreens(app, page);
  const middleKing = process.argv.includes('--king-middle');
  const paced = !middleKing && !process.argv.includes('--quick');
  const sounds = new Set();
  const track = request => {
    const file = new URL(request.url()).pathname.replace(/^\/stimuli\//, '');
    if (file.endsWith('.wav')) sounds.add(file);
  };
  const button = name => page.getByRole('button',{name,exact:true});
  async function answer(name, delay) {
    const choice = button(name);
    await choice.waitFor();
    await page.waitForFunction(text => [...document.querySelectorAll('button')]
      .some(b => b.textContent === text && !b.disabled), name);
    if (paced) await pause(delay);
    await choice.click();
  }

  // A queued full-session simulation must never skip a live demonstration.
  await page.click('#nav-admin');
  await page.click('summary');
  await page.check('#simulate');
  await page.click('#nav-home');
  await page.click('#express');
  await page.getByText('Enter an Express username.', {exact:true}).waitFor();
  await page.fill('#express-name','DemoCase');
  await page.selectOption('#list', middleKing ? '8' : '2');
  page.on('request',track);
  const start = Date.now();
  try {
    await page.click('#express');
    await page.waitForURL('app://study/**');
    const view = app.windows().find(w => w.url() === 'app://class/class.html');
    assert(view, 'Missing class window');
    if (process.env.STUDY_CLASS_DISPLAY) {
      const screens = await app.evaluate(({ BrowserWindow, screen }) => {
        const windows = BrowserWindow.getAllWindows();
        const onScreen = origin => screen.getDisplayMatching(windows.find(w =>
          w.webContents.getURL().startsWith(origin)).getBounds());
        return [onScreen('app://study/').id, onScreen('app://class/').id];
      });
      assert.equal(String(screens[1]), displayId);
      assert.notEqual(screens[0], screens[1]);
    }
    await view.locator('#waiting').waitFor();
    assert(await page.getByText(/the class display will show the word/i).isVisible());
    const focus = await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()
      .filter(w => w.webContents.getURL() === 'app://class/class.html').map(w => [w.isFocusable(), w.webContents.isAudioMuted()]));
    assert.deepEqual(focus, [[false, true]]);
    let previous = 'Express demo';
    await answer('I agree · my headphones are on',7000);
    const checkWord = await page.evaluate(()=>window.MANIFEST.soundcheck.answer);
    await answer(checkWord,2000);
    await answer('Continue',1000);
    const tutorial = page.locator('main[aria-labelledby="tutorial-title"]');
    await tutorial.getByText('You might recognize the word either way. Go by what you heard.').waitFor();
    assert.deepEqual(await tutorial.locator('.voice b:nth-child(2)').allTextContents(), ['k','cut out']);
    assert.deepEqual(await tutorial.locator('.options span').allTextContents(), [
      'Whole word was there', 'A sound was replaced', 'Beginning', 'Middle', 'End', "Couldn't tell"
    ]);
    await page.waitForFunction(() => [...document.querySelectorAll('.interval img')]
      .every(image => image.complete && image.naturalWidth > 0));
    assert.equal(await tutorial.getByRole('button').count(), 1);
    assert(await view.locator('#waiting').isVisible());
    assert(await tutorial.locator('footer').evaluate(footer => footer.getBoundingClientRect().bottom <= innerHeight &&
      document.documentElement.scrollWidth <= innerWidth));
    await answer('Start practice',7000);
    await tutorial.waitFor({state:'detached'});
    for (let i=0; i<2; i++) {
      await answer('Whole word was there',2000);
      assert.equal(await view.textContent('#stage'), previous);
      if (i === 0) assert(await view.isHidden('#card'));
      const location = i ? "Couldn't tell" : 'Beginning';
      await answer(location,2000);
      previous = 'Practice ' + (i+1) + ' of 2';
      await checkReveal(view,page,app,previous,'Whole word was there',location);
      await answer('Next',4000);
    }
    await answer('Begin',2000);
    const testOrder = [];
    for (let i=0; i<7; i++) {
      await answer(i===6 ? 'A sound was replaced' : 'Whole word was there',2000);
      assert.equal(await view.textContent('#stage'), previous);
      assert(await view.locator('#recap').isHidden());
      await answer('Middle',2000);
      previous = 'Test ' + (i+1) + ' of 7';
      testOrder.push(await checkReveal(view,page,app,previous,i===6 ? 'A sound was replaced' : 'Whole word was there','Middle'));
    }
    await page.getByRole('heading',{name:'Your demo results'}).waitFor();
    await page.waitForSelector('#current-report progress');
    const counts = await page.locator('#current-report .report-bar-row strong').allTextContents();
    const lastReplaced = testOrder.at(-1).endsWith('_replaced.wav');
    assert.deepEqual(counts, lastReplaced ? ['3 of 4','3 of 3'] : ['4 of 4','2 of 3']);
    assert.equal(await page.locator('#current-report tbody tr').count(),9);
    const answers = await page.locator('#current-report tbody tr').allTextContents();
    await view.getByRole('heading', {name:'Demo results', exact:true}).waitFor();
    assert.deepEqual(await view.locator('#class-report .report-bar-row strong').allTextContents(), counts);
    assert.deepEqual(await view.locator('#class-report tbody tr').allTextContents(), answers);
    assert.equal(await view.textContent('#card .eyebrow'), 'Final clip');
    assert(await view.locator('#wave').isVisible());
    assert(await view.evaluate(() => {
      const table = document.querySelector('#class-report table');
      return document.documentElement.scrollWidth <= innerWidth &&
        (innerWidth < 1000 || innerHeight < 680 || table.getBoundingClientRect().bottom <= innerHeight);
    }), 'The projected recap is clipped.');
    const rendered = await page.locator('#current-report tbody tr').evaluateAll(rows => rows.map(row => {
      const cells = row.cells;
      return {condition:cells[2].textContent, heard:cells[3].firstChild.textContent,
        actual:cells[4].textContent, placed:cells[5].firstChild.textContent,
        labels:[3,5].map(i => {
          const badge = cells[i].querySelector('.answer-feedback');
          return [badge.textContent, getComputedStyle(badge).backgroundColor];
        })};
    }));
    for (const row of rendered) {
      const same = (row.condition === 'Static over intact sound') === (row.heard === 'Whole word was there');
      assert.deepEqual(row.labels[0], same ? ['Matches recording', 'rgb(217, 239, 223)'] :
        ['Differs from recording', 'rgb(249, 222, 216)']);
      const where = row.placed === "Couldn't tell" ? ['Unsure', 'rgb(229, 232, 234)'] :
        row.placed === row.actual ? ['Correct location', 'rgb(217, 239, 223)'] : ['Incorrect location', 'rgb(249, 222, 216)'];
      assert.deepEqual(row.labels[1], where);
    }
    assert(answers[1].includes("Couldn't tell"));
    assert(answers.at(-1).includes('A sound was replaced'));
    assert(!(await view.locator('body').innerText()).includes('DemoCase'));
    const clips = await page.evaluate(()=>window.playedClips);
    assert.equal(clips.length,10);
    assert(clips.every(c=>c.running && c.blockedAtStart && !c.earlyResponse && c.ended && c.peak>0));
    const expected = await page.evaluate(()=>{
      const m = window.MANIFEST;
      const list = m.lists[Number(new URLSearchParams(location.search).get('list'))-1];
      const demoCells = [['sentence','mid','replaced'],['category','init','added'],
        ['unrelated','fin','replaced'],['sentence','fin','added'],['category','init','replaced'],
        ['unrelated','mid','added'],['category','mid','replaced']];
      return [m.soundcheck, ...['added','replaced'].map(type=>m.practice.find(t=>t.type===type)),
        ...demoCells.map(([context,position,type])=>list.find(t=>t.context===context && t.position===position && t.type===type))]
        .map(t=>m.express_audio[t.file] ?? t.file);
    });
    assert.deepEqual([...sounds].sort(),expected.sort());
    if (!middleKing) assert(sounds.has('express/03_target_sentence_mid_replaced.wav'));
    assert(sounds.has(middleKing ? 'express/15_goblet_sentence_mid_replaced.wav' : 'express/15_goblet_sentence_fin_added.wav'));
    // Both king variants have the same duration. Compare actual playback samples to each trial's file.
    const matches = await page.evaluate(async files => {
      const context = new OfflineAudioContext(1, 1, window.playedBuffers[3].sampleRate);
      return Promise.all(files.map(async (file, index) => {
        const audio = window.MANIFEST.express_audio[file] ?? file;
        const response = await fetch('stimuli/' + audio);
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        const played = window.playedBuffers[3 + index].getChannelData(0);
        const expected = buffer.getChannelData(0);
        return played.length === expected.length && expected.every((sample, i) => sample === played[i]);
      }));
    }, testOrder);
    matches.forEach((match, i) => assert(match, 'Playback samples differ for ' + testOrder[i]));
    const closed = view.waitForEvent('close');
    await answer('Back to setup',6000);
    await page.waitForSelector('#express');
    const seconds = (Date.now()-start)/1000;
    assert(seconds<180,'The paced demonstration exceeded three minutes.');
    assert.equal(await page.inputValue('#list'),'1');
    assert(await page.isVisible('#simulation-warning'));
    await closed;
    await page.click('#nav-express-results');
    await page.waitForSelector('#saved-report progress');
    assert.equal(await page.inputValue('#result-person'), 'DemoCase');
    assert.deepEqual(await page.locator('#saved-report tbody tr').allTextContents(), answers);
    await page.click('#nav-home');
    if (!process.env.STUDY_CLASS_DISPLAY) await checkUnplug(app,page);
    console.log('Express demo list', middleKing ? 8 : 2, 'completed in',seconds.toFixed(1),'seconds.');
    return counts;
  } finally {
    page.off('request',track);
  }
};
