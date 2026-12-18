"use strict";
const DEFAULTS = Object.freeze({
  enabled: false,
  groups: [],
  excluded: [],
  interval: 60,
  categories: ["cpu", "memory", "disks", "volumes", "network"],
  rawDays: 7,
  fiveDays: 30,
  hourDays: 365,
  maxBytes: 10 * 1024 ** 3,
  concurrency: 16,
  jitter: 0.2,
  diagnostics: false,
  loadWarning:75, loadHigh:90, freeWarning:20, freeCritical:10,
});
function settings(value, domain) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Invalid settings");
  const result = { ...DEFAULTS, ...value };
  if (Object.keys(value).some((key) => !(key in DEFAULTS)))
    throw Error("Unknown setting");
  for (const [key, prefix] of [
    ["groups", "mesh"],
    ["excluded", "node"],
  ]) {
    if (
      !Array.isArray(result[key]) ||
      result[key].length > 2000 ||
      result[key].some(
        (id) =>
          typeof id !== "string" ||
          id.length > 256 ||
          !id.startsWith(prefix + "/" + domain + "/") ||
          id.split("/").length !== 3,
      )
    )
      throw Error("Invalid " + key);
    result[key] = [...new Set(result[key])];
  }
  if (
    typeof result.enabled !== "boolean" ||
    typeof result.diagnostics !== "boolean" ||
    ![30, 60, 120, 300].includes(result.interval) ||
    !Array.isArray(result.categories) ||
    !result.categories.length ||
    result.categories.some((key) => !DEFAULTS.categories.includes(key))
  )
    throw Error("Invalid collection policy");
  for (const [key, min, max] of [
    ["rawDays", 1, 365],
    ["fiveDays", 1, 730],
    ["hourDays", 1, 3650],
    ["maxBytes", 64 * 1024 ** 2, 1024 ** 4],
    ["concurrency", 1, 128],
  ]) {
    if (
      !Number.isSafeInteger(result[key]) ||
      result[key] < min ||
      result[key] > max
    )
      throw Error("Invalid " + key);
  }
  if (
    result.rawDays > result.fiveDays ||
    result.fiveDays > result.hourDays ||
    !Number.isFinite(result.jitter) ||
    result.jitter < 0 ||
    result.jitter > 0.5
  )
    throw Error("Invalid retention or jitter");
  if (![result.loadWarning,result.loadHigh,result.freeWarning,result.freeCritical].every(n=>Number.isFinite(n)&&n>=0&&n<=100) || result.loadWarning>=result.loadHigh || result.freeCritical>=result.freeWarning)throw Error('Invalid dashboard thresholds');
  return result;
}
function flatten(sample, categories) {
  const values = [];
  for (const key of ["cpu", "memory"])
    if (categories.includes(key)) {
      for (const metric of key === "cpu"
        ? ["cpu"]
        : ["memory", "used", "total", "free"]) {
        if (Number.isFinite(sample[metric]))
          values.push([key, "", metric, sample[metric], ""]);
      }
    }
  for (const category of ["disks", "volumes", "network"])
    if (categories.includes(category)) {
      for (const row of sample[category] || [])
        for (const [metric, value] of Object.entries(row)) {
          if (typeof value === "number" && Number.isFinite(value))
            values.push([category, row.id, metric, value, row.name]);
        }
    }
  return values;
}
module.exports = { DEFAULTS, settings, flatten };
