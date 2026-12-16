'use strict';
// Read-only source integration: virtual plugin filesystem, in-memory ZIP, fixture database.
// --emit-runner prints an ASCII-only script for `docker exec -i ... node`, without copying files.
async function integration(payload) {
    const assert = require('assert/strict');
    const path = require('path');
    const vm = require('vm');
    const http = require('http');
    const { Writable } = require('stream');
    const meshRequire = require('module').createRequire(path.join(payload.meshRoot, 'package.json'));
    assert.equal(meshRequire('./package.json').version, '1.3.2');
    function loader(files) {
        const cache = {};
        function load(filename) {
            if (cache[filename]) return cache[filename].exports;
            const module = { exports: {} }; cache[filename] = module;
            if (!files[filename]) throw new Error('Missing virtual module: ' + filename);
            const code = Buffer.from(files[filename], 'base64').toString('utf8');
            if (filename.endsWith('.json')) return (module.exports = JSON.parse(code));
            const resolve = name => path.posix.normalize(path.posix.join(path.posix.dirname(filename), name)) + (name.endsWith('.json') ? '' : '.js');
            const localRequire = name => name.startsWith('.') ? load(resolve(name)) : require(name);
            localRequire.cache = cache; localRequire.resolve = resolve;
            vm.runInThisContext('(function(require,module,exports,__dirname){' + code + '\n})', { filename })(
                localRequire, module, module.exports, path.posix.dirname(filename));
            return module.exports;
        }
        return load;
    }
    const config = JSON.parse(Buffer.from(payload.files['config.json'], 'base64').toString('utf8'));
    const host = { path, datapath: '/virtual/performance-test', currentVer: '1.3.2',
        config: { settings: { plugins: { list: [] } } }, db: {}, escapeCodeString: text => JSON.stringify(text).slice(1, -1) };
    const ph = meshRequire('./pluginHandler.js').pluginHandler(host);
    let server;
    try {
        assert.equal(ph.isValidConfig(config, config.configUrl), true);
        const plugin = loader(payload.files)('performance.js').performance(ph);
        ph.plugins.performance = plugin; ph.exports.performance = plugin.exports;
        assert.equal(ph.pluginPermissions.performance.defaults.can_view, 'denied');
        assert.equal(ph.checkPluginPermission({ _id: 'user//ordinary', links: {} }, 'performance', 'can_view', 'node//a', 'mesh//a'), false);
        const browser = vm.runInNewContext('(' + ph.prepExports() + ')()');
        assert.equal(typeof browser.performance.receive, 'function');
        const defaultView = require('fs').readFileSync(path.join(payload.meshRoot, 'views/default.handlebars'), 'utf8');
        const hook = defaultView.indexOf("pluginHandler.callHook('onDeviceRefreshEnd'");
        assert.ok(hook > 0);
        assert.ok(defaultView.indexOf('pluginHandler.callPluginPage(lastTab', hook) > hook);
        ph.pluginPath = '/virtual/plugins';
        ph.fs = {
            readdirSync: () => ['performance.js', 'win-performance-native.js'],
            readFileSync: file => Buffer.from(payload.files['modules_meshcore/' + path.basename(file)], 'base64'),
            accessSync() {}, constants: require('fs').constants,
            createWriteStream() { const stream = new Writable({ write(chunk, encoding, callback) { callback(); } }); stream.close = fn => { if (fn) fn(); }; return stream; }
        };
        const injected = Object.fromEntries(['windows-amt', 'linux-amt', 'linux-noamt'].map(key => [key, []]));
        ph.addMeshCoreModules(injected);
        const modules = new Map();
        vm.runInNewContext(injected['windows-amt'].join(''), { addModule: (name, code) => modules.set(name, code), addedModules: [] });
        assert.equal(modules.has('performance'), true); new vm.Script(modules.get('performance'));
        assert.equal(modules.has('win-performance-native'), true); new vm.Script(modules.get('win-performance-native'));
        assert.ok(!injected['linux-amt'].join('').includes('win-performance-native",'));
        const yauzl = meshRequire('yauzl');
        const extracted = {};
        await new Promise((resolve, reject) => yauzl.fromBuffer(Buffer.from(payload.zip, 'base64'), { lazyEntries: true }, (error, zip) => {
            if (error) return reject(error);
            const directories = new Set(['']); zip.on('error', reject);
            zip.on('entry', entry => {
                const file = entry.fileName.replace(/(.*?\/)/, '');
                if (entry.fileName.endsWith('/')) { directories.add(file.replace(/\/$/, '')); zip.readEntry(); return; }
                assert.ok(directories.has(path.posix.dirname(file) === '.' ? '' : path.posix.dirname(file)), 'ZIP directory must precede files');
                zip.openReadStream(entry, (err, stream) => {
                    if (err) return reject(err);
                    const chunks = []; stream.on('data', chunk => chunks.push(chunk)); stream.on('error', reject);
                    stream.on('end', () => { extracted[file] = Buffer.concat(chunks).toString('base64'); zip.readEntry(); });
                });
            });
            zip.on('end', resolve); zip.readEntry();
        }));
        assert.equal(typeof loader(extracted)('performance.js').performance(ph).serveraction, 'function');
        // Actual getPluginConfig/getPluginLatest over an ephemeral loopback HTTP fixture.
        let address, observed;
        server = http.createServer((req, res) => {
            if (req.url.endsWith('.zip')) { observed(req.url); res.writeHead(404); res.end(); return; }
            const pinned = req.url === '/v0.1.0/config.json';
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ...config, version: pinned ? '0.1.0' : config.version,
                configUrl: address + req.url, downloadUrl: address + '/v' + (pinned ? '0.1.0' : config.version) + '.zip' }));
        });
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        address = 'http://127.0.0.1:' + server.address().port;
        const stable = { ...config, _id: 'fixture-stable', status: 1, version: '0.1.0',
            configUrl: address + '/main/config.json', downloadUrl: address + '/v0.1.0.zip' };
        const pinned = { ...stable, _id: 'fixture-pinned', configUrl: address + '/v0.1.0/config.json' };
        host.db.getPlugins = callback => callback(null, [stable, pinned]);
        const latest = await ph.getPluginLatest();
        assert.equal(latest.find(item => item.id === stable._id).hasUpdate, true);
        assert.equal(latest.find(item => item.id === pinned._id).hasUpdate, false);
        // URL probes stop at HTTP 404. No filesystem or installed plugin is mutated.
        host.db.getPlugin = (id, callback) => callback(null, [stable]);
        async function requested(version) {
            return new Promise(resolve => { observed = resolve; ph.installPlugin(stable._id, version, null, () => {}); });
        }
        assert.equal(await requested(false), '/v0.1.0.zip');
        assert.equal(await requested({ name: config.version, url: address + '/v' + config.version + '.zip' }), '/v' + config.version + '.zip');
        console.log('PASS: real MeshCentral 1.3.2 loader, permissions, browser serialization, host refresh ordering, MeshCore injection and in-memory yauzl extraction.');
        console.log('PASS: stable configUrl discovers updates; pinned 0.1.0 cannot; native Upgrade uses the stored archive; version_only selects the new fixed archive.');
        console.log('Archive URL probes intentionally return HTTP 404; no installation, filesystem, live database or Docker configuration was changed.');
    } finally {
        if (ph._performanceMonitor) ph._performanceMonitor.close();
        if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    }
}
const fs = require('fs');
const path = require('path');
const emit = process.argv[2] === '--emit-runner';
const meshRoot = emit ? '/opt/meshcentral/meshcentral' : path.resolve(process.argv[2] || '');
const archive = process.argv[3];
if (!archive) throw new Error('Usage: source-integration.js <MeshCentral-root>|--emit-runner dist/performance-<version>.zip');
const files = {};
for (const name of ['performance.js', 'lib', 'views', 'modules_meshcore', 'config.json']) {
    function collect(file) {
        if (fs.statSync(file).isDirectory()) for (const child of fs.readdirSync(file)) collect(path.join(file, child));
        else files[file.replaceAll('\\', '/')] = fs.readFileSync(file).toString('base64');
    }
    collect(name);
}
files['config.json'] = fs.readFileSync('release-config.json').toString('base64');
const payload = { files, meshRoot, zip: fs.readFileSync(archive).toString('base64') };
if (emit) process.stdout.write('(' + integration.toString() + ')(' + JSON.stringify(payload) + ').catch(e=>{console.error(e);process.exitCode=1;});\n');
else integration(payload).catch(error => { console.error(error); process.exitCode = 1; });
