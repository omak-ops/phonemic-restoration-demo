const assert = require('node:assert/strict');

// Instrument only the test window. Audio still flows through the original output.
async function measureAudio(page) {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    window.playedClips = [];
    window.playedBuffers = [];
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer) {
        const group = document.querySelector('#jspsych-audio-button-response-btngroup');
        if (group) {
          const buttons = [...group.querySelectorAll('button')];
          const meter = this.context.createAnalyser();
          this.connect(meter);
          const values = new Float32Array(meter.fftSize);
          const record = { duration: this.buffer.duration, running: this.context.state === 'running',
            blockedAtStart: buttons.every(b => b.disabled), earlyResponse: false, peak: 0, ended: false };
          window.playedClips.push(record);
          window.playedBuffers.push(this.buffer);
          const timer = setInterval(() => {
            meter.getFloatTimeDomainData(values);
            for (const value of values) record.peak = Math.max(record.peak, Math.abs(value));
            if (buttons.some(b => !b.disabled)) record.earlyResponse = true;
          }, 10);
          this.addEventListener('ended', () => {
            clearInterval(timer);
            this.disconnect(meter);
            record.ended = true;
          }, {once:true});
        }
      }
      return start.apply(this, args);
    };
  });
}

async function throughPractice(page) {
  const button = name => page.getByRole('button', {name, exact:true}).click();
  await page.getByRole('heading', {name: 'Before we start'}).waitFor();
  assert.deepEqual(await page.getByRole('listitem').allTextContents(), [
    'Put on headphones or earbuds. Please do not use laptop speakers.',
    'Each recording plays once, so listen carefully.'
  ]);
  await button('My headphones are on');
  const answer = await page.evaluate(() => window.MANIFEST.soundcheck.answer);
  await button(answer);
  await button('Continue');
  await button('Start practice');
  for (let i = 0; i < 6; i++) {
    await button('Whole word was there');
    await button('Beginning');
    await button('Next');
  }
  await button('Begin');
}

async function mainAnswers(page, count) {
  for (let i = 0; i < count; i++) {
    await page.getByRole('button', {name:'Whole word was there',exact:true}).click();
    await page.getByRole('button', {name:'Beginning',exact:true}).click();
  }
}

module.exports = { measureAudio, throughPractice, mainAnswers };
