import { db } from '@/lib/db'
import { rateLimit, rateLimitKey } from '@/lib/rateLimit'

// Le code de suivi fait HVN-XXXX-XXXX sur un alphabet de 32 caractères
// (cf. lib/tracking.ts), soit ~1,1 billion de combinaisons — mais cette route
// est publique (aucun compte requis), donc on applique la même défense en
// profondeur que sur le lien parent (rapport_bugs.md S5).
const TRACK_LIMIT = 8
const TRACK_WINDOW_MS = 15 * 60 * 1000

const CODE_PATTERN = /^HVN-[A-Z0-9]{4}-[A-Z0-9]{4}$/

// GET /api/reports/track?code=HVN-XXXX-XXXX
// Consultation sans compte, pour un proche en possession du code de suivi
// qu'un élève lui a transmis. Ne renvoie jamais l'identité de l'auteur, la
// description, les messages ni le texte libre des suivis — uniquement de
// quoi afficher une timeline de statut.
export async function GET(request: Request) {
  const { allowed, retryAfterSeconds } = rateLimit(
    rateLimitKey(request, 'track'), TRACK_LIMIT, TRACK_WINDOW_MS
  )
  if (!allowed) {
    return new Response(
      JSON.stringify({ error: `Trop de tentatives. Réessaie dans ${retryAfterSeconds}s.` }),
      { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': String(retryAfterSeconds) } }
    )
  }

  const code = new URL(request.url).searchParams.get('code')?.trim().toUpperCase()
  if (!code) {
    return new Response(JSON.stringify({ error: 'Code de suivi requis' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  // Un code mal formé ne peut de toute façon correspondre à rien : on
  // renvoie directement le même 404 générique qu'un code inconnu, sans
  // toucher la base.
  if (!CODE_PATTERN.test(code)) {
    return new Response(JSON.stringify({ error: 'Aucun signalement trouvé pour ce code' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  try {
    const report = await db.report.findUnique({
      where: { trackingCode: code },
      select: {
        status:    true,
        type:      true,
        gravity:   true,
        createdAt: true,
        updatedAt: true,
        followUps: {
          select: { newStatus: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    })

    if (!report) {
      return new Response(JSON.stringify({ error: 'Aucun signalement trouvé pour ce code' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const { followUps, ...rest } = report
    return new Response(
      JSON.stringify({
        ...rest,
        timeline: followUps.map((f) => ({ status: f.newStatus, at: f.createdAt })),
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  } catch (error) {
    console.error('[GET /api/reports/track]', error)
    return new Response(JSON.stringify({ error: 'Erreur serveur' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })
  }
}
