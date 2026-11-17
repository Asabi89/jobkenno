import pytest
from rest_framework.test import APIClient

from config.env import load_env

load_env()


@pytest.fixture
def api():
    return APIClient()


@pytest.fixture
def make_user(db):
    from kenno.accounts.models import User, UserSettings

    def _make(email='lea@example.test', password='Kenno-Test-2026!', **extra):
        user = User.objects.create_user(email=email, password=password, **extra)
        UserSettings.objects.create(user=user)
        return user
    return _make


@pytest.fixture
def auth(api, make_user):
    """Client authentifié + utilisateur."""
    def _auth(**extra):
        user = make_user(**extra)
        api.force_authenticate(user)
        return api, user
    return _auth


@pytest.fixture(autouse=True)
def reference_data(request):
    """
    Les tests transactionnels vident les tables entre deux tests, y compris les données posées par les migrations :
    on rejoue ici les migrations de données (objectifs, modèles de lettres, aide et légal) pour chaque test qui touche la base.
    """
    if 'db' not in request.fixturenames and not request.node.get_closest_marker('django_db'):
        return
    import importlib

    from django.apps import apps
    for module, fn in (('kenno.catalog.migrations.0004_objectives', 'add_objectives'),
                       ('kenno.candidates.migrations.0003_letter_templates', 'add_templates'),
                       ('kenno.support.migrations.0002_content', 'add_content')):
        getattr(importlib.import_module(module), fn)(apps, None)
