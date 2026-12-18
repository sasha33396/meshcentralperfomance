'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const vm = require('vm');
const root = path.resolve(__dirname, '..');
function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['.git', '.research', 'dist', 'node_modules'].includes(e.name)) continue;
        const file = path.join(dir, e.name);
        if (e.isDirectory()) walk(file);
        else if (file.endsWith('.json')) JSON.parse(fs.readFileSync(file, 'utf8'));
        else if (file.endsWith('.js')) cp.execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
    }
}
walk(root);
const conf = require('../release-config.json');
const required = { name: 'string', shortName: 'string', version: 'string', description: 'string',
    hasAdminPanel: 'boolean', homepage: 'string', changelogUrl: 'string', configUrl: 'string',
    repository: 'object', meshCentralCompat: 'string', downloadUrl: 'string' };
for (const [key, type] of Object.entries(required)) {
    if (typeof conf[key] !== type) throw new Error('Bad manifest field: ' + key);
}
if (conf.shortName !== 'performance' || conf.version !== require('../package.json').version ||
    conf.repository.type !== 'git' || typeof conf.repository.url !== 'string') throw new Error('Bad release metadata');
const repo = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\.git$/.exec(conf.repository.url);
if (!repo || conf.configUrl !== `https://raw.githubusercontent.com/${repo[1]}/${repo[2]}/plugin-feed/config.json` ||
    conf.downloadUrl !== `https://raw.githubusercontent.com/${repo[1]}/${repo[2]}/plugin-feed/performance.zip`) {
    throw new Error('Manifest must use the permanent direct plugin feed and ZIP URLs');
}
// Match the front-end function serialization used by pluginHandler.prepExports.
const obj = {};
require('../views/client').attach(obj);
require('../views/history-client').attach(obj);
require('../views/tasks-client').attach(obj);
require('../views/overview-client').attach(obj);
for (const fn of Object.values(obj)) new vm.Script('(' + fn.toString() + ')');
const agent = fs.readFileSync(path.join(root, 'modules_meshcore/performance.js'), 'utf8');
if (/\b(const|let|async|await|class)\b|=>|`/.test(agent)) throw new Error('Agent module must use ES5 syntax');
console.log('JavaScript, JSON, manifest and browser export syntax passed.');
if (/OWNER|REPOSITORY/.test(JSON.stringify(conf))) console.log('Release URLs contain explicit placeholders; run prepare-release before publishing.');
