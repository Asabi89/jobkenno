"""Lecture de la configuration : `.env` à la racine du projet, puis variables d'environnement (prioritaires)."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
_loaded = False


def load_env(path=None):
    """Charge `.env` sans écraser une variable déjà définie dans l'environnement."""
    global _loaded
    if _loaded:
        return
    env_file = Path(path) if path else BASE_DIR / '.env'
    if env_file.is_file():
        for raw in env_file.read_text(encoding='utf-8').splitlines():
            line = raw.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            key, _, value = line.partition('=')
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))
    _loaded = True


def env(key, default=None):
    return os.environ.get(key, default)


def env_bool(key, default=False):
    value = os.environ.get(key)
    if value is None:
        return default
    return value.strip().lower() in ('1', 'true', 'yes', 'on')


def env_int(key, default):
    value = os.environ.get(key)
    return int(value) if value not in (None, '') else default


def env_list(key, default=None):
    value = os.environ.get(key)
    if not value:
        return list(default or [])
    return [item.strip() for item in value.split(',') if item.strip()]
