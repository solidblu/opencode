import type { AgentConfig } from "@opencode-ai/sdk/v2/client"

export const AGENT_MODES = ["primary", "subagent", "all"] as const
export const PERMISSION_ACTIONS = ["ask", "allow", "deny"] as const
// Subset of PermissionConfig keys exposed as simple selects. Rule objects (e.g. per-command bash) are preserved untouched.
export const PERMISSION_KEYS = ["edit", "bash", "webfetch", "websearch", "external_directory", "doom_loop"] as const

export type AgentMode = (typeof AGENT_MODES)[number]
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number]
export type PermissionKey = (typeof PERMISSION_KEYS)[number]

export type FormState = {
  name: string
  description: string
  mode: AgentMode | ""
  model: string
  prompt: string
  temperature: string
  top_p: string
  steps: string
  color: string
  hidden: boolean
  disable: boolean
  permission: Record<PermissionKey, PermissionAction | "">
  err: Partial<Record<"name" | "model" | "temperature" | "top_p" | "steps" | "color", string>>
}

const NAME = /^[a-z0-9][a-z0-9_-]*$/i
const COLOR = /^#[0-9a-fA-F]{6}$|^(primary|secondary|accent|success|warning|error|info)$/

function str(value: unknown) {
  return typeof value === "string" ? value : ""
}

function num(value: unknown) {
  return typeof value === "number" ? String(value) : ""
}

function action(value: unknown): PermissionAction | "" {
  return value === "ask" || value === "allow" || value === "deny" ? value : ""
}

export function agentFormState(name: string, config?: AgentConfig): FormState {
  const permission = typeof config?.permission === "object" ? config.permission : {}
  return {
    name,
    description: str(config?.description),
    mode: AGENT_MODES.find((m) => m === config?.mode) ?? "",
    model: str(config?.model),
    prompt: str(config?.prompt),
    temperature: num(config?.temperature),
    top_p: num(config?.top_p),
    steps: num(config?.steps ?? config?.maxSteps),
    color: str(config?.color),
    hidden: config?.hidden === true,
    disable: config?.disable === true,
    permission: Object.fromEntries(
      PERMISSION_KEYS.map((key) => [key, action(permission[key])]),
    ) as FormState["permission"],
    err: {},
  }
}

export function validateAgent(input: {
  form: FormState
  t: (key: string) => string
  existing?: AgentConfig
  existingNames: Set<string>
  editing?: string
}) {
  const { form, t } = input
  const err: FormState["err"] = {}
  const name = form.name.trim()

  if (!name) err.name = t("agent.form.error.name.required")
  else if (!NAME.test(name)) err.name = t("agent.form.error.name.invalid")
  else if (!input.editing && input.existingNames.has(name)) err.name = t("agent.form.error.name.exists")

  const model = form.model.trim()
  if (model && !/^[^/]+\/.+$/.test(model)) err.model = t("agent.form.error.model")

  const number = (key: "temperature" | "top_p" | "steps", check: (n: number) => boolean) => {
    const raw = form[key].trim()
    if (!raw) return undefined
    const n = Number(raw)
    if (!Number.isFinite(n) || !check(n)) {
      err[key] = t("provider.custom.error.number")
      return undefined
    }
    return n
  }
  const temperature = number("temperature", (n) => n >= 0)
  const top_p = number("top_p", (n) => n >= 0 && n <= 1)
  const steps = number("steps", (n) => Number.isInteger(n) && n > 0)

  const color = form.color.trim()
  if (color && !COLOR.test(color)) err.color = t("agent.form.error.color")

  if (Object.keys(err).length) return { err, result: undefined }

  // Start from the existing entry so keys this form does not manage (options, tools, variant, rule objects) survive.
  const config: AgentConfig = { ...input.existing }
  const set = (key: keyof AgentConfig, value: unknown) => {
    if (value === undefined || value === "" || value === false) delete config[key]
    else config[key] = value
  }
  set("description", form.description.trim())
  set("mode", form.mode)
  set("model", model)
  set("prompt", form.prompt.trim())
  set("temperature", temperature)
  set("top_p", top_p)
  set("steps", steps)
  delete config.maxSteps
  set("color", color)
  set("hidden", form.hidden)
  set("disable", form.disable)

  const permission: Record<string, unknown> =
    typeof input.existing?.permission === "object" ? { ...input.existing.permission } : {}
  for (const key of PERMISSION_KEYS) {
    const value = form.permission[key]
    const current = permission[key]
    // Leave rule objects alone unless the user picked a simple action.
    if (!value && typeof current === "object") continue
    if (value) permission[key] = value
    else delete permission[key]
  }
  set("permission", Object.keys(permission).length ? permission : undefined)

  return { err, result: { name, config } }
}
