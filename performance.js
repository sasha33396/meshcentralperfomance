'use strict';
const path = require('node:path');

// MeshCentral 1.3.2 calls the cached factory after replacing files during Upgrade.
// Keep this bootstrap stable. Reload only application modules owned by this plugin.
module.exports.performance = function (parent) {
    delete require.cache[require.resolve('./config.json')];
    for (const dir of ['lib', 'views']) {
        const prefix = path.join(__dirname, dir) + path.sep;
        for (const file of Object.keys(require.cache)) {
            if (file.startsWith(prefix)) delete require.cache[file];
        }
    }
    return require('./lib/plugin').performance(parent);
};
