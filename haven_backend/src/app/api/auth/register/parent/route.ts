import { z } from 'zod'
import { db } from '@/lib/db'
import bcrypt from 'bcryptjs'
import { rateLimit, rateLimitKey } from '@/lib/rateLimit'

const schema = z.object({
  email:      z.string().email().max(100),
  password:   z.string().min(8).max(100),
  name:       z.string().min(2).max(50),
  parentCode: z.string().regex(/^HVN-P-[A-Z0-9]{6}$/, 'Code parent invalide.'),
})

// parentCode est un secret (6 caractères) qui donne accès aux signalements d'un
// élève : sans limite, il serait brute-forçable. Même budget que /auth/login.
const PARENT_LINK_LIMIT = 5
const PARENT_LINK_WINDOW_MS = 15 * 60 * 1000

// POST /api/auth/register/parent
// Crée un compte parent et le lie à l'élève via son parentCode.
export async function POST(request: Request) {
  const { allowed, retryAfterSeconds } = rateLimit(
    rateLimitKey(request, 'register-parent'), PARENT_LINK_LIMIT, PARENT_LINK_WINDOW_MS
  )
  if (!allowed) {
    return new Response(
      JSON.stringify({ error: `Trop de tentatives. Réessaie dans ${retryAfterSeconds}s.` }),
      { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': String(retryAfterSeconds) } }
    )
  }

  const body = await request.json()
  const result = schema.safeParse(body)
  if (!result.success) {
    return new Response(JSON.stringify({ error: result.error.issues[0]?.message ?? 'Données invalides.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const { email, password, name, parentCode } = result.data

  try {
    const student = await db.user.findUnique({
      where: { parentCode },
      select: { id: true, role: true },
    })

    if (!student || student.role !== 'STUDENT') {
      return new Response(JSON.stringify({ error: 'Code parent invalide ou inconnu.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const existing = await db.user.findUnique({ where: { email } })
    if (existing) {
      return new Response(JSON.stringify({ error: 'Un compte existe déjà avec cet email.' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const passwordHash = await bcrypt.hash(password, 10)

    const parent = await db.user.create({
      data: {
        email,
        passwordHash,
        name,
        role:      'PARENT',
        className: '',
        // Pas d'établissement pour un parent : null plutôt que '' (clé étrangère vers School).
        schoolCode: null,
      },
      select: { id: true },
    })

    await db.parentStudentLink.create({
      data: { parentId: parent.id, studentId: student.id },
    })

    return new Response(JSON.stringify({ message: 'Compte parent créé.' }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    })
  } catch (error) {
    console.error('[POST /api/auth/register/parent]', error)
    return new Response(JSON.stringify({ error: 'Erreur serveur' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })
  }
}
