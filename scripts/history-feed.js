// Loopback-only candidate archive feed for isolated MeshCentral acceptance.
const fs = require("node:fs"),
  http = require("node:http");
const config = {
  ...require("../release-config.json"),
  configUrl: "http://127.0.0.1:49173/config.json",
  downloadUrl: "http://127.0.0.1:49173/performance.zip",
};
http
  .createServer((req, res) => {
    if (req.url === "/config.json") res.end(JSON.stringify(config));
    else if (req.url === "/performance.zip")
      fs.createReadStream("dist/performance-"+config.version+".zip").pipe(res);
    else res.writeHead(404).end();
  })
  .listen(49173, "127.0.0.1");
