'use strict';
// Usage: node scripts/visual-check.js /path/to/playwright-core
const { chromium } = require(process.argv[2] || 'playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const assert = require('node:assert/strict');
cp.execFileSync(process.execPath, ['scripts/browser-fixture.js']);
let html = fs.readFileSync('.research/browser-fixture.html', 'utf8');
html = html.replace('run().catch(function(error)', '/* visual fixture */ Promise.resolve().catch(function(error)');
(async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const requests = [];
    page.on('request', request => requests.push(request.url()));
    try {
        await page.setContent(html);
        await page.waitForTimeout(650);
        await page.evaluate(() => {
            var state = pluginHandler.performance.state;
            state.data = [];
            meshserver.send = function (c) { messages.push(c); if (c.op === 'subscribe' || c.op === 'heartbeat') setTimeout(function () { pluginHandler.performance.receive(null, {nodeid:c.nodeid,status:'online',heartbeat:true}); }, 1); };
            var history = Array.from({ length: 60 }, (_, i) => {
                var p = sample(99); p.timestamp = Date.now() - (59 - i) * 3000;
                p.cpu = 48 + 28 * Math.sin(i / 7); p.memory = 62 + 4 * Math.sin(i / 11); p.protocol = 2;
                p.cpus = Array.from({length: 16}, (_, n) => 20 + (n * 13 + i) % 70); p.logicalProcessors = 16;
                p.disks = [{ id: 'disk-0', name: '0 · NVMe SSD', activity: 35 + 20 * Math.sin(i / 5), read: (10 + 5 * Math.sin(i / 8)) * 1048576, write: (4 + 3 * Math.cos(i / 5)) * 1048576, readIops: 428, writeIops: 153, readMs: 0.8, writeMs: 1.2, queue: 0.3 }];
                p.volumes = [{id:'C:', name:'Windows', fs:'NTFS', total:512e9, used:302e9, free:210e9, percent:59}];
                p.network = [{id:'a'.repeat(32), name:'Intel Ethernet Connection', type:6, up:true, virtual:false, rx:(12 + 6 * Math.sin(i / 8)) * 1e6, tx:(3 + 2 * Math.cos(i / 6)) * 1e6, rxLink:1e9, txLink:1e9}];
                return p;
            });
            pluginHandler.performance.receive(null, {nodeid:state.node,status:'online',history});
        });
        fs.mkdirSync('docs/images', {recursive:true});
        for (const lang of ['en', 'ru']) {
            await page.evaluate(lang => { userinfo.lang = lang; pluginHandler.performance.onWebUIStartupEnd(); pluginHandler.performance.onDeviceRefreshEnd(); }, lang);
            await page.waitForTimeout(350);
            for (const dark of [false, true]) {
                await page.evaluate(dark => { document.body.classList.toggle('night', dark); document.body.style.background = dark ? '#121a25' : '#f4f6fa'; }, dark);
                for (const [width, height] of [[1280,720],[1920,1080],[2560,1440],[390,844]]) {
                    await page.setViewportSize({width,height});
                    await page.waitForTimeout(1100);
                    const result = await page.evaluate(() => {
                        const s = pluginHandler.performance.state;
                        const overflow = [...s.root.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1);
                        return {overflow: overflow.map(e=>e.className), canvases:s.root.querySelectorAll('canvas').length, count:s.data.length};
                    });
                    assert.deepEqual(result.overflow, [], JSON.stringify({lang,dark,width,result}));
                    assert.equal(result.canvases, 5);
                    assert.equal(result.count, 60);
                    if (lang === 'en' && width === 1280) await page.screenshot({path:'docs/images/performance-' + (dark?'dark':'light') + '.png',fullPage:true});
                    console.log(lang, dark?'dark':'light', width, 'passed');
                }
            }
        }
        await page.evaluate(() => {
            var s=pluginHandler.performance.state;
            s.diskPanel.select.value='disk-0'; s.diskPanel.select.onchange();
            s.root.querySelector('.processor-section').open=false;
        });
        await page.waitForTimeout(50);
        await page.evaluate(() => refreshCard());
        await page.waitForTimeout(400);
        assert.equal(await page.evaluate(() => pluginHandler.performance.state.root.querySelector('.processor-section').open),false);
        assert.deepEqual(errors, []);
        assert.deepEqual(requests, []);
    } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
