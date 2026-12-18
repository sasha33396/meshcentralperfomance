"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict"),
  vm = require("node:vm"),
  fs = require("node:fs");
function fixture(P = 8) {
  let now = 1000,
    index = 0,
    opens = 0,
    closes = 0,
    configs = 0;
  let items = [
    {
      pid: 42,
      created: 1,
      kernel: 9007199254741000n,
      user: 100n,
      read: 18446744070000000000n,
      write: 100n,
    },
  ];
  const jobs = [];
  function v(n) {
    const b = typeof n === 'string' ? Buffer.from(n+'\0','utf16le') : Buffer.alloc(n);
    const result = {
      toBuffer: () => b,
      Deref: (o, len) => result.pointers?.[o] ? {Deref:()=>({Wide2UTF8:result.pointers[o]})} : ({
        Wide2UTF8: b.toString("utf16le", o, o + len).split("\0")[0],
      }),
    };
    return result;
  }
  const value = (Val) => ({ Val });
  const find = (h) => items.find((r) => r.pid === h.Val - 1000);
  function entry(out) {
    if (index >= items.length) return value(0);
    const r = items[index],
      b = out.toBuffer();
    b.writeUInt32LE(r.pid, 8);
    b.writeUInt32LE(1, P === 8 ? 32 : 24);
    b.writeUInt32LE(8, P === 8 ? 28 : 20);
    b.write("worker.exe", P === 8 ? 44 : 36, "utf16le");
    return value(1);
  }
  const K = {
    OpenSCManagerW(a,b,rights){assert.equal(rights,5);opens++;return value(55);},
    EnumServicesStatusExW(h,level,type,states,out,capacity,needed,returned,resume){
      assert.equal(level,0);assert.equal(type,0x30);assert.equal(states,3);
      out.pointers={};const stride=P===8?56:44;
      for(let i=0;i<3;i++){out.pointers[i*stride]='Service'+i;out.pointers[i*stride+P]='Display '+i;out.toBuffer().writeUInt32LE([1,4,7][i],i*stride+2*P+4);out.toBuffer().writeUInt32LE(i===1?42:0,i*stride+2*P+28);}
      returned.toBuffer().writeUInt32LE(3);resume.toBuffer().writeUInt32LE(0);return value(1);
    },
    OpenServiceW(h,name,rights){assert.equal(rights,1);const id=Number(name.toBuffer().toString('utf16le').replace(/\0/g,'').slice(-1));if(id===2)return value(0);opens++;return value(3000+id);},
    QueryServiceConfigW(h,out){configs++;out.toBuffer().writeUInt32LE(h.Val===3000?2:3,4);return value(1);},
    QueryServiceConfig2W(h,level,out){assert.equal(level,3);out.toBuffer().writeUInt32LE(1);return value(1);},
    CloseServiceHandle(){closes++;return value(1);},
    QueryPerformanceFrequency(out) {
      out.toBuffer().writeBigUInt64LE(10000000n);
      return value(1);
    },
    QueryPerformanceCounter(out) {
      out.toBuffer().writeBigUInt64LE(BigInt(now) * 10000n);
      return value(1);
    },
    GetActiveProcessorCount() {
      return value(8);
    },
    CreateToolhelp32Snapshot() {
      opens++;
      index = 0;
      return value(99);
    },
    Process32FirstW(h, out) {
      return entry(out);
    },
    Process32NextW(h, out) {
      index++;
      return entry(out);
    },
    OpenProcess(rights, inherit, pid) {
      assert.equal(rights, 0x1000);
      const r = items.find((r) => r.pid === pid);
      if (r.denied) return value(0);
      opens++;
      return value(pid + 1000);
    },
    GetProcessTimes(h, born, exit, k, u) {
      const r = find(h);
      born
        .toBuffer()
        .writeBigUInt64LE(116444736000000000n + BigInt(r.created) * 10000000n);
      k.toBuffer().writeBigUInt64LE(r.kernel);
      u.toBuffer().writeBigUInt64LE(r.user);
      return value(1);
    },
    GetProcessIoCounters(h, out) {
      const r = find(h);
      out.toBuffer().writeBigUInt64LE(r.read, 24);
      out.toBuffer().writeBigUInt64LE(r.write, 32);
      return value(1);
    },
    GetProcessMemoryInfo(h, out) {
      const b = out.toBuffer();
      if (P === 8) {
        b.writeBigUInt64LE(40000000n, 16);
        b.writeBigUInt64LE(25000000n, 72);
      } else {
        b.writeUInt32LE(40000000, 12);
        b.writeUInt32LE(25000000, 40);
      }
      return value(1);
    },
    CloseHandle() {
      closes++;
      return value(1);
    },
  };
  const GM = {
    PointerSize: P,
    CreateVariable: v,
    CreateNativeProxy(dll) {
      const p = {
        CreateMethod(name) {
          p[name] =
            K[name] ||
            (() => {
              throw Error("Unexpected API " + name);
            });
        },
      };
      return p;
    },
  };
  const env = {
    exports: {},
    require(name) {
      assert.equal(name, "_GenericMarshal");
      return GM;
    },
    Date: { now: () => now },
    setTimeout(fn) {
      jobs.push(fn);
      return jobs.length;
    },
    clearTimeout() {},
  };
  vm.runInNewContext(
    fs.readFileSync("modules_meshcore/win-task-native.js", "utf8"),
    env,
  );
  function collect(kind='processes',refresh=false) {
    let result, error;
    env.exports.collect(kind, refresh, (r, e) => {
      result = r;
      error = e;
    });
    while (jobs.length) jobs.shift()();
    assert.equal(error, undefined);
    return result;
  }
  return {
    collect,
    set: (r) => (items = r),
    items,
    advance: (n) => (now += n),
    counts: () => ({ opens, closes }),
    configs:()=>configs,
  };
}
for (const P of [4, 8])
  test(
    "native " +
      P * 8 +
      "-bit layouts, precise 64-bit differences, first sample and PID reuse",
    () => {
      const f = fixture(P);
      let r = f.collect().rows[0];
      assert.equal(r.cpu, null);
      assert.equal(r.read, null);
      assert.equal(r.workingSet, 40000000);
      assert.equal(r.privateBytes, 25000000);
      f.advance(5000);
      f.items[0].kernel += 20000000n;
      f.items[0].read += 5000n;
      f.items[0].write += 10000n;
      r = f.collect().rows[0];
      assert.equal(r.cpu, 5);
      assert.equal(r.read, 1000);
      assert.equal(r.write, 2000);
      f.items[0].created = 2;
      r = f.collect().rows[0];
      assert.equal(r.cpu, null);
      assert.equal(r.read, null);
      f.items[0].denied = true;
      r = f.collect().rows[0];
      assert.equal(r.created, null);
      assert.equal(r.workingSet, null);
      assert.equal(r.accessible, false);
      assert.deepEqual(f.counts(), {
        opens: f.counts().closes,
        closes: f.counts().closes,
      });
    },
  );
test("native record cap marks truncation and closes the snapshot", () => {
  const f = fixture();
  f.set(Array.from({ length: 2100 }, (_, i) => ({ ...f.items[0], pid: i })));
  const result = f.collect();
  assert.equal(result.rows.length, 2048);
  assert.equal(result.incomplete, true);
  assert.equal(f.counts().opens, f.counts().closes);
});

for(const P of [4,8])test('native '+P*8+'-bit services use query-only rights and cache configuration',()=>{
 const f=fixture(P);let rows=f.collect('services').rows;
 assert.equal(rows[0].state,1);assert.equal(rows[0].startType,2);assert.equal(rows[0].delayed,true);
 assert.equal(rows[1].pid,42);assert.equal(rows[1].state,4);assert.equal(rows[1].startType,3);
 assert.equal(rows[2].startType,null);assert.equal(rows[2].state,7);
 assert.equal(f.configs(),2);f.advance(30000);rows=f.collect('services').rows;assert.equal(f.configs(),2);assert.equal(rows[0].configTime,1000);
 f.collect('services',true);assert.equal(f.configs(),4);f.advance(600001);f.collect('services');assert.equal(f.configs(),6);
 assert.equal(f.counts().opens,f.counts().closes);
});
