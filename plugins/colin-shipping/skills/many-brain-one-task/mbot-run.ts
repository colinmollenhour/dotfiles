#!/usr/bin/env bun
/**
 * mbot-run.ts — durable control plane for Many Brain One Task / ultra-review.
 *
 * OpenCode reliability (2026-08, HTTP API 2026-10):
 * - OpenCode 2 (`GET /api/info`): `/api/session` and `/api/model`.
 * - OpenCode 1 (`/config/providers` JSON, including the Seamus bot): `/session`.
 * - No occtl binary and no run-opencode.ts. Both generations go through opencode-v2.ts.
 * - Cheap preflight before fan-out: HTTP probe of the attach server, else `opencode --version`.
 *   No model call unless `smoke --deep` / plan `smoke_deep`. Unreachable attach → local spawn.
 * - A slot whose attach run cannot connect retries once locally; later slots skip attach.
 * - Pin models against the attach catalog (`/api/model` on v2, `/config/providers` on v1)
 * - Default concurrency 3 for OpenCode (shared server contention)
 * - Fail-closed harvest: empty after launch = failed, not "wait forever"
 * - Timeout recovery: interrupt the session and read its latest assistant text
 * - `barrier` command: wait for slots without hanging on permanent empties
 *
 * Commands:
 *   bun mbot-run.ts init --run-dir .tmp/ultra-N
 *   bun mbot-run.ts smoke --run-dir .tmp/ultra-N --attach http://127.0.0.1:4096 --model openai/gpt-6.2-sol [--deep]
 *   bun mbot-run.ts launch --plan .tmp/ultra-N/plan.json [--detach]
 *   bun mbot-run.ts harvest --run-dir .tmp/ultra-N
 *   bun mbot-run.ts candidates --run-dir .tmp/ultra-N
 *   bun mbot-run.ts status --run-dir .tmp/ultra-N
 *   bun mbot-run.ts barrier --run-dir .tmp/ultra-N [--timeout-ms 1200000]
 *   bun mbot-run.ts usage --run-dir .tmp/ultra-N [--title-prefix P] [--since 14d]
 *
 * Per-slot wall: launch writes started_at when the worker actually starts,
 * ended_at + wall_ms when the child returns. harvest MUST NOT stamp a shared
 * batch-completion ended_at over those values.
 *
 * Plan JSON:
 * {
 *   "run_dir": ".tmp/ultra-N",
 *   "attach": "http://127.0.0.1:4096",
 *   "timeout_ms": 1200000,
 *   "concurrency": 3,
 *   "opencode_mode": "auto",   // auto | attach | local | skip
 *   "slots": [{ "slot", "planned_model", "provider_model_id", "harness", "prompt", "out", ... }]
 * }
 *
 * harness: anthropic (OpenCode then Claude CLI) | claude | opencode | occtl | grok | agy | external
 *   agy = Antigravity CLI (`agy`), read-only `--mode plan`; provider_model_id may carry a
 *   provider prefix (`openrouter/google/gemini-4-neon`), only the last segment is sent.
 * stdout: always one JSON object for jq.
 */

import { spawn, spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"
import {
  defaultOpencodeAgent,
  defaultOpencodeVariant,
  inferProjectDir,
  resolvePlanPath,
} from "./mbot-paths.ts"
import {
  fetchLatestAssistantText,
  opencodeCliMajor,
  probeOpencode,
  runOpencodeV1,
  runOpencodeV2,
  withEphemeralServer,
  type OpencodeApi,
} from "./opencode-v2.ts"

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))

const HARNESS_FOOTER =
  "Do not spawn subagents. Emit the COMPLETE result as your final assistant message. Do not use the Write tool on the --out path; the harness captures your final message into that file."

const DEFAULT_OPENCODE_CONCURRENCY = 3
const DEFAULT_GROK_CONCURRENCY = 2
const DEFAULT_AGY_CONCURRENCY = 3
const DEFAULT_AGY_CLI_MODEL = "gemini-4-neon"
const DEFAULT_GROK_CLI_MODEL = "grok-4.7"
const DEFAULT_SMOKE_TIMEOUT_MS = 45_000
const DEFAULT_SLOT_TIMEOUT_MS = 1_200_000
const DEFAULT_GROK_TIMEOUT_MS = 1_200_000
const GROK_FAST_FAILURE_MS = 30_000
const GROK_FAST_FAILURE_LIMIT = 3
const LAUNCH_HEARTBEAT_MS = 2000
const LAUNCH_STALE_MS = 30_000

type OpencodeMode = "auto" | "attach" | "local" | "skip"
type SlotStatus =
  | "pending"
  | "running"
  | "ok"
  | "empty"
  | "failed"
  | "timeout"
  | "skipped"
  | "external"

interface Slot {
  slot: string
  phase?: string
  planned_model: string
  provider_model_id?: string
  harness: "opencode" | "occtl" | "grok" | "agy" | "external" | string
  variant?: string
  /** OpenCode agent name. Defaults to `general`; pass `colin-mbot-read-only` for read-only tasks. */
  agent?: string
  title?: string
  prompt: string
  out: string
  display_name?: string
  backup_used?: boolean
  skip?: boolean
  timeout_ms?: number
  /** Time allowed for a local `opencode serve` to become ready. */
  opencode_ready_timeout_ms?: number
}

function isGrokSlot(slot: Slot): boolean {
  if (slot.harness === "grok") return true
  const pm = (slot.provider_model_id || "").toLowerCase()
  const m = (slot.planned_model || "").toLowerCase()
  const a = (slot.agent || "").toLowerCase()
  return pm.includes("grok") || m.includes("grok") || a.includes("grok")
}

interface Plan {
  run_dir: string
  /** Project directory the participants run in. Defaults to run_dir. Set this
   *  to the repo root when prompts cite repo-relative paths. */
  project_dir?: string
  attach?: string
  password?: string
  timeout_ms?: number
  /** Default readiness time for locally spawned OpenCode servers. */
  opencode_ready_timeout_ms?: number
  grok_timeout_ms?: number
  concurrency?: number
  /** Force OpenCode transport. Default auto (probe then attach|local). */
  opencode_mode?: OpencodeMode
  /** Default OpenCode agent when a slot does not set `agent`. */
  opencode_agent?: string
  /** Default OpenCode variant when a slot does not set `variant`. */
  variant?: string
  /** Preflight with a real model call instead of the HTTP/binary probe. */
  smoke_deep?: boolean
  /** Timeout for the deep (model-call) smoke only. */
  smoke_timeout_ms?: number
  slots: Slot[]
}

interface Meta {
  slot: string
  phase?: string
  planned_model: string
  actual_model: string
  display_name?: string
  provider_model_id?: string
  harness: string
  planned_harness?: string
  actual_harness?: string
  attach_mode?: "attach" | "local" | "none"
  /** Set when the attach run could not connect and the slot re-ran locally. */
  claude_fallback?: string
  attach_fallback?: string
  backup_used: boolean
  prompt: string
  out: string
  title?: string
  session_id?: string | null
  /** Absolute transcript path for `agentsview session sync`. */
  session_file?: string | null
  exit?: number | null
  started_at?: string
  ended_at?: string
  /** Process wall in ms (ended_at − started_at). Survives harvest. */
  wall_ms?: number
  cost_usd?: number | null
  cost_source?: "grok_json" | "agy_json" | "occtl" | "opencode_v1" | "opencode_v2" | "agentsview" | "unavailable" | "none"
  usage?: Record<string, unknown>
  grok_progress?: GrokProgress
  bytes?: number
  markers?: { verdict: number; issue: number }
  status: SlotStatus
  error?: string
  terminal?: boolean
  recovered?: boolean
}

interface GrokProgress {
  loops: number
  tool_calls: number
  first_token: boolean
  last_phase?: string
  last_event_at?: string
}

interface GrokCircuit {
  fast_failures: number
  open_reason?: string
}

interface UltraReviewIdentity {
  product: string
  version: string
  label: string
  header: string
  notes?: string
}

interface State {
  phase: string
  updated_at: string
  run_dir: string
  slots: Record<string, Meta>
  opencode?: OpencodePreflight
  /** Frozen at first mbot-run command of the run. Do not overwrite later. */
  ultra_review?: UltraReviewIdentity
}

interface LaunchHeartbeat {
  id: string
  pid: number
  status: "starting" | "running" | "complete" | "failed"
  started_at: string
  updated_at: string
  finished_at?: string
  error?: string
}

interface OpencodePreflight {
  mode: OpencodeMode
  attach?: string
  attach_url?: string
  smoke_ok: boolean
  smoke_ms?: number
  smoke_error?: string
  /** http = attach catalog, binary = `opencode --version`, model = deep smoke. */
  probe?: "http" | "binary" | "model"
  /** v2 is `/api/*`. v1 is `/config/providers` and `/session`. */
  api?: OpencodeApi
  version?: string
  model_requested?: string
  model_resolved?: string
  models_checked?: number
  transport?: "opencode-v1" | "opencode-v2"
  timestamp: string
}

function die(msg: string, code = 2): never {
  console.error(`mbot-run: ${msg}`)
  process.exit(code)
}

const ULTRA_REVIEW_VERSION_FILE = join(SCRIPT_DIR, "ultra-review-version.json")

function seamusGitSha(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const raw = (env.SEAMUS_GIT_SHA || env.GIT_COMMIT || "").trim().toLowerCase()
  if (!/^[0-9a-f]{4,40}$/.test(raw)) return undefined
  return raw.length > 7 ? raw.slice(0, 7) : raw
}

export function loadUltraReviewIdentity(env: NodeJS.ProcessEnv = process.env): UltraReviewIdentity {
  let product = "Ultra Review"
  let version = "0.0"
  let notes: string | undefined
  if (existsSync(ULTRA_REVIEW_VERSION_FILE)) {
    try {
      const raw = readJson<{ product?: string; version?: string; notes?: string }>(
        ULTRA_REVIEW_VERSION_FILE,
      )
      if (raw.product?.trim()) product = raw.product.trim()
      if (raw.version?.trim()) version = raw.version.trim()
      if (raw.notes?.trim()) notes = raw.notes.trim()
    } catch {
      /* keep defaults */
    }
  }
  const sha = seamusGitSha(env)
  if (sha) version = sha
  return {
    product,
    version,
    label: `${product} ${version}`,
    header: `AI Ultra Review ${version}`,
    notes,
  }
}

/** Freeze identity on init/launch. Never overwrite, never backfill an old run at harvest. */
function freezeUltraReview(state: State): UltraReviewIdentity {
  if (state.ultra_review?.version) return state.ultra_review
  state.ultra_review = loadUltraReviewIdentity()
  return state.ultra_review
}

function abs(runDir: string, p: string, projectDir?: string): string {
  return resolvePlanPath(p, {
    runDir,
    projectDir: projectDir || inferProjectDir(runDir),
  })
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T
}

function writeJson(path: string, data: unknown): void {
  mkdirSync(dirname(path), { recursive: true })
  const temp = `${path}.${process.pid}.${randomUUID()}.tmp`
  try {
    const mode = existsSync(path) ? statSync(path).mode & 0o777 : 0o600
    writeFileSync(temp, JSON.stringify(data, null, 2) + "\n", { mode })
    renameSync(temp, path)
  } catch (error) {
    try { unlinkSync(temp) } catch { /* no temp file */ }
    throw error
  }
}

function nowIso(): string {
  return new Date().toISOString()
}

function wallMs(startedAt?: string, endedAt?: string): number | undefined {
  if (!startedAt || !endedAt) return undefined
  const a = Date.parse(startedAt)
  const b = Date.parse(endedAt)
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return undefined
  return b - a
}

function writeSessionSidecar(outPath: string, sessionId: string): void {
  const id = sessionId.trim()
  if (!id) return
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath + ".session", `${id}\n`)
}

interface GrokJson {
  text?: string
  sessionId?: string
  total_cost_usd?: number
  usage?: Record<string, unknown>
  modelUsage?: Record<string, unknown>
  num_turns?: number
  requestId?: string
  [key: string]: unknown
}

interface AgyResult {
  status?: string
  response?: string
  error?: string
  conversation_id?: string
  finished_reason?: string | null
  usage?: Record<string, unknown>
  num_turns?: number
}

/** `agy --output-format stream-json` is NDJSON; the last `result` event carries the answer. */
export function parseAgyStream(stdout: string): { text: string; result: AgyResult | null } {
  let result: AgyResult | null = null
  for (const line of stdout.split(/\r?\n/)) {
    const t = line.trim()
    if (!t.startsWith("{")) continue
    try {
      const ev = JSON.parse(t) as { event?: string; result?: AgyResult } & AgyResult
      if (ev.event === "result") result = ev.result ?? ev
    } catch {
      /* partial or non-JSON line */
    }
  }
  // agy renders file references as `[a.ts:3](file:///abs/a.ts#L3)`; keep the label only.
  const text = typeof result?.response === "string"
    ? result.response.replace(/\[([^\]\n]*)\]\(file:\/\/[^)\s]*\)/g, "$1")
    : ""
  return { text, result }
}

/** Last path segment: `openrouter/google/gemini-4-neon` -> `gemini-4-neon`. */
export function agyModelName(id: string | undefined): string {
  const last = (id || "").split("/").filter(Boolean).pop()
  return last || DEFAULT_AGY_CLI_MODEL
}

/**
 * Gemini 4 Neon list price, USD per 1M tokens. agy reports no dollars. Its usage has
 * `total_tokens = input_tokens + output_tokens`, `cache_read_tokens` is a subset of
 * `input_tokens`, and `output_tokens` already includes `thinking_tokens`.
 */
export const AGY_PRICE_PER_M = { input: 3, cachedInput: 0.15, output: 15 } as const

export function agyCostUsd(usage: Record<string, unknown> | undefined): number | null {
  if (!usage) return null
  const n = (k: string) => (typeof usage[k] === "number" && Number.isFinite(usage[k]) ? (usage[k] as number) : 0)
  const input = n("input_tokens")
  const output = n("output_tokens")
  if (input + output <= 0) return null
  const cached = Math.min(n("cache_read_tokens"), input)
  const usd = ((input - cached) * AGY_PRICE_PER_M.input + cached * AGY_PRICE_PER_M.cachedInput + output * AGY_PRICE_PER_M.output) / 1_000_000
  return Math.round(usd * 1e6) / 1e6
}

export function agyEffort(variant: string | undefined): string {
  const v = (variant || "high").toLowerCase()
  if (v === "max") return "xhigh"
  return ["low", "medium", "high", "xhigh"].includes(v) ? v : "high"
}

function parseGrokStdout(stdout: string): { text: string; parsed: GrokJson | null } {
  const trimmed = stdout.trim()
  const start = trimmed.indexOf("{")
  const end = trimmed.lastIndexOf("}")
  if (start < 0 || end <= start) return { text: stdout, parsed: null }
  try {
    const parsed = JSON.parse(trimmed.slice(start, end + 1)) as GrokJson
    const text = typeof parsed.text === "string" ? parsed.text : stdout
    return { text, parsed }
  } catch {
    return { text: stdout, parsed: null }
  }
}

function xdgDataHome(): string {
  return process.env.XDG_DATA_HOME || join(homedir(), ".local/share")
}

function grokSessionsRoot(): string {
  return join(process.env.GROK_HOME || join(homedir(), ".grok"), "sessions")
}

/** Locate the on-disk OpenCode session JSON for agentsview sync. */
function findOpencodeSessionFile(sessionId: string | null | undefined): string | null {
  if (!sessionId) return null
  const raw = sessionId.replace(/^opencode:/, "").trim()
  if (!raw.startsWith("ses_")) return null
  const name = raw.endsWith(".json") ? raw : `${raw}.json`
  const root = join(xdgDataHome(), "opencode", "storage", "session")
  if (!existsSync(root)) return null
  try {
    for (const proj of readdirSync(root)) {
      const p = join(root, proj, name)
      if (existsSync(p)) return p
    }
  } catch {
    /* ignore */
  }
  return null
}

/** Locate Grok `summary.json` (cwd-encoded / walk). */
function findGrokSessionFile(
  sessionId: string | null | undefined,
  cwd?: string,
): string | null {
  if (!sessionId) return null
  const raw = sessionId.replace(/^grok:/, "").trim()
  if (!raw) return null
  const root = grokSessionsRoot()
  if (!existsSync(root)) return null
  const candidates: string[] = []
  if (cwd) {
    candidates.push(join(root, encodeURIComponent(resolve(cwd)), raw, "summary.json"))
  }
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  try {
    for (const dir of readdirSync(root)) {
      const p = join(root, dir, raw, "summary.json")
      if (existsSync(p)) return p
    }
  } catch {
    /* ignore */
  }
  return null
}

function grokProgressFor(sessionId: string, cwd: string): GrokProgress | undefined {
  const summary = findGrokSessionFile(sessionId, cwd)
  if (!summary) return undefined
  const eventsPath = join(dirname(summary), "events.jsonl")
  if (!existsSync(eventsPath)) return undefined
  const progress: GrokProgress = { loops: 0, tool_calls: 0, first_token: false }
  try {
    for (const line of readFileSync(eventsPath, "utf8").split("\n")) {
      if (!line) continue
      let event: { type?: string; phase?: string; ts?: string }
      try { event = JSON.parse(line) } catch { continue }
      if (event.type === "loop_started") progress.loops++
      else if (event.type === "tool_started") progress.tool_calls++
      else if (event.type === "first_token") progress.first_token = true
      else if (event.type === "phase_changed") progress.last_phase = event.phase
      if (event.ts) progress.last_event_at = event.ts
    }
    return progress
  } catch {
    return undefined
  }
}

function grokProgressSummary(progress: GrokProgress | undefined): string {
  if (!progress) return "no session trace"
  return `${progress.loops} loops, ${progress.tool_calls} tool calls, last phase ${progress.last_phase || "unknown"}`
}

function resolveSessionFile(
  sessionId: string | null | undefined,
  harness: string,
  cwd?: string,
): string | null {
  if (!sessionId) return null
  const h = harness.toLowerCase()
  if (h.includes("grok")) return findGrokSessionFile(sessionId, cwd)
  if (h.includes("opencode") || h.includes("occtl")) {
    return findOpencodeSessionFile(sessionId)
  }
  return findOpencodeSessionFile(sessionId) || findGrokSessionFile(sessionId, cwd)
}

function countMarkers(text: string): { verdict: number; issue: number } {
  const verdict = (text.match(/\bVERDICT\s*:/gi) || []).length
  const issue =
    (text.match(/<<<\s*ISSUE\s*>>>/gi) || []).length +
    (text.match(/^#{1,3}\s+Issue\b/gim) || []).length
  return { verdict, issue }
}

export function isRich(text: string): boolean {
  const t = text.trim()
  if (!t) return false
  if (/<<<\s*ISSUE\s*>>>/i.test(t)) return true
  if (/BEGIN_MBOD_JSON/i.test(t)) return true
  const markers = countMarkers(t)
  if (markers.issue > 0) return true
  // A 20-byte "VERDICT: 0 candidates" is a stub, not a review.
  if (markers.verdict > 0 && t.length >= 256) return true
  if (/<<<\s*(VERDICT|END)\s*>>>/i.test(t) && t.length >= 256) return true
  if ((t.match(/^#{1,3}\s+\S/gm) || []).length >= 3 && t.length >= 512) return true
  return t.length >= 2048
}

/** Slot is finished for barrier purposes (success or permanent failure). */
function isTerminal(status: SlotStatus): boolean {
  return (
    status === "ok" ||
    status === "failed" ||
    status === "timeout" ||
    status === "empty" ||
    status === "skipped" ||
    status === "external"
  )
}

function isExternalSlot(slot: Slot, meta?: Meta): boolean {
  return (
    slot.harness === "external" ||
    meta?.harness === "external" ||
    meta?.actual_harness === "external" ||
    meta?.status === "external"
  )
}

function outBytes(outPath: string, meta?: Meta): number {
  if ((meta?.bytes ?? 0) > 0) return meta!.bytes as number
  try {
    if (existsSync(outPath)) return statSync(outPath).size
  } catch {
    /* ignore */
  }
  return 0
}

/** External slots are terminal for barrier only once the Agent-owned body exists. */
function barrierSlotTerminal(slot: Slot, meta: Meta | undefined, outPath: string): boolean {
  if (isExternalSlot(slot, meta)) return outBytes(outPath, meta) > 0
  if (!meta) return false
  return meta.terminal ?? isTerminal(meta.status)
}

function loadState(runDir: string): State {
  const path = join(runDir, "STATE.json")
  if (existsSync(path)) return readJson<State>(path)
  return { phase: "init", updated_at: nowIso(), run_dir: runDir, slots: {} }
}

function saveState(state: State): void {
  state.updated_at = nowIso()
  writeJson(join(state.run_dir, "STATE.json"), state)
}

function launchHeartbeatPath(runDir: string): string {
  return join(runDir, "launch-heartbeat.json")
}

function startLaunchHeartbeat(runDir: string): (status: "complete" | "failed", error?: string) => void {
  const startedAt = nowIso()
  const heartbeat: LaunchHeartbeat = {
    id: process.env.MBOT_LAUNCH_ID || randomUUID(),
    pid: process.pid,
    status: "running",
    started_at: startedAt,
    updated_at: startedAt,
  }
  const update = () => {
    heartbeat.updated_at = nowIso()
    writeJson(launchHeartbeatPath(runDir), heartbeat)
  }
  update()
  const timer = setInterval(() => {
    try { update() } catch (error) { console.error(`mbot-run: heartbeat write failed: ${error}`) }
  }, LAUNCH_HEARTBEAT_MS)
  timer.unref()
  return (status, error) => {
    clearInterval(timer)
    heartbeat.status = status
    heartbeat.finished_at = nowIso()
    heartbeat.error = error
    update()
  }
}

function launchFailureReason(runDir: string): string | undefined {
  let heartbeat: LaunchHeartbeat
  try {
    heartbeat = readJson<LaunchHeartbeat>(launchHeartbeatPath(runDir))
  } catch {
    return undefined
  }
  if (heartbeat.status === "failed") return heartbeat.error || "launcher failed"
  if (heartbeat.status !== "running" && heartbeat.status !== "starting") return undefined
  const age = Date.now() - Date.parse(heartbeat.updated_at)
  let pid = heartbeat.pid
  if (heartbeat.status === "starting" && pid <= 0) {
    if (!Number.isFinite(age) || age < LAUNCH_HEARTBEAT_MS) return undefined
    try { pid = Number(readFileSync(join(runDir, "launch.pid"), "utf8").trim()) } catch { /* no pid yet */ }
  }
  if (!Number.isInteger(pid) || pid <= 0) {
    return Number.isFinite(age) && age > LAUNCH_STALE_MS ? "launcher never started" : undefined
  }
  let alive = false
  try {
    process.kill(pid, 0)
    alive = true
  } catch (error) {
    alive = (error as NodeJS.ErrnoException).code === "EPERM"
  }
  if (!alive) return `launcher process ${pid} exited before completing the batch`
  if (Number.isFinite(age) && age > LAUNCH_STALE_MS) {
    return `launcher heartbeat is stale (${Math.round(age / 1000)}s)`
  }
  return undefined
}

function normalizeAttachUrl(attach?: string): string | undefined {
  if (!attach) return undefined
  const t = attach.trim()
  if (!t) return undefined
  if (t.startsWith("http://") || t.startsWith("https://")) return t.replace(/\/$/, "")
  // host:port
  return `http://${t.replace(/\/$/, "")}`
}

/**
 * URL to dial. `OPENCODE_SERVER_HOST` / `OPENCODE_SERVER_PORT` win when set
 * (Seamus `gitlab.env`); otherwise the plan attach URL is used.
 */
export function resolveAttachUrl(attach?: string): string | undefined {
  const fromAttach = normalizeAttachUrl(attach)
  const host = process.env.OPENCODE_SERVER_HOST?.trim()
  if (!host) return fromAttach
  let port = process.env.OPENCODE_SERVER_PORT?.trim() || ""
  let proto = "http"
  if (fromAttach) {
    try {
      const u = new URL(fromAttach)
      if (!port) port = u.port
      if (u.protocol === "https:") proto = "https"
    } catch {
      /* keep defaults */
    }
  }
  if (!port) port = "4096"
  return `${proto}://${host}:${port}`
}

function readSessionId(outPath: string, fallback?: string | null): string | null {
  if (fallback) return fallback
  const sessionFile = outPath + ".session"
  if (!existsSync(sessionFile)) return null
  try {
    return readFileSync(sessionFile, "utf8").trim().split("\n")[0] || null
  } catch {
    return null
  }
}

/** Salvage a thin/empty --out from the OpenCode session after timeout or empty JSON. */
async function recoverSlotBody(opts: {
  outPath: string
  sessionId?: string | null
  attach?: string
  password?: string
  api?: OpencodeApi
}): Promise<{ body: string; recovered: boolean; sessionId: string | null }> {
  let body = ""
  if (existsSync(opts.outPath)) {
    try {
      body = readFileSync(opts.outPath, "utf8")
    } catch {
      body = ""
    }
  }
  const sessionId = readSessionId(opts.outPath, opts.sessionId)
  if (isRich(body) || !sessionId) return { body, recovered: false, sessionId }

  let salvaged = ""
  const attach = opts.attach ? resolveAttachUrl(opts.attach) : undefined
  if (attach) {
    try {
      salvaged = await fetchLatestAssistantText(attach, sessionId, opts.password, opts.api)
    } catch {
      salvaged = ""
    }
  }
  if (salvaged && (isRich(salvaged) || salvaged.trim().length > body.trim().length)) {
    mkdirSync(dirname(opts.outPath), { recursive: true })
    writeFileSync(opts.outPath, salvaged)
    return { body: salvaged, recovered: true, sessionId }
  }
  return { body, recovered: false, sessionId }
}

function runCmd(
  cmd: string,
  args: string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number; inputFile?: string } = {},
): Promise<{ code: number; stdout: string; stderr: string; timedOut: boolean; signal?: NodeJS.Signals }> {
  return new Promise((resolvePromise) => {
    const input = opts.inputFile ? openSync(opts.inputFile, "r") : undefined
    let child
    try {
      child = spawn(cmd, args, {
        cwd: opts.cwd, env: opts.env ?? process.env,
        stdio: [input ?? "ignore", "pipe", "pipe"],
      })
    } finally {
      if (input !== undefined) closeSync(input)
    }
    let stdout = ""
    let stderr = ""
    let timedOut = false
    let closed = false
    let killTimer: NodeJS.Timeout | undefined
    const timer =
      opts.timeoutMs && opts.timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true
            child.kill("SIGTERM")
            killTimer = setTimeout(() => {
              if (!closed) child.kill("SIGKILL")
            }, 5000).unref()
          }, opts.timeoutMs)
        : undefined
    child.stdout.on("data", (b: Buffer) => {
      stdout += b.toString()
    })
    child.stderr.on("data", (b: Buffer) => {
      stderr += b.toString()
    })
    child.on("error", (err) => {
      closed = true
      if (timer) clearTimeout(timer)
      if (killTimer) clearTimeout(killTimer)
      resolvePromise({ code: 127, stdout, stderr: err.message + "\n" + stderr, timedOut })
    })
    child.on("close", (code, signal) => {
      closed = true
      if (timer) clearTimeout(timer)
      if (killTimer) clearTimeout(killTimer)
      const signalCode = signal === "SIGTERM" ? 143 : signal === "SIGINT" ? 130 : 1
      resolvePromise({ code: timedOut ? 124 : (code ?? signalCode), stdout, stderr, timedOut, signal: signal || undefined })
    })
  })
}

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  const errors: unknown[] = []
  let i = 0
  async function worker() {
    while (i < items.length) {
      const idx = i++
      try {
        results[idx] = await fn(items[idx])
      } catch (error) {
        errors.push(error)
      }
    }
  }
  const n = Math.max(1, Math.min(concurrency, items.length || 1))
  await Promise.all(Array.from({ length: n }, () => worker()))
  if (errors.length) {
    throw new AggregateError(errors, `slot pool failed: ${errors.map((error) => String(error)).join("; ")}`)
  }
  return results
}

/** Fetch provider/model ids from attach server (best effort). */
async function listAttachModels(
  attach: string,
  password?: string,
  timeoutMs = 8000,
  directory?: string,
): Promise<string[]> {
  return (await probeAttach(attach, password, timeoutMs, directory)).models
}

/**
 * Attach preflight. OpenCode 2 answers `GET /api/info` and lists models at
 * `GET /api/model`. OpenCode 1 answers `GET /config/providers`. A 200 HTML
 * body is the v2 web UI, not a catalog.
 */
async function probeAttach(
  attach: string,
  password?: string,
  timeoutMs = 8000,
  directory?: string,
): Promise<{ ok: boolean; models: string[]; ms: number; error?: string; api?: OpencodeApi; version?: string }> {
  const url = normalizeAttachUrl(attach)
  if (!url) return { ok: false, models: [], ms: 0, error: "no attach url" }
  return probeOpencode(url, password, timeoutMs, directory)
}

/** Local preflight: `opencode --version`. A local run starts `opencode serve` itself. */
function probeLocalOpencode(): { ok: boolean; ms: number; error?: string } {
  const t0 = Date.now()
  const res = spawnSync("opencode", ["--version"], { encoding: "utf8", timeout: 8000 })
  const ms = Date.now() - t0
  if (res.error) return { ok: false, ms, error: `opencode --version: ${res.error.message}` }
  if (res.status !== 0) {
    return { ok: false, ms, error: `opencode --version exited ${res.status}: ${(res.stderr || "").trim().slice(0, 200)}` }
  }
  return { ok: true, ms }
}

const ATTACH_CONNECT_ERROR =
  /cannot connect to opencode server|ECONNREFUSED|ECONNRESET|ENOTFOUND|EHOSTUNREACH|ETIMEDOUT|fetch failed|unable to connect|socket hang up/i

/** True when an attach run died before reaching the server (not a model/tool failure). */
export function isAttachConnectFailure(code: number, stderr: string, body: string): boolean {
  if (code === 0 || code === 124) return false
  if (body.trim()) return false
  return ATTACH_CONNECT_ERROR.test(stderr)
}

/**
 * Resolve a requested model against known attach models.
 * Prefer exact match; then same bare id under openai/ then opencode/.
 */
function resolveModelId(requested: string, available: string[]): string {
  if (!requested) return requested
  if (available.length === 0) return requested
  if (available.includes(requested)) return requested
  const bare = requested.includes("/") ? requested.split("/").slice(1).join("/") : requested
  for (const pref of [`openai/${bare}`, `opencode/${bare}`, bare]) {
    if (available.includes(pref)) return pref
  }
  // fuzzy: ends with bare
  const hit = available.find((m) => m.endsWith("/" + bare) || m === bare)
  return hit || requested
}

type OpencodeTransport = "opencode-v1" | "opencode-v2"

/** v1 when the probe or a local OpenCode 1 binary says so. Otherwise v2. */
function chooseOpencodeTransport(api: OpencodeApi | undefined, local: boolean): OpencodeTransport {
  if (api === "v1") return "opencode-v1"
  if (api === "v2") return "opencode-v2"
  if (local && opencodeCliMajor() === 1) return "opencode-v1"
  return "opencode-v2"
}

interface OpencodeTurn {
  code: number
  text: string
  stderr: string
  timedOut: boolean
  sessionId: string | null
  costUsd: number | null
  usage?: Record<string, unknown>
  api: OpencodeApi
}

/** One OpenCode turn. Attach uses `api`; a local `opencode serve` reports its own. */
async function runOpencodeTurn(opts: {
  attach?: string
  password?: string
  model: string
  variant?: string
  agent?: string
  title?: string
  prompt: string
  directory: string
  timeoutMs: number
  readinessTimeoutMs?: number
  api: OpencodeApi
  onSession?: (id: string) => void
}): Promise<OpencodeTurn> {
  const run = async (baseUrl: string, password: string | undefined, api: OpencodeApi) => {
    const runner = api === "v1" ? runOpencodeV1 : runOpencodeV2
    const result = await runner({
      baseUrl,
      password,
      model: opts.model,
      variant: opts.variant,
      agent: opts.agent,
      title: opts.title,
      prompt: opts.prompt,
      directory: opts.directory,
      timeoutMs: opts.timeoutMs,
      onSession: opts.onSession,
    })
    return { result, api }
  }
  const { result, api } = opts.attach
    ? await run(opts.attach, opts.password, opts.api)
    : await withEphemeralServer((ctx) => run(ctx.baseUrl, ctx.password, ctx.api), {
        readinessTimeoutMs: opts.readinessTimeoutMs,
      })
  return {
    code: result.code,
    text: result.text,
    stderr: result.error || "",
    timedOut: result.code === 124,
    sessionId: result.sessionId,
    costUsd: result.costUsd,
    usage: result.usage,
    api,
  }
}

async function smokeOpencode(opts: {
  runDir: string
  attach?: string
  model: string
  password?: string
  timeoutMs: number
  readinessTimeoutMs?: number
  forceMode?: OpencodeMode
  /** Real model call instead of the HTTP/binary probe. */
  deep?: boolean
}): Promise<OpencodePreflight> {
  const runDir = resolve(opts.runDir)
  mkdirSync(join(runDir, "results"), { recursive: true })
  const attachUrl = resolveAttachUrl(opts.attach)
  const attachProbe =
    attachUrl && opts.forceMode !== "skip" && opts.forceMode !== "local"
      ? await probeAttach(attachUrl, opts.password)
      : undefined
  const available = attachProbe?.models ?? []
  const model = resolveModelId(opts.model, available)

  const chooseTransport = (api: OpencodeApi | undefined, local: boolean) =>
    chooseOpencodeTransport(api, local)
  let transport = chooseTransport(attachProbe?.api, opts.forceMode === "local" || !attachUrl)
  const base: OpencodePreflight = {
    mode: opts.forceMode && opts.forceMode !== "auto" ? opts.forceMode : "auto",
    attach: opts.attach,
    attach_url: attachUrl,
    smoke_ok: false,
    probe: opts.deep ? "model" : undefined,
    api: attachProbe?.api,
    version: attachProbe?.version,
    model_requested: opts.model,
    model_resolved: model,
    models_checked: available.length,
    transport,
    timestamp: nowIso(),
  }

  const check = async (
    target: "attach" | "local",
  ): Promise<{ ok: boolean; ms: number; error?: string }> => {
    if (opts.deep) {
      const once = await runSmokeOnce({
        runDir,
        model,
        attach: target === "attach" ? attachUrl : undefined,
        password: opts.password,
        timeoutMs: opts.timeoutMs,
        readinessTimeoutMs: opts.readinessTimeoutMs,
        tag: target,
        transport,
      })
      if (once.api) {
        base.api = once.api
        base.transport = once.api === "v1" ? "opencode-v1" : "opencode-v2"
        transport = base.transport
      }
      return once
    }
    base.probe = target === "attach" ? "http" : "binary"
    return target === "attach" && attachProbe ? attachProbe : probeLocalOpencode()
  }

  if (opts.forceMode === "skip") {
    base.mode = "skip"
    base.smoke_error = "opencode_mode=skip"
    writeJson(join(runDir, "opencode-preflight.json"), base)
    return base
  }
  if (opts.forceMode === "local") {
    const local = await check("local")
    base.mode = "local"
    base.smoke_ok = local.ok
    base.smoke_ms = local.ms
    base.smoke_error = local.error
    writeJson(join(runDir, "opencode-preflight.json"), base)
    return base
  }

  // Try attach first when URL present and mode auto|attach
  if (attachUrl) {
    const att = await check("attach")
    if (att.ok) {
      base.mode = "attach"
      base.smoke_ok = true
      base.smoke_ms = att.ms
      writeJson(join(runDir, "opencode-preflight.json"), base)
      return base
    }
    base.smoke_error = `attach: ${att.error}`
    if (opts.forceMode === "attach") {
      base.mode = "attach"
      base.smoke_ok = false
      base.smoke_ms = att.ms
      writeJson(join(runDir, "opencode-preflight.json"), base)
      return base
    }
    // fall through to local
  }

  transport = chooseTransport(undefined, true)
  base.transport = transport
  const local = await check("local")
  base.mode = local.ok ? "local" : "skip"
  base.smoke_ok = local.ok
  base.smoke_ms = local.ms
  if (!local.ok) {
    base.smoke_error = [base.smoke_error, `local: ${local.error}`].filter(Boolean).join("; ")
  } else if (base.smoke_error) {
    base.smoke_error = `${base.smoke_error}; recovered via local spawn`
  }
  writeJson(join(runDir, "opencode-preflight.json"), base)
  return base
}

async function runSmokeOnce(opts: {
  runDir: string
  model: string
  attach?: string
  password?: string
  timeoutMs: number
  readinessTimeoutMs?: number
  tag: string
  transport: OpencodeTransport
}): Promise<{ ok: boolean; ms: number; error?: string; api?: OpencodeApi }> {
  const prompt = join(opts.runDir, `smoke-opencode-${opts.tag}.md`)
  const out = join(opts.runDir, "results", `_smoke-${opts.tag}.out`)
  const err = join(opts.runDir, "results", `_smoke-${opts.tag}.err`)
  writeFileSync(
    prompt,
    "Reply with exactly the single token OPENCODE_SMOKE_OK and nothing else. No tools.\n",
  )
  const t0 = Date.now()
  const promptText = `${readFileSync(prompt, "utf8").trim()}\n\nReply with exactly OPENCODE_SMOKE_OK`
  const turn = await runOpencodeTurn({
    attach: opts.attach,
    password: opts.password,
    model: opts.model,
    prompt: promptText,
    directory: opts.runDir,
    timeoutMs: opts.timeoutMs,
    readinessTimeoutMs: opts.readinessTimeoutMs,
    title: "mbot-run smoke",
    api: opts.transport === "opencode-v1" ? "v1" : "v2",
    onSession: (id) => writeSessionSidecar(out, id),
  })
  writeFileSync(out, turn.text)
  if (turn.stderr) writeFileSync(err, turn.stderr)
  const ms = Date.now() - t0
  // Any reply proves the model path works; the exact token is not required.
  if (turn.code === 0 && turn.text.trim()) return { ok: true, ms, api: turn.api }
  return { ok: false, ms, api: turn.api, error: turn.stderr || `exit ${turn.code}` }
}

function opencodeAgentInstalled(name: string, projectDir: string): boolean {
  const files = [
    join(projectDir, ".opencode", "agents", `${name}.md`),
    join(homedir(), ".opencode", "agents", `${name}.md`),
    join(homedir(), ".config", "opencode", "agents", `${name}.md`),
  ]
  return files.some((p) => existsSync(p))
}

function loadPreflight(runDir: string): OpencodePreflight | null {
  const p = join(runDir, "opencode-preflight.json")
  if (!existsSync(p)) return null
  try {
    return readJson<OpencodePreflight>(p)
  } catch {
    return null
  }
}

/** Set by the first slot whose attach run could not connect; later slots go local. */
let attachUnreachable = false

function readTextSafe(path: string): string {
  try {
    return existsSync(path) ? readFileSync(path, "utf8") : ""
  } catch {
    return ""
  }
}

async function launchSlot(
  plan: Plan,
  slot: Slot,
  preflight: OpencodePreflight | null,
  grokCircuit: GrokCircuit,
  catalog: Set<string>,
): Promise<Meta> {
  try {
    return await launchSlotInner(plan, slot, preflight, grokCircuit, catalog)
  } catch (error) {
    const runDir = resolve(plan.run_dir)
    const projectDir = inferProjectDir(runDir, plan.project_dir)
    const promptPath = abs(runDir, slot.prompt, projectDir)
    const outPath = abs(runDir, slot.out, projectDir)
    const metaPath = outPath.replace(/\.out$/, "") + ".meta.json"
    let running: Meta | null = null
    try {
      if (existsSync(metaPath)) running = readJson<Meta>(metaPath)
    } catch {
      // A damaged meta file must not abort the other slots.
    }
    const endedAt = nowIso()
    const startedAt = running?.started_at || endedAt
    const failed: Meta = {
      slot: slot.slot,
      planned_model: slot.planned_model,
      actual_model: slot.planned_model,
      harness: slot.harness,
      backup_used: Boolean(slot.backup_used),
      prompt: promptPath,
      out: outPath,
      ...running,
      started_at: startedAt,
      ended_at: endedAt,
      wall_ms: wallMs(startedAt, endedAt),
      status: "failed",
      error: error instanceof Error ? error.message : String(error),
      exit: 1,
      terminal: true,
    }
    writeJson(metaPath, failed)
    return failed
  }
}

async function launchSlotInner(
  plan: Plan,
  slot: Slot,
  preflight: OpencodePreflight | null,
  grokCircuit: GrokCircuit,
  catalog: Set<string>,
): Promise<Meta> {
  const runDir = resolve(plan.run_dir)
  const projectDir = inferProjectDir(runDir, plan.project_dir)
  const promptPath = abs(runDir, slot.prompt, projectDir)
  const outPath = abs(runDir, slot.out, projectDir)
  const metaPath = outPath.replace(/\.out$/, "") + ".meta.json"
  const errPath = outPath + ".err"
  mkdirSync(dirname(outPath), { recursive: true })

  const plannedHarness = slot.harness
  let prior: Meta | null = null
  if (existsSync(metaPath)) {
    try {
      prior = readJson<Meta>(metaPath)
    } catch {
      prior = null
    }
  }
  const startedAt = nowIso()
  const baseMeta: Meta = {
    slot: slot.slot,
    phase: slot.phase,
    planned_model: slot.planned_model,
    actual_model: slot.planned_model,
    display_name: slot.display_name,
    provider_model_id: slot.provider_model_id,
    harness: slot.harness,
    planned_harness: plannedHarness,
    actual_harness: plannedHarness,
    backup_used: Boolean(slot.backup_used),
    prompt: promptPath,
    out: outPath,
    title: slot.title,
    started_at: startedAt,
    status: "running",
    terminal: false,
  }

  function finish(partial: Meta): Meta {
    // External slots with no body yet: do not stamp ended_at = started_at
    // (that produced wall_ms: 0). Harvest fills wall from file mtime later.
    const ended =
      partial.ended_at !== undefined
        ? partial.ended_at
        : partial.status === "external" && !partial.bytes
          ? undefined
          : nowIso()
    const m: Meta = {
      ...partial,
      title: partial.title || slot.title,
      ended_at: ended,
      wall_ms: partial.wall_ms ?? wallMs(partial.started_at || startedAt, ended),
    }
    writeJson(metaPath, m)
    return m
  }

  if (slot.skip || slot.harness === "external") {
    let body = ""
    if (existsSync(outPath)) {
      try {
        body = readFileSync(outPath, "utf8")
      } catch {
        body = ""
      }
    }
    const rich = isRich(body)
    let ended: string | undefined
    let wall: number | undefined
    if (rich) {
      try {
        ended = statSync(outPath).mtime.toISOString()
        wall = wallMs(startedAt, ended)
      } catch {
        ended = nowIso()
        wall = wallMs(startedAt, ended)
      }
    }
    return finish({
      ...baseMeta,
      status: slot.harness === "external" ? "external" : "skipped",
      actual_harness: slot.harness === "external" ? "external" : slot.harness,
      exit: null,
      terminal: true,
      attach_mode: "none",
      bytes: body.length,
      markers: countMarkers(body),
      ended_at: ended,
      wall_ms: wall,
    })
  }

  if (!existsSync(promptPath)) {
    return finish({
      ...baseMeta,
      status: "failed",
      error: `prompt missing: ${promptPath}`,
      exit: 2,
      terminal: true,
    })
  }

  // Already rich result? Skip re-launch. Keep original timestamps/session/cost.
  if (existsSync(outPath)) {
    try {
      const existing = readFileSync(outPath, "utf8")
      if (isRich(existing)) {
        const markers = countMarkers(existing)
        const ended = prior?.ended_at || nowIso()
        const started = prior?.started_at || startedAt
        return finish({
          ...baseMeta,
          ...(prior || {}),
          status: "ok",
          bytes: existing.length,
          markers,
          started_at: started,
          ended_at: ended,
          wall_ms: prior?.wall_ms ?? wallMs(started, ended),
          exit: prior?.exit ?? 0,
          error: "already complete; skipped re-launch",
          terminal: true,
        })
      }
    } catch {
      /* re-run */
    }
  }

  if (slot.harness === "grok" && grokCircuit.open_reason) {
    return finish({
      ...baseMeta,
      status: "failed",
      error: grokCircuit.open_reason,
      exit: 1,
      terminal: true,
    })
  }

  writeJson(metaPath, baseMeta)

  const slotDefaultTimeout = isGrokSlot(slot)
    ? (plan.grok_timeout_ms ?? DEFAULT_GROK_TIMEOUT_MS)
    : (plan.timeout_ms ?? DEFAULT_SLOT_TIMEOUT_MS)
  const timeoutMs = slot.timeout_ms ?? slotDefaultTimeout
  let code = 1
  let stderr = ""
  let actualHarness = plannedHarness
  let attachMode: Meta["attach_mode"] = "none"
  let actualModel = slot.provider_model_id || slot.planned_model
  let capturedSessionId: string | null = null
  let capturedCostUsd: number | null = null
  let capturedCostSource: Meta["cost_source"]
  let capturedUsage: Record<string, unknown> | undefined
  let capturedGrokProgress: GrokProgress | undefined
  let grokError: string | undefined
  let agyError: string | undefined
  let capturedApi: OpencodeApi | undefined
  let attachFallback: string | undefined
  function recoverBody() {
    return recoverSlotBody({
      outPath, sessionId: capturedSessionId, api: capturedApi,
      attach: attachMode === "attach" ? resolveAttachUrl(preflight?.attach_url || plan.attach) : undefined,
      password: plan.password,
    })
  }
  let recovered: Awaited<ReturnType<typeof recoverBody>> | undefined

  async function runOpenCode() {
    // Resolve OpenCode transport from preflight
    const mode = preflight?.mode || "local"
    if (mode === "skip") {
      throw new Error(`opencode unavailable: ${preflight?.smoke_error || "skip"}`)
    }

    const useAttach =
      mode === "attach" &&
      !attachUnreachable &&
      Boolean(preflight?.attach_url || plan.attach)
    let attachUrl = useAttach
      ? resolveAttachUrl(preflight?.attach_url || plan.attach)
      : undefined
    attachMode = useAttach ? "attach" : "local"

    // A slot's own model always wins. preflight.model_resolved comes from the
    // single preflight probe, so letting it through here would silently collapse a
    // multi-model plan onto one model.
    if (actualModel) {
      if (attachUrl && slot.harness !== "anthropic") {
        const avail = await listAttachModels(attachUrl, plan.password, 8000, projectDir)
        actualModel = resolveModelId(actualModel, avail)
      }
    } else if (preflight?.model_resolved) {
      actualModel = preflight.model_resolved
    }

    const remembered =
      preflight?.transport === "opencode-v1" || preflight?.transport === "opencode-v2"
        ? preflight.transport
        : undefined
    const transport: OpencodeTransport =
      remembered ?? chooseOpencodeTransport(preflight?.api, !attachUrl)
    actualHarness = transport

    const variant =
      slot.variant !== undefined
        ? defaultOpencodeVariant(slot.variant)
        : defaultOpencodeVariant(plan.variant)
    const requestedAgent =
      slot.agent !== undefined
        ? slot.agent || undefined
        : plan.opencode_agent || defaultOpencodeAgent(actualModel)
    const agentExplicit = slot.agent !== undefined || Boolean(plan.opencode_agent)
    const agent =
      requestedAgent &&
      (agentExplicit ||
        requestedAgent === "general" ||
        opencodeAgentInstalled(requestedAgent, projectDir))
        ? requestedAgent
        : undefined

    const invoke = async (attach: string | undefined) => {
      const promptText = `${readFileSync(promptPath, "utf8").trim()}\n\n${HARNESS_FOOTER}`
      const turn = await runOpencodeTurn({
        attach,
        password: plan.password,
        model: actualModel,
        variant,
        agent,
        title: slot.title,
        prompt: promptText,
        directory: projectDir,
        timeoutMs,
        readinessTimeoutMs: slot.opencode_ready_timeout_ms ?? plan.opencode_ready_timeout_ms,
        api: transport === "opencode-v1" ? "v1" : "v2",
        onSession: (id) => {
          capturedSessionId = id
          writeSessionSidecar(outPath, id)
        },
      })
      capturedApi = turn.api
      actualHarness = turn.api === "v1" ? "opencode-v1" : "opencode-v2"
      writeFileSync(outPath, turn.text)
      if (turn.sessionId) {
        capturedSessionId = turn.sessionId
        writeSessionSidecar(outPath, turn.sessionId)
      }
      if (turn.costUsd != null) {
        capturedCostUsd = turn.costUsd
        capturedCostSource = turn.api === "v1" ? "opencode_v1" : "opencode_v2"
      }
      if (turn.usage) capturedUsage = turn.usage
      if (turn.stderr) writeFileSync(errPath, turn.stderr)
      return {
        code: turn.code,
        stdout: turn.text,
        stderr: turn.stderr,
        timedOut: turn.timedOut,
      }
    }

    let r = await invoke(attachUrl)
    // The preflight is only an HTTP probe, so a server that died since (or never
    // accepted runs) shows up here. Re-run locally unless attach was forced.
    if (attachUrl && plan.opencode_mode !== "attach") {
      const firstErr = [r.stderr, readTextSafe(errPath)].join("\n")
      if (isAttachConnectFailure(r.code, firstErr, readTextSafe(outPath))) {
        attachUnreachable = true
        attachFallback = firstErr.trim().slice(0, 300)
        attachUrl = undefined
        attachMode = "local"
        if (existsSync(errPath)) writeFileSync(errPath, "")
        r = await invoke(undefined)
      }
    }
    code = r.code
    stderr = r.stderr
    if (stderr) writeFileSync(errPath, stderr)
  }

  if (slot.harness === "agy") {
    actualHarness = "agy"
    actualModel = agyModelName(slot.provider_model_id || slot.planned_model)
    writeFileSync(errPath, "")
    // argv is capped at 128 KiB, so send the prompt as one stream-json user turn on stdin.
    const inputPath = outPath + ".agy-input.jsonl"
    const botReview = process.env.SEAMUS_GITLAB_BOT === "1"
    const prompt = [
      readFileSync(promptPath, "utf8").trim(),
      ...(botReview ? ["Use native file reads and searches in the worktree to inspect the supplied patch and source. Shell commands are unavailable in this headless review."] : []),
      HARNESS_FOOTER,
    ].join("\n\n")
    writeFileSync(inputPath, JSON.stringify({
      event: "user",
      // The footer matters: without it, agy's plan mode can answer with "I created an
      // implementation plan" instead of putting the review in its final message.
      message: { content: [{ type: "text", text: prompt }] },
    }) + "\n")
    const args = [
      "--model", actualModel,
      "--effort", agyEffort(slot.variant ?? plan.variant),
      "--mode", "plan",
      // A hard denial lets the model use file tools. An interactive Bash approval cancels a headless turn.
      ...(botReview ? ["--settings", JSON.stringify({ permissions: { deny: ["command(*)"] } })] : []),
      "--input-format", "stream-json",
      "--output-format", "stream-json",
      // Do NOT add --disable-slash-commands: agy then ignores --mode plan, which is the
      // read-only guard. Slot prompts are markdown that never starts with "/".
      "--print", "",
      // Wall-clock cap inside agy; the outer runCmd timeout is the backstop.
      "--print-timeout", `${Math.max(1, Math.floor(timeoutMs / 1000))}s`,
    ]
    const r = await runCmd("agy", args, { cwd: projectDir, inputFile: inputPath, timeoutMs: timeoutMs + 15_000 })
    code = r.code
    stderr = r.stderr
    const agy = parseAgyStream(r.stdout)
    const res = agy.result
    if (res?.conversation_id) {
      capturedSessionId = res.conversation_id
      writeSessionSidecar(outPath, res.conversation_id)
    }
    if (res?.usage && typeof res.usage === "object") {
      capturedUsage = res.usage
      capturedCostUsd = agyCostUsd(res.usage)
      capturedCostSource = capturedCostUsd === null ? "unavailable" : "agy_json"
    }
    if (res) {
      writeJson(outPath + ".usage.json", {
        sessionId: capturedSessionId, usage: res.usage, num_turns: res.num_turns,
        status: res.status, finished_reason: res.finished_reason,
      })
    }
    const quotaLine = stderr.split("\n").find(line => line.startsWith("AGY_ERROR:") && line.includes("RESOURCE_EXHAUSTED"))
    if (!r.timedOut && quotaLine) {
      code = 1
      agyError = quotaLine.trim().slice(0, 500)
    } else if (r.timedOut || r.code === 124 || res?.finished_reason === "print_timeout") {
      code = 124
      agyError = `agy timed out after ${timeoutMs}ms`
    } else if (!res) {
      agyError = `agy produced no result event (exit ${r.code}): ${(r.stderr || r.stdout).trim().slice(0, 300)}`
    } else if (res.status !== "SUCCESS") {
      agyError = `agy ${res.status ?? "ERROR"}: ${res.error || "no error text"}`
    } else if (!res.response?.trim()) {
      agyError = "agy returned SUCCESS with an empty response (a tool was likely auto-denied)"
    }
    // A failed run must not look like a clean exit to the status logic below.
    if (agyError && code === 0) code = 1
    writeFileSync(outPath, code === 0 || code === 124 ? agy.text : "")
    if (stderr) writeFileSync(errPath, stderr)
  } else if (slot.harness === "grok") {
    actualHarness = "grok"
    actualModel = (slot.provider_model_id || DEFAULT_GROK_CLI_MODEL).replace(/^xai\//, "")
    writeFileSync(errPath, "")
    const grokSessionId = randomUUID()
    writeSessionSidecar(outPath, grokSessionId)
    capturedSessionId = grokSessionId
    const args = [
      "--prompt-file",
      promptPath,
      "--always-approve",
      "--output-format",
      "json",
      "--session-id",
      grokSessionId,
      "--reasoning-effort",
      slot.variant === "max" || slot.variant === "xhigh" ? "max" : "high",
      "--disallowed-tools",
      "Agent",
      "-m",
      actualModel,
    ]
    const r = await runCmd("grok", args, { cwd: projectDir, timeoutMs })
    code = r.code
    stderr = r.stderr
    capturedGrokProgress = grokProgressFor(grokSessionId, projectDir)
    if (r.code === 124) {
      grokError = `Grok timed out after ${timeoutMs}ms (${grokProgressSummary(capturedGrokProgress)})`
    } else if (r.code === 143) {
      grokError = `Grok terminated with exit 143 after ${Math.round(wallMs(startedAt, nowIso()) || 0)}ms (${grokProgressSummary(capturedGrokProgress)})`
    }
    const grok = parseGrokStdout(r.stdout)
    if (!isRich(grok.text) && r.code !== 0 && /not authenticated|login required|unauthorized|\b401\b/i.test(`${r.stderr}\n${r.stdout}`)) {
      grokCircuit.open_reason = "Grok CLI is not authenticated; remaining Grok slots were not launched. Use an OpenCode xai/grok-4.7 slot or restore Grok CLI login"
    } else if (!isRich(grok.text) && r.code !== 0 && /too_many_requests|rate.?limit|\b429\b/i.test(`${r.stderr}\n${r.stdout}`)) {
      grokCircuit.open_reason = "Grok CLI returned a rate limit error; remaining Grok slots were not launched"
    } else if (!isRich(grok.text) && r.code === 143 && (wallMs(startedAt, nowIso()) || 0) < GROK_FAST_FAILURE_MS) {
      grokCircuit.fast_failures++
      if (grokCircuit.fast_failures >= GROK_FAST_FAILURE_LIMIT) {
        grokCircuit.open_reason = `${grokCircuit.fast_failures} Grok CLI runs exited 143 within ${GROK_FAST_FAILURE_MS}ms of starting; remaining Grok slots were not launched`
      }
    } else {
      grokCircuit.fast_failures = 0
    }
    writeFileSync(outPath, grok.text)
    if (stderr) writeFileSync(errPath, stderr)
    if (grok.parsed) {
      if (grok.parsed.sessionId) {
        capturedSessionId = grok.parsed.sessionId
        writeSessionSidecar(outPath, grok.parsed.sessionId)
      }
      if (
        typeof grok.parsed.total_cost_usd === "number" &&
        Number.isFinite(grok.parsed.total_cost_usd)
      ) {
        capturedCostUsd = grok.parsed.total_cost_usd
        capturedCostSource = "grok_json"
      }
      if (grok.parsed.usage && typeof grok.parsed.usage === "object") {
        capturedUsage = grok.parsed.usage
      }
      writeJson(outPath + ".usage.json", {
        sessionId: capturedSessionId,
        total_cost_usd: capturedCostUsd,
        usage: grok.parsed.usage,
        modelUsage: grok.parsed.modelUsage,
        num_turns: grok.parsed.num_turns,
        requestId: grok.parsed.requestId,
      })
    }
  } else if (slot.harness === "opencode" || slot.harness === "occtl") {
    await runOpenCode()
  } else if (slot.harness === "anthropic" || slot.harness === "claude") {
    const requested = actualModel
    let useClaude = true
    if (slot.harness === "anthropic") {
      if (!requested.startsWith("anthropic/") || requested === "anthropic/") {
        throw new Error("anthropic routing requires an exact anthropic/<model> ID")
      }
      if (catalog.has(requested)) {
        try {
          await runOpenCode()
          recovered = await recoverBody()
          useClaude = !isRich(recovered.body) || ![0, 124, 130, 143].includes(code)
          if (useClaude) baseMeta.claude_fallback = stderr.trim().slice(0, 500) || `OpenCode exit ${code} with incomplete output`
        } catch (error) {
          baseMeta.claude_fallback = error instanceof Error ? error.message : String(error)
        }
      } else {
        baseMeta.claude_fallback = `opencode models did not list ${requested}`
      }
    }
    if (useClaude) {
      // Keep failed OpenCode evidence out of the final Claude result and harvest.
      for (const suffix of ["", ".session", ".err"]) {
        const path = outPath + suffix
        if (existsSync(path)) renameSync(path, outPath + ".previous" + suffix)
      }
      recovered = undefined
      actualHarness = "claude"
      actualModel = requested.replace(/^anthropic\//, "")
      attachMode = "none"
      capturedSessionId = null
      capturedApi = undefined
      capturedUsage = undefined
      capturedCostUsd = null
      capturedCostSource = "unavailable"
      const effort = defaultOpencodeVariant(slot.variant ?? plan.variant)
      const args = ["--print", "--output-format", "text", "--model", actualModel,
        "--permission-mode", "plan", "--tools", "Read,Grep,Glob,Bash",
        "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
        "--append-system-prompt", HARNESS_FOOTER]
      if (effort) args.push("--effort", effort)
      if (slot.title) args.push("--name", slot.title)
      const cli = await runCmd("claude", args, { cwd: projectDir, inputFile: promptPath, timeoutMs })
      code = cli.code
      stderr = cli.stderr
      writeFileSync(outPath, cli.code === 0 || cli.timedOut ? cli.stdout : "")
      writeFileSync(errPath, cli.stderr || (cli.code ? cli.stdout : ""))
    }
  } else {
    return finish({
      ...baseMeta,
      status: "failed",
      error: `unknown harness: ${slot.harness}`,
      exit: 2,
      terminal: true,
    })
  }

  // Also read stderr file if launcher wrote it
  if (!stderr && existsSync(errPath)) {
    try {
      stderr = readFileSync(errPath, "utf8")
    } catch {
      /* ignore */
    }
  }

  recovered ??= await recoverBody()
  const body = recovered.body
  const sessionId = capturedSessionId || recovered.sessionId || readSessionId(outPath)
  const sessionFile = resolveSessionFile(sessionId, actualHarness, projectDir)
  const markers = countMarkers(body)
  const rich = isRich(body)
  let status: SlotStatus = "failed"
  if (code === 124 && rich) status = "ok" // usable timeout body
  else if (code === 124) status = "timeout"
  else if (rich) status = "ok"
  else if (code === 0 && body.trim()) status = "empty"
  else if (code === 0 && !body.trim()) status = "empty"
  else status = "failed"

  return finish({
    ...baseMeta,
    actual_model: actualModel,
    provider_model_id: actualModel,
    actual_harness: actualHarness,
    attach_mode: attachMode,
    status,
    exit: code,
    bytes: body.length,
    markers,
    session_id: sessionId,
    session_file: sessionFile,
    cost_usd: capturedCostUsd,
    cost_source: capturedCostSource,
    usage: capturedUsage,
    grok_progress: capturedGrokProgress,
    recovered: recovered.recovered || undefined,
    attach_fallback: attachFallback,
    terminal: isTerminal(status),
    error:
      status === "ok"
        ? undefined
        : agyError ||
          stderr.trim().slice(0, 500) ||
          grokError ||
          (status === "empty" ? "empty body (fail-closed)" : `exit ${code}`),
  })
}

function cmdInit(runDir: string): void {
  const absDir = resolve(runDir)
  for (const sub of ["", "prompts", "results", "context"]) {
    mkdirSync(join(absDir, sub), { recursive: true })
  }
  const state: State = {
    phase: "preflight",
    updated_at: nowIso(),
    run_dir: absDir,
    slots: {},
  }
  const ultraReview = freezeUltraReview(state)
  saveState(state)
  process.stdout.write(
    JSON.stringify(
      {
        ok: true,
        run_dir: absDir,
        ultra_review: ultraReview,
        layout: ["prompts/", "results/", "context/", "STATE.json"],
      },
      null,
      2,
    ) + "\n",
  )
}

async function cmdSmoke(opts: {
  runDir: string
  attach?: string
  model?: string
  password?: string
  timeoutMs?: number
  readinessTimeoutMs?: number
  mode?: OpencodeMode
  deep?: boolean
}): Promise<void> {
  const runDir = resolve(opts.runDir)
  mkdirSync(join(runDir, "results"), { recursive: true })
  const pf = await smokeOpencode({
    runDir,
    attach: opts.attach,
    model: opts.model || "openai/gpt-6.2-sol",
    password: opts.password,
    timeoutMs: opts.timeoutMs ?? DEFAULT_SMOKE_TIMEOUT_MS,
    readinessTimeoutMs: opts.readinessTimeoutMs,
    forceMode: opts.mode,
    deep: opts.deep,
  })
  const state = loadState(runDir)
  state.opencode = pf
  state.phase = "preflight"
  state.run_dir = runDir
  saveState(state)
  process.stdout.write(JSON.stringify({ ok: pf.smoke_ok || pf.mode === "local", preflight: pf }, null, 2) + "\n")
  process.exit(pf.mode === "skip" ? 1 : 0)
}

function mergePlanRegistry(runDir: string, incoming: Plan): void {
  const registryPath = join(runDir, "plan.json")
  writeJson(join(runDir, "plan-launched.json"), incoming)
  if (!existsSync(registryPath)) {
    writeJson(registryPath, incoming)
    return
  }
  let existing: Plan
  try {
    existing = readJson<Plan>(registryPath)
  } catch {
    writeJson(registryPath, incoming)
    return
  }
  const byId = new Map<string, Slot>()
  for (const s of existing.slots || []) byId.set(s.slot, s)
  for (const s of incoming.slots) byId.set(s.slot, s)
  const merged: Plan = {
    ...existing,
    ...incoming,
    slots: [...byId.values()],
  }
  writeJson(registryPath, merged)
}

function cmdLaunchDetach(planPath: string): void {
  const absPlan = resolve(planPath)
  if (!existsSync(absPlan)) die(`plan not found: ${absPlan}`)
  const incoming = readJson<Plan>(absPlan)
  if (!incoming.run_dir) die("plan.run_dir is required")
  const runDir = resolve(incoming.run_dir)
  mkdirSync(runDir, { recursive: true })
  const logPath = join(runDir, "launch-detach.log")
  const pidPath = join(runDir, "launch.pid")
  const launchId = randomUUID()
  const startedAt = nowIso()
  writeJson(launchHeartbeatPath(runDir), {
    id: launchId,
    pid: 0,
    status: "starting",
    started_at: startedAt,
    updated_at: startedAt,
  } satisfies LaunchHeartbeat)
  const fd = openSync(logPath, "a")
  const script = fileURLToPath(import.meta.url)
  const child = spawn(process.execPath, [script, "launch", "--plan", absPlan], {
    detached: true,
    stdio: ["ignore", fd, fd],
    cwd: process.cwd(),
    env: { ...process.env, MBOT_LAUNCH_ID: launchId },
  })
  closeSync(fd)
  if (child.pid == null) die("failed to spawn detached launch")
  writeFileSync(pidPath, `${child.pid}\n`)
  child.unref()
  process.stdout.write(
    JSON.stringify(
      {
        ok: true,
        detached: true,
        pid: child.pid,
        log: logPath,
        pid_file: pidPath,
        run_dir: runDir,
        hint: `bun mbot-run.ts barrier --run-dir ${runDir} --timeout-ms ${incoming.timeout_ms ?? DEFAULT_SLOT_TIMEOUT_MS}`,
      },
      null,
      2,
    ) + "\n",
  )
}

async function cmdLaunch(planPath: string): Promise<void> {
  if (!existsSync(planPath)) die(`plan not found: ${planPath}`)
  const plan = readJson<Plan>(planPath)
  if (!plan.run_dir) die("plan.run_dir is required")
  if (!Array.isArray(plan.slots) || plan.slots.length === 0) die("plan.slots must be a non-empty array")

  const runDir = resolve(plan.run_dir)
  mkdirSync(join(runDir, "results"), { recursive: true })
  plan.run_dir = runDir
  plan.project_dir = inferProjectDir(runDir, plan.project_dir)
  mergePlanRegistry(runDir, plan)

  const finishHeartbeat = startLaunchHeartbeat(runDir)
  let failure: string | undefined
  try {
    await cmdLaunchBody(plan, runDir)
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error)
    throw error
  } finally {
    finishHeartbeat(failure ? "failed" : "complete", failure)
  }
}

async function cmdLaunchBody(plan: Plan, runDir: string): Promise<void> {
  const catalog = new Set<string>()
  if (plan.slots.some((slot) => slot.harness === "anthropic" && !slot.skip)) {
    const models = await runCmd("opencode", ["models"], {
      cwd: inferProjectDir(runDir, plan.project_dir), timeoutMs: 30_000,
    })
    if (models.code === 0) {
      for (const id of models.stdout.split(/\r?\n/)) catalog.add(id.trim())
    }
  }
  const ocSlot = plan.slots.find((slot) => !slot.skip && (
    slot.harness === "opencode" || slot.harness === "occtl" ||
    (slot.harness === "anthropic" && catalog.has(slot.provider_model_id || slot.planned_model))
  ))
  const hasOpencode = Boolean(ocSlot)
  const hasGrok = plan.slots.some((s) => s.harness === "grok" && !s.skip)
  const hasAgy = plan.slots.some((s) => s.harness === "agy" && !s.skip)

  // Preflight OpenCode on every launch. The default probe costs milliseconds,
  // so re-checking beats trusting a preflight from an earlier launch.
  let preflight = loadPreflight(runDir)
  if (hasOpencode) {
    preflight = await smokeOpencode({
      runDir,
      attach: plan.attach,
      model: ocSlot?.provider_model_id || ocSlot?.planned_model || "openai/gpt-6.2-sol",
      password: plan.password,
      timeoutMs: plan.smoke_timeout_ms ?? DEFAULT_SMOKE_TIMEOUT_MS,
      readinessTimeoutMs: plan.opencode_ready_timeout_ms,
      forceMode: plan.opencode_mode || "auto",
      deep: plan.smoke_deep,
    })
  }

  const state = loadState(runDir)
  state.phase = "launch"
  state.run_dir = runDir
  if (preflight) state.opencode = preflight
  const ultraReview = freezeUltraReview(state)
  saveState(state)

  // Concurrency: default lower when OpenCode attach is in play
  const usingAttach = preflight?.mode === "attach"
  const concurrency =
    plan.concurrency ??
    (hasOpencode ? (usingAttach ? DEFAULT_OPENCODE_CONCURRENCY : 4) : hasGrok ? DEFAULT_GROK_CONCURRENCY : hasAgy ? DEFAULT_AGY_CONCURRENCY : 8)

  const grokCircuit: GrokCircuit = { fast_failures: 0 }
  const metas = await mapPool(plan.slots, concurrency, (slot) =>
    launchSlot(plan, slot, preflight, grokCircuit, catalog),
  )

  for (const m of metas) {
    state.slots[m.slot] = m
  }
  state.phase = "harvest"
  saveState(state)

  const ok = metas.every(
    (m) => m.status === "ok" || m.status === "external" || m.status === "skipped",
  )
  const summary = {
    ok,
    run_dir: runDir,
    ultra_review: ultraReview,
    opencode_preflight: preflight,
    concurrency,
    slots: metas.map((m) => ({
      slot: m.slot,
      status: m.status,
      terminal: m.terminal,
      exit: m.exit,
      bytes: m.bytes,
      markers: m.markers,
      out: m.out,
      planned_harness: m.planned_harness,
      actual_harness: m.actual_harness,
      attach_mode: m.attach_mode,
      actual_model: m.actual_model,
      session_id: m.session_id,
      session_file: m.session_file,
      wall_ms: m.wall_ms,
      cost_usd: m.cost_usd,
      cost_source: m.cost_source,
      grok_progress: m.grok_progress,
      error: m.error,
    })),
    counts: {
      ok: metas.filter((m) => m.status === "ok").length,
      empty: metas.filter((m) => m.status === "empty").length,
      failed: metas.filter((m) => m.status === "failed").length,
      timeout: metas.filter((m) => m.status === "timeout").length,
      external: metas.filter((m) => m.status === "external").length,
      skipped: metas.filter((m) => m.status === "skipped").length,
      terminal: metas.filter((m) => m.terminal).length,
    },
  }
  writeJson(join(runDir, "launch-summary.json"), summary)
  process.stdout.write(JSON.stringify(summary, null, 2) + "\n")
  // Exit 0 if all terminal (even with failures) when at least one ok/external — callers use counts
  // Exit 1 only if any non-terminal left (should not happen after launch)
  process.exitCode = metas.every((m) => m.terminal) && ok ? 0 : 1
}

async function harvestOne(
  outPath: string,
  slotHint?: string,
  recover?: { attach?: string; password?: string; api?: OpencodeApi },
): Promise<Meta> {
  const metaPath = outPath.replace(/\.out$/, "") + ".meta.json"
  let meta: Meta | null = null
  if (existsSync(metaPath)) {
    try {
      meta = readJson<Meta>(metaPath)
    } catch {
      meta = null
    }
  }
  const slot =
    meta?.slot || slotHint || outPath.split("/").pop()?.replace(/\.out$/, "") || "unknown"

  const salvaged = await recoverSlotBody({
    outPath,
    sessionId: meta?.session_id,
    attach: recover?.attach,
    password: recover?.password,
    api:
      meta?.actual_harness === "opencode-v1"
        ? "v1"
        : meta?.actual_harness === "opencode-v2"
          ? "v2"
          : recover?.api,
  })
  const body = salvaged.body
  const bytes = body.length
  const markers = countMarkers(body)
  const rich = isRich(body)

  // Fail-closed: empty body is failed if meta already said failed/timeout, else empty/failed
  let status: SlotStatus
  if (meta?.status === "external") status = "external"
  else if (meta?.status === "skipped") status = "skipped"
  else if (rich) status = "ok"
  else if (meta?.status === "failed" || meta?.status === "timeout") status = meta.status
  else if (!existsSync(outPath) || bytes === 0) status = "failed"
  else status = "empty"

  const sessionId = salvaged.sessionId || meta?.session_id || readSessionId(outPath)
  const sessionFile =
    meta?.session_file ||
    resolveSessionFile(
      sessionId,
      meta?.actual_harness || meta?.harness || "",
      dirname(outPath),
    )
  // Keep launch's per-slot ended_at. Harvest-time nowIso() would stamp the
  // same batch-completion instant on every slot and destroy wall time.
  // External slots often have wall_ms 0 / ended_at = started_at; fill from
  // the result file mtime once a body exists.
  let startedAt = meta?.started_at
  let endedAt = meta?.ended_at
  let wall = meta?.wall_ms
  const externalish =
    meta?.status === "external" ||
    meta?.harness === "external" ||
    meta?.actual_harness === "external"
  if (rich && existsSync(outPath) && (externalish || !wall)) {
    try {
      const st = statSync(outPath)
      const mtime = st.mtime.toISOString()
      if (!endedAt || wall === 0 || wall == null) endedAt = mtime
      if (!startedAt) {
        const errPath = outPath + ".err"
        if (existsSync(errPath)) {
          startedAt = statSync(errPath).birthtime.toISOString()
        }
      }
      wall = wall && wall > 0 ? wall : wallMs(startedAt, endedAt)
    } catch {
      /* keep meta times */
    }
  }
  if (!endedAt && !externalish) endedAt = nowIso()

  const next: Meta = {
    ...(meta || {
      slot,
      planned_model: "unknown",
      actual_model: "unknown",
      harness: "unknown",
      backup_used: false,
      prompt: "",
      out: outPath,
      status,
    }),
    slot,
    phase: meta?.phase,
    planned_model: meta?.planned_model || "unknown",
    actual_model: meta?.actual_model || meta?.planned_model || "unknown",
    display_name: meta?.display_name,
    provider_model_id: meta?.provider_model_id,
    harness: meta?.harness || "unknown",
    planned_harness: meta?.planned_harness,
    actual_harness: meta?.actual_harness,
    attach_mode: meta?.attach_mode,
    backup_used: Boolean(meta?.backup_used),
    prompt: meta?.prompt || "",
    out: outPath,
    title: meta?.title,
    session_id: sessionId,
    session_file: sessionFile,
    recovered: salvaged.recovered || meta?.recovered || undefined,
    exit: meta?.exit ?? null,
    started_at: startedAt,
    ended_at: endedAt,
    wall_ms: wall ?? wallMs(startedAt, endedAt),
    cost_usd: meta?.cost_usd,
    cost_source: meta?.cost_source,
    usage: meta?.usage,
    bytes,
    markers,
    status,
    terminal: isTerminal(status),
    error:
      status === "ok" || status === "external" || status === "skipped"
        ? undefined
        : meta?.error || (status === "empty" ? "empty body" : "incomplete body"),
  }
  writeJson(metaPath, next)
  return next
}

async function cmdHarvest(runDir: string): Promise<void> {
  const absDir = resolve(runDir)
  const resultsDir = join(absDir, "results")
  if (!existsSync(resultsDir)) die(`results dir missing: ${resultsDir}`)

  const planPath = join(absDir, "plan.json")
  const preflight = loadPreflight(absDir)
  let plan: Plan | null = null
  if (existsSync(planPath)) {
    try {
      plan = readJson<Plan>(planPath)
    } catch {
      plan = null
    }
  }
  const recover = {
    attach: resolveAttachUrl(preflight?.attach_url || plan?.attach),
    password: plan?.password,
    api: preflight?.api,
  }

  const outs = readdirSync(resultsDir)
    .filter((f) => f.endsWith(".out") && !f.startsWith("_smoke"))
    .map((f) => join(resultsDir, f))
    .sort()

  const metas = await Promise.all(outs.map((p) => harvestOne(p, undefined, recover)))

  const state = loadState(absDir)
  for (const [k, m] of Object.entries(state.slots)) {
    if (!metas.find((x) => x.slot === k)) {
      if (m.harness === "external" || m.status === "external") {
        if (m.out && existsSync(m.out)) metas.push(await harvestOne(m.out, k, recover))
        else metas.push({ ...m, terminal: true })
      } else if (m.terminal || isTerminal(m.status)) {
        metas.push(m)
      }
    }
  }

  for (const m of metas) state.slots[m.slot] = m
  state.phase = "harvested"
  state.run_dir = absDir
  saveState(state)

  const incomplete = metas.filter((m) => !m.terminal && !isTerminal(m.status))
  const harvest = {
    ok: incomplete.length === 0,
    run_dir: absDir,
    ultra_review: state.ultra_review ?? null,
    slots: metas.map((m) => ({
      slot: m.slot,
      status: m.status,
      terminal: m.terminal ?? isTerminal(m.status),
      actual_model: m.actual_model,
      actual_harness: m.actual_harness,
      attach_mode: m.attach_mode,
      bytes: m.bytes,
      markers: m.markers,
      out: m.out,
      exit: m.exit,
      session_id: m.session_id,
      wall_ms: m.wall_ms,
      cost_usd: m.cost_usd,
      grok_progress: m.grok_progress,
      error: m.error,
    })),
    totals: {
      slots: metas.length,
      ok: metas.filter((m) => m.status === "ok" || m.status === "external").length,
      incomplete: incomplete.length,
      failed: metas.filter((m) => m.status === "failed" || m.status === "timeout" || m.status === "empty")
        .length,
      verdict_markers: metas.reduce((a, m) => a + (m.markers?.verdict || 0), 0),
      issue_markers: metas.reduce((a, m) => a + (m.markers?.issue || 0), 0),
    },
  }
  writeJson(join(absDir, "harvest.json"), harvest)
  process.stdout.write(JSON.stringify(harvest, null, 2) + "\n")
  process.exit(incomplete.length === 0 ? 0 : 1)
}

function cmdStatus(runDir: string): void {
  const absDir = resolve(runDir)
  const state = loadState(absDir)
  const harvestPath = join(absDir, "harvest.json")
  const launchPath = join(absDir, "launch-summary.json")
  const preflightPath = join(absDir, "opencode-preflight.json")
  const out: Record<string, unknown> = {
    run_dir: absDir,
    ultra_review: state.ultra_review ?? null,
    state_phase: state.phase,
    updated_at: state.updated_at,
    slot_count: Object.keys(state.slots).length,
    slots: Object.values(state.slots).map((m) => ({
      slot: m.slot,
      status: m.status,
      terminal: m.terminal ?? isTerminal(m.status),
      actual_model: m.actual_model,
      actual_harness: m.actual_harness,
      attach_mode: m.attach_mode,
      bytes: m.bytes,
      markers: m.markers,
      grok_progress: m.grok_progress,
    })),
  }
  if (existsSync(preflightPath)) out.opencode_preflight = readJson(preflightPath)
  if (existsSync(launchPath)) out.launch_summary = readJson(launchPath)
  if (existsSync(harvestPath)) out.harvest = readJson(harvestPath)
  const resultsDir = join(absDir, "results")
  if (existsSync(resultsDir)) {
    out.result_files = readdirSync(resultsDir)
      .filter((f) => f.endsWith(".out"))
      .map((f) => {
        const p = join(resultsDir, f)
        return { file: f, bytes: statSync(p).size }
      })
  }
  process.stdout.write(JSON.stringify(out, null, 2) + "\n")
}

/**
 * Fail-closed wait: every planned slot is terminal (ok/failed/timeout/empty/skipped/external).
 * Does NOT hang on empty files — uses meta.status when present.
 */
function defaultBarrierTimeoutMs(plan: Plan): number {
  const runnable = plan.slots.filter((slot) => !slot.skip && slot.harness !== "external")
  if (!runnable.length) return DEFAULT_SLOT_TIMEOUT_MS
  const hasOpencode = runnable.some((slot) => ["opencode", "occtl", "anthropic"].includes(slot.harness))
  const hasGrok = runnable.some((slot) => slot.harness === "grok")
  const hasAgy = runnable.some((slot) => slot.harness === "agy")
  const concurrency = Math.max(1, plan.concurrency ?? (hasOpencode ? DEFAULT_OPENCODE_CONCURRENCY : hasGrok ? DEFAULT_GROK_CONCURRENCY : hasAgy ? DEFAULT_AGY_CONCURRENCY : 8))
  const longestSlotMs = Math.max(...runnable.map((slot) => {
    const timeout = slot.timeout_ms ?? (isGrokSlot(slot)
      ? plan.grok_timeout_ms ?? DEFAULT_GROK_TIMEOUT_MS
      : plan.timeout_ms ?? DEFAULT_SLOT_TIMEOUT_MS)
    return slot.harness === "anthropic" ? timeout * 2 : timeout
  }))
  return Math.max(DEFAULT_SLOT_TIMEOUT_MS, Math.ceil(runnable.length / concurrency) * longestSlotMs + 120_000)
}

function refreshBarrierState(state: State, plan: Plan, runDir: string, projectDir: string): void {
  for (const slot of plan.slots) {
    const outPath = abs(runDir, slot.out, projectDir)
    const metaPath = outPath.replace(/\.out$/, "") + ".meta.json"
    if (existsSync(metaPath)) {
      try { state.slots[slot.slot] = readJson<Meta>(metaPath) } catch { /* keep prior state */ }
    } else if (existsSync(outPath)) {
      try {
        const body = readFileSync(outPath, "utf8")
        if (isRich(body) || body.trim()) {
          state.slots[slot.slot] = {
            slot: slot.slot,
            planned_model: slot.planned_model,
            actual_model: slot.planned_model,
            harness: slot.harness,
            backup_used: false,
            prompt: abs(runDir, slot.prompt, projectDir),
            out: outPath,
            status: isRich(body) ? "ok" : "empty",
            terminal: true,
            bytes: body.length,
            markers: countMarkers(body),
          }
        }
      } catch { /* keep prior state */ }
    }
  }
}

async function cmdBarrier(runDir: string, requestedTimeoutMs: number | undefined, pollMs: number): Promise<void> {
  const absDir = resolve(runDir)
  const planPath = join(absDir, "plan.json")
  if (!existsSync(planPath)) die(`plan.json missing in ${absDir} — launch first`)
  const plan = readJson<Plan>(planPath)
  let latestPlan = plan
  try { latestPlan = readJson<Plan>(join(absDir, "plan-launched.json")) } catch { /* use registry */ }
  const timeoutMs = requestedTimeoutMs ?? defaultBarrierTimeoutMs(latestPlan)
  const projectDir = inferProjectDir(absDir, plan.project_dir)
  const expected = plan.slots.map((s) => s.slot)
  const t0 = Date.now()

  while (Date.now() - t0 < timeoutMs) {
    const state = loadState(absDir)
    refreshBarrierState(state, plan, absDir, projectDir)

    const collectStatuses = () => expected.map((id) => {
      const slot = plan.slots.find((s) => s.slot === id)!
      const m = state.slots[id]
      const outPath = abs(absDir, slot.out, projectDir)
      if (!m) return { slot: id, status: "pending" as SlotStatus, terminal: false }
      const terminal = barrierSlotTerminal(slot, m, outPath)
      return { slot: id, status: m.status, terminal, bytes: m.bytes ?? outBytes(outPath, m), error: m.error }
    })
    let statuses = collectStatuses()
    const launchError = statuses.every((s) => s.terminal) ? undefined : launchFailureReason(absDir)
    if (launchError) {
      for (const slot of plan.slots) {
        const outPath = abs(absDir, slot.out, projectDir)
        const existing = state.slots[slot.slot]
        if (isExternalSlot(slot, existing) || barrierSlotTerminal(slot, existing, outPath)) continue
        const endedAt = nowIso()
        const startedAt = existing?.started_at || endedAt
        const failed: Meta = {
          slot: slot.slot,
          planned_model: slot.planned_model,
          actual_model: slot.planned_model,
          harness: slot.harness,
          backup_used: Boolean(slot.backup_used),
          prompt: abs(absDir, slot.prompt, projectDir),
          out: outPath,
          ...existing,
          started_at: startedAt,
          ended_at: endedAt,
          wall_ms: wallMs(startedAt, endedAt),
          status: "failed",
          terminal: true,
          exit: 1,
          error: launchError,
        }
        state.slots[slot.slot] = failed
        writeJson(outPath.replace(/\.out$/, "") + ".meta.json", failed)
      }
      statuses = collectStatuses()
    }
    const allTerminal = statuses.every((s) => s.terminal)
    if (allTerminal || launchError) {
      const ok = allTerminal && statuses.every((s) =>
        s.status === "ok" || s.status === "external" || s.status === "skipped",
      )
      const summary = {
        ok,
        run_dir: absDir,
        elapsed_ms: Date.now() - t0,
        timeout_ms: timeoutMs,
        error: launchError || (ok ? undefined : "one or more slots failed"),
        slots: statuses,
        counts: {
          ok: statuses.filter((s) => s.status === "ok" || s.status === "external").length,
          failed: statuses.filter((s) =>
            ["failed", "timeout", "empty"].includes(s.status),
          ).length,
        },
      }
      writeJson(join(absDir, "barrier.json"), summary)
      process.stdout.write(JSON.stringify(summary, null, 2) + "\n")
      process.exit(ok ? 0 : 1)
    }
    await new Promise((r) => setTimeout(r, pollMs))
  }

  // timeout — dump current state fail-closed
  const state = loadState(absDir)
  refreshBarrierState(state, plan, absDir, projectDir)
  const statuses = expected.map((id) => {
    const slot = plan.slots.find((s) => s.slot === id)!
    const m = state.slots[id]
    const outPath = abs(absDir, slot.out, projectDir)
    return {
      slot: id,
      status: m?.status || "pending",
      terminal: barrierSlotTerminal(slot, m, outPath),
      bytes: m?.bytes ?? outBytes(outPath, m),
      error: m?.error || "barrier timeout",
    }
  })
  const summary = {
    ok: false,
    run_dir: absDir,
    elapsed_ms: Date.now() - t0,
    timeout_ms: timeoutMs,
    error: `barrier timeout after ${timeoutMs}ms`,
    slots: statuses,
  }
  writeJson(join(absDir, "barrier.json"), summary)
  process.stdout.write(JSON.stringify(summary, null, 2) + "\n")
  process.exit(1)
}

const AGENTSVIEW_USAGE = join(SCRIPT_DIR, "agentsview-usage.ts")
const CANDIDATES_HELPER = join(SCRIPT_DIR, "mbot-candidates.ts")

function envParentSessionIds(): string[] {
  const keys = [
    "OPENCODE_SESSION",
    "OPENCODE_SESSION_ID",
    "OCCTL_SESSION",
    "GROK_SESSION_ID",
  ]
  const out: string[] = []
  for (const k of keys) {
    const v = process.env[k]?.trim()
    if (v) out.push(v)
  }
  return out
}

function cmdUsage(opts: {
  runDir: string
  titlePrefix?: string
  since?: string
  out?: string
  includeClaudeChildren?: boolean
  parentSessionIds?: string[]
  noAgentsview?: boolean
}): void {
  if (!existsSync(AGENTSVIEW_USAGE)) {
    die(`usage helper missing: ${AGENTSVIEW_USAGE}`)
  }
  const args = [AGENTSVIEW_USAGE, "--run-dir", opts.runDir]
  if (opts.titlePrefix) args.push("--title-prefix", opts.titlePrefix)
  if (opts.since) args.push("--since", opts.since)
  if (opts.out) args.push("--out", opts.out)
  if (opts.includeClaudeChildren) args.push("--include-claude-children")
  for (const id of opts.parentSessionIds || []) {
    args.push("--parent-session-id", id)
  }
  if (opts.noAgentsview) args.push("--no-agentsview")
  const r = spawnSync("bun", args, {
    encoding: "utf8",
    stdio: ["ignore", "inherit", "inherit"],
  })
  process.exit(r.status ?? 1)
}

function cmdCandidates(runDir: string): void {
  if (!existsSync(CANDIDATES_HELPER)) die(`candidates helper missing: ${CANDIDATES_HELPER}`)
  const r = spawnSync("bun", [CANDIDATES_HELPER, "--run-dir", runDir], {
    encoding: "utf8",
    stdio: ["ignore", "inherit", "inherit"],
  })
  process.exit(r.status ?? 1)
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  const command = argv[0]
  if (!command || command === "-h" || command === "--help") {
    process.stdout.write(`Usage:
  mbot-run.ts init --run-dir <dir>
  mbot-run.ts smoke --run-dir <dir> [--attach URL] [--model ID] [--mode auto|attach|local|skip] [--deep] [--ready-timeout-ms N]
  mbot-run.ts launch --plan <plan.json> [--detach]
  mbot-run.ts harvest --run-dir <dir>
  mbot-run.ts candidates --run-dir <dir>
  mbot-run.ts status --run-dir <dir>
  mbot-run.ts barrier --run-dir <dir> [--timeout-ms N] [--poll-ms N]
  mbot-run.ts usage --run-dir <dir> [--title-prefix P] [--since 14d] [--include-claude-children] [--parent-session-id ID] [--out path]
  mbot-run.ts version
`)
    process.exit(command ? 0 : 2)
  }

  const rest = argv.slice(1)
  const { values } = parseArgs({
    args: rest,
    options: {
      "run-dir": { type: "string" },
      plan: { type: "string" },
      attach: { type: "string" },
      model: { type: "string" },
      mode: { type: "string" },
      password: { type: "string" },
      "timeout-ms": { type: "string" },
      "ready-timeout-ms": { type: "string" },
      "poll-ms": { type: "string" },
      "title-prefix": { type: "string" },
      since: { type: "string" },
      out: { type: "string" },
      "include-claude-children": { type: "boolean" },
      "parent-session-id": { type: "string", multiple: true },
      "no-agentsview": { type: "boolean" },
      detach: { type: "boolean" },
      deep: { type: "boolean" },
    },
  }) as {
    values: {
      "run-dir"?: string
      plan?: string
      attach?: string
      model?: string
      mode?: string
      password?: string
      "timeout-ms"?: string
      "ready-timeout-ms"?: string
      "poll-ms"?: string
      "title-prefix"?: string
      since?: string
      out?: string
      "include-claude-children"?: boolean
      "parent-session-id"?: string | string[]
      "no-agentsview"?: boolean
      detach?: boolean
      deep?: boolean
    }
  }

  if (command === "init") {
    if (!values["run-dir"]) die("--run-dir is required")
    cmdInit(values["run-dir"])
  } else if (command === "smoke") {
    if (!values["run-dir"]) die("--run-dir is required")
    await cmdSmoke({
      runDir: values["run-dir"],
      attach: values.attach,
      model: values.model,
      password: values.password,
      timeoutMs: values["timeout-ms"] ? Number(values["timeout-ms"]) : undefined,
      readinessTimeoutMs: values["ready-timeout-ms"] ? Number(values["ready-timeout-ms"]) : undefined,
      mode: (values.mode as OpencodeMode) || "auto",
      deep: values.deep,
    })
  } else if (command === "launch") {
    if (!values.plan) die("--plan is required")
    if (values.detach) {
      cmdLaunchDetach(values.plan)
      return
    }
    await cmdLaunch(values.plan)
  } else if (command === "harvest") {
    if (!values["run-dir"]) die("--run-dir is required")
    await cmdHarvest(values["run-dir"])
  } else if (command === "candidates") {
    if (!values["run-dir"]) die("--run-dir is required")
    cmdCandidates(values["run-dir"])
  } else if (command === "status") {
    if (!values["run-dir"]) die("--run-dir is required")
    cmdStatus(values["run-dir"])
  } else if (command === "barrier") {
    if (!values["run-dir"]) die("--run-dir is required")
    const timeoutMs = values["timeout-ms"] ? Number(values["timeout-ms"]) : undefined
    const pollMs = values["poll-ms"] ? Number(values["poll-ms"]) : 5000
    await cmdBarrier(values["run-dir"], timeoutMs, pollMs)
  } else if (command === "version") {
    process.stdout.write(JSON.stringify(loadUltraReviewIdentity(), null, 2) + "\n")
  } else if (command === "usage") {
    if (!values["run-dir"]) die("--run-dir is required")
    const p = values["parent-session-id"]
    const fromFlags = Array.isArray(p) ? p : p ? [p] : []
    const parentSessionIds = fromFlags.length ? fromFlags : envParentSessionIds()
    cmdUsage({
      runDir: values["run-dir"],
      titlePrefix: values["title-prefix"],
      since: values.since,
      out: values.out,
      includeClaudeChildren: Boolean(values["include-claude-children"]),
      parentSessionIds,
      noAgentsview: Boolean(values["no-agentsview"]),
    })
  } else {
    die(`unknown command: ${command}`)
  }
}

if (import.meta.main) {
  await main()
}
