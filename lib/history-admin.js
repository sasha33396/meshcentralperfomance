"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DEFAULTS, settings } = require("./history-policy");
module.exports = function admin(history, ph) {
  const tokens = new Map();
  const gp = () => ph.parent?.webserver;
  function allowed(req, user, permission = "can_manage_settings") {
    const current = gp()?.users?.[user?._id];
    if (
      !current ||
      current.domain !== req.xdomain?.id ||
      current.domain !== user.domain
    )
      return false;
    return (
      current.siteadmin >>> 0 === 0xffffffff ||
      ph.checkPluginPermission?.(current, "performance", permission) === true
    );
  }
  function reply(res, status, text) {
    res.status(status).send(text);
  }
  async function handle(req, res, user) {
    if (!allowed(req, user)) return reply(res, 403, "Access denied");
    if (!history?.store)
      return reply(
        res,
        503,
        "History unavailable. Live remains available. " +
          (history?.error || "Storage is starting"),
      );
    if (req.query.download) {
      if (
        user.domain !== "" ||
        user.siteadmin >>> 0 !== 0xffffffff ||
        !/^backup-\d+\.sqlite$/.test(req.query.download)
      )
        return reply(res, 403, "Access denied");
      const file = path.join(
        ph.parent.datapath,
        "performance-history",
        req.query.download,
      );
      if (!fs.existsSync(file)) return reply(res, 404, "Backup not found");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="' + req.query.download + '"',
      );
      res.setHeader("Content-Type", "application/vnd.sqlite3");
      fs.createReadStream(file)
        .on("error", () => res.destroy())
        .pipe(res);
      return;
    }
    if (req.method === "POST") {
      const token = tokens.get(req.body?.csrf);
      if (!token || token.user !== user._id || token.expires < Date.now())
        return reply(res, 403, "Expired form; reload settings");
      tokens.delete(req.body.csrf);
      try {
        if (req.body.action === "backup") {
          if (user.domain !== "" || user.siteadmin >>> 0 !== 0xffffffff)
            throw Error(
              "Full root-domain administrator required for whole-database backup",
            );
          const result = await history.store.call("backup");
          res.redirect(
            "pluginadmin.ashx?pin=performance&download=" + result.name,
          );
          return;
        }
        const value = settings(JSON.parse(req.body.settings), user.domain);
        const globalLimit =
          history.policies.get("")?.maxBytes || DEFAULTS.maxBytes;
        if (user.domain !== "" && value.maxBytes !== globalLimit)
          throw Error(
            "The shared database limit is managed in the root domain",
          );
        if (!allowed(req, user)) return reply(res, 403, "Access denied");
        const saved = await history.store.call("save", {
          domain: user.domain,
          actor: user._id,
          settings: value,
          revision: Number(req.body.revision),
        });
        history.policies.set(user.domain, saved);
        history.discovery = 0;
        res.redirect("pluginadmin.ashx?pin=performance");
        return;
      } catch (error) {
        return reply(res, 400, String(error.message));
      }
    }
    const nodes = await new Promise((resolve, reject) =>
      ph.parent.db.GetAllType("node", (error, rows) =>
        error ? reject(error) : resolve(rows),
      ),
    );
    const policy = history.policies.get(user.domain) || {
      ...DEFAULTS,
      revision: 0,
    };
    const effectivePolicy = {
      ...policy,
      maxBytes: history.policies.get("")?.maxBytes || DEFAULTS.maxBytes,
    };
    const storage = await history.store.call("status");
    if (!allowed(req, user)) return reply(res, 403, "Access denied");
    for (const [key, value] of tokens)
      if (value.expires < Date.now()) tokens.delete(key);
    if (tokens.size >= 1000) tokens.delete(tokens.keys().next().value);
    const csrf = crypto.randomBytes(24).toString("hex");
    tokens.set(csrf, { user: user._id, expires: Date.now() + 900000 });
    const groups = Object.values(gp().meshes || {})
      .filter((mesh) => mesh.domain === user.domain)
      .map((mesh) => ({ id: mesh._id, name: mesh.name }));
    const devices = nodes
      .filter((node) => node.domain === user.domain)
      .map((node) => ({ id: node._id, name: node.name }));
    const view = {
      policy: effectivePolicy,
      globalSettingsReadOnly: user.domain !== "",
      storage: {
        ...storage,
        queue: history.store.queue.length,
        writeFailures: history.store.failures,
      },
      statistics: history.stats,
      errors: history.errors.filter((error) =>
        error.node.startsWith("node/" + user.domain + "/"),
      ),
      groups,
      devices,
      csrf,
      lang: user.lang || "en",
    };
    const html = fs
      .readFileSync(path.join(__dirname, "../views/settings.html"), "utf8")
      .replace('"__PERFORMANCE_SETTINGS_DATA__"', () =>
        JSON.stringify(view).replace(/</g, "\\u003c"),
      );
    res.setHeader("Cache-Control", "no-store");
    res.send(html);
  }
  return (req, res, user) =>
    handle(req, res, user).catch((error) =>
      reply(res, 503, "History settings unavailable: " + error.message),
    );
};
