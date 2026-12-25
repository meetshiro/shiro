import { Extension } from '@tiptap/core'
import { AllSelection, Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'

export const typedOverKey = new PluginKey('shiroTypedOver')

/** Whether the selection holds more than the inside of one text block. */
function overBlocks(state: EditorState): boolean {
  const { selection: sel } = state
  return !sel.empty && !sel.$from.node(sel.$from.sharedDepth(sel.to)).inlineContent
}

/**
 * Text put over a selection that runs over several blocks is put in by the editor, never read
 * back from what the browser made of the page.
 *
 * Left to itself, the browser joins the blocks and gives the new text the look of the place the
 * selection started at. On a World name, drawn with a dotted line under it (a decoration, never
 * in the document), it wraps the text in `<u>`: read back, that is underline, and all the writer
 * put there was saved as `<u>…</u>`. A key pressed never got that far, since the editor takes it
 * at `keypress`. Text that comes without one did: dictation, a phone's keyboard, a letter
 * composed with a dead key.
 */
export const TypedOver = Extension.create({
  name: 'shiroTypedOver',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: typedOverKey,
        props: {
          handleDOMEvents: {
            beforeinput(view, e) {
              const text = e.data
              if (e.inputType !== 'insertText' || e.isComposing || view.composing) return false
              if (!text || /[\r\n]/.test(text) || !overBlocks(view.state)) return false
              // As the editor does for a key: the other plugins see the text first (typography,
              // a selection over scenes that may not be typed over), then it goes in.
              const { $from, $to } = view.state.selection
              const put = () => view.state.tr.insertText(text).scrollIntoView()
              if (!view.someProp('handleTextInput', (f) => f(view, $from.pos, $to.pos, text, put)))
                view.dispatch(put())
              e.preventDefault()
              return true
            },
            // A composition cannot be refused, so what it would replace goes first and it starts
            // at a caret. The editor does this itself for a selection it reads back the same from
            // the page, which the whole text (Mod-A) is not.
            compositionstart(view) {
              if (!view.composing && view.state.selection instanceof AllSelection)
                view.dispatch(view.state.tr.deleteSelection())
              return false
            },
          },
        },
      }),
    ]
  },
})
