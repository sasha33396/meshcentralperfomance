// Synthetic records for the isolated History browser acceptance test.
"use strict";
const Store = require("../lib/history-store");
(async () => {
  const store = new Store(process.argv[2]);
  await store.ready;
  const end = Date.now();
  try {
    const batch = Array.from({ length: 60 }, (_, i) => ({
      node: process.argv[3],
      interval: 60,
      categories: ["cpu", "memory", "disks", "volumes", "network"],
      sample: {
        timestamp: end - (59 - i) * 60000,
        cpu: 45 + 25 * Math.sin(i / 6),
        memory: 64 + 6 * Math.cos(i / 8),
        used: 10e9,
        total: 16e9,
        free: 6e9,
        disks: [
          {
            id: "disk-0",
            name: "Synthetic NVMe SSD",
            activity: 30 + 10 * Math.sin(i / 5),
            read: 1e6,
            write: 2e6,
            readIops: 30,
            writeIops: 40,
            readMs: 1,
            writeMs: 2,
            queue: 0.4,
          },
        ],
        volumes: [
          {
            id: "C:",
            name: "Synthetic Windows",
            fs: "NTFS",
            total: 512e9,
            used: 300e9,
            free: 212e9,
            percent: 58.6,
          },
        ],
        network: [
          {
            id: "a".repeat(32),
            name: "Synthetic Ethernet",
            rx: (10 + 5 * Math.sin(i / 8)) * 1e6,
            tx: 2e6,
            rxLink: 1e9,
            txLink: 1e9,
            type: 6,
          },
        ],
      },
    }));
    for (let i = 0; i < batch.length; i += 16)
      await store.call("write", { batch: batch.slice(i, i + 16) });
  } finally {
    await store.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
