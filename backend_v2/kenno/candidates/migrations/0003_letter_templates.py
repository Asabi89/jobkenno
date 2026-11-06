# Modèles de lettres de l'app (rédigés par l'équipe Kenno), servis désormais par l'API.
from django.db import migrations

SIGN = '{prenom} {nom}'
TEMPLATES = [
    ('spontanee', 'Candidature spontanée', ['Spontanée', 'Français'], 'fr', '#7C4DDB', '#F0EAFD',
     'Madame, Monsieur,\n\nVotre entreprise m’inspire par ses projets et ses valeurs, et je souhaite mettre mes '
     'compétences à son service.\n\n[Présentez votre parcours en deux phrases.]\n\nJe serais ravi d’échanger avec '
     'vous.\n\nCordialement,\n' + SIGN),
    ('alternance', 'Alternance', ['Alternance', 'Français'], 'fr', '#E8A800', '#FFF4CC',
     'Madame, Monsieur,\n\nÀ la recherche d’une alternance pour allier théorie et pratique, je souhaite rejoindre '
     'votre équipe.\n\n[Ce que votre formation vous a appris et ce que vous voulez apprendre chez eux.]\n\n'
     'Cordialement,\n' + SIGN),
    ('stage', 'Stage', ['Stage', 'Français'], 'fr', '#2F6FE4', '#E8F0FE',
     'Madame, Monsieur,\n\nÉtudiant motivé, je recherche un stage qui me permettrait de contribuer concrètement à vos '
     'projets.\n\n[Vos atouts en quelques mots.]\n\nCordialement,\n' + SIGN),
    ('reconversion', 'Reconversion', ['CDI', 'Français'], 'fr', '#16A34A', '#E4F7EA',
     'Madame, Monsieur,\n\nEn reconversion vers ce métier qui me passionne, je mets au service de votre équipe mon '
     'énergie et mes acquis.\n\n[Ce que votre expérience passée apporte à ce nouveau rôle.]\n\nCordialement,\n' + SIGN),
    ('english', 'Cover letter (EN)', ['CDI', 'Anglais'], 'en', '#0F766E', '#DEF4F1',
     'Dear Hiring Manager,\n\nI am excited to apply for this role and to bring my skills to your team.\n\n'
     '[Two sentences about your background.]\n\nBest regards,\n' + SIGN),
]


def add_templates(apps, schema_editor):
    LetterTemplate = apps.get_model('candidates', 'LetterTemplate')
    for order, (code, title, tags, lang, color, tint, body) in enumerate(TEMPLATES):
        LetterTemplate.objects.update_or_create(code=code, defaults={
            'title': title, 'tags': tags, 'language': lang, 'color': color, 'tint': tint, 'body': body,
            'order': order, 'active': True})


class Migration(migrations.Migration):

    dependencies = [
        ('candidates', '0002_letter_template_style'),
    ]

    operations = [
        migrations.RunPython(add_templates, migrations.RunPython.noop),
    ]
