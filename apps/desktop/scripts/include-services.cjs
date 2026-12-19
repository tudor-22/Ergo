// electron-builder filters node_modules from extraResources. The two standalone
// servers run outside app.asar and must keep their own dependency layouts.
const { cpSync, existsSync, rmSync } = require("node:fs");
const { join } = require("node:path");

exports.default = async function includeServices({ appOutDir, electronPlatformName, packager }) {
  const resources = electronPlatformName === "darwin"
    ? join(appOutDir, packager.appInfo.productFilename + ".app", "Contents", "Resources")
    : join(appOutDir, "resources");
  const stage = join(__dirname, "..", "stage");
  for (const dir of ["api", "web", "web/apps/web"]) {
    const source = join(stage, dir, "node_modules");
    if (!existsSync(source) && dir !== "api") continue;
    const target = join(resources, "ergo", dir, "node_modules");
    rmSync(target, { recursive: true, force: true });
    cpSync(source, target, { recursive: true, verbatimSymlinks: true, filter: file => !file.endsWith("/.bin") });
  }
};
