-- Relie User.schoolCode à School.code par une vraie clé étrangère.
-- Cf. rapport_bugs.md S15.
--
-- Avant de déployer, vérifier qu'aucun compte ne pointe vers une école inexistante
-- (sinon l'ajout de la contrainte échoue et la migration est annulée) :
--   SELECT id, email, "schoolCode" FROM "User"
--   WHERE "schoolCode" <> '' AND "schoolCode" NOT IN (SELECT code FROM "School");

-- Les parents n'ont pas d'établissement : la colonne devient nullable et
-- l'ancienne valeur vide '' devient NULL.
ALTER TABLE "User" ALTER COLUMN "schoolCode" DROP NOT NULL;
UPDATE "User" SET "schoolCode" = NULL WHERE "schoolCode" = '';

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_schoolCode_fkey" FOREIGN KEY ("schoolCode") REFERENCES "School"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
