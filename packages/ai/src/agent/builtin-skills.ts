// Generated from packages/ai/skills by `pnpm --filter @shiro/ai skills`; do not edit by hand.

/** Each built-in skill's folder: SKILL.md and any extra Markdown files, by file name. */
export const BUILTIN_SKILL_FILES: Record<string, Record<string, string>> = {
  'kdp-blurb': {
    'SKILL.md':
      "---\nname: kdp-blurb\ntitle: 'KDP blurb'\ndescription: 'Writes a back-cover blurb for Amazon KDP. Use when asked for a blurb or book description.'\ntitle_fr: 'Quatrième de couverture KDP'\ndescription_fr: 'Une quatrième de couverture pour Amazon KDP, quand vous demandez une description du livre.'\nkind: task\nlanguages: [en, fr]\nshort: |\n  Hook line, then the protagonist, the want, the obstacle and the stakes in 150 to 200 words. Present tense, third person. No spoilers past the midpoint. End on a question or a choice.\n---\n\nChecklist:\n\n1. A hook line under 20 words.\n2. The protagonist by name, what they want, what stands in the way.\n3. The stakes: what happens if they fail.\n4. No spoilers past the midpoint; no reviews or comparisons unless the writer gives them.\n5. 150 to 200 words, short paragraphs, present tense.\n6. End on a question or a choice.\n",
  },
  'line-edit-chicago': {
    'SKILL.md':
      "---\nname: line-edit-chicago\ntitle: 'Line edit, Chicago style'\ndescription: 'Proofreading to Chicago style: serial comma, numbers, capitals. Use for /proofread in English.'\ntitle_fr: 'Correction, style Chicago'\ndescription_fr: 'Correction selon le Chicago Manual of Style : virgule de série, nombres, majuscules. Pour l’anglais.'\nkind: reference\nlanguages: [en]\nshort: |\n  Serial comma. Spell out numbers one to one hundred. Em dashes closed. Ellipses as one character. Capitalise titles before names only.\n---\n\nApply Chicago Manual of Style rules: serial comma; numbers one to one hundred spelled out in prose; closed em dashes; titles capitalised only before a name; \"toward\" not \"towards\" in US English. Never change the writer’s voice or word choice beyond these rules.\n",
  },
  'plain-english-non-fiction': {
    'SKILL.md':
      "---\nname: plain-english-non-fiction\ntitle: 'Plain English for non-fiction'\ndescription: 'Clear, plain non-fiction prose. Use for how-to and explanatory sections.'\ntitle_fr: 'Anglais clair pour les essais'\ndescription_fr: 'Une prose claire et simple pour les guides et les passages explicatifs. Pour l’anglais.'\nkind: style\nlanguages: [en]\nshort: |\n  Short sentences. Active voice. One idea per paragraph. Concrete examples. No jargon without a definition.\n---\n\nWrite for one reader. Prefer short, active sentences and common words. Define any technical term the first time. Put the point first, then the example. Cut throat-clearing openings.\n",
  },
}
