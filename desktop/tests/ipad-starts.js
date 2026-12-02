const assert = require('node:assert/strict');

module.exports = async function checkDisplayStarts(app, page) {
  const picker = '#class-display';
  await app.evaluate(({dialog}) => { dialog.showMessageBoxSync = () => 1; });
  for (const [button, screenPage] of [['#express', 'class'], ['#setup [type=submit]', 'session'], ['#express', 'class']]) {
    await page.fill('#express-name', 'DisplayStartupQA');
    await page.click(button);
    await page.waitForURL('app://study/**');
    const audienceURL = 'app://class/' + screenPage + '.html';
    const displays = await app.evaluate(({screen, BrowserWindow}, url) => {
      const windows = BrowserWindow.getAllWindows();
      const audience = windows.find(w => w.webContents.getURL() === url);
      const participant = windows.find(w => w.webContents.getURL().startsWith('app://study/'));
      return {count:windows.length, audience:screen.getDisplayMatching(audience.getBounds()).label,
        onLaptop:screen.getDisplayMatching(participant.getBounds()).internal,
        visible:audience.isVisible(), focused:participant.isFocused(), muted:audience.webContents.isAudioMuted()};
    }, audienceURL);
    assert.equal(displays.count, 2);
    assert.match(displays.audience, /Sidecar|Oliver['’]s iPad/i);
    assert(displays.visible && displays.onLaptop && displays.focused && displays.muted);
    const audience = app.windows().find(w => w.url() === audienceURL);
    await audience.getByRole('heading', {name:screenPage === 'class' ? 'Listen to the last word.' : 'Session in progress'}).waitFor();
    if (screenPage === 'session') {
      assert.equal(await audience.evaluate(() => Boolean(window.classDisplay || window.desk || window.labBridge)), false);
      assert.equal(await audience.locator('#card').count(), 0);
    }
    await app.evaluate(({Menu}) => Menu.getApplicationMenu().getMenuItemById('stop-session').click());
    await page.waitForSelector('#code');
    assert.equal(await page.inputValue(picker), 'connected-ipad');
    assert.equal(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().length), 1);
    console.log('Verified', screenPage, 'on', displays.audience, 'with participant focus on MacBook.');
  }
  await page.selectOption(picker, '');
  await page.click('#setup [type=submit]');
  await page.waitForURL('app://study/**');
  assert.equal(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().length), 1);
  await app.evaluate(({Menu}) => Menu.getApplicationMenu().getMenuItemById('stop-session').click());
  await page.waitForSelector('#code');
};
