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
const conf = JSON.parse(fs.readFileSync('release-config.json', 'utf8'));
conf.version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
if (!/^\d+\.\d+\.\d+$/.test(conf.version)) throw new Error('Release version must be semver without a prefix');
const tag = 'v' + conf.version;
const base = `https://github.com/${owner}/${name}`;
Object.assign(conf, { homepage: base, changelogUrl: base + '/blob/main/CHANGELOG.md',
    configUrl: `https://raw.githubusercontent.com/${owner}/${name}/plugin-feed/config.json`,
    downloadUrl: `https://raw.githubusercontent.com/${owner}/${name}/plugin-feed/performance.zip`,
    repository: { type: 'git', url: base + '.git' } });
fs.writeFileSync('release-config.json', JSON.stringify(conf, null, 2) + '\n');
console.log('Manifest prepared for ' + base + ' at ' + tag + '. Commit before tagging.');
