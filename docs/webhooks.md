# Webhooks

Shiro Cloud posts an event to your URL when something happens in a cloud project. Add webhooks in
Settings › Webhooks (Shiro Cloud plans), for all your cloud projects or one.

## Events

| Event                  | Sent when                                                                                                                                                                                                                   | `data`                                                                                                     |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `document.updated`     | A scene or note changes. At most every 5 minutes per document while you type, and once more when the last device leaves the project.                                                                                        | `doc`, `path`, `title`, `words`                                                                            |
| `scene.status_changed` | A scene's status changes.                                                                                                                                                                                                   | `scene`, `title`, `from`, `to`                                                                             |
| `comment.added`        | Anyone in the project adds a comment, a reader comments on a review link, or Shiro's comment is shared with the team.                                                                                                       | `comment`, `doc`, `quote`, `text`, `author`, `source` (`writer`, `review` or `shiro`)                      |
| `goal.reached`         | The day's word goal, the manuscript target, or, for a writer who counts by the week (docs/goals), the week holding in this book. The day's goal and the week count the writer's own words and days, never words from Shiro. | `goal` (`daily`, `target` or `week`), `words`, `target` (sessions, for the week), `day`, `sessions` (week) |
| `alternative.changed`  | A scene's alternatives change: one is made, renamed, put in the book, deleted, or the scene settles on one (docs/alternatives).                                                                                             | `scene`, `title`, `action` (`created`, `updated`, `used`, `deleted` or `settled`), `alternative`, `name`   |
| `compile.finished`     | An export of the project finishes in Shiro or through an agent.                                                                                                                                                             | `preset`, `format`, `name`, `pages`                                                                        |

Settings › Webhooks › Send test posts a `ping` event with empty `data`.

## The request

```http
POST /your/path HTTP/1.1
Content-Type: application/json
Shiro-Event: comment.added
Shiro-Delivery: evt_8cY2...
Shiro-Signature: t=1792915200,v1=5f1c...

{"id":"evt_8cY2...","type":"comment.added","createdAt":"2026-10-29T09:00:00.000Z",
 "project":{"id":"p_...","title":"The Salt Flats"},"data":{...}}
```

Answer with any 2xx within 10 seconds. Shiro tries twice more, after 5 and 30 seconds, when the URL
does not answer or answers 408, 429 or 5xx; `id` stays the same, so you can skip repeats. A webhook
that fails 20 times in a row is turned off until you turn it on again.

## Checking the signature

`v1` is the hex HMAC-SHA256 of `<t>.<raw body>` with the webhook's secret, shown once when you add
the webhook. Refuse requests whose `t` is more than 5 minutes old.

```ts
import { verifyWebhook } from '@shiro/core'

const ok = await verifyWebhook(
  process.env.SHIRO_WEBHOOK_SECRET!,
  rawBody,
  req.headers['shiro-signature'],
)
```

Without `@shiro/core`:

```js
import { createHmac, timingSafeEqual } from 'node:crypto'

function verify(secret, rawBody, header) {
  const { t, v1 } = Object.fromEntries(header.split(',').map((p) => p.split('=')))
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false
  const want = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex')
  return v1.length === want.length && timingSafeEqual(Buffer.from(v1), Buffer.from(want))
}
```
