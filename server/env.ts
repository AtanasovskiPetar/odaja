// What the server needs from the machine it runs on: whether it is the
// packaged binary, a usable PATH, and how to start Claude Code and the MCP server.
import { execFile, execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { embeddedApp } from "./appFiles";

// Modules inside a `bun build --compile` binary live in Bun's virtual file
// system (/$bunfs/… on macOS and Linux, B:\~BUN\… on Windows), but the Windows
// build's import.meta.url carries neither marker, and a packaged program that
// takes itself for a checkout looks for Bun and never opens the browser. The
// embedded files are the surer sign: scripts/package-server.ts puts them in
// place before server/main.ts is imported. The file system check stays for the
// older packaging, which embeds nothing.
export const isCompiled = embeddedApp() !== undefined || import.meta.url.includes("$bunfs") || import.meta.url.includes("~BUN");

// Programs started from the Dock or Finder get a bare PATH (/usr/bin:/bin:…),
// not the one your terminal has, so `claude` (and the node it runs on) wouldn't
// be found. Ask your login shell for its PATH once, and add the usual install
// places as a fallback. Windows programs get the full PATH already.
let pathLoaded: Promise<void> | null = null;
export function loadLoginShellPath(): Promise<void> {
  if (process.platform === "win32") return Promise.resolve();
  pathLoaded ??= new Promise((resolve) => {
    const shell = process.env.SHELL || "/bin/zsh";
    // Markers, because interactive shells may print greetings around it.
    execFile(shell, ["-ilc", 'printf "__ODAJA_PATH__%s__ODAJA_PATH__" "$PATH"'], { timeout: 5000 }, (_err, stdout) => {
      const fromShell = /__ODAJA_PATH__(.*?)__ODAJA_PATH__/s.exec(String(stdout ?? ""))?.[1].split(":") ?? [];
      const home = os.homedir();
      const usual = [
        path.join(home, ".claude", "local"),
        path.join(home, ".local", "bin"),
        path.join(home, ".bun", "bin"),
        path.join(home, ".npm-global", "bin"),
        "/opt/homebrew/bin",
        "/usr/local/bin",
      ];
      const current = (process.env.PATH ?? "").split(":");
      process.env.PATH = [...new Set([...fromShell, ...current, ...usual])].filter(Boolean).join(":");
      resolve();
    });
  });
  return pathLoaded;
}

// The Claude Code command: ODAJA_CLAUDE if set, else `claude` from the (login
// shell's) PATH.
async function cliCommand(envVar: string, fallback: string): Promise<string> {
  await loadLoginShellPath();
  const chosen = process.env[envVar]?.trim() || fallback;
  return chosen.replace(/^~(?=$|[/\\])/, os.homedir());
}

export const claudeCommand = () => cliCommand("ODAJA_CLAUDE", "claude");
export const agyCommand = () => cliCommand("ODAJA_AGY", "agy");
export const codexCommand = () => cliCommand("ODAJA_CODEX", "codex");

function baseCliEnv(stripKeys: string[]): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const key of stripKeys) delete env[key];
  if (!env.USER && process.platform !== "win32") {
    const user = userName();
    if (user) env.USER = env.LOGNAME = user;
  }
  return env;
}

// The environment each CLI runs in. API keys are removed so the user's
// subscription/account sign-in is used (a key would take priority in headless
// mode), and USER is filled in if missing for keychain lookups.
export const claudeEnv = () => baseCliEnv(["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"]);
export const agyEnv = () => baseCliEnv(["GEMINI_API_KEY", "GOOGLE_API_KEY"]);
export const codexEnv = () => baseCliEnv(["OPENAI_API_KEY"]);

// The login name even without USER in the environment (Bun then reports "unknown").
function userName(): string | null {
  const fromOs = os.userInfo().username;
  if (fromOs && fromOs !== "unknown") return fromOs;
  try {
    return execFileSync("/usr/bin/id", ["-un"], { encoding: "utf8" }).trim() || null;
  } catch {
    return null;
  }
}

// How Claude Code should start Odaja's MCP server: the packaged binary is its
// own MCP server; from the repo it's mcp/server.ts run with Bun.
export function mcpCommand(): { command: string; args: string[] } {
  if (isCompiled) return { command: process.execPath, args: ["mcp"] };
  return { command: process.execPath.includes("bun") ? process.execPath : "bun", args: [path.resolve(process.env.ODAJA_APP_ROOT ?? ".", "mcp/server.ts")] };
}
