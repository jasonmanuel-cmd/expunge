import { describe, it, expect } from 'vitest'
import { formatPhone, normalizeCode, normalizeNamePart, normalizeUsPhone, passwordError } from '@/lib/validation'

describe('passwordError', () => {
  it('accepts a password with every rule met', () => {
    expect(passwordError('Correct-Horse-9!')).toBeNull()
  })
  it('names what is missing', () => {
    expect(passwordError('correct-horse-9')).toMatch(/capital/)
    expect(passwordError('CorrectHorse9')).toMatch(/special/)
    expect(passwordError('Correct-Horse!')).toMatch(/number/)
    expect(passwordError('CORRECT-HORSE-9')).toMatch(/lowercase/)
    expect(passwordError('Ab1!')).toMatch(/8 characters/)
    expect(passwordError(undefined)).toBeTruthy()
  })
  it('refuses passwords past bcrypt\'s 72-byte limit', () => {
    expect(passwordError('Aa1!' + 'x'.repeat(70))).toMatch(/72/)
  })
})

describe('normalizeUsPhone', () => {
  it.each([
    ['(661) 555-0123', '+16615550123'],
    ['661.555.0123', '+16615550123'],
    ['+1 661 555 0123', '+16615550123'],
    ['16615550123', '+16615550123'],
  ])('%s -> %s', (raw, want) => expect(normalizeUsPhone(raw)).toBe(want))
  it.each(['555-0123', '+44 20 7946 0958', '061-555-0123', '661-155-0123', '', 'phone'])('rejects %s', (raw) =>
    expect(normalizeUsPhone(raw)).toBeNull()
  )
  it('formats for display', () => expect(formatPhone('+16615550123')).toBe('(661) 555-0123'))
})

describe('names and codes', () => {
  it('keeps real names and rejects junk', () => {
    expect(normalizeNamePart("  Mary-Jo  O'Neil ")).toBe("Mary-Jo O'Neil")
    expect(normalizeNamePart('José')).toBe('José')
    expect(normalizeNamePart('<script>')).toBeNull()
    expect(normalizeNamePart('')).toBeNull()
  })
  it('accepts 4 to 10 digit codes', () => {
    expect(normalizeCode(' 123 456 ')).toBe('123456')
    expect(normalizeCode('12a456')).toBeNull()
  })
})
