const {spawn, execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const {chromium} = require('playwright-core');
const {throughPractice, mainAnswers} = require('./audio');
async function run() {
  const server = spawn('python3',['-u','-m','http.server','0','--bind','127.0.0.1'],
    {cwd:path.resolve(__dirname,'../../experiment'),stdio:['ignore','pipe','ignore']});
  let browser;
  try {
    const port = await new Promise((resolve,reject)=>{
      server.stdout.on('data',chunk=>{const m=String(chunk).match(/port (\d+)/);if(m)resolve(m[1]);});
      server.on('exit',code=>reject(new Error('HTTP server exited: '+code)));
      server.on('error',reject);
    });
    browser = await chromium.launch({channel:'chrome',headless:true});
    const page = await browser.newPage({acceptDownloads:true});
    await page.goto('http://127.0.0.1:' + port + '/?list=1');
    assert.equal(await page.evaluate(()=>typeof window.labBridge),'undefined');
    await throughPractice(page);
    await mainAnswers(page,40);
    for (const group of await page.locator('.jspsych-survey-multi-choice-question').all()) {
      await group.locator('input').first().check();
    }
    await page.locator('input[type=submit]').click();
    const received = page.waitForEvent('download');
    await page.getByRole('button',{name:'Finish',exact:true}).click();
    const download = await received;
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(),'listening-browser-')),download.suggestedFilename());
    await download.saveAs(out);
    execFileSync('python3',[path.join(__dirname,'check_csv.py'),out],{stdio:'inherit'});
    console.log('Browser ran the original non-simulated timeline and downloaded',download.suggestedFilename());
  } finally {
    await browser?.close();
    server.kill();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
