// Run Vitest from a working directory with an upper-case drive letter.
// On Windows, "d:\..." (common in VS Code terminals) makes Vitest load its
// runner twice and fail with "Vitest failed to find the current suite".
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const cwd =
  process.platform === "win32" ? process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase()) : process.cwd();
const cli = join(cwd, "node_modules", "vitest", "vitest.mjs");
const result = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], { cwd, stdio: "inherit" });
process.exit(result.status ?? 1);
