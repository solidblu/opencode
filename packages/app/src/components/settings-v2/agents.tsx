import { Button } from "@opencode-ai/ui/button"
import { Dialog } from "@opencode-ai/ui/dialog"
import { ButtonV2 } from "@opencode-ai/ui/v2/button-v2"
import { Tag } from "@opencode-ai/ui/v2/badge-v2"
import { MenuV2 } from "@opencode-ai/ui/v2/menu-v2"
import { useDialog } from "@opencode-ai/ui/context/dialog"
import { getFilename } from "@opencode-ai/core/util/path"
import type { AgentConfig } from "@opencode-ai/sdk/v2/client"
import { createEffect, createMemo, type Accessor, type Component, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { useServer } from "@/context/server"
import { useServerSDK } from "@/context/server-sdk"
import { useServerSync } from "@/context/server-sync"
import { Persist, persisted } from "@/utils/persist"
import { showToast } from "@/utils/toast"
import { DialogAgent } from "../dialog-agent"
import { BROWSE, DialogSelectScope, type ScopeOption } from "../dialog-select-scope"
import { useDirectoryPicker } from "../directory-picker"
import { SettingsListV2 } from "./parts/list"
import "./settings-v2.css"

// Scope is "global" or a project directory.
const GLOBAL = "global"
type Agents = Record<string, AgentConfig | undefined>
type ProjectConfig = { file: string; agent: Agents }
type Item = {
  name: string
  description?: string
  mode?: string
  native: boolean
  inScope: boolean
  inGlobal: boolean
  usedIn: string[]
}

const same = (a: AgentConfig | undefined, b: AgentConfig | undefined) => JSON.stringify(a) === JSON.stringify(b)

export const SettingsAgentsV2: Component<{ directory: Accessor<string | undefined>; onBack: () => void }> = (props) => {
  const dialog = useDialog()
  const language = useLanguage()
  const serverSync = useServerSync()
  const serverSdk = useServerSDK()
  const server = useServer()
  const pickDirectory = useDirectoryPicker()
  const [ui, setUi] = persisted(
    Persist.serverGlobal(serverSdk().scope, "settings-v2.agents"),
    createStore({ scope: GLOBAL, extra: [] as string[] }),
  )
  // Raw per-project config files, read through the global endpoint so no project instance is started.
  const [projects, setProjects] = createStore<Record<string, ProjectConfig>>({})

  const options = createMemo<ScopeOption[]>(() => {
    // Server-known projects, projects added in this app, folders browsed to here, and the current directory.
    const known = new Map<string, ScopeOption>()
    for (const p of serverSync().data.project) {
      known.set(p.worktree, { value: p.worktree, label: p.name || getFilename(p.worktree), description: p.worktree })
    }
    const dir = props.directory()
    for (const path of [...server.projects.list().map((p) => p.worktree), ...ui.extra, ...(dir ? [dir] : [])]) {
      if (!known.has(path)) known.set(path, { value: path, label: getFilename(path), description: path })
    }
    const list = [...known.values()].sort((a, b) => a.label.localeCompare(b.label))
    return [{ value: GLOBAL, label: language.t("agent.scope.global") }, ...list]
  })
  const label = (scope: string) => options().find((o) => o.value === scope)?.label ?? getFilename(scope)
  const scope = () => (options().some((o) => o.value === ui.scope) ? ui.scope : GLOBAL)

  const load = async (directory: string) => {
    const res = await serverSdk().client.global.projectConfig.get({ directory })
    if (res.data)
      setProjects(directory, { file: res.data.file, agent: (res.data.config.agent as Agents | undefined) ?? {} })
  }
  const ensure = (directory: string) => projects[directory]
  createEffect(() => {
    for (const o of options()) if (o.value !== GLOBAL && !projects[o.value]) void load(o.value).catch(() => undefined)
  })

  const global = (): Agents => serverSync().data.config.agent ?? {}
  const agentsOf = (target: string): Agents => (target === GLOBAL ? global() : (ensure(target)?.agent ?? {}))

  const items = createMemo<Item[]>(() => {
    const current = scope()
    const dir = props.directory()
    const runtime = dir ? serverSync().child(dir, { bootstrap: false })[0].agent : []
    const scoped = agentsOf(current)
    const map = new Map<string, Item>()
    const put = (name: string, patch: Partial<Item>) => {
      const prev = map.get(name) ?? { name, native: false, inScope: false, inGlobal: false, usedIn: [] }
      map.set(name, { ...prev, ...patch })
    }
    for (const a of runtime) put(a.name, { description: a.description, mode: a.mode, native: a.native === true })
    for (const [name, c] of Object.entries(global())) {
      put(name, {
        description: c?.description ?? map.get(name)?.description,
        mode: c?.mode ?? map.get(name)?.mode,
        inGlobal: true,
      })
    }
    for (const [name, c] of Object.entries(scoped)) {
      put(name, {
        description: c?.description ?? map.get(name)?.description,
        mode: c?.mode ?? map.get(name)?.mode,
        inScope: true,
      })
    }
    if (current === GLOBAL) {
      for (const [directory, config] of Object.entries(projects)) {
        for (const name of Object.keys(config.agent)) {
          const item = map.get(name)
          if (item) item.usedIn = [...item.usedIn, label(directory)]
        }
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
  })

  const write = async (target: string, next: Agents) => {
    if (target !== GLOBAL) {
      const res = await serverSdk().client.global.projectConfig.update({ directory: target, config: { agent: next } })
      if (res.data)
        setProjects(target, { file: res.data.file, agent: (res.data.config.agent as Agents | undefined) ?? {} })
      return
    }
    const before = serverSync().data.config.agent
    serverSync().set("config", "agent", next)
    await serverSync()
      .updateConfig({ agent: next })
      .catch((err: unknown) => {
        serverSync().set("config", "agent", before)
        throw err
      })
  }

  const fail = (err: unknown) =>
    showToast({
      title: language.t("common.requestFailed"),
      description: err instanceof Error ? err.message : String(err),
    })

  const edit = (name?: string) => {
    const current = scope()
    // Prefill an override from the global entry when the project has none yet.
    const config = name ? (agentsOf(current)[name] ?? global()[name]) : undefined
    dialog.show(() => (
      <DialogAgent
        onBack={props.onBack}
        name={name}
        config={config}
        existingNames={new Set(Object.keys(agentsOf(current)))}
        target={label(current)}
        save={(name, config) => write(current, { ...agentsOf(current), [name]: config })}
      />
    ))
  }

  const remove = (name: string) => {
    const current = scope()
    const { [name]: _removed, ...next } = agentsOf(current)
    void write(current, next)
      .then(() =>
        showToast({ variant: "success", icon: "circle-check", title: language.t("agent.toast.removed", { name }) }),
      )
      .catch(fail)
  }

  const copy = (name: string, from: string, to: string) => {
    const entry = agentsOf(from)[name]
    const existing = agentsOf(to)[name]
    const run = () =>
      write(to, { ...agentsOf(to), [name]: entry })
        .then(() =>
          showToast({
            variant: "success",
            icon: "circle-check",
            title: language.t("agent.toast.copied", { name, target: label(to) }),
          }),
        )
        .catch(fail)
    if (!existing || same(existing, entry)) return void run()
    // No timestamps in config, so we can only say the two differ, not which is newer.
    dialog.show(() => (
      <Dialog title={language.t("agent.copy.confirm.title")} fit>
        <div class="flex flex-col gap-4 pl-6 pr-2.5 pb-3">
          <span class="text-14-regular text-text-strong">
            {language.t("agent.copy.confirm", { name, target: label(to) })}
          </span>
          <div class="flex justify-end gap-2">
            <Button variant="ghost" size="large" onClick={props.onBack}>
              {language.t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              size="large"
              onClick={() => {
                props.onBack()
                void run()
              }}
            >
              {language.t("agent.copy.button")}
            </Button>
          </div>
        </div>
      </Dialog>
    ))
  }

  const targets = () => options().filter((o) => o.value !== GLOBAL && o.value !== scope())

  const choose = (value: string) => {
    setUi("scope", value)
    props.onBack()
  }
  const pickScope = () => {
    dialog.show(() => (
      <DialogSelectScope
        current={scope()}
        options={options()}
        onSelect={(value) => {
          if (value === null) return props.onBack()
          if (value !== BROWSE) return choose(value)
          const current = server.current
          if (!current) return props.onBack()
          pickDirectory({
            server: current,
            title: language.t("agent.scope.browse"),
            onSelect: (result) => {
              const path = Array.isArray(result) ? result[0] : result
              if (!path) return props.onBack()
              if (!ui.extra.includes(path)) setUi("extra", [...ui.extra, path])
              choose(path)
            },
          })
        }}
      />
    ))
  }

  return (
    <>
      <div class="settings-v2-tab-header">
        <h2 class="settings-v2-tab-title">{language.t("settings.agents.title")}</h2>
        <div class="flex items-center gap-2">
          <span class="text-12-medium text-text-weak">{language.t("agent.scope.label")}</span>
          <ButtonV2 size="normal" variant="neutral" icon="chevron-down" onClick={pickScope}>
            {label(scope())}
          </ButtonV2>
          <ButtonV2 size="normal" variant="neutral" icon="plus" onClick={() => edit()}>
            {language.t("agent.add")}
          </ButtonV2>
        </div>
      </div>

      <div class="settings-v2-tab-body settings-v2-providers">
        <div class="settings-v2-section">
          <p class="settings-v2-provider-description">
            {scope() === GLOBAL
              ? language.t("settings.agents.description")
              : language.t("agent.scope.project.description", { file: ensure(scope())?.file ?? "" })}
          </p>
          <SettingsListV2>
            <Show
              when={items().length > 0}
              fallback={<div class="settings-v2-provider-empty">{language.t("settings.agents.empty")}</div>}
            >
              <For each={items()}>
                {(item) => (
                  <div class="settings-v2-provider-row group">
                    <div class="settings-v2-provider-lead">
                      <div class="settings-v2-provider-copy">
                        <div class="settings-v2-provider-main">
                          <span class="settings-v2-provider-name truncate">{item.name}</span>
                          <Show when={item.mode}>{(mode) => <Tag>{language.t(`agent.mode.${mode()}`)}</Tag>}</Show>
                          <Show when={item.native}>
                            <Tag>{language.t("agent.tag.builtIn")}</Tag>
                          </Show>
                          <Show when={item.inScope && scope() !== GLOBAL}>
                            <Tag>{language.t("agent.tag.project")}</Tag>
                          </Show>
                          <Show when={item.inGlobal && !item.native}>
                            <Tag>{language.t("agent.scope.global")}</Tag>
                          </Show>
                        </div>
                        <Show when={item.description}>
                          <p class="settings-v2-provider-description">{item.description}</p>
                        </Show>
                        <Show when={item.usedIn.length > 0}>
                          <p class="settings-v2-provider-description">
                            {language.t("agent.scope.usedIn")}: {item.usedIn.join(", ")}
                          </p>
                        </Show>
                      </div>
                    </div>
                    <div class="flex items-center gap-2">
                      <Show when={scope() !== GLOBAL && item.inGlobal && !item.inScope}>
                        <ButtonV2 size="normal" variant="neutral" onClick={() => copy(item.name, GLOBAL, scope())}>
                          {language.t("agent.copy.toProject")}
                        </ButtonV2>
                      </Show>
                      <Show when={scope() !== GLOBAL && item.inScope}>
                        <ButtonV2 size="normal" variant="neutral" onClick={() => copy(item.name, scope(), GLOBAL)}>
                          {language.t("agent.copy.toGlobal")}
                        </ButtonV2>
                      </Show>
                      <Show when={scope() === GLOBAL && item.inScope && targets().length > 0}>
                        <MenuV2 placement="bottom-end" gutter={4}>
                          <MenuV2.Trigger as={ButtonV2} size="normal" variant="neutral">
                            {language.t("agent.copy.toProject")}
                          </MenuV2.Trigger>
                          <MenuV2.Portal>
                            <MenuV2.Content class="w-[220px]">
                              <For each={targets()}>
                                {(t) => (
                                  <MenuV2.Item onSelect={() => copy(item.name, GLOBAL, t.value)}>{t.label}</MenuV2.Item>
                                )}
                              </For>
                            </MenuV2.Content>
                          </MenuV2.Portal>
                        </MenuV2>
                      </Show>
                      <Show when={item.inScope}>
                        <ButtonV2 size="normal" variant="neutral" icon="xmark-small" onClick={() => remove(item.name)}>
                          {language.t("common.delete")}
                        </ButtonV2>
                      </Show>
                      <ButtonV2 size="normal" variant="neutral" icon="edit" onClick={() => edit(item.name)}>
                        {language.t("common.edit")}
                      </ButtonV2>
                    </div>
                  </div>
                )}
              </For>
            </Show>
          </SettingsListV2>
        </div>
      </div>
    </>
  )
}
