'use strict';
// Run in a disposable Node process beside an installed MeshCentral, not inside its running process.
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { createRequire } = require('module');
const source = path.resolve(process.argv[2] || '');
const meshRequire = createRequire(path.join(source, 'package.json'));
const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'performance-contract-'));
async function main() {
    const version = meshRequire('./package.json').version;
    assert.equal(version, '1.3.2');
    const host = { path, datapath: temp, config: { settings: { plugins: { list: [] } } }, db: {},
        escapeCodeString: text => JSON.stringify(text).slice(1, -1) };
    const ph = meshRequire('./pluginHandler.js').pluginHandler(host);
    const target = path.join(temp, 'plugins', 'performance');
    fs.mkdirSync(target, { recursive: true });
    for (const name of ['performance.js', 'lib', 'views', 'modules_meshcore', 'config.json']) {
        fs.cpSync(path.join(root, name), path.join(target, name), { recursive: true });
    }
    const config = require(path.join(target, 'config.json'));
    assert.equal(ph.isValidConfig(config, config.configUrl), true);
    const plugin = require(path.join(target, 'performance.js')).performance(ph);
    ph.plugins.performance = plugin; ph.exports.performance = plugin.exports;
    assert.equal(ph.pluginPermissions.performance.defaults.can_view, 'denied');
    const browser = vm.runInNewContext('(' + ph.prepExports() + ')()');
    assert.equal(typeof browser.performance.receive, 'function');
    assert.equal(typeof browser.performance.onDeviceRefreshEnd, 'function');
    const platforms = ['windows-amt', 'linux-amt', 'linux-noamt', 'windows-recovery', 'windows-agentrecovery'];
    const injected = Object.fromEntries(platforms.map(key => [key, []]));
    ph.addMeshCoreModules(injected);
    const modules = new Map();
    vm.runInNewContext(injected['windows-amt'].join(''), {
        addModule: (name, code) => modules.set(name, code), addedModules: []
    });
    assert.equal(modules.has('performance'), true);
    new vm.Script(modules.get('performance'));
    assert.equal(ph.checkPluginPermission({ _id: 'user//ordinary', links: {} }, 'performance', 'can_view', 'node//a', 'mesh//a'), false);
    ph._performanceMonitor.close();
    const archive = process.argv[3];
    if (archive) {
        const yauzl = meshRequire('yauzl');
        await new Promise((resolve, reject) => yauzl.open(path.resolve(archive), { lazyEntries: true }, (err, zip) => {
            if (err) return reject(err);
            const extracted = path.join(temp, 'extracted'); fs.mkdirSync(extracted);
            zip.on('error', reject);
            zip.on('entry', entry => {
                const file = path.join(extracted, entry.fileName.replace(/(.*?\/)/, ''));
                if (entry.fileName.endsWith('/')) { fs.mkdirSync(file, { recursive: true }); zip.readEntry(); return; }
                // Deliberately do not mkdir the parent: this matches the official installer.
                zip.openReadStream(entry, (error, stream) => {
                    if (error) return reject(error);
                    const out = fs.createWriteStream(file);
                    out.on('error', reject); out.on('finish', () => zip.readEntry()); stream.pipe(out);
                });
            });
            zip.on('end', () => {
                try {
                    const instance = require(path.join(extracted, 'performance.js')).performance(ph);
                    assert.equal(typeof instance.serveraction, 'function');
                    ph._performanceMonitor.close(); resolve();
                } catch (error) { reject(error); }
            });
            zip.readEntry();
        }));
    }
    console.log('PASS: real MeshCentral ' + version + ' manifest validation, plugin load, default permissions, browser serialization, MeshCore injection' +
        (archive ? ', yauzl ZIP extraction and extracted plugin load.' : '.'));
    console.log('This is a source contract test, not a live authenticated browser/Windows-agent test.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => fs.rmSync(temp, { recursive: true, force: true }));
