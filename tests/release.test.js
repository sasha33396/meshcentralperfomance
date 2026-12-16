'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');
const vm = require('vm');
test('upgrade helper chooses the exact fixed archive through the native version_only action', () => {
    const config = require('../config.json'), sent = [];
    const code = require('../scripts/upgrade-command')(config);
    vm.runInNewContext(code, { installedPluginList: [{ _id: 'fixture', shortName: 'performance' }], meshserver: { send: c => sent.push(c) } });
    assert.equal(sent[0].action, 'installplugin'); assert.equal(sent[0].id, 'fixture');
    assert.equal(sent[0].version_only.name, config.version); assert.equal(sent[0].version_only.url, config.downloadUrl);
    assert.throws(() => vm.runInNewContext(code, { installedPluginList: [], meshserver: {} }));
});
test('prepare-release keeps the update feed stable and pins archives to the package version', () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'performance-release-'));
    try {
        fs.writeFileSync(path.join(temp, 'config.json'), JSON.stringify(require('../config.json')));
        fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({ version: '0.1.1' }));
        const script = path.resolve('scripts/prepare-release.js');
        for (const repo of ['https://github.com/sasha33396/meshcentralperfomance.git', 'git@github.com:sasha33396/meshcentralperfomance.git']) {
            cp.execFileSync(process.execPath, [script, repo], { cwd: temp });
            const config = JSON.parse(fs.readFileSync(path.join(temp, 'config.json'), 'utf8'));
            assert.equal(config.version, '0.1.1');
            assert.equal(config.configUrl, 'https://raw.githubusercontent.com/sasha33396/meshcentralperfomance/main/config.json');
            assert.equal(config.downloadUrl, 'https://github.com/sasha33396/meshcentralperfomance/archive/refs/tags/v0.1.1.zip');
        }
        fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({ version: '0.1.2' }));
        cp.execFileSync(process.execPath, [script, 'https://github.com/sasha33396/meshcentralperfomance'], { cwd: temp });
        const next = JSON.parse(fs.readFileSync(path.join(temp, 'config.json'), 'utf8'));
        assert.ok(next.configUrl.endsWith('/main/config.json')); assert.ok(next.downloadUrl.endsWith('/v0.1.2.zip'));
        const invalid = cp.spawnSync(process.execPath, [script, 'https://github.com/OWNER/REPOSITORY'], { cwd: temp });
        assert.notEqual(invalid.status, 0);
    } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});
