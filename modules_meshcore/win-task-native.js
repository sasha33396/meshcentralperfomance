/* Read-only Windows telemetry for MeshAgent/Duktape. Apache-2.0. */
"use strict";
var GM = require("_GenericMarshal"),
  P = GM.PointerSize;
if (P !== 4 && P !== 8) throw new Error("Unsupported pointer ABI");
function proxy(dll, names) {
  var p = GM.CreateNativeProxy(dll);
  names.forEach(function (n) {
    p.CreateMethod(n);
  });
  return p;
}
var K = proxy("kernel32.dll", [
  "CreateToolhelp32Snapshot",
  "Process32FirstW",
  "Process32NextW",
  "OpenProcess",
  "GetProcessTimes",
  "GetProcessIoCounters",
  "CloseHandle",
  "QueryPerformanceCounter",
  "QueryPerformanceFrequency",
  "GetActiveProcessorCount",
  "GetLastError"
]);
var M = proxy("psapi.dll", ["GetProcessMemoryInfo"]);
var S = proxy("advapi32.dll", [
  "OpenSCManagerW",
  "EnumServicesStatusExW",
  "OpenServiceW",
  "QueryServiceConfigW",
  "QueryServiceConfig2W",
  "CloseServiceHandle"
]);
function ok(v) {
  return v.Val !== 0;
}
function handle(v) {
  return v && v.Val !== 0 && v.Val !== -1;
}
function pair(b, o) {
  return [b.readUInt32LE(o), b.readUInt32LE(o + 4)];
}
function number(a) {
  var n = a[1] * 4294967296 + a[0];
  return n <= 9007199254740991 ? n : null;
}
function diff(a, b) {
  var lo = a[0] - b[0],
    hi = a[1] - b[1];
  if (lo < 0) {
    lo += 4294967296;
    hi--;
  }
  return hi < 0 ? null : number([lo, hi]);
}
function text(s) {
  return String(s)
    .replace(/[\x00-\x1f\x7f]/g, " ")
    .slice(0, 256);
}
function wide(v) {
  return GM.CreateVariable(v, { wide: true });
}
function u32(v) {
  return v.toBuffer().readUInt32LE(0);
}
function size(b, o) {
  return P === 8 ? number(pair(b, o)) : b.readUInt32LE(o);
}
var clockBuffer = GM.CreateVariable(8);
function clock() {
  if (!ok(K.QueryPerformanceCounter(clockBuffer)))
    throw new Error("Performance clock unavailable");
  return pair(clockBuffer.toBuffer(), 0);
}
var f = GM.CreateVariable(8);
if (!ok(K.QueryPerformanceFrequency(f)))
  throw new Error("Performance frequency unavailable");
var frequency = number(pair(f.toBuffer(), 0));
var baseline = Object.create(null),
  config = Object.create(null),
  busy = false,
  taskTimer = null;
exports.collect = function (kind, refreshConfig, callback) {
  if (busy) {
    callback(null, "busy");
    return;
  }
  busy = true;
  var started = Date.now(),
    deadline = started + 2000,
    rows = [],
    incomplete = false,
    resource = null,
    closed = false;
  function finish(error) {
    if (closed) return;
    closed = true;
    if (taskTimer !== null) clearTimeout(taskTimer);
    taskTimer = null;
    try {
      if (resource) {
        if (kind === "processes") K.CloseHandle(resource);
        else S.CloseServiceHandle(resource);
      }
    } catch (_) {}
    resource = null;
    busy = false;
    callback(
      error
        ? null
        : {
            protocol: 1,
            timestamp: Date.now(),
            rows: rows,
            incomplete: incomplete,
            elapsedMs: Date.now() - started
          },
      error
    );
  }
  if (kind === "processes") {
    var entry = GM.CreateVariable(P === 8 ? 568 : 556),
      next,
      fresh = Object.create(null),
      cpus;
    var creation = GM.CreateVariable(8),
      exit = GM.CreateVariable(8),
      kernel = GM.CreateVariable(8),
      user = GM.CreateVariable(8);
    var io = GM.CreateVariable(48),
      mem = GM.CreateVariable(P === 8 ? 80 : 44);
    try {
      cpus = K.GetActiveProcessorCount(65535).Val;
      if (!(cpus > 0)) throw new Error("Processor count unavailable");
      resource = K.CreateToolhelp32Snapshot(2, 0);
      if (!handle(resource)) {
        resource = null;
        throw new Error("Process snapshot unavailable");
      }
      entry.toBuffer().writeUInt32LE(P === 8 ? 568 : 556, 0);
      next = ok(K.Process32FirstW(resource, entry));
    } catch (_) {
      finish("unavailable");
      return;
    }
    function batch() {
      taskTimer = null;
      try {
        for (var n = 0; next && n < 32; n++) {
          if (rows.length >= 2048 || Date.now() >= deadline) {
            incomplete = true;
            break;
          }
          var b = entry.toBuffer(),
            pid = b.readUInt32LE(8),
            ph = null;
          var row = {
            name: text(entry.Deref(P === 8 ? 44 : 36, 520).Wide2UTF8),
            pid: pid,
            ppid: b.readUInt32LE(P === 8 ? 32 : 24),
            threads: b.readUInt32LE(P === 8 ? 28 : 20),
            created: null,
            start: null,
            uptime: null,
            cpu: null,
            workingSet: null,
            privateBytes: null,
            read: null,
            write: null,
            accessible: false
          };
          try {
            ph = K.OpenProcess(0x1000, 0, pid);
            if (handle(ph)) {
              var stamp = clock();
              var current = {
                  stamp: stamp,
                  kernel: null,
                  user: null,
                  read: null,
                  write: null
                },
                prior = null,
                seconds = null;
              if (ok(K.GetProcessTimes(ph, creation, exit, kernel, user))) {
                var born = pair(creation.toBuffer(), 0);
                row.created = born[1].toString(16) + ":" + born[0].toString(16);
                row.start = Math.floor(
                  born[1] * 429496.7296 + born[0] / 10000 - 11644473600000
                );
                row.uptime = Math.max(0, (Date.now() - row.start) / 1000);
                current.kernel = pair(kernel.toBuffer(), 0);
                current.user = pair(user.toBuffer(), 0);
                prior = baseline[pid + ":" + row.created];
                if (prior) {
                  var dt = diff(stamp, prior.stamp);
                  seconds = dt === null ? null : dt / frequency;
                }
                if (
                  seconds > 0 &&
                  seconds <= 90 &&
                  prior.kernel &&
                  prior.user
                ) {
                  var dk = diff(current.kernel, prior.kernel),
                    du = diff(current.user, prior.user);
                  var percent =
                    dk === null || du === null
                      ? null
                      : (dk + du) / 100000 / seconds / cpus;
                  row.cpu =
                    percent !== null && percent >= 0 && percent <= 100.5
                      ? Math.min(100, percent)
                      : null;
                }
                row.accessible = true;
              }
              if (ok(K.GetProcessIoCounters(ph, io))) {
                current.read = pair(io.toBuffer(), 24);
                current.write = pair(io.toBuffer(), 32);
                if (seconds > 0 && seconds <= 90 && prior.read && prior.write) {
                  var dr = diff(current.read, prior.read),
                    dw = diff(current.write, prior.write);
                  row.read = dr === null ? null : dr / seconds;
                  row.write = dw === null ? null : dw / seconds;
                }
              }
              mem.toBuffer().writeUInt32LE(P === 8 ? 80 : 44, 0);
              if (ok(M.GetProcessMemoryInfo(ph, mem, P === 8 ? 80 : 44))) {
                row.workingSet = size(mem.toBuffer(), P === 8 ? 16 : 12);
                row.privateBytes = size(mem.toBuffer(), P === 8 ? 72 : 40);
              }
              if (row.created) fresh[pid + ":" + row.created] = current;
            }
          } catch (_) {
          } finally {
            if (handle(ph)) K.CloseHandle(ph);
          }
          rows.push(row);
          next = ok(K.Process32NextW(resource, entry));
        }
        if (next && !incomplete) {
          taskTimer = setTimeout(batch, 1);
          return;
        }
        baseline = fresh;
        finish();
      } catch (_) {
        finish("unavailable");
      }
    }
    batch();
  } else if (kind === "services") {
    var resume = GM.CreateVariable(4),
      needed = GM.CreateVariable(4),
      returned = GM.CreateVariable(4),
      pages = 0;
    var enumerated = [],
      cursor = 0;
    try {
      resource = S.OpenSCManagerW(0, 0, 5);
      if (!handle(resource)) {
        resource = null;
        throw new Error("SCM unavailable");
      }
      do {
        var buf = GM.CreateVariable(262144),
          success = ok(
            S.EnumServicesStatusExW(
              resource,
              0,
              0x30,
              3,
              buf,
              262144,
              needed,
              returned,
              resume,
              0
            )
          );
        var count = u32(returned),
          stride = P === 8 ? 56 : 44;
        if (count > Math.floor(262144 / stride))
          throw new Error("Invalid service buffer");
        for (var i = 0; i < count && enumerated.length < 2048; i++) {
          var offset = i * stride,
            statusOffset = offset + 2 * P;
          enumerated.push({
            name: text(buf.Deref(offset, P).Deref().Wide2UTF8),
            displayName: text(buf.Deref(offset + P, P).Deref().Wide2UTF8),
            state: buf.toBuffer().readUInt32LE(statusOffset + 4),
            pid: buf.toBuffer().readUInt32LE(statusOffset + 28) || null
          });
        }
        if (!success && K.GetLastError().Val !== 234)
          throw new Error("Service enumeration failed");
        if (success) break;
        if (
          ++pages >= 8 ||
          enumerated.length >= 2048 ||
          Date.now() >= deadline
        ) {
          incomplete = true;
          break;
        }
      } while (u32(resume));
      if (!success || enumerated.length >= 2048) incomplete = true;
    } catch (_) {
      finish("unavailable");
      return;
    }
    var nextConfig = Object.create(null);
    function serviceBatch() {
      taskTimer = null;
      try {
        for (var j = 0; cursor < enumerated.length && j < 16; j++, cursor++) {
          if (Date.now() >= deadline) {
            incomplete = true;
            break;
          }
          var service = enumerated[cursor],
            cached = config[service.name],
            sh = null;
          if (!cached || refreshConfig || Date.now() - cached.at > 600000) {
            cached = { at: Date.now(), startType: null, delayed: null };
            try {
              sh = S.OpenServiceW(resource, wide(service.name), 1);
              if (handle(sh)) {
                var bytes = GM.CreateVariable(4),
                  c = GM.CreateVariable(8192);
                if (ok(S.QueryServiceConfigW(sh, c, 8192, bytes))) {
                  cached.startType = c.toBuffer().readUInt32LE(4);
                  if (cached.startType === 2) {
                    var delayed = GM.CreateVariable(4);
                    if (ok(S.QueryServiceConfig2W(sh, 3, delayed, 4, bytes)))
                      cached.delayed = u32(delayed) !== 0;
                  }
                }
              }
            } catch (_) {
            } finally {
              if (handle(sh)) S.CloseServiceHandle(sh);
            }
          }
          nextConfig[service.name] = cached;
          service.startType = cached.startType;
          service.delayed = cached.delayed;
          service.configTime = cached.at;
          rows.push(service);
        }
        if (cursor < enumerated.length && Date.now() < deadline) {
          taskTimer = setTimeout(serviceBatch, 1);
          return;
        }
        config = nextConfig;
        finish();
      } catch (_) {
        finish("unavailable");
      }
    }
    serviceBatch();
  } else finish("unsupported");
};
exports.reset = function () {
  baseline = Object.create(null);
  config = Object.create(null);
};
