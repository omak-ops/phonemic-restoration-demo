const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

if (process.platform !== 'darwin') process.exit(0);
const source = path.join(__dirname, '../native/sidecar.m');
const output = path.join(__dirname, 'generated/sidecar.node');
if (fs.existsSync(output) && fs.statSync(output).mtimeMs >= fs.statSync(source).mtimeMs) process.exit(0);
const include = [
  process.env.NODE_INCLUDE_DIR, path.resolve(path.dirname(process.execPath), '../include/node'),
  '/opt/homebrew/include/node', '/usr/local/include/node',
  path.join(os.homedir(), '.cache/node-gyp', process.versions.node, 'include/node')
].find(dir => dir && fs.existsSync(path.join(dir, 'node_api.h')));
if (!include) throw new Error('Set NODE_INCLUDE_DIR to the folder containing node_api.h.');
fs.mkdirSync(path.dirname(output), {recursive:true});
const developer = execFileSync('xcode-select', ['-p'], {encoding:'utf8'}).trim();
const sdk = process.env.SDKROOT || [path.join(developer, 'SDKs/MacOSX.sdk'),
  path.join(developer, 'Platforms/MacOSX.platform/Developer/SDKs/MacOSX.sdk')].find(p => fs.existsSync(p));
execFileSync('xcrun', ['clang', ...(sdk ? ['-isysroot', sdk] : []), '-O2', '-fobjc-arc', '-arch', 'arm64', '-arch', 'x86_64',
  '-mmacosx-version-min=12.0', '-bundle', '-undefined', 'dynamic_lookup', '-I', include, source,
  '-framework', 'AppKit', '-framework', 'ApplicationServices', '-o', output], {stdio:'inherit'});
