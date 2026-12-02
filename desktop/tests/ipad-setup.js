const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function checkIPadSetup(app, page, profile) {
  const picker = page.locator('#class-display');
  const submit = page.locator('#setup [type=submit]');
  assert.equal(await picker.inputValue(), '');
  const native = await app.evaluate(({app, systemPreferences}) => {
    const requireLocal = process.getBuiltinModule('node:module').createRequire(app.getAppPath() + '/main.js');
    const binding = requireLocal(app.isPackaged ? process.getBuiltinModule('node:path').join(process.resourcesPath, 'sidecar.node') :
      process.getBuiltinModule('node:path').join(app.getAppPath(), 'build/generated/sidecar.node'));
    return {loaded:typeof binding.connectIPad === 'function', trusted:systemPreferences.isTrustedAccessibilityClient(false)};
  });
  assert(native.loaded);
  console.log('Native connector loaded. Current Accessibility permission:', native.trusted);
  // Exercise the fallback without changing the user's macOS settings or attached displays.
  await app.evaluate(({dialog, screen, systemPreferences}) => {
    const laptop = screen.getAllDisplays().find(d => d.internal);
    screen.getAllDisplays = () => [laptop];
    screen.emit('display-removed', {}, {});
    globalThis.ipadQA = {checks:0, dialog:0, choice:1};
    systemPreferences.isTrustedAccessibilityClient = () => { globalThis.ipadQA.checks++; return false; };
    dialog.showMessageBox = async (_win, options) => {
      if (!options.buttons.includes('Open Accessibility Settings')) throw new Error('Missing permission action.');
      globalThis.ipadQA.dialog++;
      return {response:globalThis.ipadQA.choice};
    };
    dialog.showMessageBoxSync = () => 1;
  });
  const stop = async () => {
    await app.evaluate(({Menu}) => Menu.getApplicationMenu().getMenuItemById('stop-session').click());
    await page.waitForSelector('#code');
  };
  const oneWindow = async () => assert.equal(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().length), 1);
  await picker.selectOption('auto-ipad');
  await page.reload();
  await page.waitForSelector('#code');
  assert.equal(await picker.inputValue(), 'auto-ipad');
  await page.fill('#express-name', 'SetupCheck');
  await page.click('#express');
  await page.waitForFunction(() => !document.querySelector('#express').disabled);
  assert.equal(new URL(page.url()).host, 'desk');
  assert.equal((await app.evaluate(() => globalThis.ipadQA)).dialog, 1);
  assert.equal(fs.existsSync(path.join(profile, 'express-results')), false);
  await app.evaluate(() => { globalThis.ipadQA.choice = 0; });
  await submit.click();
  await page.waitForURL('app://study/**');
  await oneWindow();
  await stop();
  assert.equal(await picker.inputValue(), 'auto-ipad');
  await picker.selectOption('');
  await page.reload();
  await page.waitForSelector('#code');
  assert.equal(await picker.inputValue(), '');
  await page.fill('#express-name', 'SetupCheck');
  await page.click('#express');
  await page.waitForURL('app://study/**');
  await oneWindow();
  assert.equal((await app.evaluate(() => globalThis.ipadQA)).checks, 2);
  await stop();
  console.log('Verified persistent On and Off, canceled Express, full session fallback, and Off Express.');
};
