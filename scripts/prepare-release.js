'use strict';
const fs = require('fs');
const cp = require('child_process');
let repo = process.argv[2];
if (!repo) {
    try { repo = cp.execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
    catch (_) { throw new Error('No origin. Usage: node scripts/prepare-release.js https://github.com/OWNER/REPOSITORY'); }
}
const match = /^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(repo);
if (!match || /^(OWNER|REPOSITORY)$/i.test(match[1]) || /^(OWNER|REPOSITORY)$/i.test(match[2])) throw new Error('Supply the real GitHub repository URL');
const [owner, name] = match.slice(1);
const conf = JSON.parse(fs.readFileSync('config.json', 'utf8'));
const tag = 'v' + conf.version;
const base = `https://github.com/${owner}/${name}`;
const raw = `https://raw.githubusercontent.com/${owner}/${name}/${tag}`;
Object.assign(conf, { homepage: base, changelogUrl: raw + '/CHANGELOG.md', configUrl: raw + '/config.json',
    downloadUrl: base + `/archive/refs/tags/${tag}.zip`, repository: { type: 'git', url: base + '.git' } });
fs.writeFileSync('config.json', JSON.stringify(conf, null, 2) + '\n');
console.log('Manifest prepared for ' + base + ' at ' + tag + '. Commit before tagging.');
