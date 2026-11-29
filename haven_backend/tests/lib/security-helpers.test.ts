import { describe, it, expect, vi, afterEach } from 'vitest'
import { applyAnonymity } from '@/lib/anonymize'
import { computeIntegrityHash } from '@/lib/integrity'
import { rateLimit, rateLimitKey, rateLimitKeyForUser } from '@/lib/rateLimit'
import { isAdmin } from '@/lib/adminAuth'

describe('applyAnonymity', () => {
  const author = { name: 'Léa Martin', className: '2nde B', schoolCode: 'LYC-SJL-31' }

  it('NONE : tout est visible', () => {
    expect(applyAnonymity(author, 'NONE')).toEqual(author)
  })

  it('NAME_HIDDEN : masque uniquement le nom', () => {
    expect(applyAnonymity(author, 'NAME_HIDDEN')).toEqual({ ...author, name: null })
  })

  it('NAME_AND_CLASS_HIDDEN : masque nom et classe', () => {
    expect(applyAnonymity(author, 'NAME_AND_CLASS_HIDDEN')).toEqual({ ...author, name: null, className: null })
  })

  it('FULLY_ANONYMOUS : masque aussi l\'établissement', () => {
    expect(applyAnonymity(author, 'FULLY_ANONYMOUS')).toEqual({ name: null, className: null, schoolCode: null })
  })
})

describe('computeIntegrityHash', () => {
  const report = {
    id: 'r1',
    type: 'VERBAL',
    gravity: 3,
    mode: 'VICTIM',
    anonymityLevel: 'NONE',
    description: 'Insultes répétées en cours de sport',
    createdAt: new Date('2026-09-01T08:00:00Z'),
  }

  it('est déterministe', () => {
    expect(computeIntegrityHash(report)).toBe(computeIntegrityHash({ ...report }))
  })

  it('change dès qu\'un champ est modifié en base', () => {
    const original = computeIntegrityHash(report)
    expect(computeIntegrityHash({ ...report, gravity: 1 })).not.toBe(original)
    expect(computeIntegrityHash({ ...report, description: 'Rien de grave' })).not.toBe(original)
  })

  it('refuse de calculer sans secret configuré', () => {
    vi.stubEnv('REPORT_INTEGRITY_SECRET', '')
    expect(() => computeIntegrityHash(report)).toThrow()
    vi.unstubAllEnvs()
  })
})

describe('rateLimit', () => {
  afterEach(() => vi.useRealTimers())

  it('bloque au-delà de la limite puis renvoie un délai Retry-After', () => {
    const key = `test:${Math.random()}`
    for (let i = 0; i < 5; i++) expect(rateLimit(key, 5, 60_000).allowed).toBe(true)
    const blocked = rateLimit(key, 5, 60_000)
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0)
  })

  it('réautorise une fois la fenêtre écoulée', () => {
    vi.useFakeTimers()
    const key = `test:${Math.random()}`
    rateLimit(key, 1, 1_000)
    expect(rateLimit(key, 1, 1_000).allowed).toBe(false)
    vi.advanceTimersByTime(1_001)
    expect(rateLimit(key, 1, 1_000).allowed).toBe(true)
  })

  it('prend la première IP de x-forwarded-for', () => {
    const req = new Request('http://localhost', { headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' } })
    expect(rateLimitKey(req, 'login')).toBe('login:1.2.3.4')
  })

  it('sépare les compteurs par utilisateur', () => {
    expect(rateLimitKeyForUser('a', 'msg')).not.toBe(rateLimitKeyForUser('b', 'msg'))
  })
})

describe('isAdmin', () => {
  const req = (token?: string) =>
    new Request('http://localhost', token ? { headers: { Authorization: `Bearer ${token}` } } : {})

  it('accepte le bon secret', () => {
    expect(isAdmin(req('test-admin-secret'))).toBe(true)
  })

  it('refuse un mauvais secret, un préfixe du secret ou aucun token', () => {
    expect(isAdmin(req('mauvais'))).toBe(false)
    expect(isAdmin(req('test-admin'))).toBe(false)
    expect(isAdmin(req())).toBe(false)
  })
})
