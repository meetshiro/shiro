import { describe, expect, it } from 'vitest'
import { PASSWORD_MAX, passwordStrength } from '../src'

describe('passwordStrength', () => {
  it('refuses short, common and guessable passwords', () => {
    expect(passwordStrength('').problem).toBe('short')
    expect(passwordStrength('k9#Lm2').problem).toBe('short')
    expect(passwordStrength('password').problem).toBe('common')
    expect(passwordStrength('Password123!').problem).toBe('common')
    expect(passwordStrength('P@ssw0rd').problem).toBe('common')
    expect(passwordStrength('azertyuiop').problem).toBe('common')
    expect(passwordStrength('abcdefghijkl').ok).toBe(false)
    expect(passwordStrength('1234567890').ok).toBe(false)
    expect(passwordStrength('aaaaaaaaaaaa').ok).toBe(false)
    expect(passwordStrength('qwerasdfzxcv').ok).toBe(false)
    expect(passwordStrength('x'.repeat(PASSWORD_MAX + 1)).problem).toBe('long')
  })
  it('refuses the email’s own name', () => {
    expect(passwordStrength('quentin2024', 'quentin@example.com').ok).toBe(false)
    expect(passwordStrength('quentin2024', 'quentin@example.com').problem).toBe('email')
  })
  it('accepts long or varied passwords, scored higher as they grow', () => {
    const fair = passwordStrength('lighthouse7')
    expect(fair.ok).toBe(true)
    expect(passwordStrength('Tr0ub4dor&3x').ok).toBe(true)
    const strong = passwordStrength('correct horse battery staple')
    expect(strong).toEqual({ score: 4, ok: true, problem: null })
    expect(strong.score).toBeGreaterThan(fair.score)
    expect(passwordStrength('le héron blanc dort').ok).toBe(true)
  })
})
