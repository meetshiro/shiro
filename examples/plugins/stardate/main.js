/* global definePlugin */
// Stardates, an example calendar engine (docs/analysis sections 18.1 and 20.2). A calendar entry
// with `engine: plugin:stardate` reads its story times here: "SD 4153.7" is day 4153 and seven
// tenths of a day. Shiro asks for what it needs to read and write, and keeps the answers.
;(() => {
  const DAY = 1440
  definePlugin((shiro) => {
    shiro.calendars.register('stardate', {
      parse(text) {
        const m = /^\s*(?:SD|stardate)\s*(\d+)(?:[.,](\d))?\s*$/i.exec(text)
        if (!m) return null
        const tenths = m[2] === undefined ? 0 : Number(m[2])
        return { minutes: Number(m[1]) * DAY + tenths * (DAY / 10), timed: m[2] !== undefined }
      },
      format(minutes) {
        const day = Math.floor(minutes / DAY)
        const tenths = Math.floor((minutes - day * DAY) / (DAY / 10))
        return `SD ${day}.${tenths}`
      },
    })
  })
})()
