import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const command = args[0] ?? "dev";

function hasWorkingNativeSwc() {
  if (process.platform !== "win32") return true;
  try {
    require("@next/swc-win32-x64-msvc");
    return true;
  } catch {
    return false;
  }
}

const env = { ...process.env };
const finalArgs = [...args];

if (!hasWorkingNativeSwc()) {
  const wasmDir = path.resolve(process.cwd(), "node_modules/@next/swc-wasm-nodejs");
  env.NEXT_TEST_WASM = "1";
  env.NEXT_TEST_WASM_DIR = wasmDir;
  if ((command === "dev" || command === "build") && !finalArgs.includes("--webpack") && !finalArgs.includes("--turbopack")) {
    finalArgs.push("--webpack");
  }
}

const nextBin = require.resolve("next/dist/bin/next");
const child = spawn(process.execPath, [nextBin, ...finalArgs], {
  stdio: "inherit",
  env,
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  }
  process.exit(code ?? 0);
});
