import { describe, it, expect } from 'vitest'
import jwt from 'jsonwebtoken'
import {
  extractUser,
  requireRole,
  signAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  STAFF_ROLES,
} from '@/lib/auth'

const withToken = (token: string) =>
  new Request('http://localhost/api/test', { headers: { Authorization: `Bearer ${token}` } })

describe('extractUser', () => {
  it('retrouve id et rôle depuis un access token valide', () => {
    const token = signAccessToken({ id: 'u1', role: 'STUDENT' })
    expect(extractUser(withToken(token))).toMatchObject({ id: 'u1', role: 'STUDENT' })
  })

  it('refuse une requête sans en-tête Authorization', () => {
    expect(extractUser(new Request('http://localhost/api/test'))).toBeNull()
  })

  it('refuse un token signé avec un autre secret (rôle falsifié)', () => {
    const forged = jwt.sign({ id: 'u1', role: 'RECTORAT' }, 'secret-de-l-attaquant')
    expect(extractUser(withToken(forged))).toBeNull()
  })

  it('refuse un token expiré', () => {
    const expired = jwt.sign({ id: 'u1', role: 'STUDENT' }, process.env.JWT_SECRET!, { expiresIn: -10 })
    expect(extractUser(withToken(expired))).toBeNull()
  })
})

describe('requireRole', () => {
  it('renvoie 401 sans token', async () => {
    const res = requireRole(new Request('http://localhost/api/test'), STAFF_ROLES)
    expect(res).toBeInstanceOf(Response)
    expect((res as Response).status).toBe(401)
  })

  it('renvoie 403 quand le rôle n\'est pas autorisé', () => {
    const token = signAccessToken({ id: 'u1', role: 'STUDENT' })
    const res = requireRole(withToken(token), STAFF_ROLES)
    expect((res as Response).status).toBe(403)
  })

  it('laisse passer un rôle autorisé', () => {
    const token = signAccessToken({ id: 's1', role: 'TEACHER' })
    expect(requireRole(withToken(token), STAFF_ROLES)).toMatchObject({ id: 's1', role: 'TEACHER' })
  })
})

describe('refresh tokens', () => {
  it('ne stocke jamais le token brut : seul son hash SHA-256 est conservé', () => {
    const { token, hash } = generateRefreshToken()
    expect(hash).not.toBe(token)
    expect(hash).toBe(hashRefreshToken(token))
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('génère un token différent à chaque appel', () => {
    expect(generateRefreshToken().token).not.toBe(generateRefreshToken().token)
  })

  it('expire dans environ 30 jours', () => {
    const days = (generateRefreshToken().expiresAt.getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(29.9)
    expect(days).toBeLessThanOrEqual(30)
  })
})
