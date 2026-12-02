const { setTimeout: pause } = require('node:timers/promises');

function currentIPad(displays, choices) {
  // macOS may identify an active iPad by its Sidecar driver instead of its name.
  const matches = displays.filter(d => !d.internal &&
    (/^Oliver['’]s iPad$/.test(d.label) || /^Sidecar Display(?: \(AirPlay\))?$/i.test(d.label)));
  if (!matches.length) return {status:'missing'};
  const id = String(matches[0].id);
  return matches.length === 1 && choices.some(d => d.id === id)
    ? {status:'ready', id} : {status:'arrangement'};
}

async function resolveDisplay(selection, mode, system) {
  if (selection !== 'auto-ipad' && selection !== 'connected-ipad') return {status:'ready', id:selection};
  if (!system.isMac || mode === 'practice') return {status:'ready', id:''};
  const inspect = () => currentIPad(system.displays(), system.choices());
  const existing = inspect();
  if (existing.status !== 'missing') return existing;
  if (selection === 'connected-ipad') return {status:'unavailable'};
  if (!system.trusted()) return {status:'permission'};
  const action = await system.connect();
  if (action === 'permission') return {status:'permission'};
  const until = Date.now() + (action === 'selected' ? 8000 : 0);
  let result = inspect();
  while (result.status === 'missing' && Date.now() < until) {
    await pause(250);
    result = inspect();
  }
  return result.status === 'missing' ? {status:'unavailable'} : result;
}

module.exports = {resolveDisplay, currentIPad};
