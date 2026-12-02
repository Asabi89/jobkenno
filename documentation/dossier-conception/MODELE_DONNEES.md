# Modèle de données eKenno

PostgreSQL stocke les tables décrites par les modèles Django. Les migrations locales sont la référence pour les colonnes, index et contraintes.

```mermaid
erDiagram
    USER ||--o| CANDIDATE_PROFILE : possède
    CANDIDATE_PROFILE ||--o| CAREER_PREFERENCES : renseigne
    CANDIDATE_PROFILE ||--o{ EXPERIENCE : contient
    CANDIDATE_PROFILE ||--o{ CANDIDATE_SKILL : déclare
    CANDIDATE_PROFILE ||--o{ CV : conserve
    USER ||--o{ MEMBERSHIP : détient
    COMPANY ||--o{ MEMBERSHIP : rattache
    COMPANY o|--o{ JOB : publie
    JOB ||--o{ APPLICATION : reçoit
    USER ||--o{ APPLICATION : dépose
    APPLICATION ||--o{ INTERVIEW : organise
    CONVERSATION ||--o{ MESSAGE : contient
```

| Domaine | Contraintes et comportement |
|---|---|
| Compte | Identité par e-mail, rôle candidat, recruteur ou administration. La vérification e-mail conditionne les opérations privées concernées. Voir `accounts/models.py`. |
| Entreprise | Une appartenance relie un utilisateur à une entreprise avec statut et rôle. Une contrainte n’autorise qu’une appartenance active par utilisateur. Voir `companies/models.py`. |
| Profil | Profil individuel, préférences liées, expériences, formations, compétences et CV. L’API limite les écritures au propriétaire et contrôle les dates d’expérience. Voir `candidates/models.py` et `candidates/api/serializers.py`. |
| Offre | Une offre peut être interne ou externe, rattachée à une entreprise ou à une source. Statut et visibilité pilotent le catalogue. Le référentiel relie métiers, domaines et compétences. Voir `jobs/models.py` et `catalog/models.py`. |
| Candidature | Un brouillon est lié à un candidat et une offre. Une candidature active est unique pour ce couple. Au dépôt, le backend conserve les fichiers envoyés et fige les réponses. Les entretiens, évènements et propositions d’embauche prolongent le suivi. Voir `applications/models.py` et `applications/services.py`. |
| Documents | Les fichiers sont stockés sous contrôle serveur et référencés en base par `StoredFile`. Un lien signé est émis à partir d’un objet autorisé. Voir `core/models.py` et `core/files.py`. |

Les chemins courts sont relatifs à `backend_v2/kenno/`.
