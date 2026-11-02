"""Limites de débit applicables à une seule action d'un ensemble de vues (ex. outils IA)."""
from rest_framework.throttling import UserRateThrottle


class AIThrottle(UserRateThrottle):
    scope = 'ai'
