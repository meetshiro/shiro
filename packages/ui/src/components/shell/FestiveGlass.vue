<script setup lang="ts">
import { usePreferredReducedMotion } from '@vueuse/core'
import { onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * The thank you for a plan (payment experience, round 3, pick D): the window fogs over as the
 * lights go down, fireworks go off behind the glass, soft through it, each melting a patch; a
 * sparkler draws the ensō through the fog around the seal, the last burst is seen sharp in the
 * clear ring, and the room comes back up for the words. `anchor` gives the seal's box, the seal
 * lands at `SEAL_AT`, and `skip()` jumps to the end. Reduced motion shows
 * the end at once: the fog with the ensō melted in it.
 */
const props = defineProps<{ anchor: () => HTMLElement | null }>()
const emit = defineEmits<{ ready: [] }>()

/** When the seal lands, after the sparkler: the words follow it. */
const SEAL_AT = 3000
defineExpose({ SEAL_AT, skip })

const motion = usePreferredReducedMotion()
const fog = ref<HTMLDivElement | null>(null)
const night = ref<HTMLDivElement | null>(null)
const behind = ref<HTMLCanvasElement | null>(null)
const front = ref<HTMLCanvasElement | null>(null)

const FIRE = ['#ff6a45', '#ffc861', '#ff9ec4', '#fff3d6', '#8fd3ff', '#ff7a3d']
/** The fog mask is drawn small: its edges are soft anyway, and it is encoded every frame. */
const MASK = 0.5
const rnd = (a: number, b: number) => a + Math.random() * (b - a)

type Part = { step: (now: number) => boolean }
let raf = 0
let timers: ReturnType<typeof setTimeout>[] = []
let anims: Animation[] = []
let done = false

function skip() {
  if (done) return
  done = true
  for (const t of timers) clearTimeout(t)
  timers = []
  for (const a of anims) a.finish()
  cancelAnimationFrame(raf)
  stopAt?.()
}
let stopAt: (() => void) | null = null

onMounted(() => {
  const fogEl = fog.value!
  const W = window.innerWidth
  const H = window.innerHeight
  const u = Math.min(W, H) / 100
  const dpr = Math.min(2, window.devicePixelRatio || 1)

  const mask = document.createElement('canvas')
  mask.width = Math.ceil(W * MASK)
  mask.height = Math.ceil(H * MASK)
  const m = mask.getContext('2d')!
  m.scale(MASK, MASK)
  m.fillStyle = '#000'
  m.fillRect(0, 0, W, H)
  const paint = (c: HTMLCanvasElement) => {
    c.width = W * dpr
    c.height = H * dpr
    const g = c.getContext('2d')!
    g.scale(dpr, dpr)
    return g
  }
  const back = paint(behind.value!)
  const fore = paint(front.value!)
  const setMask = () => {
    const url = `url(${mask.toDataURL()})`
    fogEl.style.setProperty('-webkit-mask-image', url)
    fogEl.style.maskImage = url
  }

  // The ensō is drawn around the seal, a little wider than it.
  const box = props.anchor()?.getBoundingClientRect()
  const cx = box ? box.left + box.width / 2 : W / 2
  const cy = box ? box.top + box.height / 2 : H * 0.3
  const R = (box?.width ?? 104) * 0.82
  const A0 = -Math.PI * 0.62
  const SPAN = Math.PI * 1.86
  const at = (k: number): [number, number] => {
    const a = A0 + SPAN * k
    const r = R * (1 + 0.025 * Math.sin(a * 3))
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]
  }
  let drawn = 0
  const enso = (k: number) => {
    m.save()
    m.globalCompositeOperation = 'destination-out'
    m.lineCap = 'round'
    m.shadowColor = '#000'
    m.shadowBlur = 3
    const steps = 60
    for (let i = Math.floor(drawn * steps); i < Math.floor(k * steps); i++) {
      const [x1, y1] = at(i / steps)
      const [x2, y2] = at((i + 1) / steps)
      m.lineWidth = Math.max(10, R * 0.3) * (1 - 0.6 * (i / steps))
      m.beginPath()
      m.moveTo(x1, y1)
      m.lineTo(x2, y2)
      m.stroke()
    }
    m.restore()
    drawn = Math.max(drawn, k)
  }
  const melt = (x: number, y: number, r: number, a: number) => {
    m.save()
    m.globalCompositeOperation = 'destination-out'
    const gr = m.createRadialGradient(x, y, 0, x, y, r)
    gr.addColorStop(0, `rgba(0,0,0,${a})`)
    gr.addColorStop(1, 'rgba(0,0,0,0)')
    m.fillStyle = gr
    m.beginPath()
    m.arc(x, y, r, 0, Math.PI * 2)
    m.fill()
    m.restore()
  }

  stopAt = () => {
    back.clearRect(0, 0, W, H)
    fore.clearRect(0, 0, W, H)
    enso(1)
    setMask()
  }
  if (motion.value === 'reduce') {
    skip()
    emit('ready')
    return
  }

  let parts: Part[] = []
  const add = (p: Part) => parts.push(p)
  const later = (ms: number, f: () => void) => timers.push(setTimeout(f, ms))

  function burst(
    x: number,
    y: number,
    o: { front?: boolean; n?: number; size?: number; life?: number } = {},
  ) {
    const g = o.front ? fore : back
    const n = o.n ?? 70
    const size = o.size ?? 1
    const life = o.life ?? 1500
    const t0 = performance.now()
    const c1 = FIRE[Math.floor(Math.random() * FIRE.length)]!
    const c2 = FIRE[Math.floor(Math.random() * FIRE.length)]!
    if (!o.front) melt(x, y, u * 12 * size, 0.55)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(-0.05, 0.05)
      const v = rnd(0.55, 1) * 0.06 * u * size
      let px = x
      let py = y
      let vx = Math.cos(a) * v
      let vy = Math.sin(a) * v
      let last = t0
      const c = i % 3 ? c1 : c2
      add({
        step(now) {
          const dt = now - last
          last = now
          const age = (now - t0) / life
          if (age >= 1) return false
          const nx = px + vx * dt
          const ny = py + vy * dt
          vx *= 0.985
          vy = vy * 0.985 + 0.00004 * u * dt
          g.globalAlpha = (1 - age) ** 1.4
          g.globalCompositeOperation = o.front ? 'source-over' : 'lighter'
          g.strokeStyle = c
          g.lineCap = 'round'
          g.lineWidth = u * (o.front ? 0.22 : 0.7) * size
          g.beginPath()
          g.moveTo(px, py)
          g.lineTo(nx, ny)
          g.stroke()
          if (age > 0.55 && Math.random() < 0.25) {
            g.fillStyle = '#fff8e0'
            g.fillRect(nx, ny, u * 0.2, u * 0.2)
          }
          g.globalAlpha = 1
          g.globalCompositeOperation = 'source-over'
          px = nx
          py = ny
          return true
        },
      })
    }
    // The flash.
    add({
      step(now) {
        const age = (now - t0) / 380
        if (age >= 1) return false
        const r = u * (o.front ? 10 : 16) * size
        const gr = g.createRadialGradient(x, y, 0, x, y, r)
        gr.addColorStop(0, `rgba(255,240,210,${(o.front ? 0.55 : 0.9) * (1 - age)})`)
        gr.addColorStop(1, 'rgba(255,200,150,0)')
        g.fillStyle = gr
        g.beginPath()
        g.arc(x, y, r, 0, Math.PI * 2)
        g.fill()
        return true
      },
    })
  }
  function rocket(x: number, y: number, delay: number, o?: Parameters<typeof burst>[2]) {
    later(delay, () => {
      const t0 = performance.now()
      const sy = H + u * 2
      add({
        step(now) {
          const k = (now - t0) / 520
          if (k >= 1) {
            burst(x, y, o)
            return false
          }
          const yy = sy + (y - sy) * (1 - (1 - k) ** 2)
          back.fillStyle = 'rgba(255,231,176,.9)'
          back.fillRect(x - u * 0.15, yy, u * 0.3, u * 2)
          return true
        },
      })
    })
  }

  // The sparkler draws the ensō from 1.5 s for 1.4 s, throwing sparks, and pops at the end.
  const SPARK_AT = 1500
  const SPARK_FOR = 1400
  const sparkler = (t: number) => {
    const k = (t - SPARK_AT) / SPARK_FOR
    if (k < 0 || k > 1) return
    const e = 1 - (1 - k) ** 1.6
    enso(e)
    const [x, y] = at(e)
    for (let i = 0; i < 7; i++) {
      const a = rnd(0, Math.PI * 2)
      const v = rnd(0.04, 0.22) * u
      const life = rnd(220, 520)
      const born = performance.now()
      let px = x
      let py = y
      const vx = Math.cos(a) * v
      let vy = Math.sin(a) * v - 0.02 * u
      let last = born
      const col = Math.random() < 0.5 ? '#fff6d8' : Math.random() < 0.5 ? '#ffd46b' : '#ff9a4a'
      add({
        step(now) {
          const dt = now - last
          last = now
          const age = (now - born) / life
          if (age >= 1) return false
          const nx = px + vx * dt
          const ny = py + vy * dt
          vy += 0.0006 * u * dt
          fore.globalAlpha = 1 - age
          fore.strokeStyle = col
          fore.lineWidth = Math.max(1, u * 0.16)
          fore.beginPath()
          fore.moveTo(px, py)
          fore.lineTo(nx, ny)
          fore.stroke()
          fore.globalAlpha = 1
          px = nx
          py = ny
          return true
        },
      })
    }
    const glow = fore.createRadialGradient(x, y, 0, x, y, u * 3.2)
    glow.addColorStop(0, 'rgba(255,250,230,1)')
    glow.addColorStop(0.12, 'rgba(255,214,120,.9)')
    glow.addColorStop(1, 'rgba(255,160,60,0)')
    fore.fillStyle = glow
    fore.beginPath()
    fore.arc(x, y, u * 3.2, 0, Math.PI * 2)
    fore.fill()
    melt(x, y, u * 2.2, 0.25)
  }
  later(SPARK_AT + SPARK_FOR, () => burst(...at(1), { front: true, n: 26, size: 0.55, life: 650 }))

  rocket(W * 0.2, H * 0.28, 650)
  rocket(W * 0.8, H * 0.24, 1100)
  rocket(W * 0.62, H * 0.16, 1900, { size: 0.8 })
  // The last one goes off inside the ring, seen sharp through it.
  rocket(cx, cy, 2600, { size: 1.15, n: 90 })

  // The lights go down, and come back up with the words.
  const LENGTH = 5600
  const up = (SEAL_AT + 500) / LENGTH
  const go = (
    el: Element | null,
    kf: Parameters<Element['animate']>[0],
    o: { duration: number },
  ) => {
    if (el) anims.push(el.animate(kf, { fill: 'both', easing: 'ease', ...o }))
  }
  go(
    night.value,
    [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: up }, { opacity: 0 }],
    {
      duration: LENGTH,
    },
  )
  go(
    fogEl,
    [
      { opacity: 0, '--glass-night': 0 },
      { opacity: 1, '--glass-night': 1, offset: 0.2 },
      { '--glass-night': 1, offset: up },
      { opacity: 1, '--glass-night': 0 },
    ],
    { duration: LENGTH },
  )

  const t0 = performance.now()
  const frame = (now: number) => {
    const t = now - t0
    back.clearRect(0, 0, W, H)
    fore.clearRect(0, 0, W, H)
    sparkler(t)
    const cur = parts
    parts = []
    parts = cur.filter((p) => p.step(now)).concat(parts)
    setMask()
    if (t < LENGTH || parts.length) raf = requestAnimationFrame(frame)
    else done = true
  }
  setMask()
  emit('ready')
  raf = requestAnimationFrame(frame)
})
onBeforeUnmount(() => {
  done = true
  cancelAnimationFrame(raf)
  for (const t of timers) clearTimeout(t)
})
</script>

<template>
  <div class="glass" aria-hidden="true">
    <div ref="night" class="night" />
    <div class="wet" />
    <canvas ref="behind" class="layer" />
    <div ref="fog" class="fog" />
    <canvas ref="front" class="layer front" />
  </div>
</template>

<style scoped>
@property --glass-night {
  syntax: '<number>';
  inherits: true;
  initial-value: 0;
}
.glass {
  position: fixed;
  inset: 0;
  pointer-events: none;
}
.night {
  position: absolute;
  inset: 0;
  opacity: 0;
  background: radial-gradient(120% 90% at 50% 110%, #3a2c4a 0%, #191a2c 60%, #10111d 100%);
}
/* Under the fog, the glass is a shade darker where it is wiped, so the ensō reads at rest. */
.wet {
  position: absolute;
  inset: 0;
  background: color-mix(in srgb, var(--ink) 14%, transparent);
}
.layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
/* The fog: the desk's colour, frosted; at night thinner and blue, so the fireworks show. */
.fog {
  position: absolute;
  inset: 0;
  -webkit-mask-size: 100% 100%;
  mask-size: 100% 100%;
  -webkit-backdrop-filter: blur(18px);
  backdrop-filter: blur(18px);
  background: color-mix(
    in srgb,
    color-mix(in srgb, var(--desk), #969cba calc(var(--glass-night) * 100%))
      calc(74% - var(--glass-night) * 44%),
    transparent
  );
}
.front {
  z-index: 2;
}
</style>
