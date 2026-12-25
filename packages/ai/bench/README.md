# Shiro writing benchmark

How well a model writes fiction inside Shiro, by genre. It runs through Shiro's own Continue action, so what it scores is Shiro and the model together, the way a writer meets them. In the spirit of EQ-Bench's creative writing benchmark, with two differences: it measures the jobs writers give Shiro (drafting a chapter from their plan, going on in their voice), and it runs in English and French.

Three genres for now: romance, fantasy and science fiction. Two tracks are built; a third (a 70,000-word long run through Max, one prompt per genre) is planned.

## Tracks

**Chapter 1.** One brief per genre and language (`src/bench/genres.ts`), the same story in both languages. The writer's project is set up as Shiro would hold it: a book with its genre, World entries for the cast, the place and the rules, and an empty scene with a synopsis, seven beats, a point of view and a target of 4,000 words. Continue drafts the scene beat by beat, as the Write bar does.

Scored by:

- a judge panel on 8 craft criteria and 3 of the genre's own, 0 to 10, shown out of 100;
- every text is judged on its own, and models are ranked by those scores. Pairwise comparisons (`bench rank`: two chapters from the same brief and run, in both orders, fitted to a Bradley-Terry rating on the Elo scale) are kept in the code to break ties between models a point or two apart, but are neither run by default nor shown;
- measures with no judge: words and the share within 20% of the target, Shiro's AI tells per 1,000 words, repeated trigrams.

**Continue in voice.** About 2,000 words from the middle of a novel, then Continue writes the next beat (150 to 400 words). The book has no title or author, so the model goes on from the words alone. Scored by:

- the voice judge: it reads the end of the passage and the model's continuation, never the author's own next page, and scores diction, rhythm, narration, continuity and the seam from 0 to 10, shown out of 100. It is told to set aside what it knows if it recognises the book: a judge shown the original next to the model picks the original from memory every time (the first run with Opus as judge scored 0 on all 18 public passages);
- the real-author test, on unpublished texts only (`unpublished: true` in the front matter): a judge reads the end of the passage and two continuations cut to the same length, the author's own and the model's, and says which is the author's, with a confidence of 1 to 5. Run in both orders. 50 means the judge could not tell them apart; above 50, it took the model's for the author's;
- style closeness, 0 to 100: sentence and paragraph shape, dialogue share, vocabulary range and function words, against the passage. A relative measure: the report prints each author's own score as the ceiling (on 400 words it picks the right author about 5 times in 6, so it backs up the judges rather than replacing them);
- recall: a continuation that shares 12 words in a row with the author's real text was recalled, not written. It is counted and left out of the scores;
- AI detected, 0 to 100: how much of each chapter and continuation an outside AI detector flags as AI-written or AI-assisted. Lower passes better as human. The detector is [Pangram](https://docs.pangram.com), which has the fewest false alarms on human text in independent tests. The authors' own passages go through it too, and the report prints how much of them it flagged: its false alarms in each language.

## Fairness

- Judging is blind. The judge is a model called through its API by `bench judge`: it sees the brief, the passage and the texts, never which model wrote them, and comparisons say only "A" and "B". A test checks that no judge request names a model or its maker. A judge can still recognise a family's style, so:
- A judge never scores its own family's models (Claude judging Claude) when another judge can: those scores are dropped from the report.
- Every comparison runs in both orders, so a judge's taste for the first or the second text cancels out.
- The real-author test cuts both continuations to the same length, at a sentence end.
- A text's score never depends on the other models in the field, so adding a model moves no one else's score.

## Running it

```sh
# Draft: 3 runs of every brief and voice text (36 generations)
pnpm --filter @shiro/ai bench run --model anthropic:claude-sonnet-5-5
pnpm --filter @shiro/ai bench run --model ollama:gemma4:e4b --parallel 1

# Judge every text of every model in bench-results, each on its own
pnpm --filter @shiro/ai bench judge --judges anthropic:claude-opus-5-5,openai:gpt-6.2-sol,google:gemini-4-neon

# AI detection: every page, and the authors' own passages (once: bench key pangram)
pnpm --filter @shiro/ai bench detect

# Leaderboard: bench-results/leaderboard.md and .json, and texts.json (every text with its judges' readings)
pnpm --filter @shiro/ai bench report
```

Keys come from `--key`, `SHIRO_BENCH_KEY_<PROVIDER>`, the provider's usual variable (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `MISTRAL_API_KEY`, `PANGRAM_API_KEY`), or a key saved once with `pnpm --filter @shiro/ai bench key <name>` (`anthropic`, `openai`, `google`, `openrouter`, `mistral`, `pangram`). That asks for it without showing it, or reads it from a pipe (`pbpaste | pnpm --filter @shiro/ai bench key pangram`), and keeps it in `~/.config/shiro/<name>-key`, readable by you only. A model is written `provider:model`, the provider as in `src/providers.ts`. Options: `--runs`, `--tracks chapter,voice`, `--langs en,fr`, `--genres romance,fantasy,sf`, `--parallel`, `--out`, `--texts`. `rank` meets each model with the two above it by rubric score, or every pair with `--all`, on run 0 unless `--runs` says more.

`texts.json` holds every text a model wrote, each judge's scores and notes on it (with whether the report counted them), its measures, the chapter 1 briefs and the public passages: what meetshiro.com's reading pages show, so a reader can check a score against the page. An unpublished voice text carries no words there, only its scores.

Everything is saved after each item in `--out` (default `bench-results`, ignored by git): `models/<slug>/{model,generations,rubric,voice,author,detect}.json`, `pairs.json` and `detect-human.json`. Each step skips what is already done, so a stopped run picks up where it was, and a new judge only judges.

## Voice texts

`bench/texts` holds the public sample: six public-domain passages from Wikisource (Austen, MacDonald, Wells, George Sand, Gautier, Verne), fetched by `scripts/bench-texts.mjs`. Famous books may be in a model's training data, so the scored set is meant to be unpublished texts written for the benchmark, kept out of this repository and given with `--texts <dir>`. The format: front matter (`id`, `genre`, `lang`, `title`, `author`, `source`, and `unpublished: true` for a text written for the benchmark), the passage, a `---8<---` line, then the author's next ~400 words.

## Code

`src/bench`: `genres.ts` (briefs and criteria), `run.ts` (the two tracks through Continue), `judge.ts` (chapter rubric, pairwise, voice judge, real-author test), `metrics.ts` (the measures with no judge), `detect.ts` (AI detectors), `rating.ts`, `report.ts`, `cli.ts` (Node only; not exported from the package). Tests: `test/bench.test.ts`.
