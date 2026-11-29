import { describe, it, expect, vi, beforeEach } from 'vitest'
import { signAccessToken } from '@/lib/auth'

// La base est remplacée par un faux objet : ces tests vérifient la logique de
// contrôle d'accès des routes, sans PostgreSQL.
const db = vi.hoisted(() => ({
  user:   { findUnique: vi.fn() },
  report: { findUnique: vi.fn(), findMany: vi.fn() },
}))
vi.mock('@/lib/db', () => ({ db }))

import { resolveStaffSchool } from '@/lib/staffScope'
import { GET as getMyReport } from '@/app/api/reports/mine/[id]/route'
import { GET as listReports } from '@/app/api/reports/route'
import { POST as login } from '@/app/api/auth/login/route'

const asUser = (id: string, role: string, url = 'http://localhost/api/test') =>
  new Request(url, { headers: { Authorization: `Bearer ${signAccessToken({ id, role })}` } })

const params = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(() => vi.clearAllMocks())

describe('resolveStaffSchool (rapport S14)', () => {
  it('ne cloisonne pas le RECTORAT', async () => {
    expect(await resolveStaffSchool({ id: 'r', role: 'RECTORAT' })).toBeNull()
    expect(db.user.findUnique).not.toHaveBeenCalled()
  })

  it('renvoie l\'école d\'un professeur', async () => {
    db.user.findUnique.mockResolvedValue({ schoolCode: 'LYC-SJL-31' })
    expect(await resolveStaffSchool({ id: 't', role: 'TEACHER' })).toBe('LYC-SJL-31')
  })

  it('refuse (403) un compte staff supprimé dont le token est encore valide', async () => {
    db.user.findUnique.mockResolvedValue(null)
    const res = await resolveStaffSchool({ id: 'deleted', role: 'TEACHER' })
    expect((res as Response).status).toBe(403)
  })
})

describe('GET /api/reports (liste staff)', () => {
  it('un professeur supprimé ne voit plus aucun signalement, toutes écoles confondues', async () => {
    db.user.findUnique.mockResolvedValue(null)
    const res = await listReports(asUser('deleted', 'TEACHER', 'http://localhost/api/reports'))
    expect(res.status).toBe(403)
    expect(db.report.findMany).not.toHaveBeenCalled()
  })

  it('filtre toujours la liste sur l\'école du professeur', async () => {
    db.user.findUnique.mockResolvedValue({ schoolCode: 'LYC-SJL-31' })
    db.report.findMany.mockResolvedValue([])
    await listReports(asUser('t1', 'TEACHER', 'http://localhost/api/reports'))
    const where = db.report.findMany.mock.calls[0][0].where
    expect(where.author).toEqual({ schoolCode: 'LYC-SJL-31' })
  })
})

describe('GET /api/reports/mine/[id]', () => {
  it('refuse (401) sans token', async () => {
    const res = await getMyReport(new Request('http://localhost'), params('r1'))
    expect(res.status).toBe(401)
  })

  it('refuse (403) un rôle staff', async () => {
    const res = await getMyReport(asUser('t1', 'TEACHER'), params('r1'))
    expect(res.status).toBe(403)
  })

  it('refuse (403) le signalement d\'un autre élève', async () => {
    db.report.findUnique.mockResolvedValue({ id: 'r1', authorId: 'eleve-B' })
    const res = await getMyReport(asUser('eleve-A', 'STUDENT'), params('r1'))
    expect(res.status).toBe(403)
  })

  it('renvoie son propre signalement sans exposer authorId', async () => {
    db.report.findUnique.mockResolvedValue({ id: 'r1', authorId: 'eleve-A', status: 'PENDING' })
    const res = await getMyReport(asUser('eleve-A', 'STUDENT'), params('r1'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.id).toBe('r1')
    expect(body).not.toHaveProperty('authorId')
  })
})

describe('POST /api/auth/login', () => {
  const loginReq = (email: string, ip: string) =>
    new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip },
      body: JSON.stringify({ email, password: 'mauvais-mdp' }),
    })

  it('même réponse pour un email inconnu (pas d\'énumération de comptes)', async () => {
    db.user.findUnique.mockResolvedValue(null)
    const res = await login(loginReq('inconnu@test.fr', '203.0.113.1'))
    expect(res.status).toBe(401)
    expect((await res.json()).error).toBe('Invalid email or password')
  })

  it('bloque (429) la 6e tentative depuis la même IP', async () => {
    db.user.findUnique.mockResolvedValue(null)
    for (let i = 0; i < 5; i++) await login(loginReq('x@test.fr', '203.0.113.2'))
    const res = await login(loginReq('x@test.fr', '203.0.113.2'))
    expect(res.status).toBe(429)
    expect(res.headers.get('Retry-After')).toBeTruthy()
  })
})
