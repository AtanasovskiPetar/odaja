// Subscription-based CLI connections, in the companion only: a web page can't
// start programs, so the page asks the companion to run the user's own
// installed, signed-in CLI (Claude Code, Antigravity, or Codex) in headless
// JSON-stream mode with Odaja's MCP tools, and streams events back.
//
// For personal use: each CLI runs on the user's own account/subscription, on
// their machine. API keys are removed from its environment so the account
// sign-in is used, and Odaja never reads credentials.
import { execFile, spawn, type ChildProcess, type ChildProcessWithoutNullStreams } from "node:child_process";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { SYSTEM_PROMPT } from "../src/agent/chat/prompt";
import type { ChatEvent, ImageInput, ModelInfo } from "../src/agent/chat/types";
import { claudeCodeStatus, runClaudeCodeTurn, stopAllClaudeCode, stopClaudeCode, type ClaudeCodeStatus, type TurnRequest } from "./claudeCode";
import { agyCommand, agyEnv, codexCommand, codexEnv, mcpCommand } from "./env";

const run = promisify(execFile);

export type CliProvider = "claude-code" | "antigravity" | "codex-cli";
export type CliStatus = ClaudeCodeStatus;

export function isCliProvider(value: string): value is CliProvider {
  return value === "claude-code" || value === "antigravity" || value === "codex-cli";
}

// Active one-turn processes (Codex spawns per turn, resuming by thread id).
const activeTurns = new Map<string, ChildProcess>();

// Persistent warm Antigravity CLI processes (one per chat, like Claude Code).
interface AgyProcess {
  proc: ChildProcessWithoutNullStreams;
  model: string;
  lastUsed: number;
  onLine?: (msg: Record<string, unknown>) => void;
  onExit?: (message: string) => void;
}
const agyProcesses = new Map<string, AgyProcess>();

setInterval(() => {
  for (const [id, p] of agyProcesses) {
    if (Date.now() - p.lastUsed > 15 * 60 * 1000) {
      p.proc.kill();
      agyProcesses.delete(id);
    }
  }
}, 60 * 1000).unref();

export function stopCliAgent(chatId: string) {
  stopClaudeCode(chatId);
  agyProcesses.get(chatId)?.proc.kill("SIGINT");
  const proc = activeTurns.get(chatId);
  if (proc) proc.kill("SIGINT");
}

export function stopAllCliAgents() {
  stopAllClaudeCode();
  for (const p of agyProcesses.values()) p.proc.kill();
  agyProcesses.clear();
  for (const proc of activeTurns.values()) proc.kill();
  activeTurns.clear();
}

// --- Status checks ---------------------------------------------------------

let agyModelsCache: { at: number; models: ModelInfo[] } | null = null;
let agyModelsInFlight: Promise<ModelInfo[]> | null = null;

function parseAgyModels(stdout: string): ModelInfo[] {
  // Strip ANSI escapes and carriage-return spinner frames.
  const cleaned = stdout.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "");
  const models: ModelInfo[] = [];
  for (const rawLine of cleaned.split("\n")) {
    const line = rawLine.split("\r").at(-1)?.trim() ?? "";
    const m = /^([a-z0-9][a-z0-9._-]*)(?:\t+|\s{2,})(.+)$/.exec(line);
    if (m) models.push({ id: m[1]!, name: m[2]!.trim(), vision: true, tools: true });
  }
  return models;
}

export async function agyModels(force = false): Promise<ModelInfo[]> {
  if (!force && agyModelsCache && Date.now() - agyModelsCache.at < 5 * 60_000) return agyModelsCache.models;
  if (!force && agyModelsInFlight) return agyModelsInFlight;
  const load = (async () => {
    const agy = await agyCommand();
    const { stdout } = await run(agy, ["models"], { timeout: 30000, env: agyEnv() });
    const models = parseAgyModels(stdout);
    agyModelsCache = { at: Date.now(), models };
    return models;
  })();
  agyModelsInFlight = load;
  try {
    return await load;
  } finally {
    if (agyModelsInFlight === load) agyModelsInFlight = null;
  }
}

async function agyStatus(): Promise<CliStatus> {
  const agy = await agyCommand();
  try {
    await run(agy, ["--help"], { timeout: 10000, env: agyEnv() });
  } catch {
    return {
      installed: false,
      loggedIn: false,
      detail: agy === "agy" ? "Antigravity CLI wasn't found on this computer. Install it from antigravity.google, or set ODAJA_AGY." : `No Antigravity CLI at ${agy}.`,
    };
  }
  try {
    const models = await agyModels();
    if (models.length > 0) {
      return { installed: true, loggedIn: true, detail: `${models.length} models · Google account` };
    }
    return { installed: true, loggedIn: false, detail: 'Not signed in. Run "agy" in a terminal and sign in with Google.' };
  } catch {
    return { installed: true, loggedIn: false, detail: 'Not signed in. Run "agy" in a terminal and sign in with Google.' };
  }
}

async function codexStatus(): Promise<CliStatus> {
  const codex = await codexCommand();
  try {
    const env = codexEnv();
    const { stdout: version } = await run(codex, ["--version"], { timeout: 10000, env });
    const ver = version.trim().split("\n").at(-1) ?? version.trim();
    try {
      const { stdout, stderr } = await run(codex, ["login", "status"], { timeout: 10000, env });
      const out = `${stdout}\n${stderr}`.trim();
      if (/logged in/i.test(out) && !/not logged in/i.test(out)) {
        if (/api key/i.test(out)) {
          return { installed: true, loggedIn: false, detail: 'Signed in with an API key, not a ChatGPT subscription. Run "codex login" in a terminal.' };
        }
        return { installed: true, loggedIn: true, detail: `${ver} · ChatGPT subscription` };
      }
      return { installed: true, loggedIn: false, detail: 'Not signed in. Run "codex login" in a terminal.' };
    } catch {
      return { installed: true, loggedIn: false, detail: 'Not signed in. Run "codex login" in a terminal.' };
    }
  } catch {
    return {
      installed: false,
      loggedIn: false,
      detail: codex === "codex" ? "Codex CLI wasn't found on this computer. Install @openai/codex, or set ODAJA_CODEX." : `No Codex CLI at ${codex}.`,
    };
  }
}

export function cliStatus(provider: CliProvider): Promise<CliStatus> {
  switch (provider) {
    case "claude-code":
      return claudeCodeStatus();
    case "antigravity":
      return agyStatus();
    case "codex-cli":
      return codexStatus();
  }
}

export async function allCliStatuses(): Promise<Record<CliProvider, CliStatus>> {
  const [claudeCode, antigravity, codexCli] = await Promise.all([claudeCodeStatus(), agyStatus(), codexStatus()]);
  return { "claude-code": claudeCode, antigravity, "codex-cli": codexCli };
}

// --- Helpers ---------------------------------------------------------------

function cleanToolName(name: unknown): string {
  return String(name ?? "tool").replace(/^mcp_+odaja_+/, "").replace(/^odaja_+/, "");
}

function summarize(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value.slice(0, 300);
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "text" in item && typeof (item as { text?: unknown }).text === "string") return (item as { text: string }).text;
        return "(image)";
      })
      .join(" ")
      .slice(0, 300);
  }
  if (typeof value === "object" && "content" in value) return summarize((value as { content: unknown }).content);
  try {
    return JSON.stringify(value).slice(0, 300);
  } catch {
    return String(value).slice(0, 300);
  }
}

function imageExt(mimeType: string): string {
  if (mimeType.includes("png")) return "png";
  if (mimeType.includes("webp")) return "webp";
  if (mimeType.includes("gif")) return "gif";
  return "jpg";
}

async function writeTempImages(dir: string, images: ImageInput[]): Promise<string[]> {
  const paths: string[] = [];
  for (let i = 0; i < images.length; i++) {
    const img = images[i]!;
    const file = path.join(dir, `turn-image-${Date.now()}-${i}.${imageExt(img.mimeType)}`);
    await fsp.writeFile(file, Buffer.from(img.data, "base64"));
    paths.push(file);
  }
  return paths;
}

async function removeFiles(paths: string[]) {
  await Promise.all(paths.map((p) => fsp.unlink(p).catch(() => {})));
}

function runJsonlProcess(
  chatId: string,
  command: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; stdinText?: string; label: string },
  onLine: (msg: Record<string, unknown>) => void,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const proc = spawn(command, args, { cwd: options.cwd, env: options.env });
    activeTurns.set(chatId, proc);
    let buffer = "";
    let stderr = "";
    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (chunk: string) => {
      buffer += chunk;
      let nl: number;
      while ((nl = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        try {
          onLine(JSON.parse(line));
        } catch {
          // Ignore non-JSON log lines.
        }
      }
    });
    proc.stderr.on("data", (d) => (stderr = (stderr + d).slice(-2000)));
    proc.on("error", (err) => {
      if (activeTurns.get(chatId) === proc) activeTurns.delete(chatId);
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT") {
        reject(new Error(`${options.label} isn't installed on this computer (${command} not found). Install it and sign in from a terminal first.`));
      } else {
        reject(new Error(`${options.label} couldn't start: ${err.message}`));
      }
    });
    proc.on("exit", (code, signal) => {
      if (activeTurns.get(chatId) === proc) activeTurns.delete(chatId);
      if (buffer.trim()) {
        try {
          onLine(JSON.parse(buffer.trim()));
        } catch {
          // Ignore trailing non-JSON output.
        }
      }
      if (signal === "SIGINT" || code === 0) resolve();
      else {
        const detail = stderr.trim().split("\n").at(-1);
        reject(new Error(`${options.label} stopped (exit ${code ?? "?"})${detail ? `: ${detail}` : ""}`));
      }
    });
    if (options.stdinText !== undefined) {
      proc.stdin.write(options.stdinText);
      proc.stdin.end();
    } else {
      proc.stdin.end();
    }
  });
}

// --- Antigravity CLI (agy) runner ------------------------------------------

async function startAgy(req: TurnRequest, odajaUrl: string, agy: string): Promise<AgyProcess> {
  const scratchDir = path.join(os.tmpdir(), "odaja-agy", req.chatId);
  const agentsDir = path.join(scratchDir, ".agents");
  await fsp.mkdir(agentsDir, { recursive: true });

  const mcp = mcpCommand();
  const mcpConfig = {
    mcpServers: {
      odaja: {
        command: mcp.command,
        args: mcp.args,
        env: { ODAJA_URL: odajaUrl, ODAJA_CHAT_ID: req.chatId },
      },
    },
  };
  await fsp.writeFile(path.join(agentsDir, "mcp_config.json"), JSON.stringify(mcpConfig, null, 2));
  const rules = `${SYSTEM_PROMPT}\n\nUse only the Odaja MCP tools (get_overview, add_object, update_wall, screenshot, check_issues, etc.) to inspect and edit the home. Do not use shell commands or edit files directly.`;
  await fsp.writeFile(path.join(scratchDir, "AGENTS.md"), rules);

  const args = [
    "--input-format", "stream-json",
    "--output-format", "stream-json",
    "--dangerously-skip-permissions",
    "--disable-slash-commands",
    ...(req.model && req.model !== "default" ? ["--model", req.model] : []),
    ...(req.session ? ["--conversation", req.session] : []),
  ];

  const proc = spawn(agy, args, { env: agyEnv(), cwd: scratchDir });
  const entry: AgyProcess = { proc, model: req.model, lastUsed: Date.now() };
  let buffer = "";
  let stderr = "";
  proc.stdout.setEncoding("utf8");
  proc.stdout.on("data", (chunk: string) => {
    buffer += chunk;
    let nl: number;
    while ((nl = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      try {
        entry.onLine?.(JSON.parse(line));
      } catch {
        // Ignore non-JSON log lines.
      }
    }
  });
  proc.stderr.on("data", (d) => (stderr = (stderr + d).slice(-2000)));
  proc.on("error", (err) => {
    if (agyProcesses.get(req.chatId) === entry) agyProcesses.delete(req.chatId);
    const code = (err as NodeJS.ErrnoException).code;
    entry.onExit?.(
      code === "ENOENT"
        ? `Antigravity CLI isn't installed on this computer (${agy} not found). Install it from antigravity.google first.`
        : `Antigravity CLI couldn't start: ${err.message}`,
    );
  });
  proc.on("exit", (code) => {
    if (agyProcesses.get(req.chatId) === entry) agyProcesses.delete(req.chatId);
    const detail = stderr.trim().split("\n").at(-1);
    entry.onExit?.(`Antigravity CLI stopped (exit ${code ?? "?"})${detail ? `: ${detail}` : ""}`);
  });
  agyProcesses.set(req.chatId, entry);
  return entry;
}

async function runAgyTurn(req: TurnRequest, odajaUrl: string, emit: (e: ChatEvent) => void): Promise<string | undefined> {
  let entry = agyProcesses.get(req.chatId);
  if (entry && entry.model !== req.model) {
    entry.onExit = undefined;
    entry.proc.kill();
    agyProcesses.delete(req.chatId);
    entry = undefined;
  }
  entry ??= await startAgy(req, odajaUrl, await agyCommand());
  const current = entry;
  current.lastUsed = Date.now();
  let session = req.session;

  const scratchDir = path.join(os.tmpdir(), "odaja-agy", req.chatId);
  const tempImages = await writeTempImages(scratchDir, req.images);
  const imageNote = tempImages.length
    ? `\n\n[Attached image file${tempImages.length > 1 ? "s" : ""}: ${tempImages.join(", ")} (also available through Odaja's photo tools)]`
    : "";
  const promptText = `${req.text}${imageNote}`;

  try {
    await new Promise<void>((resolve, reject) => {
      let stopped = false;
      let sawText = false;
      const startedTools = new Set<string>();
      const finish = (err?: Error) => {
        current.onLine = undefined;
        current.onExit = undefined;
        if (err && !stopped) reject(err);
        else resolve();
      };
      current.onExit = (message) => {
        stopped = current.proc.signalCode === "SIGINT";
        finish(new Error(message));
      };
      current.onLine = (msg) => {
        if (msg.event === "init") {
          if (typeof msg.conversation_id === "string") session = msg.conversation_id;
        } else if (msg.event === "step_update") {
          const su = msg.step_update as Record<string, unknown> | undefined;
          if (!su) return;
          if (typeof su.conversation_id === "string") session = su.conversation_id;
          if (su.step_type === "agent_response" && typeof su.text_delta === "string" && su.text_delta) {
            sawText = true;
            emit({ type: "text", delta: su.text_delta });
          } else if (su.step_type === "tool") {
            const id = `step-${su.step_index ?? Date.now()}`;
            const info = su.tool_info as { name?: string; parameters?: unknown; output?: unknown; error?: { message?: string } } | undefined;
            const name = cleanToolName(su.tool_name ?? info?.name);
            if (!startedTools.has(id)) {
              startedTools.add(id);
              emit({ type: "tool-start", id, name, input: info?.parameters });
            }
            if (su.state === "DONE") {
              emit({ type: "tool-end", id, ok: !info?.error, summary: summarize(info?.error?.message ?? info?.output) });
            }
          }
        } else if (msg.event === "result") {
          const res = msg.result as Record<string, unknown> | undefined;
          if (typeof res?.conversation_id === "string") session = res.conversation_id;
          if (!sawText && typeof res?.response === "string" && res.response) {
            emit({ type: "text", delta: res.response });
          }
          if (res?.status && res.status !== "SUCCESS" && res.status !== "INTERRUPTED") {
            emit({ type: "error", message: String(res.error ?? `Antigravity ended with ${res.status}`) });
          }
          finish();
        }
      };
      const line = { event: "user", message: { content: promptText } };
      current.proc.stdin.write(JSON.stringify(line) + "\n");
    });
  } finally {
    await removeFiles(tempImages);
  }
  return session;
}

// --- Codex CLI runner ------------------------------------------------------

async function runCodexTurn(req: TurnRequest, odajaUrl: string, emit: (e: ChatEvent) => void): Promise<string | undefined> {
  const scratchDir = path.join(os.tmpdir(), "odaja-codex", req.chatId);
  await fsp.mkdir(scratchDir, { recursive: true });
  const systemMdPath = path.join(scratchDir, "system.md");
  await fsp.writeFile(systemMdPath, SYSTEM_PROMPT);

  const tempImages = await writeTempImages(scratchDir, req.images);
  const mcp = mcpCommand();
  const configArgs = [
    "-c", `mcp_servers.odaja.command=${JSON.stringify(mcp.command)}`,
    "-c", `mcp_servers.odaja.args=${JSON.stringify(mcp.args)}`,
    "-c", `mcp_servers.odaja.env={ODAJA_URL=${JSON.stringify(odajaUrl)}, ODAJA_CHAT_ID=${JSON.stringify(req.chatId)}}`,
    "-c", `model_instructions_file=${JSON.stringify(systemMdPath)}`,
  ];
  const modelArgs = req.model && req.model !== "default" ? ["--model", req.model] : [];
  const imageArgs = tempImages.flatMap((p) => ["-i", p]);

  const args = req.session
    ? ["exec", "resume", req.session, "--json", "--skip-git-repo-check", ...modelArgs, ...configArgs, ...imageArgs, "-"]
    : ["exec", "--json", "--skip-git-repo-check", "--sandbox", "read-only", ...modelArgs, ...configArgs, ...imageArgs, "-"];

  let session = req.session;
  const codex = await codexCommand();

  try {
    await runJsonlProcess(
      req.chatId,
      codex,
      args,
      { cwd: scratchDir, env: codexEnv(), stdinText: req.text, label: "Codex CLI" },
      (msg) => {
        if (msg.type === "thread.started" && typeof msg.thread_id === "string") {
          session = msg.thread_id;
        } else if (msg.type === "item.started") {
          const item = msg.item as Record<string, unknown> | undefined;
          if (item?.type === "mcp_tool_call") {
            emit({
              type: "tool-start",
              id: String(item.id ?? `tool-${Date.now()}`),
              name: cleanToolName(item.tool ?? item.name),
              input: item.arguments ?? item.input,
            });
          }
        } else if (msg.type === "item.completed") {
          const item = msg.item as Record<string, unknown> | undefined;
          if (item?.type === "mcp_tool_call") {
            const ok = item.status !== "failed" && !item.error;
            emit({
              type: "tool-end",
              id: String(item.id ?? ""),
              ok,
              summary: summarize(item.error ?? item.result),
            });
          } else if (item?.type === "agent_message") {
            const text = typeof item.text === "string" ? item.text : summarize(item.content);
            if (text) emit({ type: "text", delta: text });
          }
        } else if (msg.type === "error" || msg.type === "turn.failed") {
          const errObj = msg.error as { message?: string } | string | undefined;
          const message = typeof errObj === "string" ? errObj : errObj?.message ?? String(msg.message ?? "Codex CLI reported an error");
          emit({ type: "error", message });
        }
      },
    );
  } finally {
    await removeFiles(tempImages);
  }
  return session;
}

export function runCliTurn(provider: CliProvider, req: TurnRequest, odajaUrl: string, emit: (e: ChatEvent) => void): Promise<string | undefined> {
  switch (provider) {
    case "claude-code":
      return runClaudeCodeTurn(req, odajaUrl, emit);
    case "antigravity":
      return runAgyTurn(req, odajaUrl, emit);
    case "codex-cli":
      return runCodexTurn(req, odajaUrl, emit);
  }
}
