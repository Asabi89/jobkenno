"""
Hacheur Argon2id conforme aux recommandations OWASP (m=19 MiB, t=2, p=1).
Vérifie les anciens hachages Argon2 (m=100 MiB) et les re-hache automatiquement
vers ces paramètres rapides et sécurisés dès la première connexion réussie.
"""
from django.contrib.auth.hashers import Argon2PasswordHasher


class KennoArgon2PasswordHasher(Argon2PasswordHasher):
    time_cost = 2
    memory_cost = 19456  # 19 MiB (recommandation OWASP Argon2id)
    parallelism = 1
