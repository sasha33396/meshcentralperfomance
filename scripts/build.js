'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
cp.execFileSync(process.execPath, ['scripts/check.js'], { stdio: 'inherit' });
const config = require('../release-config.json');
if (/OWNER|REPOSITORY/.test(JSON.stringify(config)) && !process.argv.includes('--allow-placeholder')) {
    throw new Error('Unpublished repository. Run prepare-release.js first, or use --allow-placeholder for a local test ZIP.');
}
fs.mkdirSync('dist', { recursive: true });
// Different install URL for manually reinstalling a specific release from the manager.
// The config inside the ZIP keeps the permanent URLs and re-registers the update feed.
const historicalUrl = new URL('versions/v' + config.version + '/performance.zip', config.configUrl).href;
const historical = { ...config, downloadUrl: historicalUrl };
fs.writeFileSync('dist/install.json', JSON.stringify(historical, null, 2) + '\n');
const files = ['release-config.json', 'package.json', 'performance.js', 'lib', 'modules_meshcore', 'views', 'tests', 'LICENSE',
    'README.md', 'README.ru.md', 'ARCHITECTURE.md', 'CHANGELOG.md', 'docs', 'scripts'];
// MeshCentral removes the first ZIP path component. Include exactly one root directory.
const rootName = 'MeshCentral-Performance-' + config.version;
let entries = [];
function collect(relative) {
    const stat = fs.statSync(relative);
    if (stat.isDirectory()) {
        entries.push({ name: rootName + '/' + relative.replaceAll('\\', '/') + '/', data: Buffer.alloc(0) });
        for (const name of fs.readdirSync(relative)) collect(path.join(relative, name));
    } else entries.push({ name: rootName + '/' + relative.replaceAll('\\', '/'), data: fs.readFileSync(relative) });
}
entries.push({ name: rootName + '/', data: Buffer.alloc(0) });
// The 1.3.2 installer starts loading shortly after the final ZIP entry is
// read, without awaiting its destination stream. Write metadata and runtime
// before docs and tooling so they have time to finish on slower mounts.
entries.push({ name: rootName + '/config.json', data: fs.readFileSync('release-config.json') });
files.forEach(collect);
// Standard ZIP STORE format, no build-time dependencies.
function crc32(data) {
    let crc = 0xFFFFFFFF;
    for (const byte of data) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xEDB88320 : 0); }
    return (crc ^ 0xFFFFFFFF) >>> 0;
}
let offset = 0;
const locals = [], central = [];
for (const e of entries) {
    const name = Buffer.from(e.name), crc = crc32(e.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(33, 12); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(e.data.length, 18); local.writeUInt32LE(e.data.length, 22); local.writeUInt16LE(name.length, 26);
    locals.push(local, name, e.data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8);
    c.writeUInt16LE(33, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(e.data.length, 20);
    c.writeUInt32LE(e.data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, name); offset += local.length + name.length + e.data.length;
}
const index = Buffer.concat(central), end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
end.writeUInt32LE(index.length, 12); end.writeUInt32LE(offset, 16);
const target = `dist/performance-${config.version}.zip`;
fs.writeFileSync(target, Buffer.concat([...locals, index, end]));
console.log(target);
