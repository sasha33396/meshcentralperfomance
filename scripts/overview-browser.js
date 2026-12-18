const { chromium } = require(process.argv[2] || 'playwright-core');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const fixtureURL = new URL(process.env.FIXTURE_URL || 'https://127.0.0.1:49182/');
if (fixtureURL.hostname !== '127.0.0.1' || Number(fixtureURL.port) < 49100 || Number(fixtureURL.port) > 49999) throw Error('Use an isolated loopback test server on ports 49100-49999');
(async () => {
    const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
        args: ['--ignore-certificate-errors', '--no-proxy-server'] });
    const page = await browser.newPage({ ignoreHTTPSErrors: true, locale: 'en-US', viewport: { width: 1600, height: 1000 } });
    const errors = []; let queries=0; page.on('websocket',ws=>ws.on('framesent',frame=>{try{if(JSON.parse(frame.payload).op==='dashboard-query')queries++;}catch{}}));
    page.on('pageerror', error => { errors.push(error.message); console.error('Page error:', error.message); });
    page.setDefaultTimeout(12000);
    const formPassword = 'FixtureOnly-Local123!';
    const checks = [];
    try {
        const pageResponse = await page.goto(fixtureURL.href, { waitUntil: 'commit' });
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

        await openPlugins();
        const row=page.locator('#p42tbl .p42tblRow').filter({hasText:'MeshCentral Performance Monitor'});
        if(await row.count()){await row.locator('select').selectOption('disable');await page.locator('#idx_dlgOkButton').click();await row.locator('select').selectOption('delete');await page.locator('#idx_dlgOkButton').click();await row.waitFor({state:'detached'});}
        await page.locator('input[value="Download Plugin"]').click();await page.locator('#pluginurlinput').fill('http://127.0.0.1:49173/config.json');await page.locator('#idx_dlgOkButton').click();await row.locator('select').selectOption('install');await page.locator('#idx_dlgOkButton').click();await row.getByText(require('../release-config.json').version,{exact:true}).waitFor();await row.locator('select').selectOption('reload');await page.locator('#idx_dlgOkButton').click();await page.waitForTimeout(500);await page.reload();
        await page.waitForFunction(()=>pluginHandler && pluginHandler.performance && meshserver.State===2);
        await page.evaluate(()=>{if(!Object.values(meshes).some(m=>m.name==='Overview synthetic'))meshserver.send({action:'createmesh',meshname:'Overview synthetic',meshtype:3});});
        await page.waitForFunction(()=>Object.values(meshes).some(m=>m.name==='Overview synthetic'));
        await page.evaluate(()=>{const mesh=Object.values(meshes).find(m=>m.name==='Overview synthetic');for(let i=0;i<55;i++){const name='Synthetic PC '+String(i).padStart(3,'0');if(!nodes.some(n=>n.name===name))meshserver.send({action:'addlocaldevice',meshid:mesh._id,devicename:name,hostname:'127.0.0.254',type:4});}});
        await page.waitForFunction(()=>nodes.filter(n=>n.name.startsWith('Synthetic PC')).length===55);
        const ids=await page.evaluate(()=>nodes.filter(n=>n.name.startsWith('Synthetic PC')).map(n=>n._id));
        fs.writeFileSync('.research/overview-test-ids.json',JSON.stringify(ids));
        require('node:child_process').execFileSync(process.execPath,['scripts/overview-seed.js',path.resolve('.research/scroll-data/performance-history'),'.research/overview-test-ids.json'],{stdio:'inherit'});
        await page.evaluate(()=>go(1));await page.locator('#performanceOverviewLaunch').click();await page.waitForTimeout(1400);
        const host=page.locator('#performanceOverview');await host.locator('tbody tr').first().waitFor();assert.equal(await host.locator('tbody tr').count(),25);
        for(const dark of [false,true])for(const [width,height]of [[1280,720],[1920,1080],[2560,1440]]){
            await page.setViewportSize({width,height});await page.evaluate(dark=>document.body.classList.toggle('night',dark),dark);await host.getByText(dark?'Refresh':'Refresh',{exact:true}).click();await page.waitForTimeout(900);
            const scroller=host.locator('.scroll');assert.equal(await scroller.evaluate(el=>el.scrollWidth>el.clientWidth),false);await scroller.evaluate(el=>el.scrollTop=150);await page.waitForTimeout(50);const before=await scroller.evaluate(el=>el.scrollTop);
            const first=await host.locator('tbody tr').first().elementHandle();await host.getByText('Refresh',{exact:true}).click();await page.waitForTimeout(900);assert.ok(await first.evaluate(el=>el.isConnected));assert.equal(await scroller.evaluate(el=>el.scrollTop),before);
            await scroller.evaluate(el=>el.scrollTop=0);if(width===1280)await page.screenshot({path:'.research/overview-'+(dark?'dark':'light')+'.png'});
            console.log('Overview native',width,height,dark?'dark':'light','passed');
        }
        await host.getByLabel('Search computers').fill('Synthetic PC 054');await page.waitForTimeout(1000);assert.equal(await host.locator('tbody tr').count(),1);
        await host.getByLabel('Search computers').fill('');await page.waitForTimeout(1000);
        await host.getByLabel('Page size').selectOption('50');await page.waitForTimeout(1000);assert.equal(await host.locator('tbody tr').count(),50);
        await host.getByText('Next',{exact:true}).click();await page.waitForTimeout(1000);assert.ok(await host.locator('tbody tr').count()<25);
        await host.locator('tbody tr td button').first().click();await page.waitForTimeout(600);assert.ok(await page.locator('#meshPerformance').isVisible());
        await page.evaluate(()=>{go(1);userinfo.lang='ru';pluginHandler.performance.overviewStartup();});
        await page.locator('#performanceOverviewLaunch').click();await host.getByLabel('Поиск компьютера').waitFor();await host.getByText('Обновить',{exact:true}).click();await page.waitForTimeout(1000);
        assert.ok(await host.getByText('Доступно',{exact:true}).isVisible());
        await host.getByText('Закрыть',{exact:true}).click();const closedQueries=queries;
        await page.waitForTimeout(31000);assert.equal(queries,closedQueries,'Closed dashboard must not poll');
        await page.locator('#performanceOverviewLaunch').click();await page.waitForTimeout(1000);
        await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));});const hiddenQueries=queries;
        await page.waitForTimeout(31000);assert.equal(queries,hiddenQueries,'Hidden dashboard must not poll');
        await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
        assert.deepEqual(errors,[]);console.log('Native RU/EN, keyed DOM, close/hidden polling checks passed');
    }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
