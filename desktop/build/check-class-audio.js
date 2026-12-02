const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const catalog = require('../class-waveforms.json');
const audio = path.resolve(__dirname, '../../experiment/stimuli');
const manifestFile = fs.readFileSync(path.join(audio, 'manifest.js'), 'utf8');
const manifest = JSON.parse(manifestFile.split('window.MANIFEST = ')[1].trim().replace(/;$/, ''));
const hash = crypto.createHash('sha256');
hash.update(fs.readFileSync(path.join(__dirname, '../class-waveforms.json')));
for (const name of ['manifest.js', ...Object.keys(catalog).sort(), ...Object.values(manifest.express_audio || {}).sort()]) {
  hash.update(fs.readFileSync(path.join(audio, name)));
}
const expected = fs.readFileSync(path.join(__dirname, 'class-audio.sha256'), 'utf8').trim();
if (hash.digest('hex') !== expected) {
  throw new Error('The study recordings have changed. Rebuild the class display with python3 build/class-waveforms.py from desktop/.');
}
