import {
  attachmentKind,
  attachmentRoute,
  MAX_ATTACHMENT_BYTES,
  type Attachment,
  type AttachmentKind,
  type Profile,
} from '@shiro/ai'
import { langOf } from '@shiro/core'
import { computed, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { saveUpload, UploadRefused } from '../chatUploads'
import { useWorkspaceStore } from '../stores/workspace'
import { fileBytes } from './useMediaUrl'

/** A file added: saved in the project once `att` is set; held as `file` until then. */
export interface Pending {
  id: number
  name: string
  kind: AttachmentKind
  /** Set once the file is saved in the project. */
  att?: Attachment
  /** The file itself, while it waits to be saved (`later`). */
  file?: File
}

/**
 * Files added to a message or a start (AI spec section 6.2; docs/start-with-ai, "Files"): what
 * each one is, what the model will make of it (said on its chip), and where it is kept: on the
 * Uploads board of World or Research as soon as it is added, or, `later`, once `saveAll` is called
 * (a book that does not exist yet).
 */
export function useAttachments(o: {
  /** The model the files go to: what it reads of them. */
  profile: () => Profile | null
  modelName: () => string
  later?: boolean
  /** The list to keep the files in, when it outlives the box (a Spark draft). */
  pending?: Ref<Pending[]>
  /**
   * Where a file added now goes once it is saved, asked as it is added (a Spark draft's
   * `settler`): the list it was added to, even when the box has closed or moved on since.
   */
  settle?: () => (id: number, name: string, att: Attachment | null) => void
}) {
  const { t } = useI18n()
  const workspace = useWorkspaceStore()
  const pending = o.pending ?? ref<Pending[]>([])
  const fileNote = ref('')
  /** Files still being saved: nothing is sent before they are. */
  const saving = computed(() => !o.later && pending.value.some((p) => !p.att))
  /** A new file's id: past every one in the list, which a draft may have filled. */
  const fresh = () => pending.value.reduce((n, p) => Math.max(n, p.id + 1), 0)

  /**
   * What the model makes of a file: `none` when it will not be sent (an image to a model that
   * cannot see), `text` for a PDF it gets as text, `ok` otherwise.
   */
  function fileRoute(kind: AttachmentKind): 'ok' | 'text' | 'none' {
    const p = o.profile()
    if (!p) return 'ok'
    const route = attachmentRoute(kind, p)
    if (route === 'none') return 'none'
    if (kind === 'pdf' && route === 'text') return 'text'
    return 'ok'
  }
  /** What the model will not read of a file, said on its chip. */
  function fileHint(kind: AttachmentKind): string {
    const route = fileRoute(kind)
    if (route === 'none') return t('shiro.files.notSeen', { model: o.modelName() })
    if (route === 'text') return t('shiro.files.asText', { model: o.modelName() })
    return ''
  }
  /** Each thing to say about the files once: a file left out is a warning, one sent as text is not. */
  const fileHints = computed(() => {
    const said = new Set<string>()
    return pending.value.flatMap((p) => {
      const text = fileHint(p.kind)
      if (!text || said.has(text)) return []
      said.add(text)
      return [{ text, warn: fileRoute(p.kind) === 'none' }]
    })
  })
  const fileWarn = computed(() => fileHints.value.some((h) => h.warn))

  /** Saves one file on the Uploads board; null, with the note said, when it cannot be. */
  async function save(f: File): Promise<Attachment | null> {
    const w = workspace.world
    if (!w) return null
    try {
      return await saveUpload(
        w,
        { name: f.name, bytes: await fileBytes(f) },
        langOf(workspace.vault?.project.language),
      )
    } catch (e) {
      fileNote.value =
        e instanceof UploadRefused
          ? t(`shiro.files.${e.reason}`, { name: f.name })
          : t('shiro.files.failed', { name: f.name })
      return null
    }
  }

  async function addFiles(files: File[]) {
    if (!files.length || (!o.later && !workspace.world)) return
    fileNote.value = ''
    for (const f of files) {
      const k = attachmentKind(f.name)
      if (!k) {
        fileNote.value = t('shiro.files.unsupported', { name: f.name })
        continue
      }
      // Too large to be saved: said now, not when the book is made and it is left out.
      if (f.size > MAX_ATTACHMENT_BYTES) {
        fileNote.value = t('shiro.files.tooBig', { name: f.name })
        continue
      }
      const id = fresh()
      if (o.later) {
        pending.value.push({ id, name: f.name, kind: k.kind, file: f })
        continue
      }
      pending.value.push({ id, name: f.name, kind: k.kind })
      const into = o.settle?.()
      const att = await save(f)
      if (into) {
        into(id, f.name, att)
        continue
      }
      const i = pending.value.findIndex((p) => p.id === id)
      if (!att) pending.value = pending.value.filter((p) => p.id !== id)
      else if (i >= 0) pending.value[i] = { id, name: att.name, kind: att.kind, att }
    }
    if (!o.later) workspace.touchWorld()
  }

  /** Saves the files that wait (`later`), now that the book exists: what was saved. */
  async function saveAll(): Promise<Attachment[]> {
    const out: Attachment[] = []
    for (const p of pending.value) {
      const att = p.att ?? (p.file ? await save(p.file) : null)
      if (att) out.push(att)
    }
    pending.value = out.map((att, id) => ({ id, name: att.name, kind: att.kind, att }))
    workspace.touchWorld()
    return out
  }

  /** Files given back (a message returned to the box): they are saved already. */
  function restore(files: Attachment[]) {
    for (const f of files) pending.value.push({ id: fresh(), name: f.name, kind: f.kind, att: f })
  }
  function removeFile(id: number) {
    pending.value = pending.value.filter((p) => p.id !== id)
  }
  function onPick(e: Event) {
    const el = e.target as HTMLInputElement
    void addFiles([...(el.files ?? [])])
    el.value = ''
  }

  return {
    pending,
    fileNote,
    saving,
    fileRoute,
    fileHint,
    fileHints,
    fileWarn,
    addFiles,
    saveAll,
    restore,
    removeFile,
    onPick,
  }
}
