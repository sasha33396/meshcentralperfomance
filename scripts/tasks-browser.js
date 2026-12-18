const { chromium } = require(process.argv[2] || "playwright-core");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const path = require("node:path");
const fixtureURL = new URL(
  process.env.FIXTURE_URL || "https://127.0.0.1:49182/",
);
if (
  fixtureURL.hostname !== "127.0.0.1" ||
  Number(fixtureURL.port) < 49100 ||
  Number(fixtureURL.port) > 49999
)
  throw Error("Use an isolated loopback test server on ports 49100-49999");
(async () => {
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    args: ["--ignore-certificate-errors", "--no-proxy-server"],
  });
  const page = await browser.newPage({
    ignoreHTTPSErrors: true,
    locale: "en-US",
    viewport: { width: 1600, height: 1000 },
  });
  const errors = [];
  let queries = 0;
  page.on("websocket", (ws) =>
    ws.on("framesent", (frame) => {
      try {
        if (JSON.parse(frame.payload).op === "dashboard-query") queries++;
      } catch {}
    }),
  );
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error("Page error:", error.message);
  });
  page.setDefaultTimeout(12000);
  const formPassword = "FixtureOnly-Local123!";
  const checks = [];
  try {
    const pageResponse = await page.goto(fixtureURL.href, {
      waitUntil: "commit",
    });
    console.log("Fixture navigation HTTP " + pageResponse.status());
    await page
      .locator("#username, #MainMenuMyServer, #LeftMenuMyServer")
      .filter({ visible: true })
      .first()
      .waitFor();
    if (await page.locator("#username").isVisible()) {
      const create = page.locator("#newAccountDiv a");
      if (process.env.CREATE_FIXTURE_ACCOUNT && (await create.isVisible())) {
        await create.click();
        await page.locator("#ausername").fill("upgrade-fixture");
        await page.locator("#aemail").fill("fixture@example.com");
        await page.locator("#apassword1").fill(formPassword);
        await page.locator("#apassword2").fill(formPassword);
        await page.locator("#apassword2").press("Tab");
        await page.locator("#createButton").click();
        await page
          .locator("#username, #MainMenuMyServer, #LeftMenuMyServer")
          .filter({ visible: true })
          .first()
          .waitFor();
      }
      if (await page.locator("#username").isVisible()) {
        await page.locator("#username").fill("upgrade-fixture");
        await page.locator("#password").fill(formPassword);
        await page.locator("#password").press("Tab");
        await page.locator("#loginButton").click();
      }
    }
    async function openPlugins() {
      await page
        .locator("#MainMenuMyServer:visible, #LeftMenuMyServer:visible")
        .first()
        .click();
      await page.locator("#ServerPlugins").click();
    }

    await openPlugins();
    const row = page
      .locator("#p42tbl .p42tblRow")
      .filter({ hasText: "MeshCentral Performance Monitor" });
    if (await row.count()) {
      await row.locator("select").selectOption("disable");
      await page.locator("#idx_dlgOkButton").click();
      await row.locator("select").selectOption("delete");
      await page.locator("#idx_dlgOkButton").click();
      await row.waitFor({ state: "detached" });
    }
    await page.locator('input[value="Download Plugin"]').click();
    await page
      .locator("#pluginurlinput")
      .fill("http://127.0.0.1:49173/config.json");
    await page.locator("#idx_dlgOkButton").click();
    await row.locator("select").selectOption("install");
    await page.locator("#idx_dlgOkButton").click();
    await row
      .locator("td")
      .nth(5)
      .getByText(require("../release-config.json").version, { exact: true })
      .waitFor();
    await row.locator("select").selectOption("reload");
    await page.locator("#idx_dlgOkButton").click();
    await page.waitForTimeout(500);
    await page.reload();
    await page.waitForLoadState("load");
    await page.waitForFunction(
      () =>
        typeof pluginHandler !== "undefined" &&
        pluginHandler.performance &&
        meshserver.State === 2,
    );
    const id = await page.evaluate(
      () => nodes.find((n) => n.name === "Synthetic PC 000")._id,
    );
    await page.evaluate((id) => gotoDevice(id, 19), id);
    await page.waitForTimeout(500);
    await page.evaluate(() =>
      pluginHandler.callPluginPage(
        "meshPerformance",
        document.getElementById("p19ph-meshPerformance"),
      ),
    );
    const host = page.locator("#meshPerformance"),
      mode = host.getByLabel("Live / History"),
      section = host.locator(".tasks-section");
    await mode.selectOption("processes");
    await page.waitForFunction(
      () => pluginHandler.performance.state.taskUI.data?.rows.length === 500,
    );
    assert.equal(await section.locator("tbody tr").count(), 500);
    await page.waitForFunction(
      () => pluginHandler.performance.state.taskUI.data?.rows[0].cpu !== null,
    );
    await section.getByLabel("Search name / PID").fill("workload 010");
    assert.equal(await section.locator("tbody tr").count(), 1);
    await section
      .getByRole("button", { name: "Synthetic workload 010.exe", exact: true })
      .click();
    await page.waitForTimeout(5500);
    assert.ok(
      await page.evaluate(
        () => pluginHandler.performance.state.taskUI.history.length >= 2,
      ),
    );
    await section.getByLabel("Search name / PID").fill("");
    await section.getByLabel("TOP", { exact: true }).selectOption("cpu");
    assert.equal(await section.locator("tbody tr").count(), 10);
    await section.getByLabel("TOP", { exact: true }).selectOption("all");
    const identityCheck=await page.evaluate(()=>{
      const s=pluginHandler.performance.state,t=s.taskUI,original=t.data;
      const selected=original.rows.find(r=>r.pid+':'+r.created===t.selected);
      s.taskAccept({nodeid:s.node,kind:'processes',status:'online',data:{...original,timestamp:Date.now()+1,rows:original.rows.filter(r=>r.pid!==selected.pid)}});
      const ended=t.history.at(-1).cpu===null&&t.history.at(-1).workingSet===null&&t.selected===selected.pid+':'+selected.created;
      s.taskAccept({nodeid:s.node,kind:'processes',status:'online',data:{...original,timestamp:Date.now()+2,rows:[...original.rows.filter(r=>r.pid!==selected.pid),{...selected,created:'2:ffff',cpu:99}]}});
      return ended&&t.history.at(-1).cpu===null&&t.selected===selected.pid+':'+selected.created;
    });
    assert.ok(identityCheck,'Ended process retains gaps and does not inherit reused PID values');
    await page.waitForFunction(()=>pluginHandler.performance.state.taskUI.data?.rows.some(r=>r.pid===1010&&r.created==='1:a'));
    await section.getByText("Pause", { exact: true }).click();
    await page.waitForTimeout(500);
    const counts = () =>
      JSON.parse(fs.readFileSync(".research/task-transport-counts.json"));
    const before = counts().processes;
    await page.waitForTimeout(6000);
    assert.equal(counts().processes, before);
    await section.getByText("Refresh", { exact: true }).click();
    await page.waitForTimeout(6500);
    assert.equal(
      counts().processes,
      before + 1,
      "Paused manual refresh performs one shared sample",
    );
    await section.getByText("Resume", { exact: true }).click();
    await page.waitForTimeout(600);
    const scroller = host.locator(".viewport");
    await scroller.evaluate((el) => (el.scrollTop = 120));
    await page.waitForTimeout(50);
    const scroll = await scroller.evaluate((el) => el.scrollTop);
    const selected = await page.evaluate(
      () => pluginHandler.performance.state.taskUI.selected,
    );
    const subscriptions = counts().processes;
    await page.evaluate(() => gotoDevice(currentNode._id, 19, true));
    await page.waitForTimeout(600);
    assert.equal(await scroller.evaluate((el) => el.scrollTop), scroll);
    assert.equal(
      await page.evaluate(
        () => pluginHandler.performance.state.taskUI.selected,
      ),
      selected,
    );
    assert.ok(counts().processes <= subscriptions + 1);
    await scroller.evaluate((el) => (el.scrollTop = 0));
    for (const dark of [false, true])
      for (const [width, height] of [
        [1280, 720],
        [1920, 1080],
        [2560, 1440],
      ]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(
          (dark) => document.body.classList.toggle("night", dark),
          dark,
        );
        await page.waitForTimeout(400);
        assert.equal(
          await scroller.evaluate((el) => el.scrollWidth > el.clientWidth),
          false,
        );
        await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight));
        assert.ok(await section.locator("tbody tr").last().isVisible());
        await scroller.evaluate((el) => (el.scrollTop = 0));
        if (width === 1280)
          await page.screenshot({
            path: ".research/processes-" + (dark ? "dark" : "light") + ".png",
          });
        console.log(
          "Native Processes",
          width,
          height,
          dark ? "dark" : "light",
          "passed",
        );
      }
    await mode.selectOption("services");
    await page.waitForFunction(
      () => pluginHandler.performance.state.taskUI.data?.rows.length === 120,
    );
    assert.equal(await section.locator("tbody tr").count(), 120);
    await section.getByLabel("State", { exact: true }).selectOption("4");
    assert.equal(await section.locator("tbody tr").count(), 24);
    await section.getByLabel("Startup", { exact: true }).selectOption("auto");
    assert.ok((await section.locator("tbody tr").count()) > 0);
    await section.getByLabel("State", { exact: true }).selectOption("");
    await section.getByLabel("Startup", { exact: true }).selectOption("");
    await section
      .getByRole("button", { name: "Important SyntheticSvc000", exact: true })
      .click();
    await section.getByText("Important only", { exact: true }).click();
    assert.equal(await section.locator("tbody tr").count(), 1);
    await section.getByText("Important only", { exact: true }).click();
    for (const dark of [false, true]) {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.evaluate(
        (dark) => document.body.classList.toggle("night", dark),
        dark,
      );
      await page.waitForTimeout(400);
      await page.screenshot({
        path: ".research/services-" + (dark ? "dark" : "light") + ".png",
      });
    }
    await section.getByText("Refresh configuration", { exact: true }).click();
    await page.waitForTimeout(700);
    await mode.selectOption("history");
    await page.waitForTimeout(700);
    assert.ok(await host.locator(".history-section").isVisible());
    await mode.selectOption("live");
    await page.waitForTimeout(700);
    assert.ok(await host.locator(".cards").first().isVisible());
    await mode.selectOption("processes");
    await page.waitForFunction(()=>pluginHandler.performance.state.taskUI.data?.rows.length===500);
    const secondContext=await browser.newContext({ignoreHTTPSErrors:true,storageState:await page.context().storageState()});
    const second=await secondContext.newPage();
    await second.goto(fixtureURL.href);await second.waitForFunction(()=>typeof pluginHandler!=='undefined'&&meshserver.State===2);
    await second.evaluate(id=>gotoDevice(id,19),id);await second.waitForTimeout(500);
    await second.evaluate(()=>pluginHandler.callPluginPage('meshPerformance',document.getElementById('p19ph-meshPerformance')));
    await second.locator('#meshPerformance').getByLabel('Live / History').selectOption('processes');
    await second.waitForFunction(()=>pluginHandler.performance.state.taskUI.data?.rows.length===500);
    const sharedBefore=counts().processes;await page.waitForTimeout(6200);assert.ok(counts().processes-sharedBefore>=1&&counts().processes-sharedBefore<=2,'Two native sessions share one 5-second transport stream');
    await secondContext.close();await mode.selectOption('history');await page.waitForTimeout(500);const stopped=counts().processes;await page.waitForTimeout(6000);assert.equal(counts().processes,stopped,'No process collection after both views close');
    console.log('Native two-session sharing and final-view cleanup passed');
    await page.evaluate(() => {
      userinfo.lang = "ru";
      pluginHandler.performance.onWebUIStartupEnd();
      pluginHandler.performance.onDeviceRefreshEnd();
    });
    await page.waitForTimeout(500);
    await mode.selectOption("processes");
    await section.getByLabel("Поиск имени / PID").waitFor();
    await section.getByText("Пауза", { exact: true }).click();
    await page.evaluate(() => go(1));
    await page.locator("#performanceOverviewLaunch").click();
    await page.locator("#performanceOverview tbody tr").first().waitFor();
    console.log(
      "Native RU/EN, Live/History/Overview/EventLog coexistence passed",
    );
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error(
      await page.evaluate(() => ({
        node: pluginHandler.performance.state.node,
        view: xxcurrentView,
        task: pluginHandler.performance.state.taskUI,
        connection: pluginHandler.performance.state.taskConnection,
        expectedNode: nodes.find((n) => n.name === "Synthetic PC 000")?._id,
        section: document
          .getElementById("meshPerformance")
          ?.shadowRoot?.querySelector(".tasks-section")
          ?.textContent?.slice(0, 350),
      })),
    );
    throw error;
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
