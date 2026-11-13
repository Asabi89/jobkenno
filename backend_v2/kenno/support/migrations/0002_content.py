# Contenu d'aide et légal rédigé par l'équipe Kenno, repris tel quel des écrans de l'app
# (mobile/src/features/infos/screens/AideScreen.tsx et InfosScreen.tsx) pour être servi et édité côté serveur.
# Les textes légaux sont marqués « à valider » dans l'app : ils doivent être relus avant la mise en production
# (nouvelle version publiée depuis la console admin).
from django.db import migrations
from django.utils import timezone

FAQ = [
    ('general', 'all', 'Kenno, c’est quoi ?',
     'Une app qui compare votre profil (compétences, expérience, préférences) aux offres et vous explique pourquoi '
     'une offre vous correspond… ou pas. Moins de scroll, plus de candidatures utiles.'),
    ('general', 'candidate', 'Est-ce gratuit ?',
     'Créer un compte, chercher des offres, voir vos matchs et suivre vos candidatures ne coûte rien aux candidats.'),
    ('candidatures', 'candidate', 'Comment postuler à une offre ?',
     'Ouvrez l’offre puis touchez « Postuler ». Pour les offres Kenno, le formulaire reprend votre profil et votre '
     'CV ; pour les autres, Kenno vous redirige vers le site de l’entreprise et garde la candidature dans votre '
     'suivi, « à finaliser ».'),
    ('candidatures', 'candidate', 'Pourquoi certaines offres m’envoient vers un autre site ?',
     'Certaines entreprises reçoivent les candidatures sur leur propre site. Kenno vous y redirige et garde la '
     'candidature dans votre suivi avec le statut « à finaliser », pour ne rien oublier.'),
    ('candidatures', 'candidate', 'Comment suivre l’état de ma candidature ?',
     'Dans l’onglet Candidatures : chaque candidature affiche son statut (envoyée, en cours, entretien, refusée). '
     'Touchez-la pour voir l’historique et vos notes.'),
    ('entretiens', 'candidate', 'Comment planifier ou rejoindre un entretien ?',
     'Les entretiens proposés par les recruteurs apparaissent dans « Mes entretiens » (onglet Candidatures). Le '
     'bouton « Rejoindre » ouvre la visio le jour J ; « … » permet de l’ajouter à votre agenda ou de demander un '
     'autre créneau.'),
    ('messagerie', 'candidate', 'Comment échanger avec un recruteur ?',
     'Touchez l’icône messages en haut de l’écran : vous y retrouvez chaque conversation, liée à l’offre et à votre '
     'candidature.'),
    ('profil', 'candidate', 'Comment modifier mon profil ?',
     'Onglet Profil, puis « Modifier » ou la tuile à mettre à jour (informations, CV, expériences, compétences, '
     'préférences).'),
    ('matching', 'candidate', 'Comment est calculé le score de match ?',
     'Il compare les compétences demandées aux vôtres, votre expérience et vos préférences (lieu, contrat, '
     'télétravail). C’est une aide pour trier, pas une promesse d’embauche : le recruteur reste seul juge.'),
    ('confidentialite', 'candidate', 'Mon CV est-il visible par tout le monde ?',
     'Non. Il n’est envoyé qu’aux entreprises auxquelles vous postulez. Réglez qui peut voir votre profil dans '
     'Paramètres › Visibilité du profil.'),
    ('outils', 'candidate', 'Dois-je connecter Gmail ou mon agenda ?',
     'Non, c’est facultatif. Ça sert seulement à repérer les réponses des recruteurs et à ajouter vos entretiens. '
     'Vous pouvez déconnecter un compte à tout moment.'),
    ('compte', 'all', 'Comment supprimer mon compte ?',
     'Paramètres › Données personnelles › Demander la suppression, ou un message depuis « Nous contacter » (sujet '
     '« Données personnelles »).'),
]

CONDITIONS = [
    ('Présentation de Kenno', 'Kenno est une application qui met en relation des candidats et des recruteurs. Notre '
     'objectif est de faciliter la recherche d’emploi et le processus de recrutement à travers une plateforme '
     'sécurisée, simple et intuitive.'),
    ('Création de compte', 'Pour utiliser certaines fonctionnalités de Kenno, vous devez créer un compte. Vous vous '
     'engagez à fournir des informations exactes, complètes et à jour lors de l’inscription, et à maintenir ces '
     'informations à jour. Vous devez avoir au moins 16 ans.'),
    ('Utilisation du service', 'Kenno vous permet de consulter des offres d’emploi, de postuler, d’échanger avec '
     'des recruteurs et de gérer vos candidatures. Vous vous engagez à utiliser le service conformément aux lois et '
     'règlements en vigueur, et à ne pas en faire un usage frauduleux ou abusif.'),
    ('Responsabilités des utilisateurs', 'Vous êtes responsable des informations que vous partagez sur Kenno, '
     'notamment celles figurant dans votre profil, votre CV et vos messages. Pas de contenu faux ou trompeur, pas '
     'de spam aux recruteurs, pas d’extraction automatisée des offres ou des profils.'),
    ('Propriété intellectuelle', 'L’application, sa marque, ses contenus et son code appartiennent à Kenno. Vous '
     'gardez la propriété de vos contenus (CV, lettres, messages) et nous autorisez seulement à les traiter pour '
     'fournir le service.'),
    ('Données personnelles', 'Vos données sont traitées conformément à notre Politique de confidentialité et au '
     'RGPD : elles ne sont partagées qu’avec les entreprises auxquelles vous postulez et nos prestataires '
     'techniques. Vous pouvez y accéder, les rectifier, les exporter ou les supprimer.'),
    ('Suspension et suppression de compte', 'Vous pouvez supprimer votre compte à tout moment. Nous pouvons '
     'suspendre un compte qui ne respecte pas ces conditions, après vous en avoir informé sauf urgence, avec '
     'possibilité de contester la décision.'),
    ('Limitation de responsabilité', 'Le score de match est une aide au tri, pas une promesse d’entretien ou '
     'd’embauche : les décisions de recrutement appartiennent aux entreprises. Kenno n’est pas responsable du '
     'contenu des sites externes vers lesquels certaines offres redirigent.'),
    ('Modifications des conditions', 'Nous pouvons faire évoluer ces conditions. Nous vous préviendrons de tout '
     'changement important avant son entrée en vigueur. Ces conditions sont soumises au droit français.'),
    ('Nous contacter', 'Une question sur ces conditions ? Écrivez-nous depuis la page « Nous contacter » : notre '
     'équipe vous répond sous 24 h ouvrées.'),
]

CONFIDENTIALITE = [
    {'title': 'Les données que nous collectons', 'body': '', 'items': [
        'Compte : nom, adresse e-mail, mot de passe (chiffré).',
        'Profil : CV, compétences, expériences, préférences de recherche.',
        'Candidatures : offres sauvegardées, candidatures et leurs statuts.',
        'Comptes connectés (facultatif) : uniquement ce que vous autorisez, par exemple les e-mails liés à vos '
        'candidatures.']},
    {'title': 'Pourquoi nous les utilisons', 'body': '', 'items': [
        'Vous proposer des offres et calculer votre score de match.',
        'Envoyer vos candidatures aux entreprises que vous choisissez.',
        'Vous prévenir des réponses et des nouvelles offres (désactivable).',
        'Améliorer le service à partir de statistiques anonymisées.']},
    {'title': 'Avec qui nous les partageons', 'items': [], 'body':
        'Seulement avec l’entreprise à laquelle vous postulez, et avec nos prestataires techniques (hébergement, '
        'envoi d’e-mails) tenus à la confidentialité. Nous ne vendons pas vos données.'},
    {'title': 'Combien de temps nous les gardons', 'items': [], 'body':
        'Tant que votre compte est actif, puis au maximum 2 ans après votre dernière connexion. Vous pouvez '
        'demander leur suppression à tout moment.'},
    {'title': 'Vos droits', 'items': [], 'body':
        'Conformément au RGPD, vous pouvez accéder à vos données, les corriger, les supprimer, les récupérer '
        '(portabilité) ou vous opposer à certains traitements. Pour cela, passez par la page Contact. Vous pouvez '
        'aussi saisir la CNIL.'},
    {'title': 'Cookies', 'items': [], 'body':
        'Kenno utilise uniquement le stockage nécessaire à son fonctionnement (session, préférences d’affichage). '
        'Pas de publicité, pas de pistage tiers.'},
]


def add_content(apps, schema_editor):
    FaqArticle = apps.get_model('support', 'FaqArticle')
    LegalDocument = apps.get_model('support', 'LegalDocument')
    for order, (topic, audience, question, answer) in enumerate(FAQ):
        FaqArticle.objects.update_or_create(question=question, defaults={
            'answer': answer, 'topic': topic, 'audience': audience, 'order': order})
    now = timezone.now()
    LegalDocument.objects.get_or_create(slug='conditions', version='1.0', defaults={
        'title': 'Conditions d’utilisation', 'published_at': now,
        'sections': [{'title': t, 'body': b, 'items': []} for t, b in CONDITIONS]})
    LegalDocument.objects.get_or_create(slug='confidentialite', version='1.0', defaults={
        'title': 'Politique de confidentialité', 'published_at': now, 'sections': CONFIDENTIALITE})


class Migration(migrations.Migration):

    dependencies = [
        ('support', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(add_content, migrations.RunPython.noop),
    ]
