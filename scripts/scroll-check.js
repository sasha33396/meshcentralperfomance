const { chromium } = require(process.argv[2] || 'playwright-core');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
(async () => {
    const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
        args: ['--ignore-certificate-errors', '--no-proxy-server'] });
    const page = await browser.newPage({ ignoreHTTPSErrors: true, locale: 'en-US', viewport: { width: 1600, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => { errors.push(error.message); console.error('Page error:', error.message); });
    page.setDefaultTimeout(12000);
    const formPassword = 'FixtureOnly-Local123!';
    const checks = [];
    try {
        const pageResponse = await page.goto(process.env.FIXTURE_URL || 'https://127.0.0.1:49172/', { waitUntil: 'commit' });
        console.log('Fixture navigation HTTP ' + pageResponse.status());
        await page.locator('#username, #MainMenuMyServer, #LeftMenuMyServer').filter({ visible: true }).first().waitFor();
        if (await page.locator('#username').isVisible()) {
            const create = page.locator('#newAccountDiv a');
            if (process.env.CREATE_FIXTURE_ACCOUNT && await create.isVisible()) {
                await create.click();
                await page.locator('#ausername').fill('upgrade-fixture');
                await page.locator('#aemail').fill('fixture@example.com');
                await page.locator('#apassword1').fill(formPassword);
                await page.locator('#apassword2').fill(formPassword);
                await page.locator('#apassword2').press('Tab');
                await page.locator('#createButton').click();
                await page.locator('#username, #MainMenuMyServer, #LeftMenuMyServer').filter({ visible: true }).first().waitFor();
            }
            if (await page.locator('#username').isVisible()) {
                await page.locator('#username').fill('upgrade-fixture');
                await page.locator('#password').fill(formPassword);
                await page.locator('#password').press('Tab');
                await page.locator('#loginButton').click();
            }
        }
        async function openPlugins() {
            await page.locator('#MainMenuMyServer:visible, #LeftMenuMyServer:visible').first().click();
            await page.locator('#ServerPlugins').click();
        }

const client = {}; require('../views/client').attach(client); const exportsCode=Object.entries(client).map(([name,fn])=>'pluginHandler.performance.'+name+'='+fn.toString()+';').join('\n');

    await openPlugins();
    const row=page.locator('#p42tbl .p42tblRow').filter({hasText:'MeshCentral Performance Monitor'});
    if (!(await row.count())) {
    await page.locator('input[value="Download Plugin"]').click();
    await page.locator('#pluginurlinput').fill('https://raw.githubusercontent.com/sasha33396/meshcentralperfomance/plugin-feed/config.json');
    await page.locator('#idx_dlgOkButton').click();
    await row.locator('select').selectOption('install'); await page.locator('#idx_dlgOkButton').click();
    await row.getByText(process.env.INITIAL_VERSION || '0.2.6',{exact:true}).waitFor();
    }
    await page.reload();
    await page.locator('#MainMenuMyServer:visible, #LeftMenuMyServer:visible').first().waitFor();
    await page.waitForFunction(()=>typeof pluginHandler !== 'undefined' && pluginHandler && pluginHandler.performance);
    await page.addScriptTag({content:exportsCode});
    await page.evaluate(()=>{
        currentNode={_id:'node//scroll-test',name:'Scroll validation'}; go(19);
        pluginHandler.performance.onWebUIStartupEnd();pluginHandler.performance.onDeviceRefreshEnd();
        pluginHandler.callPluginPage('meshPerformance',document.getElementById('p19ph-meshPerformance'));
        const nativeSend=meshserver.send;
        meshserver.send=function(c){ if(c.plugin==='performance')return; return nativeSend.call(meshserver,c); };
    });
    await page.waitForTimeout(500);
    await page.evaluate(()=>{
        window.scrollSample=function(){return {timestamp:Date.now(),protocol:2,cpu:48,cpus:Array(32).fill(48),logicalProcessors:32,memory:62,total:16e9,used:10e9,free:6e9,
            disks:[{id:'disk-0',name:'NVMe SSD',activity:30,read:1e6,write:2e6,readIops:20,writeIops:30,readMs:1,writeMs:2,queue:0}],
            volumes:[{id:'C:',name:'Windows',fs:'NTFS',total:512e9,used:300e9,free:212e9,percent:59}],
            network:[{id:'a'.repeat(32),name:'Ethernet',up:true,virtual:false,type:6,rx:1e6,tx:2e6,rxLink:1e9,txLink:1e9}]};};
        const s=pluginHandler.performance.state;
        pluginHandler.performance.receive(null,{nodeid:s.node,status:'online',history:Array.from({length:60},(_,i)=>({...scrollSample(),timestamp:Date.now()-(59-i)*3000}))});
    });
    for(const dark of [false,true])for(const [width,height]of [[1280,720],[1920,1080],[2560,1440],[1280,720]]){
        await page.setViewportSize({width,height});
        await page.evaluate(dark=>document.body.classList.toggle('night',dark),dark);await page.waitForTimeout(1100);
        const viewport=page.locator('#meshPerformance .viewport');
        await viewport.evaluate(el=>el.scrollTop=0);
        const bounds=await viewport.boundingBox();
        await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);await page.mouse.wheel(0,500);await page.waitForTimeout(200);
        assert.ok(await viewport.evaluate(el=>el.scrollTop>0),'wheel scroll');
        await page.mouse.click(bounds.x+bounds.width-3, bounds.y+bounds.height-20);
        assert.ok(await viewport.evaluate(el=>el.scrollTop>0), 'scrollbar track scroll');
        await viewport.evaluate(el=>el.scrollTop=300);await page.waitForTimeout(50);
        await page.waitForTimeout(3000);
        await page.evaluate(()=>{const s=pluginHandler.performance.state;pluginHandler.performance.receive(null,{nodeid:s.node,status:'online',sample:scrollSample()});});
        assert.equal(await viewport.evaluate(el=>el.scrollTop),300,'metric update preserves offset');
        await page.evaluate(()=>{QH('p19headers','');QH('p19pages','');pluginHandler.callHook('onDeviceRefreshEnd');pluginHandler.callPluginPage('meshPerformance',Q('p19ph-meshPerformance'));});
        await page.waitForTimeout(400);
        assert.equal(await viewport.evaluate(el=>el.scrollTop),300,'card refresh preserves offset');
        await viewport.evaluate(el=>el.scrollTop=el.scrollHeight);
        const check=await viewport.evaluate(el=>{
            const footer=document.getElementById('footer').getBoundingClientRect(),r=el.getBoundingClientRect();
            const last=el.querySelector('.interface-list').getBoundingClientRect();
            return {horizontal:el.scrollWidth>el.clientWidth,within:r.bottom<=Math.min(window.innerHeight,footer.top)+1,lastVisible:last.bottom<=r.bottom,overflow:getComputedStyle(el).overflowY};
        });
        assert.deepEqual(check,{horizontal:false,within:true,lastVisible:true,overflow:'auto'});
        await viewport.locator('.interface-list summary').click();await viewport.locator('.interface-list summary').click();
        await page.screenshot({path:'.research/scroll-'+width+'-'+(dark?'dark':'light')+'.png'});
        console.log(width,height,dark?'dark':'light','wheel, bottom, metrics, card refresh, collapse passed');
    }

} finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
