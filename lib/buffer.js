'use strict';
class History {
    constructor() { this.items = []; this.bytes = 0; }
    prune(now) {
        this.items = this.items.filter(x => x.received > now - 300000 && x.sample.timestamp > now - 300000).slice(-150);
        this.bytes = this.items.reduce((sum, item) => sum + item.bytes, 0);
    }
    shift() { const item = this.items.shift(); if (item) this.bytes -= item.bytes; }
    push(sample, now) {
        this.items.push({ received: now, sample, bytes: Buffer.byteLength(JSON.stringify(sample)) }); this.prune(now);
    }
    values(now) { this.prune(now); return this.items.map(x => x.sample); }
}
module.exports = History;
