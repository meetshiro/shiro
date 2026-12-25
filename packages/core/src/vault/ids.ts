const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/** A ULID-style id: sortable by creation time, safe in file front matter. */
export function newId(now = Date.now(), random: () => number = Math.random): string {
  let time = ''
  let t = now
  for (let i = 0; i < 10; i++) {
    time = ALPHABET[t % 32] + time
    t = Math.floor(t / 32)
  }
  let rand = ''
  for (let i = 0; i < 16; i++) rand += ALPHABET[Math.floor(random() * 32)]
  return time + rand
}
