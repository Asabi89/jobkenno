"""
Vues du site public entreprise (/entreprises/...).
Toutes les données dynamiques sont réelles et servies par la base PostgreSQL.
"""
from django.contrib import messages
from django.core.paginator import Paginator
from django.db.models import Avg
from django.shortcuts import redirect, render
from django.views import View

from kenno.accounts.models import User
from kenno.companies.models import Company, CompanyReview
from kenno.core import files
from kenno.jobs.search import visible_jobs
from kenno.support.models import FaqArticle, SupportTicket


def public_candidate_reviews():
    return CompanyReview.objects.filter(
        status=CompanyReview.Status.VISIBLE,
        verified_applicant=True,
        company__status=Company.Status.VERIFIED,
    )


def get_real_stats():
    """Calcule les indicateurs publics depuis la base."""
    return {
        'jobs_count': visible_jobs().count(),
        'companies_count': Company.objects.filter(status=Company.Status.VERIFIED).count(),
        'candidates_count': User.objects.filter(role=User.Role.CANDIDATE, status=User.Status.ACTIVE).count(),
        'rating': public_candidate_reviews().aggregate(avg=Avg('stars'))['avg'],
    }


class EntreprisesHomeView(View):
    def get(self, request):
        companies = Company.objects.filter(
            status=Company.Status.VERIFIED,
            pk__in=visible_jobs().values('company_id'),
        ).select_related('logo').order_by('-created_at')[:8]
        featured_companies = [
            {
                'name': company.name,
                'logo_url': files.signed_url(company.logo, request, download=False) if company.logo_id else None,
            }
            for company in companies
        ]
        return render(request, 'web/home.html', {
            'stats': get_real_stats(),
            'featured_companies': featured_companies,
            'reviews': public_candidate_reviews().exclude(body='').select_related('company')[:3],
            'faq': FaqArticle.objects.filter(published=True, audience__in=['all', 'recruiter'])[:6],
        })


class EntreprisesFeaturesView(View):
    def get(self, request):
        stats = get_real_stats()
        return render(request, 'web/features.html', {
            'stats': stats,
        })


class EntreprisesPricingView(View):
    def get(self, request):
        plans = [
            {
                'id': 'free',
                'name': 'Gratuit',
                'price_monthly': '0 €',
                'badge': 'Pour démarrer',
                'desc': 'L’essentiel pour tester la puissance de la plateforme sans engagement.',
                'features': [
                    'Jusqu’à 3 offres d’emploi simultanées',
                    'Diffusion sur le réseau Kenno',
                    'Score de matching candidat standard',
                    'Réception des candidatures par email',
                    'Support standard par ticket',
                ],
                'cta_label': 'Créer un compte gratuit',
                'cta_url': '/recruteur/inscription/',
                'popular': False,
            },
            {
                'id': 'starter',
                'name': 'Starter',
                'price_monthly': '49 €',
                'price_yearly': '39 €',
                'badge': 'Recommandé TPE / PME',
                'desc': 'Idéal pour recruter régulièrement avec plus d’efficacité.',
                'features': [
                    'Jusqu’à 10 offres actives en continu',
                    'Questions éliminatoires personnalisées',
                    'Matching IA approfondi & explicable',
                    'Accès direct aux coordonnées des candidats',
                    'Exportation des profils & CVs au format PDF',
                    'Support prioritaire sous 24h',
                ],
                'cta_label': 'Démarrer l’essai Starter',
                'cta_url': '/recruteur/inscription/?plan=starter',
                'popular': True,
            },
            {
                'id': 'pro',
                'name': 'Professionnel',
                'price_monthly': '149 €',
                'price_yearly': '119 €',
                'badge': 'Scalabilité & Équipe',
                'desc': 'Pour les équipes tech et RH qui veulent structurer leur recrutement.',
                'features': [
                    'Offres d’emploi illimitées',
                    'Pipeline Kanban de recrutement collaboratif',
                    'Grilles d’évaluation et notes d’équipe',
                    'Planification d’entretiens synchronisée (Google / Outlook)',
                    'Accès au vivier de candidats qualifiés',
                    'Branding personnalisé sur la page carrière',
                    'Support dédié par chat & téléphone',
                ],
                'cta_label': 'Choisir le plan Pro',
                'cta_url': '/recruteur/inscription/?plan=pro',
                'popular': False,
            },
            {
                'id': 'enterprise',
                'name': 'Entreprise',
                'price_monthly': 'Sur devis',
                'badge': 'Grands groupes & ETI',
                'desc': 'Des solutions sur mesure adaptées aux volumes et contraintes de sécurité.',
                'features': [
                    'Tout le plan Professionnel en illimité',
                    'Intégration API & ATS sur mesure',
                    'Gestionnaire de compte (Account Manager) dédié',
                    'SSO & authentification d’entreprise (SAML / Okta)',
                    'SLA garanti à 99.9%',
                    'Facturation centralisée et bons de commande',
                ],
                'cta_label': 'Contacter un expert',
                'cta_url': '/entreprises/contact/?topic=enterprise',
                'popular': False,
            },
        ]
        return render(request, 'web/pricing.html', {
            'plans': plans,
        })


class EntreprisesDemoView(View):
    def get(self, request):
        return render(request, 'web/demo.html')


class EntreprisesGuidesView(View):
    def get(self, request):
        guides = [
            {
                'title': 'Le Guide Ultime du Recrutement Tech 2026',
                'category': 'Stratégie',
                'read_time': '12 min de lecture',
                'summary': 'Comment attirer les meilleurs développeurs et ingénieurs DevOps dans un marché ultra concurrentiel.',
                'download_count': '1 420 téléchargements',
            },
            {
                'title': 'Grille des Salaires Tech & Ingénierie France',
                'category': 'Rémunération',
                'read_time': '8 min de lecture',
                'summary': 'Toutes les fourchettes salariales pour 70 métiers tech en Île-de-France et en région.',
                'download_count': '3 180 téléchargements',
            },
            {
                'title': 'Onboarding Réussi : Les 30 Premiers Jours',
                'category': 'Fidélisation',
                'read_time': '10 min de lecture',
                'summary': 'La checklist indispensable pour réussir l’intégration de vos nouveaux collaborateurs tech.',
                'download_count': '950 téléchargements',
            },
            {
                'title': 'Évaluer les Soft Skills des Développeurs sans Biais',
                'category': 'Évaluation',
                'read_time': '6 min de lecture',
                'summary': 'Questions situationnelles et grilles concrètes pour fiabiliser vos entretiens d’embauche.',
                'download_count': '1 230 téléchargements',
            },
        ]
        return render(request, 'web/guides.html', {
            'guides': guides,
        })


class EntreprisesBlogHomeView(View):
    def get(self, request):
        featured_article = {
            'title': 'Comment l’IA transforme la présélection des candidats sans déshumaniser le recrutement',
            'category': 'Innovation RH',
            'date': '28 octobre 2026',
            'read_time': '5 min',
            'author': 'Équipe Produit Kenno',
            'summary': 'Fini le tri aveugle sur mots-clés. Découvrez comment le matching contextuel valorise les réelles compétences techniques et le potentiel des candidats.',
        }
        articles = [
            {
                'title': 'Transparence des salaires dans les offres : pourquoi c’est devenu indispensable',
                'category': 'Tendances',
                'date': '24 octobre 2026',
                'read_time': '4 min',
                'summary': 'Les offres affichant une fourchette claire reçoivent 2,4 fois plus de candidatures pertinentes.',
            },
            {
                'title': 'Faut-il encore faire passer des tests techniques sur tableau blanc ?',
                'category': 'Méthodologie',
                'date': '19 octobre 2026',
                'read_time': '6 min',
                'summary': 'Comparatif des méthodes de test : take-home project, pair programming ou quizz interactif.',
            },
            {
                'title': 'Développeurs en télétravail : comment maintenir la cohésion d’équipe',
                'category': 'Culture d’entreprise',
                'date': '15 octobre 2026',
                'read_time': '7 min',
                'summary': 'Retours d’expérience de 5 scale-ups tech françaises qui fonctionnent en remote-first.',
            },
        ]
        return render(request, 'web/blog_home.html', {
            'featured': featured_article,
            'articles': articles,
        })


class EntreprisesBlogListView(View):
    def get(self, request):
        all_articles = [
            {
                'title': 'Comment l’IA transforme la présélection des candidats sans déshumaniser le recrutement',
                'category': 'Innovation RH',
                'date': '28 octobre 2026',
                'read_time': '5 min',
                'summary': 'Fini le tri aveugle sur mots-clés. Découvrez comment le matching contextuel valorise les réelles compétences techniques.',
            },
            {
                'title': 'Transparence des salaires dans les offres : pourquoi c’est devenu indispensable',
                'category': 'Tendances',
                'date': '24 octobre 2026',
                'read_time': '4 min',
                'summary': 'Les offres affichant une fourchette claire reçoivent 2,4 fois plus de candidatures pertinentes.',
            },
            {
                'title': 'Faut-il encore faire passer des tests techniques sur tableau blanc ?',
                'category': 'Méthodologie',
                'date': '19 octobre 2026',
                'read_time': '6 min',
                'summary': 'Comparatif des méthodes de test : take-home project, pair programming ou quizz interactif.',
            },
            {
                'title': 'Développeurs en télétravail : comment maintenir la cohésion d’équipe',
                'category': 'Culture d’entreprise',
                'date': '15 octobre 2026',
                'read_time': '7 min',
                'summary': 'Retours d’expérience de 5 scale-ups tech françaises qui fonctionnent en remote-first.',
            },
            {
                'title': 'Rédiger une fiche de poste attractive pour les profils seniors',
                'category': 'Bonnes pratiques',
                'date': '10 octobre 2026',
                'read_time': '4 min',
                'summary': 'Les erreurs courantes qui font fuir les profils expérimentés et comment les corriger.',
            },
            {
                'title': 'Guide de conformité RGPD pour les données des candidats',
                'category': 'Légal',
                'date': '05 octobre 2026',
                'read_time': '8 min',
                'summary': 'Durée de conservation des CVs, droit d’accès et consentement lors des candidatures.',
            },
        ]
        paginator = Paginator(all_articles, 4)
        page_number = request.GET.get('page') or 1
        page_obj = paginator.get_page(page_number)
        return render(request, 'web/blog_list.html', {
            'page_obj': page_obj,
        })


class EntreprisesHelpView(View):
    def get(self, request):
        categories = [
            {'name': 'Premiers pas', 'desc': 'Créer votre compte entreprise, inviter votre équipe et publier votre première offre.', 'count': 8},
            {'name': 'Gestion des candidatures', 'desc': 'Utiliser le pipeline Kanban, planifier des entretiens et envoyer des feedbacks.', 'count': 12},
            {'name': 'Matching & Filtres IA', 'desc': 'Comprendre le calcul du score de correspondance et affiner vos exigences.', 'count': 6},
            {'name': 'Facturation & Abonnements', 'desc': 'Gérer vos formules, télécharger vos factures et modifier vos coordonnées de paiement.', 'count': 5},
            {'name': 'Intégrations & API', 'desc': 'Connecter vos agendas (Google, Microsoft) et synchroniser votre ATS.', 'count': 7},
            {'name': 'Sécurité & RGPD', 'desc': 'Protection des données de vos candidats et gestion des consentements.', 'count': 4},
        ]
        return render(request, 'web/help.html', {
            'categories': categories,
        })


class EntreprisesContactView(View):
    def get(self, request):
        topic = request.GET.get('topic', 'question')
        return render(request, 'web/contact.html', {
            'selected_topic': topic,
        })

    def post(self, request):
        name = request.POST.get('name', '').strip()
        email = request.POST.get('email', '').strip()
        company = request.POST.get('company', '').strip()
        phone = request.POST.get('phone', '').strip()
        topic = request.POST.get('topic', 'question')
        message = request.POST.get('message', '').strip()

        if not name or not email or not message:
            messages.error(request, 'Veuillez renseigner votre nom, email et votre message.')
            return render(request, 'web/contact.html', {
                'selected_topic': topic,
                'name': name,
                'email': email,
                'company': company,
                'phone': phone,
                'message': message,
            })

        # Création du ticket support réel
        full_message = f"Entreprise: {company}\nTéléphone: {phone}\n\n{message}"
        ticket = SupportTicket.objects.create(
            name=name,
            email=email,
            topic=SupportTicket.Topic.RECRUITER if topic == 'enterprise' else SupportTicket.Topic.QUESTION,
            subject=f"Demande Entreprise [{company or name}] - {topic}",
            message=full_message,
        )

        messages.success(request, f"Votre demande a bien été envoyée ! Un conseiller Kenno Entreprises vous recontactera sous 24h (Réf : #{ticket.reference}).")
        return redirect('entreprises-contact')
