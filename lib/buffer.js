'use strict';
class History {
    constructor() { this.items = []; }
    prune(now) { this.items = this.items.filter(x => x.received >= now - 300000).slice(-150); }
    push(sample, now) { this.items.push({ received: now, sample }); this.prune(now); }
    values(now) { this.prune(now); return this.items.map(x => x.sample); }
}
module.exports = History;
