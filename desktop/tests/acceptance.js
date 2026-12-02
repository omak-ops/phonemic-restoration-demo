const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { _electron } = require('playwright-core');
const { execFileSync } = require('node:child_process');
const { unzipSync } = require('fflate');
const checkExpress = require('./express');
const { measureAudio, throughPractice, mainAnswers } = require('./audio');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'listening-acceptance-'));
const data = path.join(profile, 'data');
const binary = process.env.STUDY_EXECUTABLE;
let app, page;
const failures = [], external = [];
const ledger = () => JSON.parse(fs.readFileSync(path.join(profile, 'state.json')));
async function open() {
  app = await _electron.launch({executablePath:binary || require('electron'),
    args:[...(binary ? [] : [path.resolve(__dirname,'..')]), '--user-data-dir=' + profile], timeout:30000});
  page = await app.firstWindow();
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => console.error('Page error:', error.message));
  page.on('requestfailed', req => failures.push([req.url(), req.failure()]));
  page.on('request', req => { if (/^https?:/i.test(req.url())) external.push(req.url()); });
  await page.context().setOffline(true);
  await measureAudio(page);
  await page.waitForSelector('#code');
}
async function simulate(code, practice = false) {
  await page.click('#nav-admin');
  await page.locator('summary').click();
  await page.check('#simulate');
  await page.click('#nav-home');
  await page.fill('#code',code);
  await page.click(practice ? '#practice' : '[type=submit]');
  await page.waitForSelector('#finished:visible');
  await page.click('#return');
  await page.waitForSelector('#code');
}
async function nativeKey(keyCode, modifiers) {
  await app.evaluate(({BrowserWindow,app}, input)=>{
    const win = BrowserWindow.getAllWindows()[0];
    app.focus({steal:true});
    win.focus();
    for (const type of ['keyDown','keyUp']) win.webContents.sendInputEvent({...input,type});
  }, {keyCode,modifiers});
}
async function checkWindowControls() {
  await page.click('#practice');
  await page.getByRole('button',{name:'I agree, continue'}).click();
  const setup = page.getByRole('button',{name:'My headphones are on'});
  await setup.waitFor();
  await app.evaluate(async ({BrowserWindow,Menu,app})=>{
    const win = BrowserWindow.getAllWindows()[0];
    const nextEvent = event => new Promise((resolve,reject)=>{
      const timer = setTimeout(()=>reject(new Error('Missing window event: ' + event)),12000);
      win.once(event,()=>{ clearTimeout(timer); resolve(); });
    });
    async function waitForState(predicate, message) {
      const until = Date.now() + 5000;
      while (!predicate()) {
        if (Date.now() >= until) throw new Error(message);
        await new Promise(resolve=>setTimeout(resolve,30));
      }
    }
    if (win.isKiosk() || win.isFullScreen() || !win.isResizable() || !win.isMinimizable()) {
      throw new Error('A practice session restricted the study window.');
    }
    app.focus({steal:true});
    win.focus();
    const entered = nextEvent('enter-full-screen');
    win.setFullScreen(true);
    await entered;
    const left = nextEvent('leave-full-screen');
    for (const type of ['keyDown','keyUp']) win.webContents.sendInputEvent({type,keyCode:'Escape'});
    await left;
    if (win.isFullScreen()) throw new Error('Escape did not leave full screen.');
    const size = win.getSize();
    win.setSize(820,620);
    if (win.getSize()[0] !== 820) throw new Error('Could not resize the study.');
    win.setSize(...size);
    const minimized = nextEvent('minimize');
    win.minimize();
    await minimized;
    const restored = nextEvent('restore');
    win.restore();
    await restored;
    app.focus({steal:true});
    win.focus();
    await waitForState(()=>win.isFocused(),'Could not focus the restored study.');
    app.hide();
    await waitForState(()=>app.isHidden(),'Could not hide the study.');
    app.show();
    win.show();
    app.focus({steal:true});
    win.focus();
    await waitForState(()=>!app.isHidden() && win.isVisible() && win.isFocused(),'Could not reactivate the study.');
    if (!Menu.getApplicationMenu().getMenuItemById('stop-session').enabled) throw new Error('Stop Session is disabled.');
  });
  await setup.waitFor();
  await app.evaluate(({Menu,dialog})=>{
    const original = dialog.showMessageBoxSync;
    try {
      dialog.showMessageBoxSync = () => 1;
      Menu.getApplicationMenu().getMenuItemById('stop-session').click();
    } finally { dialog.showMessageBoxSync = original; }
  });
  await page.waitForSelector('#code');
}
async function waitForConfirmations(count) {
  const until = Date.now() + 3000;
  while (await app.evaluate(()=>globalThis.testConfirmations) < count) {
    if (Date.now() >= until) throw new Error('Native confirmation did not open.');
    await new Promise(resolve=>setTimeout(resolve,25));
  }
}
async function run() {
  console.log('Test profile:', profile);
  await open();
  const before = fs.readdirSync(data, {recursive:true});
  if (process.argv.includes('--ipad-starts')) {
    const picker = '#class-display';
    assert.equal(await page.inputValue(picker), '');
    assert.match(await page.textContent('#display-help'), /iPad is connected/);
    await page.selectOption(picker, 'connected-ipad');
    await app.close();
    await open();
    assert.equal(await page.inputValue(picker), 'connected-ipad');
    await require('./ipad-starts')(app, page);
    await app.close();
    return;
  }
  if (process.argv.includes('--ipad-setup')) {
    await require('./ipad-setup')(app, page, profile);
    await app.close();
    return;
  }
  if (process.argv.includes('--express')) {
    const expectedCounts = await checkExpress(page, app);
    assert.deepEqual(external, []);
    assert.deepEqual(failures, []);
    assert.deepEqual(fs.readdirSync(data,{recursive:true}),before);
    assert.equal(fs.existsSync(path.join(profile,'state.json')),false);
    await app.close();
    await open();
    await page.click('#nav-express-results');
    await page.waitForSelector('#saved-report progress');
    assert.equal(await page.locator('#saved-report tbody tr').count(),
      process.env.STUDY_CLASS_DISPLAY ? 9 : 1);
    await page.selectOption('#result-person','DemoCase');
    await page.waitForFunction(() => document.querySelectorAll('#saved-report tbody tr').length === 9);
    assert.deepEqual(await page.locator('#saved-report .report-bar-row strong').allTextContents(), expectedCounts);
    // A second, interrupted attempt shares the exact username. Check filtering
    // and graph denominators through the live reader with the same disk format.
    const {ExpressStore} = require('../store');
    const express = new ExpressStore(profile);
    const another = express.start('DemoCase', 2, new Date().toISOString());
    express.append(another, {subject_id:'DemoCase',list:2,trial_index:12},
      {phase:'main',word:'target',phoneme:'g',kind:'replaced',heard:'Whole word was there',
        actualLocation:'Middle',placed:"Couldn't tell"});
    await page.click('#nav-home');
    await page.click('#nav-express-results');
    await page.selectOption('#result-person','DemoCase');
    await page.waitForFunction(() => document.querySelectorAll('#saved-report tbody td').length === 10 * 6);
    assert.deepEqual(await page.locator('#saved-report progress').evaluateAll(bars => bars.map(b => b.max)),[5,3]);
    assert((await page.locator('#result-attempt option').allTextContents()).some(label => label.includes('7/7 test clips')));
    assert((await page.locator('#result-attempt option').allTextContents()).some(label => label.includes('1/4 test clips')));
    await page.selectOption('#result-attempt',another.key);
    await page.waitForFunction(() => document.querySelectorAll('#saved-report tbody tr').length === 1);
    assert.deepEqual(await page.locator('#saved-report .report-bar-row strong').allTextContents(),['1 of 1','No test answers']);
    await page.selectOption('#result-attempt','');
    await page.waitForFunction(() => document.querySelectorAll('#saved-report tbody td').length === 10 * 6);
    await page.screenshot({path:path.join(profile,'express-results.png'),fullPage:true});
    await app.close();
    return;
  }
  await checkWindowControls();
  await simulate('',true);
  assert.deepEqual(fs.readdirSync(data,{recursive:true}),before);
  assert.equal(fs.existsSync(path.join(profile,'state.json')),false);
  for (let i=1;i<=20;i++) {
    assert.equal(await page.inputValue('#list'), String((i-1)%18+1));
    await simulate('QA-' + i);
  }
  assert.deepEqual(ledger().sessions.map(s=>s.list),Array.from({length:20},(_,i)=>i%18+1));
  assert(ledger().sessions.every(s=>s.status==='complete' && s.mainTrials===36));
  const csvs = fs.readdirSync(data).filter(name=>name.endsWith('.csv')).map(name=>path.join(data,name));
  execFileSync('python3',[path.join(__dirname,'check_csv.py'),...csvs],{stdio:'inherit'});
  await page.click('#nav-admin');
  assert.deepEqual(await page.locator('#balance b').allTextContents(),Array.from({length:18},(_,i)=>i<2?'2':'1'));
  assert.equal(await page.locator('tbody tr').count(),20);
  await page.click('#nav-home');
  await page.fill('#code','QA-1');
  await page.click('[type=submit]');
  await page.getByText(/code has already been used/).waitFor();
  await page.fill('#code','QA-crash');
  await page.click('[type=submit]');
  assert.deepEqual(await app.evaluate(({BrowserWindow})=>{
    const win = BrowserWindow.getAllWindows()[0];
    return [win.isKiosk(),win.isFullScreen(),win.isMinimizable(),win.isResizable()];
  }),[false,false,true,true]);
  await throughPractice(page);
  // Nine randomized trials guarantee at least five main clips, even if all four catches occur.
  await mainAnswers(page,9);
  const clips = await page.evaluate(()=>window.playedClips.filter(c=>c.ended));
  assert.equal(clips.length,16);
  assert(clips.every(c=>c.running && c.blockedAtStart && !c.earlyResponse && c.peak>0));
  const journal = path.join(data,'QA-crash.partial.jsonl');
  const raw = fs.readFileSync(journal,'utf8');
  const rows = raw.trim().split('\n').map(JSON.parse);
  const nMain = rows.filter(r=>r.task==='location_q' && r.phase==='main').length;
  assert(nMain>=5);
  console.log('Measured 1 sound check, 6 practice,',nMain,'main and',9-nMain,'catch clips.');
  // A real process kill bypasses the normal abort and quit handlers.
  const child = app.process();
  const killed = new Promise(resolve=>child.once('exit',resolve));
  child.kill('SIGKILL');
  await killed;
  await open();
  assert.equal(await page.inputValue('#list'),'3');
  assert.equal(fs.readFileSync(path.join(data,'aborted','QA-crash.partial.jsonl'),'utf8'),raw);
  assert(fs.existsSync(path.join(data,'aborted','QA-crash.ABORTED.csv')));
  assert.equal(ledger().sessions.at(-1).status,'aborted');
  assert.equal(ledger().sessions.at(-1).mainTrials,nMain);
  // Exercise native confirmation outcomes without requiring an experimenter to click the dialog.
  await page.selectOption('#list','12');
  await page.fill('#code','QA-abort');
  await page.click('[type=submit]');
  await page.getByRole('button',{name:'I agree, continue'}).click();
  await app.evaluate(({dialog})=>{
    globalThis.testConfirmations = 0;
    dialog.showMessageBoxSync=()=>{globalThis.testConfirmations++; return 0;};
  });
  await nativeKey('Q',['meta']);
  await waitForConfirmations(1);
  await page.getByRole('button',{name:'My headphones are on'}).waitFor();
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());
  await waitForConfirmations(2);
  assert.equal(ledger().sessions.at(-1).status,'in progress');
  await app.evaluate(({dialog})=>{dialog.showMessageBoxSync=()=>1;});
  await nativeKey('E',['control','shift']);
  await page.waitForSelector('#code');
  assert.equal(ledger().sessions.at(-1).status,'aborted');
  assert.equal(ledger().sessions.at(-1).list,12);
  await page.click('#nav-admin');
  const out = path.join(profile,'export.zip');
  await app.evaluate(({dialog},out)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:out});},out);
  await page.click('#export');
  await page.getByText('Exported export.zip').waitFor();
  const zip = unzipSync(fs.readFileSync(out));
  assert.equal(Object.keys(zip).length,22);
  assert.deepEqual(Buffer.from(zip['QA-1.csv']),fs.readFileSync(path.join(data,'QA-1.csv')));
  assert(zip['aborted/QA-abort.ABORTED.csv']);
  await page.click('summary');
  await page.selectOption('#starting','10');
  await page.click('#reset');
  await page.waitForFunction(()=>document.querySelector('#balance b')?.textContent==='0 (2)');
  await page.click('#nav-home');
  assert.equal(await page.inputValue('#list'),'10');
  assert.equal(ledger().sessions.length,22);
  assert.deepEqual(external,[]);
  assert.deepEqual(failures,[]);
  await app.close();
  console.log('Passed window controls, rotation, simulation, metered audio, crash recovery, quit controls, export, settings and offline network checks.');
}
run().catch(async error=>{
  console.error(error,await page?.locator('body').innerText({timeout:1000}).catch(()=>''),failures);
  app?.process().kill('SIGKILL');
  process.exitCode=1;
});
