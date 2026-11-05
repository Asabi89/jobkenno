"""Vocabulaires partagés par toute la plateforme (offres, préférences, filtres, matching)."""
from django.db import models


class ContractType(models.TextChoices):
    CDI = 'cdi', 'CDI'
    CDD = 'cdd', 'CDD'
    APPRENTICESHIP = 'apprenticeship', 'Alternance'
    INTERNSHIP = 'internship', 'Stage'
    TEMPORARY = 'temporary', 'Intérim'
    FREELANCE = 'freelance', 'Freelance / indépendant'
    SEASONAL = 'seasonal', 'Saisonnier'
    STUDENT_JOB = 'student_job', 'Job étudiant'


class WorkMode(models.TextChoices):
    ONSITE = 'onsite', 'Sur site'
    HYBRID = 'hybrid', 'Hybride'
    REMOTE = 'remote', 'Télétravail'


class ExperienceLevel(models.TextChoices):
    STUDENT = 'student', 'Étudiant / sans expérience'
    JUNIOR = 'junior', 'Débutant (0–2 ans)'
    MID = 'mid', 'Confirmé (3–5 ans)'
    SENIOR = 'senior', 'Senior (6–10 ans)'
    EXPERT = 'expert', 'Expert (10 ans et plus)'


class EducationLevel(models.TextChoices):
    NONE = 'none', 'Sans diplôme'
    CAP = 'cap', 'CAP / BEP'
    BAC = 'bac', 'Bac'
    BAC2 = 'bac2', 'Bac +2 (BTS, DUT)'
    BAC3 = 'bac3', 'Bac +3 (Licence, BUT)'
    BAC5 = 'bac5', 'Bac +5 (Master, ingénieur)'
    BAC8 = 'bac8', 'Doctorat'


class SkillLevel(models.IntegerChoices):
    BEGINNER = 1, 'Notions'
    INTERMEDIATE = 2, 'Intermédiaire'
    ADVANCED = 3, 'Avancé'
    EXPERT = 4, 'Expert'


class LanguageLevel(models.TextChoices):
    A1 = 'A1', 'A1 — Débutant'
    A2 = 'A2', 'A2 — Élémentaire'
    B1 = 'B1', 'B1 — Intermédiaire'
    B2 = 'B2', 'B2 — Avancé'
    C1 = 'C1', 'C1 — Autonome'
    C2 = 'C2', 'C2 — Maîtrise'
    NATIVE = 'native', 'Langue maternelle'
