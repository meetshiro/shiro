import {
  asksQuestions,
  type AvailableTemplate,
  type ItemAnswers,
  type ItemTemplate,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { shallowRef } from 'vue'

/** A template that asks, waiting on the sheet for its answers. */
export interface AskingTemplate {
  template: AvailableTemplate<ItemTemplate>
  resolve: (answers: ItemAnswers | null) => void
}

/**
 * Questions when an item is made (docs/templates/README.md, “Questions when an item is made”): a
 * template the writer picks that asks opens a sheet before its item is made
 * (TemplateQuestionsSheet, mounted once by the project view). `ask` gives the answers once the
 * writer confirms, null when they cancel, and `{}` at once for a template that asks nothing. Only
 * where the writer picks a template: a default, the slash command and the outline use the defaults,
 * and never come here.
 */
export const useTemplateQuestionsStore = defineStore('templateQuestions', () => {
  const asking = shallowRef<AskingTemplate | null>(null)

  function ask(t: AvailableTemplate<ItemTemplate>): Promise<ItemAnswers | null> {
    if (!asksQuestions(t)) return Promise.resolve({})
    // A second pick while the sheet is open replaces the first, which makes nothing.
    asking.value?.resolve(null)
    return new Promise((resolve) => {
      asking.value = { template: t, resolve }
    })
  }

  /** The writer's answers (Confirm), or null (Cancel, Escape): the item is made or not. */
  function answer(answers: ItemAnswers | null) {
    const a = asking.value
    asking.value = null
    a?.resolve(answers)
  }

  return { asking, ask, answer }
})
