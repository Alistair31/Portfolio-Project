import { db } from '@/lib/db'
import { jsonError } from '@/lib/auth'

// Établissement auquel un membre du staff est cloisonné.
//   - RECTORAT : null = aucun cloisonnement, il voit toutes les écoles.
//   - autres rôles : le code de son école.
//   - compte introuvable (supprimé alors que son access token est encore valide)
//     ou sans école : Response 403 à renvoyer telle quelle.
//
// Avant ce helper, chaque route faisait `staffUser && …` : si le compte n'était
// plus trouvé, staffUser valait null et le filtre par école sautait — un agent
// supprimé voyait alors les signalements de TOUS les établissements.
// Cf. rapport_bugs.md S14.
//
//   const school = await resolveStaffSchool(user)
//   if (school instanceof Response) return school
export async function resolveStaffSchool(
  user: { id: string; role: string }
): Promise<string | null | Response> {
  if (user.role === 'RECTORAT') return null

  const staffUser = await db.user.findUnique({
    where:  { id: user.id },
    select: { schoolCode: true },
  })
  if (!staffUser?.schoolCode) return jsonError('Accès refusé', 403)
  return staffUser.schoolCode
}
