# Configuration de recherche plein texte « français sans accents » :
# « développeur » et « developpeur » donnent la même racine ; pluriels et conjugaisons ramenés au radical.
from django.db import migrations

CREATE = """
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_ts_config WHERE cfgname = 'french_unaccent') THEN
    CREATE TEXT SEARCH CONFIGURATION french_unaccent (COPY = french);
    ALTER TEXT SEARCH CONFIGURATION french_unaccent
      ALTER MAPPING FOR hword, hword_part, word WITH unaccent, french_stem;
  END IF;
END $$;
"""
DROP = 'DROP TEXT SEARCH CONFIGURATION IF EXISTS french_unaccent;'


class Migration(migrations.Migration):

    dependencies = [
        ('jobs', '0001_initial'),
        ('core', '0001_initial'),
    ]

    operations = [
        migrations.RunSQL(CREATE, DROP),
    ]
