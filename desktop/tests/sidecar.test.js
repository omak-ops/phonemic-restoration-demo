const test = require('node:test');
const assert = require('node:assert/strict');
const {resolveDisplay, currentIPad} = require('../sidecar');
const ipad = {id:7, label:'Sidecar Display (AirPlay)'};
const tv = {id:8, label:'Classroom TV'};
const choices = devices => devices.map(d => ({id:String(d.id), label:d.label}));

test('Off, manual display, standalone practice and non-Mac avoid all connection work', async () => {
  const mac = {isMac:true};
  for (const mode of ['express', 'study', 'practice']) {
    assert.deepEqual(await resolveDisplay('', mode, mac), {status:'ready', id:''});
    assert.deepEqual(await resolveDisplay('8', mode, mac), {status:'ready', id:'8'});
  }
  assert.deepEqual(await resolveDisplay('auto-ipad', 'practice', mac), {status:'ready', id:''});
  assert.deepEqual(await resolveDisplay('auto-ipad', 'study', {isMac:false}), {status:'ready', id:''});
});

test('both start buttons reuse a single extended iPad without opening Settings', async () => {
  for (const mode of ['express', 'study']) {
    const result = await resolveDisplay('auto-ipad', mode, {isMac:true, displays:() => [tv, ipad],
      choices:() => choices([tv, ipad])});
    assert.deepEqual(result, {status:'ready', id:'7'});
  }
  assert.deepEqual(currentIPad([ipad], []), {status:'arrangement'});
  assert.deepEqual(currentIPad([ipad, {...ipad, id:9}], choices([ipad])), {status:'arrangement'});
  assert.deepEqual(currentIPad([tv], choices([tv])), {status:'missing'});
});

test('missing iPad checks permission and attempts exactly once per start', async () => {
  let screens = [tv], calls = 0;
  const system = {isMac:true, displays:() => screens, choices:() => choices(screens),
    trusted:() => false, connect:async () => { calls++; return 'unavailable'; }};
  assert.deepEqual(await resolveDisplay('auto-ipad', 'express', system), {status:'permission'});
  assert.equal(calls, 0);
  system.trusted = () => true;
  assert.deepEqual(await resolveDisplay('auto-ipad', 'express', system), {status:'unavailable'});
  assert.equal(calls, 1);
  system.connect = async () => {
    calls++;
    setTimeout(() => screens.push(ipad), 25);
    return 'selected';
  };
  assert.deepEqual(await resolveDisplay('auto-ipad', 'study', system), {status:'ready', id:'7'});
  assert.equal(calls, 2);
});

test('manual iPad selection follows identity across display IDs and never requests a connection', async () => {
  for (const mode of ['study', 'express']) {
    for (const id of [7, 11]) {
      const screens = [tv, {...ipad, id}];
      const system = {isMac:true, displays:() => screens, choices:() => choices(screens)};
      assert.deepEqual(await resolveDisplay('connected-ipad', mode, system), {status:'ready', id:String(id)});
    }
    assert.deepEqual(await resolveDisplay('connected-ipad', mode, {isMac:true, displays:() => [tv],
      choices:() => choices([tv])}), {status:'unavailable'});
  }
});
