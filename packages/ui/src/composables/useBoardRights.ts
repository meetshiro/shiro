import { boardRights, type BoardRights } from '@shiro/core'
import { computed, type ComputedRef } from 'vue'
import { useProjectRole } from './useProjectRole'

/**
 * What the writer may change on the Board, from their role in the book and in each chapter
 * (`boardRights` in core says which files each change needs). Local projects and the writer's own
 * cloud ones allow everything; a viewer, a commenter or an editor of the book only looks.
 */
export function useBoardRights(): ComputedRef<BoardRights> {
  const role = useProjectRole()
  return computed(() => boardRights(role.access.value, role.folders.value))
}
