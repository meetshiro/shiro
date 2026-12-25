<script setup lang="ts">
import { UserRound } from 'lucide-vue-next'
import { useAccountStore } from '../../stores/account'
import { useAccountPhotoStore } from '../../stores/accountPhoto'

// What fills an account's round face: the writer's picture, else their initials, else (signed
// out) a silhouette. The round itself, its size and its colours are the caller's.
withDefaults(defineProps<{ icon?: number }>(), { icon: 16 })
const account = useAccountStore()
const photo = useAccountPhotoStore()
</script>

<template>
  <img v-if="photo.url" class="account-photo" :src="photo.url" alt="" draggable="false" />
  <template v-else-if="account.initials">{{ account.initials }}</template>
  <UserRound v-else :size="icon" :stroke-width="1.8" aria-hidden="true" />
</template>

<style scoped>
.account-photo {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
}
</style>
