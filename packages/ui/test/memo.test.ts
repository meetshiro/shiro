import { describe, expect, it } from 'vitest'
import { memoClock, memoExt, memoName, pcmBase64, toPcm16k } from '../src/dictation/memo'

describe('voice memos', () => {
  it('keeps a recording under the extension the Inbox knows as sound', () => {
    expect(memoExt('audio/webm')).toBe('.webm')
    expect(memoExt('audio/mp4')).toBe('.m4a')
    expect(memoExt('audio/ogg')).toBe('.ogg')
    expect(memoName(new Date(2026, 10, 5, 7, 12), '.m4a')).toBe('Voice memo 0712.m4a')
    expect(memoClock(65.9)).toBe('1:05')
    expect(memoClock(0)).toBe('0:00')
  })

  it('makes 16 kHz samples from any rate, as recognisers read them', () => {
    const second = new Float32Array(48000).fill(0.5)
    const pcm = toPcm16k(second, 48000)
    expect(pcm.length).toBe(16000)
    expect(pcm[0]).toBe(Math.round(0.5 * 32767))
    expect(toPcm16k(new Float32Array([2, -2]), 16000)).toEqual(new Int16Array([32767, -32767]))
  })

  it('sends samples to a shell as base64 of their bytes', () => {
    expect(pcmBase64(new Int16Array([1, -1]))).toBe(btoa(String.fromCharCode(1, 0, 255, 255)))
  })
})
