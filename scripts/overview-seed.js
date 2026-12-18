"use strict";
const Store = require("../lib/history-store"),
  fs = require("fs");
(async () => {
  const store = new Store(process.argv[2]);
  await store.ready;
  try {
    const ids = JSON.parse(fs.readFileSync(process.argv[3]));
    const now = Date.now();
    for (let point = 0; point < 13; point++)
      for (let start = 0; start < ids.length; start += 25) {
        await store.call("write", {
          batch: ids
            .slice(start, start + 25)
            .map((id, i) => ({
              node: id,
              interval: 300,
              categories: ["cpu", "memory", "disks", "volumes", "network"],
              sample: {
                timestamp: now - (12 - point) * 300000,
                cpu: 20 + ((i * 3 + point) % 78),
                memory: 35 + i * 2,
                disks: [
                  { id: "disk-0", name: "Synthetic SSD", activity: 30 + i },
                ],
                volumes: [
                  {
                    id: "C:",
                    name: "Synthetic",
                    percent: Math.min(95, 5 + i * 4),
                  },
                ],
                network: [
                  {
                    id: "a".repeat(32),
                    name: "Synthetic Ethernet",
                    up: true,
                    virtual: false,
                    rx: 1e6 * (1 + i),
                    tx: 5e5,
                  },
                ],
              },
            })),
        });
      }
  } finally {
    await store.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
