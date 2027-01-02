import {
  authorOf,
  readPublish,
  REVIEW_IMAGE_MAX_BYTES,
  reviewChapters,
  reviewImages,
  sha256,
  type ReviewAccess,
  type ReviewLink,
  type ReviewPenName,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { useBackend } from '../backend/types'
import { screenImage } from '../composables/useManuscriptImages'
import { useCommentsStore } from './comments'
import { useEncryptionStore } from './encryption'
import { useWorkspaceStore } from './workspace'

/** When a link to one scene ends, as Publish › Readers offers it. */
export type ShareEnds = 'never' | '7' | '30'

/**
 * Share this scene: a review link that holds one scene, made
 * from the scene's menu. It is the same link Publish › Readers makes for chapters, holding the scene
 * as a chapter of its own, so it is listed, updated and turned off there like the others.
 */
export const useShareSceneStore = defineStore('shareScene', () => {
  const cloud = useBackend().cloud ?? null
  /** The scene the dialog is open for. */
  const asking = ref<{ id: string; title: string } | null>(null)

  function open(id: string) {
    const n = useWorkspaceStore().vault?.node(id)
    if (n?.kind === 'scene') asking.value = { id, title: n.title }
  }

  /** The book's pen name as the reading page shows it, with its photo when it has one. */
  async function penNameOf(): Promise<{
    penName?: ReviewPenName
    photo: { hash: string; data: Uint8Array } | null
  }> {
    const v = useWorkspaceStore().vault
    const a = v ? authorOf(readPublish(v.project), v.project.language) : null
    if (!v || !a?.name || !a.penName) return { photo: null }
    let photo: { hash: string; data: Uint8Array } | null = null
    if (a.photo)
      try {
        const data = await screenImage(await v.fs.readBytes(a.photo.path), 800)
        if (data.length <= REVIEW_IMAGE_MAX_BYTES) photo = { hash: await sha256(data), data }
      } catch {
        photo = null
      }
    return {
      penName: {
        id: a.penName,
        name: a.name,
        ...(a.bio ? { bio: a.bio } : {}),
        ...(a.newsletter ? { newsletter: a.newsletter } : {}),
        links: a.links,
        ...(photo ? { photo: photo.hash } : {}),
      },
      photo,
    }
  }

  /**
   * Makes the link for one scene. Null when the writer kept an encrypted book's text off Shiro
   * Cloud; throws (with `status` 413 for too much text) when Shiro Cloud refuses it.
   */
  async function create(
    id: string,
    o: { access: ReviewAccess; password: string; ends: ShareEnds },
  ): Promise<ReviewLink | null> {
    const workspace = useWorkspaceStore()
    const v = workspace.vault
    const project = workspace.currentId
    if (!cloud || !v || !project) return null
    // What goes to readers is readable on Shiro Cloud: an encrypted book says so once first.
    if (!(await useEncryptionStore().mayShare())) return null
    const { chapters, images } = await reviewImages(
      await reviewChapters(v, [id]),
      v.fs,
      screenImage,
    )
    if (!chapters.length) return null
    const { penName, photo } = await penNameOf()
    const link = await cloud.api.createReview({
      kind: 'review',
      gets: 'whole',
      project,
      title: v.project.title,
      ...(penName ? { penName } : {}),
      about: !!penName,
      language: v.project.language,
      access: o.access,
      ...(o.password ? { password: o.password } : {}),
      expiresAt:
        o.ends === 'never'
          ? null
          : new Date(Date.now() + Number(o.ends) * 86_400_000).toISOString(),
      chapters,
    })
    useCommentsStore().linkCreated(link)
    for (const [hash, data] of images) await cloud.api.putReviewImage(link.id, hash, data)
    if (photo && penName) await cloud.api.putReviewImage(link.id, photo.hash, photo.data)
    return link
  }

  return { asking, open, create, available: !!cloud }
})
