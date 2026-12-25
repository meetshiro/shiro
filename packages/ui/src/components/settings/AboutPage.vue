<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useUpdatesStore } from '../../stores/updates'

// Settings, About: which version of Shiro this is, whether a newer one is ready, and a button
// to look now. Where the platform takes no updates by itself (a phone app, a dev build), only
// how it is updated.
const { t } = useI18n()
const backend = useBackend()
const updates = useUpdatesStore()
onMounted(() => updates.start())

const restart = computed(() => updates.kind === 'restart')
const status = computed(() =>
  updates.checking
    ? t('update.checking')
    : updates.state.status === 'unmovable'
      ? t('update.mac.move')
      : updates.ready
        ? restart.value
          ? t('update.mac.title', { version: updates.ready.version })
          : t('update.web.title')
        : t('update.upToDate'),
)
</script>

<template>
  <p class="intro">{{ t('update.about.lede') }}</p>
  <div class="shiro-islands">
    <section class="shiro-island">
      <div class="row">
        <div class="what">
          <b data-testid="about-version">{{
            updates.available ? t('update.version', { version: updates.version }) : 'Shiro'
          }}</b>
          <span v-if="updates.available" class="status" role="status" data-testid="about-status">
            {{ status }}
          </span>
        </div>
        <template v-if="updates.available">
          <button
            v-if="updates.ready"
            type="button"
            class="action primary"
            data-testid="about-apply"
            :disabled="updates.applying || (!restart && !updates.online)"
            @click="updates.apply()"
          >
            {{
              updates.applying
                ? t('update.saving')
                : restart
                  ? t('update.restart')
                  : t('update.refresh')
            }}
          </button>
          <button
            v-else
            type="button"
            class="action"
            data-testid="about-check"
            :disabled="updates.checking"
            @click="updates.check()"
          >
            {{ t('update.check') }}
          </button>
        </template>
      </div>
      <p v-if="(!updates.available && backend.store) || restart" class="how">
        {{
          !updates.available && backend.store
            ? t('update.about.store')
            : updates.quit
              ? t('update.about.mac')
              : t('update.about.restart')
        }}
      </p>
    </section>
  </div>
</template>

<style scoped>
.intro {
  margin: -12px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.what {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.what b {
  font: var(--type-ui-body-strong);
}
.status,
.how {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.how {
  margin: 12px 0 0;
}
.action.primary {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
.action:disabled {
  opacity: 0.55;
  cursor: default;
}
</style>
