import { describe, expect, test } from "bun:test"
import { agentFormState, validateAgent } from "./dialog-agent-form"

const t = (key: string) => key

describe("validateAgent", () => {
  test("builds trimmed config and drops empty fields", () => {
    const form = agentFormState("reviewer")
    form.description = " Reviews code "
    form.mode = "subagent"
    form.model = "anthropic/claude-sonnet-5"
    form.temperature = "0.2"
    form.steps = "10"
    form.permission.edit = "deny"
    const out = validateAgent({ form, t, existingNames: new Set() })
    expect(out.err).toEqual({})
    expect(out.result).toEqual({
      name: "reviewer",
      config: {
        description: "Reviews code",
        mode: "subagent",
        model: "anthropic/claude-sonnet-5",
        temperature: 0.2,
        steps: 10,
        permission: { edit: "deny" },
      },
    })
  })

  test("preserves unmanaged keys and bash rule objects, migrates maxSteps", () => {
    const existing = {
      maxSteps: 5,
      options: { foo: 1 },
      permission: { bash: { "git *": "allow" as const }, edit: "ask" as const },
    }
    const form = agentFormState("build", existing)
    expect(form.steps).toBe("5")
    expect(form.permission.bash).toBe("")
    form.permission.edit = ""
    const out = validateAgent({ form, t, existing, existingNames: new Set(["build"]), editing: "build" })
    expect(out.result?.config).toEqual({ options: { foo: 1 }, steps: 5, permission: { bash: { "git *": "allow" } } })
  })

  test("rejects bad name, duplicate name, color, and numbers", () => {
    const form = agentFormState("bad name")
    form.color = "red"
    form.top_p = "2"
    expect(validateAgent({ form, t, existingNames: new Set() }).err).toEqual({
      name: "agent.form.error.name.invalid",
      color: "agent.form.error.color",
      top_p: "provider.custom.error.number",
    })
    form.name = "plan"
    expect(validateAgent({ form, t, existingNames: new Set(["plan"]) }).err.name).toBe("agent.form.error.name.exists")
  })
})
