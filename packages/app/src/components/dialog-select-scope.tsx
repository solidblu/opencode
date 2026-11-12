import { Dialog } from "@opencode-ai/ui/dialog"
import { Icon } from "@opencode-ai/ui/icon"
import { List } from "@opencode-ai/ui/list"
import { Show } from "solid-js"
import { useLanguage } from "@/context/language"

export const BROWSE = "__browse__"
export type ScopeOption = { value: string; label: string; description?: string }

// Searchable picker for the agent scope: Global, every known project, or browse for a folder.
export function DialogSelectScope(props: {
  current: string
  options: ScopeOption[]
  onSelect: (value: string | null) => void
}) {
  const language = useLanguage()
  const items = () => [...props.options, { value: BROWSE, label: language.t("agent.scope.browse") }]
  return (
    <Dialog title={language.t("agent.scope.select.title")}>
      <List
        class="px-3"
        search={{ placeholder: language.t("common.search.placeholder"), autofocus: true }}
        emptyMessage={language.t("agent.scope.select.empty")}
        key={(x) => x?.value ?? ""}
        items={items}
        filterKeys={["label", "description"]}
        onSelect={(x) => props.onSelect(x?.value ?? null)}
      >
        {(item) => (
          <div class="w-full flex items-center justify-between gap-x-3">
            <div class="flex flex-col items-start gap-0.5 min-w-0">
              <span class="truncate">{item.label}</span>
              <Show when={item.description}>
                <span class="text-11-regular text-text-weaker truncate">{item.description}</span>
              </Show>
            </div>
            <Show when={item.value === props.current}>
              <Icon name="check-small" size="small" />
            </Show>
          </div>
        )}
      </List>
    </Dialog>
  )
}
