"use strict";
const path = require("node:path");
class HistoryStore {
  constructor(directory) {
    this.pending = new Map();
    this.queue = [];
    this.sequence = 0;
    this.closed = false;
    this.status = "starting";
    this.bytes = 0;
    this.failures = 0;
    try {
      require("node:sqlite");
      const { Worker } = require("node:worker_threads");
      this.worker = new Worker(path.join(__dirname, "history-worker.js"), {
        workerData: { directory },
      });
      this.ready = new Promise((resolve, reject) => {
        this.worker.on("message", (message) => {
          if (message.ready) {
            this.status = "ready";
            resolve();
            return;
          }
          const pending = this.pending.get(message.id);
          if (!pending) return;
          this.pending.delete(message.id);
          clearTimeout(pending.timer);
          if (message.storageStatus) this.status = message.storageStatus;
          if (message.error) {
            pending.reject(Error(message.error));
          } else {
            pending.resolve(message.result);
          }
        });
        this.worker.on("error", (error) => {
          this.status = "unavailable";
          this.error = error.message;
          reject(error);
          this.rejectPending(error);
        });
        this.worker.on("exit", (code) => {
          if (!this.closed) {
            this.status = "unavailable";
            this.error = "History worker stopped (" + code + ")";
            this.rejectPending(Error(this.error));
            reject(Error(this.error));
          }
        });
      });
      this.ready.catch(() => {});
      this.onExit = () => {
        if (this.closed || this.status === "unavailable") return;
        this.closed = true;
        for (let i = 0; i < this.queue.length; i += 32)
          this.worker.postMessage({
            id: ++this.sequence,
            op: "write",
            args: {
              batch: this.queue.slice(i, i + 32).map((item) => item.value),
            },
          });
        this.queue = [];
        this.bytes = 0;
        const signal = new SharedArrayBuffer(4);
        this.worker.postMessage({ id: ++this.sequence, op: "close", signal });
        Atomics.wait(new Int32Array(signal), 0, 0, 10000);
      };
      process.once("exit", this.onExit);
    } catch (error) {
      this.status = "unavailable";
      this.error =
        "History requires node:sqlite and worker_threads: " + error.message;
      this.ready = Promise.reject(error);
      this.ready.catch(() => {});
    }
  }
  rejectPending(error) {
    for (const item of this.pending.values()) {
      clearTimeout(item.timer);
      item.reject(error);
    }
    this.pending.clear();
  }
  async call(op, args = {}) {
    await this.ready;
    if (this.closed || this.status === "unavailable" || this.pending.size >= 32)
      throw Error("History worker unavailable or busy");
    return new Promise((resolve, reject) => {
      const id = ++this.sequence;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(Error("History operation timed out"));
      }, 30000);
      timer.unref();
      this.pending.set(id, { resolve, reject, timer });
      this.worker.postMessage({ id, op, args });
    });
  }
  enqueue(value) {
    if (this.closed || this.status === "unavailable") return false;
    const bytes = Buffer.byteLength(JSON.stringify(value));
    if (this.queue.length >= 1024 || this.bytes + bytes > 16 * 1024 ** 2) {
      this.failures++;
      this.error = "History write queue full";
      return false;
    }
    this.queue.push({ value, bytes });
    this.bytes += bytes;
    return true;
  }
  async flush() {
    if (this.flushing || !this.queue.length || this.closed) return;
    this.flushing = true;
    const items = this.queue.splice(0, 32);
    for (const item of items) this.bytes -= item.bytes;
    try {
      await this.call("write", { batch: items.map((item) => item.value) });
      this.status = "ready";
    } catch (error) {
      this.error = error.message;
      this.failures += items.length;
    } finally {
      this.flushing = false;
    }
  }
  async close() {
    if (this.closed) {
      if (this.onExit) process.removeListener("exit", this.onExit);
      if (this.worker) await this.worker.terminate();
      return;
    }
    if (this.closing) return this.closing;
    this.closing = (async () => {
      // Drain accepted writes before the next instance opens the same WAL database.
      if (this.flushing)
        await new Promise((resolve) => {
          const wait = setInterval(() => {
            if (!this.flushing) {
              clearInterval(wait);
              resolve();
            }
          }, 20);
        });
      while (this.queue.length && this.status !== "unavailable")
        await this.flush();
      if (this.status !== "unavailable")
        try {
          await this.call("close");
        } catch (_) {}
      this.closed = true;
      if (this.onExit) process.removeListener("exit", this.onExit);
      this.rejectPending(Error("History closed"));
      if (this.worker) await this.worker.terminate();
    })();
    return this.closing;
  }
}
module.exports = HistoryStore;
