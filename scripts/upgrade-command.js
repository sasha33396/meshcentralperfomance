'use strict';
// Print the verified native 1.3.2 action; never contact or modify a running server.
module.exports = function command(config) {
    return `(() => {
  const matches = installedPluginList.filter(p => p.shortName === 'performance');
  if (matches.length !== 1) throw new Error('Open My Server > Plugins and ensure exactly one Performance registration exists');
  meshserver.send({ action: 'installplugin', id: matches[0]._id,
    version_only: { name: ${JSON.stringify(config.version)}, url: ${JSON.stringify(config.downloadUrl)} } });
})();`;
};
if (require.main === module) console.log(module.exports(require('../config.json')));
