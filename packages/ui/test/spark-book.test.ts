import { bookOf, typeOf } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { SPARK_TYPE, sparkShape, sparkWhere } from '../src/components/home/sparkBook'

// With AI's Start makes the book before Reading. It used to take the page's own format and shape,
// which a template only looked at on the shelf could leave as a screenplay or a collection; and a
// failed Start's book was gone on in wherever the page now said to put the book.

describe('The book With AI’s Start makes', () => {
  it('is prose fiction, a book, with no genre, whatever the page showed before', () => {
    const b = sparkShape()
    expect(b).toMatchObject({ format: 'prose', fiction: true, genre: null, shape: 'book' })
    expect(SPARK_TYPE).toBe('novel')
    expect(typeOf(b)).toBe('novel')
    expect(bookOf(b)).toMatchObject({ format: 'prose', shape: 'book', genre: null })
  })

  it('is gone on in after a failure only while the place, the language and the series are the same', () => {
    const at = { place: 'local', spelling: 'en-US', series: null }
    expect(sparkWhere(at)).toBe(sparkWhere({ ...at }))
    expect(sparkWhere({ ...at, place: 'cloud' })).not.toBe(sparkWhere(at))
    expect(sparkWhere({ ...at, spelling: 'fr-FR' })).not.toBe(sparkWhere(at))
    expect(sparkWhere({ ...at, spelling: 'en-GB' })).not.toBe(sparkWhere(at))
    expect(sparkWhere({ ...at, series: 'The Isles' })).not.toBe(sparkWhere(at))
  })
})
