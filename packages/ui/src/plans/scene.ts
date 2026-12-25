import type { PaidPlan } from '@shiro/core/sync/api'

/**
 * A small ink-wash landscape for a Shiro Cloud plan, as SVG markup: it fills up as the plan grows,
 * a still pond for Core, a hill for Plus, two ranges and the heron for Pro, the whole range under
 * the moon with herons in flight for Max. `free` is the pond with the heron alone, for the free
 * account's Plan tile. Drawn in `currentColor`, so it follows Paper, Ink and true black.
 *
 * One drawing for the app (PlanScene.vue) and the website's pricing page (Pricing.astro), so the
 * plan cards look the same in both. `id` keeps the blur filters of two scenes on a page apart.
 */
export function planScene(plan: PaidPlan | 'free', id: string): string {
  const mist = `${id}-mist`
  const soft = `${id}-soft`
  const parts: string[] = [
    `<defs>`,
    `<filter id="${mist}" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="2.4" /></filter>`,
    `<filter id="${soft}" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="0.8" /></filter>`,
    `</defs>`,
  ]
  if (plan === 'cloud-max') {
    // A crescent moon, so it never reads as a button.
    parts.push(
      `<path d="M120 9 a 8 8 0 1 0 0 16 a 6.5 6.5 0 1 1 0 -16Z" fill="currentColor" opacity="0.3" />`,
      `<path d="M0 74 C 20 40 40 20 62 22 C 82 24 92 42 112 40 C 136 38 150 18 172 24 C 186 28 194 40 200 44 L200 74Z" fill="currentColor" opacity="0.1" filter="url(#${mist})" />`,
      `<path d="M0 74 C 26 54 48 40 72 44 C 96 48 108 60 132 56 C 156 52 170 46 200 56 L200 74Z" fill="currentColor" opacity="0.24" filter="url(#${soft})" />`,
      `<path d="M60 74 C 84 64 112 62 140 74Z" fill="currentColor" opacity="0.5" />`,
      `<g fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">`,
      `<g transform="translate(54 26) scale(0.8)"><path d="M-11 -1 Q -5 -7 0 0 Q 5 -7 11 -1" /><path d="M0 0 L -4 1" /></g>`,
      `<g transform="translate(74 18) scale(0.6)"><path d="M-11 -1 Q -5 -7 0 0 Q 5 -7 11 -1" /><path d="M0 0 L -4 1" /></g>`,
      `</g>`,
    )
  } else if (plan === 'cloud-pro') {
    parts.push(
      `<path d="M0 74 C 30 50 54 30 82 34 C 104 37 118 52 140 50 C 164 48 180 34 200 40 L200 74Z" fill="currentColor" opacity="0.13" filter="url(#${mist})" />`,
      `<path d="M20 74 C 52 58 74 50 98 54 C 124 58 140 70 176 74Z" fill="currentColor" opacity="0.3" filter="url(#${soft})" />`,
    )
  } else if (plan === 'cloud') {
    parts.push(
      `<path d="M40 74 C 70 56 92 44 116 46 C 140 48 160 62 190 74Z" fill="currentColor" opacity="0.2" filter="url(#${soft})" />`,
      `<path d="M60 76 C 90 82 140 82 170 76" stroke="currentColor" stroke-width="5" opacity="0.06" fill="none" filter="url(#${mist})" />`,
    )
  } else {
    parts.push(
      `<rect x="0" y="60" width="200" height="12" fill="currentColor" opacity="0.06" filter="url(#${mist})" />`,
    )
  }
  // The pond's edge and its ripples, under every plan.
  parts.push(
    `<path d="M0 74 L200 74" stroke="currentColor" stroke-width="1" opacity="0.35" />`,
    `<path d="M30 80 h40 M110 84 h56 M60 88 h30" stroke="currentColor" stroke-width="1" opacity="0.18" stroke-linecap="round" />`,
  )
  // Reeds: Core and Plus on the bank, Pro beside the heron.
  if (plan === 'cloud-core' || plan === 'cloud' || plan === 'cloud-pro') {
    const at = plan === 'cloud' ? 22 : plan === 'cloud-pro' ? 178 : 156
    parts.push(
      `<g fill="none" stroke="currentColor" stroke-width="1" opacity="0.55" transform="translate(${at} 0)">`,
      `<path d="M0 74 q -1 -8 1 -14" /><path d="M3 74 q 1.5 -13 3 -21" /><path d="M6 74 q -1 -11 1 -19" />`,
      plan === 'cloud-pro' ? '' : `<path d="M9 74 q 1.5 -9 3 -17" />`,
      `</g>`,
    )
  }
  // The heron, standing at the water.
  if (plan === 'cloud-pro' || plan === 'cloud-max' || plan === 'free') {
    const at =
      plan === 'cloud-pro'
        ? 'translate(150 62) scale(0.95)'
        : plan === 'cloud-max'
          ? 'translate(168 64) scale(0.8)'
          : 'translate(160 62)'
    parts.push(
      `<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" transform="${at}">`,
      `<path d="M-7 -1 C -3 -6 6 -6 10 -1 C 5 2 -2 2 -7 -1Z" fill="currentColor" fill-opacity="0.85" stroke-width="0.8" />`,
      `<path d="M-5 -3 C -10 -9 -4 -13 -8 -19" stroke-width="1.6" />`,
      `<circle cx="-8" cy="-19.5" r="1.6" fill="currentColor" stroke="none" />`,
      `<path d="M-9.5 -19.5 L -15 -18.3" stroke-width="1.1" />`,
      `<path d="M1 1 L 0 13 M 3.5 1 L 4 13" stroke-width="0.9" />`,
      `</g>`,
    )
  }
  return (
    `<svg class="plan-scene" viewBox="0 0 200 92" preserveAspectRatio="xMidYMax slice" ` +
    `aria-hidden="true" focusable="false">${parts.join('')}</svg>`
  )
}
