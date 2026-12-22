import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

function tests(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return tests(path);
    return entry.name.endsWith(".test.js") ? [path] : [];
  });
}

const result = spawnSync(process.execPath, ["--test", ...tests("src")], {
  env: { ...process.env, NODE_ENV: "test" }, stdio: "inherit"
});
process.exit(result.status ?? 1);
