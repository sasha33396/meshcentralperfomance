"use strict";
const { parentPort, workerData } = require("node:worker_threads");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync, backup } = require("node:sqlite");
const { DEFAULTS, flatten } = require("./history-policy");
const DAY = 86400000;
fs.mkdirSync(workerData.directory, { recursive: true });
const file = path.join(workerData.directory, "history.sqlite");
const db = new DatabaseSync(file);
db.exec(
  "PRAGMA busy_timeout=1000; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA temp_store=MEMORY; PRAGMA cache_size=-8192;",
);
const version = db.prepare("PRAGMA user_version").get().user_version;
if (version > 2) throw Error("History schema is newer than this plugin");
if (version === 0)
  db.exec(`BEGIN IMMEDIATE;
 CREATE TABLE settings(domain TEXT PRIMARY KEY,revision INTEGER NOT NULL,value TEXT NOT NULL);
 CREATE TABLE raw(node TEXT NOT NULL,time INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(node,time)) WITHOUT ROWID;
 CREATE INDEX raw_time ON raw(time);
 CREATE TABLE aggregate(level INTEGER NOT NULL,node TEXT NOT NULL,category TEXT NOT NULL,entity TEXT NOT NULL,metric TEXT NOT NULL,time INTEGER NOT NULL,
 n INTEGER NOT NULL,total REAL NOT NULL,minimum REAL NOT NULL,maximum REAL NOT NULL,first INTEGER NOT NULL,last INTEGER NOT NULL,coverage REAL NOT NULL,
 PRIMARY KEY(level,node,category,entity,metric,time)) WITHOUT ROWID;
 CREATE INDEX aggregate_time ON aggregate(level,time);
 CREATE TABLE entity(node TEXT NOT NULL,category TEXT NOT NULL,id TEXT NOT NULL,name TEXT NOT NULL,last INTEGER NOT NULL,PRIMARY KEY(node,category,id)) WITHOUT ROWID;
 CREATE TABLE audit(time INTEGER NOT NULL,domain TEXT NOT NULL,actor TEXT NOT NULL,operation TEXT NOT NULL,detail TEXT NOT NULL);
 PRAGMA user_version=1; COMMIT;`);
// Additive migration keeps all raw samples, aggregates, policies and audit records.
if(version<2)db.exec(`BEGIN IMMEDIATE;
 CREATE TABLE latest(node TEXT PRIMARY KEY,time INTEGER NOT NULL,payload TEXT NOT NULL) WITHOUT ROWID;
 INSERT INTO latest SELECT r.node,r.time,r.payload FROM raw r JOIN (SELECT node,MAX(time) time FROM raw GROUP BY node) newest ON r.node=newest.node AND r.time=newest.time;
 PRAGMA user_version=2; COMMIT;`);
const policies = new Map(
  db
    .prepare("SELECT * FROM settings")
    .all()
    .map((row) => [
      row.domain,
      { ...DEFAULTS, ...JSON.parse(row.value), revision: row.revision },
    ]),
);
const statements = new Map();
function sql(text) {
  if (!statements.has(text)) statements.set(text, db.prepare(text));
  return statements.get(text);
}
function transaction(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
function sizes() {
  const size = (suffix) => {
    try {
      return fs.statSync(file + suffix).size;
    } catch (e) {
      if (e.code === "ENOENT") return 0;
      throw e;
    }
  };
  const backups = fs
    .readdirSync(workerData.directory)
    .filter((name) => name.startsWith("backup-") && name.endsWith(".sqlite"))
    .reduce(
      (n, name) => n + fs.statSync(path.join(workerData.directory, name)).size,
      0,
    );
  return {
    databaseBytes: size(""),
    walBytes: size("-wal"),
    sharedBytes: size("-shm"),
    backupBytes: backups,
  };
}
function budget() {
  return policies.get("")?.maxBytes || DEFAULTS.maxBytes;
}
function capacity(reserve = 0) {
  const disk = fs.statfsSync(workerData.directory);
  return (
    disk.bavail * disk.bsize > reserve + 16 * 1024 ** 2 &&
    Object.values(sizes()).reduce((a, b) => a + b, 0) + reserve < budget()
  );
}
let status = "ready",
  lastError = null,
  lastAggregation = null,
  lastCleanup = null;
function write(batch) {
  // Reserve room for a WAL transaction and aggregate expansion before accepting a batch.
  if (
    !capacity(Buffer.byteLength(JSON.stringify(batch)) * 30 + 2 * 1024 ** 2)
  ) {
    status = "storage-limit";
    throw Error("Storage limit reached; history writes paused");
  }
  db.exec("PRAGMA max_page_count=" + Math.floor(budget() / 2 / 4096));
  transaction(() => {
    for (const { node, sample, interval, categories } of batch) {
      const inserted = sql("INSERT OR IGNORE INTO raw VALUES(?,?,?)").run(
        node,
        sample.timestamp,
        JSON.stringify({ ...sample, _interval: interval }),
      );
      if (!inserted.changes) continue;
      const prior=sql('SELECT time,payload FROM latest WHERE node=?').get(node);
      const threshold=policies.get(node.split('/')[1])?.loadHigh ?? DEFAULTS.loadHigh;
      const summary=require('./overview').summarize(sample), old=prior && JSON.parse(prior.payload), oldSummary=old && require('./overview').summarize(old);
      const since={};
      for(const key of ['cpu','ram','disk'])since[key]=summary[key]!=null && summary[key]>=threshold ?
        old?._overview?.threshold===threshold && oldSummary[key]>=threshold && sample.timestamp-prior.time<=interval*2500 ? old._overview.since[key] || sample.timestamp : sample.timestamp : null;
      sql('INSERT INTO latest VALUES(?,?,?) ON CONFLICT(node) DO UPDATE SET time=excluded.time,payload=excluded.payload WHERE excluded.time>latest.time')
        .run(node,sample.timestamp,JSON.stringify({...sample,_overview:{threshold,since}}));
      for (const [category, entity, metric, value, name] of flatten(
        sample,
        categories,
      )) {
        sql(
          "INSERT INTO entity VALUES(?,?,?,?,?) ON CONFLICT(node,category,id) DO UPDATE SET name=excluded.name,last=MAX(last,excluded.last)",
        ).run(node, category, entity, name, sample.timestamp);
        for (const level of [300000, 3600000]) {
          const bucket = Math.floor(sample.timestamp / level) * level;
          sql(`INSERT INTO aggregate VALUES(?,?,?,?,?,?,1,?,?,?,?,?,?)
                     ON CONFLICT(level,node,category,entity,metric,time) DO UPDATE SET n=n+1,total=total+excluded.total,
                     minimum=MIN(minimum,excluded.minimum),maximum=MAX(maximum,excluded.maximum),first=MIN(first,excluded.first),last=MAX(last,excluded.last),coverage=MIN(level,coverage+excluded.coverage)`).run(
            level,
            node,
            category,
            entity,
            metric,
            bucket,
            value,
            value,
            value,
            sample.timestamp,
            sample.timestamp,
            Math.min(interval * 1000, level),
          );
        }
      }
    }
  });
  lastAggregation = Date.now();
  status = "ready";
  lastError = null;
}
function clean(now) {
  // Each sample and both aggregate levels commit together before raw deletion.
  const deadline = Date.now() + 750;
  for (const [domain, policy] of policies) {
    const prefix = "node/" + domain + "/";
    for (let batch = 0; batch < 100 && Date.now() < deadline; batch++) {
      let changes = 0;
      transaction(() => {
        changes += Number(
          sql(
            "DELETE FROM raw WHERE (node,time) IN (SELECT node,time FROM raw WHERE substr(node,1,?)=? AND time<? LIMIT 500)",
          ).run(prefix.length, prefix, now - policy.rawDays * DAY).changes,
        );
        for (const [level, days] of [
          [300000, policy.fiveDays],
          [3600000, policy.hourDays],
        ]) {
          changes += Number(
            sql(`DELETE FROM aggregate WHERE (level,node,category,entity,metric,time) IN
            (SELECT level,node,category,entity,metric,time FROM aggregate WHERE level=? AND substr(node,1,?)=? AND time<? LIMIT 2000)`).run(
              level,
              prefix.length,
              prefix,
              now - days * DAY,
            ).changes,
          );
        }
      });
      if (!changes) break;
    }
  }
  db.exec("PRAGMA wal_checkpoint(PASSIVE)");
  lastCleanup = now;
  if (status === "storage-limit" && capacity(4 * 1024 ** 2)) status = "ready";
}
function query({
  node,
  start,
  end,
  resolution,
  category: filterCategory,
  entity: filterEntity,
  metric: filterMetric,
}) {
  const known = sql(
    "SELECT category,id,name,last FROM entity WHERE node=? ORDER BY category,id LIMIT 512",
  ).all(node);
  if (
    !known.some(
      (item) => item.category === filterCategory && item.id === filterEntity,
    )
  )
    filterEntity =
      known.find((item) => item.category === filterCategory)?.id || "";
  const policy = policies.get(node.split("/")[1]) || DEFAULTS;
  const level =
    resolution ??
    (start >= Date.now() - policy.rawDays * DAY && end - start <= DAY
      ? 0
      : start >= Date.now() - policy.fiveDays * DAY && end - start <= 30 * DAY
        ? 300000
        : 3600000);
  const span = Math.max(level || 1, Math.ceil((end - start) / 1199));
  const series = new Map();
  function append(
    category,
    entity,
    metric,
    time,
    min,
    max,
    sum,
    count,
    first,
    last,
    coverage,
  ) {
    if (
      category !== filterCategory ||
      entity !== filterEntity ||
      metric !== filterMetric
    )
      return;
    const id = JSON.stringify([category, entity, metric]);
    if (!series.has(id))
      series.set(id, { category, entity, metric, points: new Map() });
    const target = series.get(id).points,
      bucket = Math.floor((time - start) / span);
    if (!target.has(bucket))
      target.set(bucket, {
        time: start + bucket * span,
        min,
        max,
        sum,
        count,
        first,
        last,
        coverage,
      });
    else {
      const point = target.get(bucket);
      point.min = Math.min(point.min, min);
      point.max = Math.max(point.max, max);
      point.sum += sum;
      point.count += count;
      point.first = Math.min(point.first, first);
      point.last = Math.max(point.last, last);
      point.coverage += coverage;
    }
  }
  if (!level) {
    // Bound scans as well as output. Raw queries are limited to one day at the minimum collection interval.
    for (const row of sql(
      "SELECT time,payload FROM raw WHERE node=? AND time>=? AND time<=? ORDER BY time LIMIT 3001",
    ).iterate(node, start, end)) {
      const sample = JSON.parse(row.payload);
      for (const [category, entity, metric, value] of flatten(
        sample,
        DEFAULTS.categories,
      ))
        append(
          category,
          entity,
          metric,
          row.time,
          value,
          value,
          value,
          1,
          row.time,
          row.time,
          (sample._interval || policy.interval) * 1000,
        );
    }
  } else {
    for (const row of sql(
      "SELECT * FROM aggregate WHERE node=? AND level=? AND category=? AND entity=? AND metric=? AND time>=? AND time<? ORDER BY time LIMIT 200001",
    ).iterate(
      node,
      level,
      filterCategory,
      filterEntity,
      filterMetric,
      Math.floor(start / level) * level,
      end,
    )) {
      append(
        row.category,
        row.entity,
        row.metric,
        row.time,
        row.minimum,
        row.maximum,
        row.total,
        row.n,
        row.first,
        row.last,
        row.coverage,
      );
    }
  }
  const result = {
    level,
    span,
    gapTolerance: Math.max(level || policy.interval * 1000, span) * 1.5,
    entities: known,
    series: [],
  };
  for (const item of series.values())
    result.series.push({
      ...item,
      points: [...item.points.values()].map((p) => ({
        ...p,
        average: p.sum / p.count,
        coverage: Math.min(span, p.coverage),
      })),
    });
  if (Buffer.byteLength(JSON.stringify(result)) > 2 * 1024 ** 2)
    throw Error(
      "History response too large; choose fewer categories or a shorter range",
    );
  return result;
}
let chain = Promise.resolve(),
  closing = false;
parentPort.on("message", (message) => {
  chain = chain.then(async () => {
    const { id, op, args = {} } = message;
    try {
      let result;
      if (closing) throw Error("History closing");
      if (op === "write") {
        for (let attempt = 0; ; attempt++) {
          try {
            result = write(args.batch);
            break;
          } catch (error) {
            if (!/busy|locked/i.test(error.message) || attempt >= 3)
              throw error;
            await new Promise((resolve) =>
              setTimeout(resolve, 50 * 2 ** attempt),
            );
          }
        }
      } else if(op==='overview-latest'){
        if(!Array.isArray(args.nodes)||args.nodes.length>5000)throw Error('Invalid dashboard batch');
        result=[];
        if(args.nodes.length)for(const row of sql('SELECT node,payload FROM latest WHERE node IN (SELECT value FROM json_each(?))').all(JSON.stringify(args.nodes))){
          const sample=JSON.parse(row.payload),summary=require('./overview').summarize(sample);
          summary.highThreshold=sample._overview?.threshold;
          const since=Object.values(sample._overview?.since || {}).filter(value=>value!==null);
          summary.highDuration=since.length?Math.max(...since.map(time=>Math.max(0,sample.timestamp-time))):null;
          result.push({node:row.node,summary});
        }
      } else if(op==='overview-sparks'){
        if(!Array.isArray(args.nodes)||args.nodes.length>100)throw Error('Invalid spark batch');
        result=args.nodes.length?sql("SELECT node,category,time,first,last,total/n average FROM aggregate WHERE level=300000 AND node IN (SELECT value FROM json_each(?)) AND category IN ('cpu','memory') AND entity='' AND metric=category AND time>=? AND time<=? ORDER BY node,time").all(JSON.stringify(args.nodes),args.start,args.end):[];
      } else if (op === "query") result = query(args);
      else if (op === "status")
        result = {
          status,
          lastError,
          lastAggregation,
          lastCleanup,
          workerHeapBytes: process.memoryUsage().heapUsed,
          workerCpuMicros: process.threadCpuUsage
            ? process.threadCpuUsage()
            : null,
          measurementsToday: sql(
            "SELECT count(*) count FROM raw WHERE time>=?",
          ).get(Date.now() - DAY).count,
          ...sizes(),
        };
      else if (op === "settings") result = Object.fromEntries(policies);
      else if (op === "save") {
        const prior = policies.get(args.domain),
          revision = prior?.revision || 0;
        if (revision !== args.revision)
          throw Error(
            "Settings changed by another administrator; reload settings",
          );
        transaction(() => {
          sql(
            "INSERT INTO settings VALUES(?,?,?) ON CONFLICT(domain) DO UPDATE SET revision=excluded.revision,value=excluded.value",
          ).run(args.domain, revision + 1, JSON.stringify(args.settings));
          sql("INSERT INTO audit VALUES(?,?,?,?,?)").run(
            Date.now(),
            args.domain,
            args.actor,
            "settings",
            JSON.stringify(args.settings),
          );
        });
        result = { ...args.settings, revision: revision + 1 };
        policies.set(args.domain, result);
      } else if (op === "clean") result = clean(args.now || Date.now());
      else if (op === "delete")
        result = transaction(() => {
          sql("DELETE FROM raw WHERE node=?").run(args.node);
          sql("DELETE FROM latest WHERE node=?").run(args.node);
          sql("DELETE FROM aggregate WHERE node=?").run(args.node);
          sql("DELETE FROM entity WHERE node=?").run(args.node);
          sql("INSERT INTO audit VALUES(?,?,?,?,?)").run(
            Date.now(),
            args.domain,
            args.actor,
            "delete",
            args.node,
          );
        });
      else if (op === "backup") {
        const current = sizes();
        if (!capacity(current.databaseBytes + current.walBytes + 4 * 1024 ** 2))
          throw Error(
            "Insufficient history storage budget for a consistent backup",
          );
        const name = "backup-" + Date.now() + ".sqlite";
        await backup(db, path.join(workerData.directory, name));
        result = { name };
      } else if (op === "close") {
        closing = true;
        db.exec("PRAGMA wal_checkpoint(PASSIVE)");
        db.close();
      } else throw Error("Unknown history operation");
      parentPort.postMessage({ id, result, storageStatus: status });
      if (closing) {
        if (message.signal) {
          const flag = new Int32Array(message.signal);
          Atomics.store(flag, 0, 1);
          Atomics.notify(flag, 0);
        }
        parentPort.close();
      }
    } catch (e) {
      lastError = String(e.message).slice(0, 250);
      if (
        status !== "storage-limit" &&
        (["write", "clean", "backup", "close"].includes(op) ||
          String(e.code).includes("SQLITE"))
      )
        status = "error";
      parentPort.postMessage({ id, error: lastError, storageStatus: status });
    }
  });
});
parentPort.postMessage({ ready: true });
