const { chromium } = require(process.argv[2] || "playwright-core");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const path = require("node:path");
// Exercises an isolated MeshCentral instance with synthetic records.
const fixtureURL = new URL(
  process.env.FIXTURE_URL || "https://127.0.0.1:49182/",
);
if (
  fixtureURL.hostname !== "127.0.0.1" ||
  Number(fixtureURL.port) < 49100 ||
  Number(fixtureURL.port) > 49999
)
  throw Error("Use an isolated loopback test server on ports 49100–49999");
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
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error("Page error:", error.message);
  });
  page.setDefaultTimeout(12000);
  const formPassword = "FixtureOnly-Local123!";
  const checks = [];
  try {
    const pageResponse = await page.goto(
      process.env.FIXTURE_URL || "https://127.0.0.1:49172/",
      { waitUntil: "commit" },
    );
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
    let row = page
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
    await row.getByText(require("../release-config.json").version, { exact: true }).waitFor();
    await row.locator("select").selectOption("reload");
    await page.locator("#idx_dlgOkButton").click();
    await page.reload();
    await page.waitForFunction(
      () =>
        pluginHandler && pluginHandler.performance && meshserver.State === 2,
    );
    await page.evaluate(() => {
      if (!Object.values(meshes).some((m) => m.name === "History validation"))
        meshserver.send({
          action: "createmesh",
          meshname: "History validation",
          meshtype: 3,
        });
    });
    await page.waitForFunction(() =>
      Object.values(meshes).some((m) => m.name === "History validation"),
    );
    await page.evaluate(() => {
      const mesh = Object.values(meshes).find(
        (m) => m.name === "History validation",
      );
      if (!nodes.some((n) => n.name === "History synthetic offline"))
        meshserver.send({
          action: "addlocaldevice",
          meshid: mesh._id,
          devicename: "History synthetic offline",
          hostname: "127.0.0.254",
          type: 4,
        });
    });
    await page.waitForFunction(() =>
      nodes.some((n) => n.name === "History synthetic offline"),
    );
    const node = await page.evaluate(
      () => nodes.find((n) => n.name === "History synthetic offline")._id,
    );
    require("node:child_process").execFileSync(
      process.execPath,
      [
        "scripts/history-seed.js",
        path.resolve(
          process.env.HISTORY_DATA_DIR ||
            ".research/scroll-data/performance-history",
        ),
        node,
      ],
      { stdio: "inherit" },
    );
    await page.evaluate((node) => gotoDevice(node, 19), node);
    await page.waitForTimeout(600);
    await page.evaluate(() =>
      pluginHandler.callPluginPage(
        "meshPerformance",
        document.getElementById("p19ph-meshPerformance"),
      ),
    );
    await page.waitForTimeout(400);
    const mode = page.locator(
      '#meshPerformance select[aria-label="Live / History"]',
    );
    await mode.selectOption("history");
    await page.waitForTimeout(1500);
    assert.equal(await mode.inputValue(), "history");
    await page
      .locator("#meshPerformance .history-section .detail")
      .first()
      .filter({ hasText: "Min" })
      .waitFor();
    console.log(
      "History text",
      await page.locator("#meshPerformance .history-section").innerText(),
    );
    for (const lang of ["en", "ru"]) {
      await page.evaluate((lang) => {
        userinfo.lang = lang;
        pluginHandler.performance.onWebUIStartupEnd();
        pluginHandler.performance.onDeviceRefreshEnd();
      }, lang);
      await page.waitForTimeout(900);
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
          await page.waitForTimeout(1100);
          const viewport = page.locator("#meshPerformance .viewport");
          await viewport.evaluate((el) => (el.scrollTop = 300));
          await page.waitForTimeout(50);
          const scrollBefore = await viewport.evaluate((el) => el.scrollTop);
          await page.waitForTimeout(3100);
          assert.equal(
            await viewport.evaluate((el) => el.scrollTop),
            scrollBefore,
          );
          const overflow = await viewport.evaluate(
            (el) => el.scrollWidth > el.clientWidth,
          );
          assert.equal(overflow, false);
          await viewport.evaluate((el) => (el.scrollTop = 0));
          if (lang === "en" && width === 1280)
            await page.screenshot({
              path:
                ".research/history-native-" +
                (dark ? "dark" : "light") +
                ".png",
            });
          if (width === 1280 && !dark) {
            await viewport.evaluate((el) => (el.scrollTop = 150));
            await page.waitForTimeout(50);
            const before = await viewport.evaluate((el) => el.scrollTop);
            await page.evaluate(() => gotoDevice(currentNode._id, 19, true));
            await page.waitForTimeout(600);
            assert.equal(
              await viewport.evaluate((el) => el.scrollTop),
              before,
              "native device-card refresh retains History scroll",
            );
          }
          console.log(
            "History native",
            lang,
            dark ? "dark" : "light",
            width,
            "scroll retained",
          );
        }
    }
    await page.goto(
      new URL("pluginadmin.ashx?pin=performance", process.env.FIXTURE_URL).href,
    );
    await page.waitForSelector("#form");
    console.log("Settings available");
    await page.screenshot({
      path: ".research/settings-native.png",
      fullPage: true,
    });
    const denied = await page.request.post(
      new URL("pluginadmin.ashx?pin=performance", process.env.FIXTURE_URL).href,
      { form: { action: "save", settings: "{}" } },
    );
    assert.equal(denied.status(), 403);
    await page.locator("#save").click();
    await page.waitForSelector("#form");
    console.log("Settings saved through native admin route");
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#backup").click();
    const download = await downloadPromise;
    await download.saveAs(".research/history-ui-backup.sqlite");
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(".research/history-ui-backup.sqlite", {
      readOnly: true,
    });
    assert.ok(db.prepare("SELECT count(*) n FROM raw").get().n > 0);
    db.close();
    console.log("Native Settings backup downloaded and verified");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
