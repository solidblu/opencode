import { Button } from "@opencode-ai/ui/button"
import { Dialog } from "@opencode-ai/ui/dialog"
import { IconButton } from "@opencode-ai/ui/icon-button"
import { Select } from "@opencode-ai/ui/select"
import { Switch } from "@opencode-ai/ui/switch"
import { TextField } from "@opencode-ai/ui/text-field"
import { useMutation } from "@tanstack/solid-query"
import { createMemo, For } from "solid-js"
import { createStore } from "solid-js/store"
import type { AgentConfig } from "@opencode-ai/sdk/v2/client"
import { useLanguage } from "@/context/language"
import { useModels } from "@/context/models"
import { showToast } from "@/utils/toast"
import {
  AGENT_MODES,
  PERMISSION_ACTIONS,
  PERMISSION_KEYS,
  agentFormState,
  validateAgent,
  type FormState,
} from "./dialog-agent-form"

type Option = { value: string; label: string }
// Kobalte does not treat "" as a selectable option value, so "default" stands in for an unset field.
const DEFAULT = "default"

export function DialogAgent(props: {
  onBack: () => void
  name?: string
  config?: AgentConfig
  existingNames: Set<string>
  target: string
  save: (name: string, config: AgentConfig) => Promise<void>
}) {
  const language = useLanguage()
  const models = useModels()
  const [form, setForm] = createStore<FormState>(agentFormState(props.name ?? "", props.config))

  const setField = (key: keyof FormState["err"], value: string) => {
    setForm(key, value)
    setForm("err", key, undefined)
  }

  const modeOptions = createMemo<Option[]>(() => [
    { value: DEFAULT, label: language.t("agent.form.default") },
    ...AGENT_MODES.map((value) => ({ value, label: language.t(`agent.mode.${value}`) })),
  ])
  const modelOptions = createMemo<Option[]>(() => [
    { value: DEFAULT, label: language.t("agent.form.default") },
    ...models
      .list()
      .map((m) => ({ value: `${m.provider.id}/${m.id}`, label: `${m.provider.name} / ${m.name}` }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  ])
  const actionOptions = createMemo<Option[]>(() => [
    { value: DEFAULT, label: language.t("agent.form.default") },
    ...PERMISSION_ACTIONS.map((value) => ({ value, label: language.t(`agent.permission.${value}`) })),
  ])
  const pick = (options: Option[], value: string) =>
    options.find((o) => o.value === (value || DEFAULT)) ?? { value, label: value }
  const chosen = (o: Option | undefined) => (!o || o.value === DEFAULT ? "" : o.value)

  const save = useMutation(() => ({
    mutationFn: async (result: { name: string; config: AgentConfig }) => {
      await props.save(result.name, result.config)
      return result
    },
    onSuccess: (result) => {
      props.onBack()
      showToast({
        variant: "success",
        icon: "circle-check",
        title: language.t("agent.toast.saved", { name: result.name }),
      })
    },
    onError: (err) => {
      showToast({
        title: language.t("common.requestFailed"),
        description: err instanceof Error ? err.message : String(err),
      })
    },
  }))

  const submit = (e: SubmitEvent) => {
    e.preventDefault()
    if (save.isPending) return
    const out = validateAgent({
      form,
      t: language.t,
      existing: props.config,
      existingNames: props.existingNames,
      editing: props.name,
    })
    setForm("err", out.err)
    if (out.result) save.mutate(out.result)
  }

  return (
    <Dialog
      class="h-full"
      title={
        <IconButton
          tabIndex={-1}
          icon="arrow-left"
          variant="ghost"
          onClick={props.onBack}
          aria-label={language.t("common.goBack")}
        />
      }
      transition
    >
      <form onSubmit={submit} class="flex flex-col gap-4 px-5 pb-6 overflow-y-auto max-h-[60vh]">
        <div class="text-16-medium text-text-strong">
          {props.name
            ? language.t("agent.dialog.edit.title", { name: props.name })
            : language.t("agent.dialog.add.title")}
        </div>
        <p class="text-12-regular text-text-weak">{language.t("agent.dialog.target", { target: props.target })}</p>

        <TextField
          autofocus
          label={language.t("agent.form.name.label")}
          placeholder={language.t("agent.form.name.placeholder")}
          value={form.name}
          onChange={(v) => setField("name", v)}
          validationState={form.err.name ? "invalid" : undefined}
          error={form.err.name}
          disabled={!!props.name}
        />
        <TextField
          label={language.t("agent.form.description.label")}
          placeholder={language.t("agent.form.description.placeholder")}
          value={form.description}
          onChange={(v) => setForm("description", v)}
        />
        <TextField
          multiline
          label={language.t("agent.form.prompt.label")}
          placeholder={language.t("agent.form.prompt.placeholder")}
          value={form.prompt}
          onChange={(v) => setForm("prompt", v)}
        />

        <div class="grid grid-cols-2 gap-4">
          <Row label={language.t("agent.form.mode.label")}>
            <Select
              options={modeOptions()}
              current={pick(modeOptions(), form.mode)}
              value={(o) => o.value}
              label={(o) => o.label}
              onSelect={(o) => setForm("mode", chosen(o) as FormState["mode"])}
              variant="secondary"
              size="small"
              class="w-full justify-between"
            />
          </Row>
          <Row label={language.t("agent.form.model.label")} error={form.err.model}>
            <Select
              options={modelOptions()}
              current={pick(modelOptions(), form.model)}
              value={(o) => o.value}
              label={(o) => o.label}
              onSelect={(o) => setField("model", chosen(o))}
              variant="secondary"
              size="small"
              class="w-full justify-between"
            />
          </Row>
        </div>

        <div class="grid grid-cols-2 gap-4">
          <TextField
            label={language.t("agent.form.temperature.label")}
            placeholder="0.7"
            value={form.temperature}
            onChange={(v) => setField("temperature", v)}
            validationState={form.err.temperature ? "invalid" : undefined}
            error={form.err.temperature}
          />
          <TextField
            label={language.t("agent.form.topP.label")}
            placeholder="0.9"
            value={form.top_p}
            onChange={(v) => setField("top_p", v)}
            validationState={form.err.top_p ? "invalid" : undefined}
            error={form.err.top_p}
          />
          <TextField
            label={language.t("agent.form.steps.label")}
            description={language.t("agent.form.steps.description")}
            placeholder="25"
            value={form.steps}
            onChange={(v) => setField("steps", v)}
            validationState={form.err.steps ? "invalid" : undefined}
            error={form.err.steps}
          />
          <TextField
            label={language.t("agent.form.color.label")}
            description={language.t("agent.form.color.description")}
            placeholder="#FF5733"
            value={form.color}
            onChange={(v) => setField("color", v)}
            validationState={form.err.color ? "invalid" : undefined}
            error={form.err.color}
          />
        </div>

        <div class="flex flex-col gap-2">
          <label class="text-12-medium text-text-weak">{language.t("agent.form.permission.label")}</label>
          <div class="grid grid-cols-2 gap-x-4 gap-y-2">
            <For each={PERMISSION_KEYS}>
              {(key) => (
                <Row label={language.t(`agent.permission.key.${key}`)}>
                  <Select
                    options={actionOptions()}
                    current={pick(actionOptions(), form.permission[key])}
                    value={(o) => o.value}
                    label={(o) => o.label}
                    onSelect={(o) => setForm("permission", key, chosen(o) as FormState["permission"][typeof key])}
                    variant="secondary"
                    size="small"
                    class="w-full justify-between"
                  />
                </Row>
              )}
            </For>
          </div>
        </div>

        <div class="flex gap-6">
          <Switch
            checked={form.hidden}
            onChange={(v) => setForm("hidden", v)}
            description={language.t("agent.form.hidden.description")}
          >
            {language.t("agent.form.hidden.label")}
          </Switch>
          <Switch
            checked={form.disable}
            onChange={(v) => setForm("disable", v)}
            description={language.t("agent.form.disable.description")}
          >
            {language.t("agent.form.disable.label")}
          </Switch>
        </div>

        <Button class="w-auto self-start" type="submit" size="large" variant="primary" disabled={save.isPending}>
          {save.isPending ? language.t("common.saving") : language.t("common.submit")}
        </Button>
      </form>
    </Dialog>
  )
}

function Row(props: { label: string; error?: string; children: any }) {
  return (
    <div class="flex flex-col gap-1.5">
      <span class="text-12-medium text-text-weak">{props.label}</span>
      {props.children}
      {props.error && <span class="text-12-regular text-text-error">{props.error}</span>}
    </div>
  )
}
