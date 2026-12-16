'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');
test('prepare-release keeps both registered URLs stable across package versions', () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'performance-release-'));
    try {
        fs.writeFileSync(path.join(temp, 'release-config.json'), JSON.stringify(require('../release-config.json')));
        fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({ version: '0.1.1' }));
        const script = path.resolve('scripts/prepare-release.js');
        for (const repo of ['https://github.com/sasha33396/meshcentralperfomance.git', 'git@github.com:sasha33396/meshcentralperfomance.git']) {
            cp.execFileSync(process.execPath, [script, repo], { cwd: temp });
            const config = JSON.parse(fs.readFileSync(path.join(temp, 'release-config.json'), 'utf8'));
            assert.equal(config.version, '0.1.1');
            assert.equal(config.configUrl, 'https://raw.githubusercontent.com/sasha33396/meshcentralperfomance/plugin-feed/config.json');
            assert.equal(config.downloadUrl, 'https://raw.githubusercontent.com/sasha33396/meshcentralperfomance/plugin-feed/performance.zip');
        }
        fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({ version: '0.1.2' }));
        cp.execFileSync(process.execPath, [script, 'https://github.com/sasha33396/meshcentralperfomance'], { cwd: temp });
        const next = JSON.parse(fs.readFileSync(path.join(temp, 'release-config.json'), 'utf8'));
        assert.equal(next.version, '0.1.2');
        assert.equal(next.configUrl, require('../release-config.json').configUrl);
        assert.equal(next.downloadUrl, require('../release-config.json').downloadUrl);
        const invalid = cp.spawnSync(process.execPath, [script, 'https://github.com/OWNER/REPOSITORY'], { cwd: temp });
        assert.notEqual(invalid.status, 0);
    } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});
test('MeshCentral cached factory loads new application modules after in-place extraction', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'performance-hot-upgrade-'));
    try {
        for (const file of ['performance.js', 'lib', 'views', 'config.json']) {
            fs.cpSync(path.resolve(file), path.join(root, file), { recursive: true });
        }
        const entry = path.join(root, 'performance.js');
        const host = { plugins: {} };
        const factory = require(entry).performance;
        const old = factory(host);
        const oldMonitor = host._performanceMonitor;
        host.plugins.performance = old;
        const nextConfig = { ...require('../release-config.json'), version: '90.0.0' };
        fs.writeFileSync(path.join(root, 'config.json'), JSON.stringify(nextConfig));
        fs.appendFileSync(path.join(root, 'lib/plugin.js'),
            '\nconst original = module.exports.performance;\nmodule.exports.performance = host => Object.assign(original(host), { hotLoaded: true });\n');
        assert.equal(require(entry).performance, factory);
        const upgraded = factory(host);
        assert.equal(upgraded.hotLoaded, true);
        assert.equal(upgraded.version, nextConfig.version);
        assert.equal(oldMonitor.closed, true);
        host._performanceMonitor.close();
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
