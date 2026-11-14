"""
Formulaires pour l'espace recruteur web (Connexion, Inscription 3 étapes, Activation, Réinitialisation mot de passe).
"""
import re
from django import forms
from django.contrib.auth import authenticate as django_authenticate
from django.core.exceptions import ValidationError
from django.utils.translation import gettext_lazy as _

from kenno.accounts.models import User
from kenno.accounts.services import authenticate as kenno_authenticate
from kenno.companies.models import Company


def validate_luhn(siret: str) -> bool:
    """Valide l'algorithme de Luhn sur le numéro SIRET (14 chiffres)."""
    digits = [int(c) for c in siret if c.isdigit()]
    if len(digits) != 14:
        return False
    # La Poste a une exception où la somme modulo 5 == 0
    if siret.startswith('356000000'):
        return sum(digits) % 5 == 0
    total = 0
    for i, digit in enumerate(digits):
        if (len(digits) - i) % 2 == 0:
            doubled = digit * 2
            total += (doubled - 9) if doubled > 9 else doubled
        else:
            total += digit
    return total % 10 == 0


class RecruiterLoginForm(forms.Form):
    email = forms.EmailField(
        required=True,
        error_messages={'required': "L'adresse e-mail professionnelle est requise."}
    )
    password = forms.CharField(
        widget=forms.PasswordInput,
        required=True,
        error_messages={'required': 'Le mot de passe est requis.'}
    )
    remember_me = forms.BooleanField(required=False)

    def clean(self):
        cleaned_data = super().clean()
        email = cleaned_data.get('email')
        password = cleaned_data.get('password')

        if email and password:
            try:
                user = kenno_authenticate(email, password)
            except Exception as exc:
                raise ValidationError(str(exc))

            if user.role not in (User.Role.RECRUITER, User.Role.ADMIN):
                raise ValidationError("Ce compte est un compte candidat. Veuillez vous connecter sur l'espace candidat.")

            cleaned_data['user'] = user

        return cleaned_data


class RegisterStep1Form(forms.Form):
    """Étape 1 : Informations sur l'entreprise."""
    company_name = forms.CharField(
        max_length=160,
        required=True,
        error_messages={'required': "Le nom de l'entreprise est obligatoire."}
    )
    company_email = forms.EmailField(
        required=True,
        error_messages={'required': "L'adresse e-mail professionnelle est obligatoire."}
    )
    company_phone = forms.CharField(
        max_length=30,
        required=True,
        error_messages={'required': 'Le numéro de téléphone est obligatoire.'}
    )
    website = forms.URLField(required=False)
    size = forms.ChoiceField(
        choices=Company.Size.choices,
        required=True,
        error_messages={'required': "Veuillez sélectionner la taille de l'entreprise."}
    )
    industry = forms.CharField(
        max_length=120,
        required=True,
        error_messages={'required': "Le secteur d'activité est obligatoire."}
    )
    city_name = forms.CharField(
        max_length=120,
        required=True,
        error_messages={'required': 'La localisation (ville) est obligatoire.'}
    )
    accept_terms = forms.BooleanField(
        required=True,
        error_messages={'required': 'Vous devez accepter les conditions d’utilisation.'}
    )


class RegisterStep2Form(forms.Form):
    """Étape 2 : Responsable du compte recruteur."""
    first_name = forms.CharField(
        max_length=80,
        required=True,
        error_messages={'required': 'Le prénom est obligatoire.'}
    )
    last_name = forms.CharField(
        max_length=80,
        required=True,
        error_messages={'required': 'Le nom est obligatoire.'}
    )
    function_title = forms.CharField(
        max_length=120,
        required=True,
        error_messages={'required': 'La fonction est obligatoire.'}
    )
    manager_email = forms.EmailField(
        required=True,
        error_messages={'required': "L'adresse e-mail professionnelle est obligatoire."}
    )
    manager_phone = forms.CharField(
        max_length=30,
        required=True,
        error_messages={'required': 'Le numéro de téléphone est obligatoire.'}
    )
    locale = forms.ChoiceField(
        choices=[('fr', 'Français'), ('en', 'English')],
        initial='fr',
        required=False
    )

    def clean_manager_email(self):
        email = self.cleaned_data['manager_email'].strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise ValidationError("Un compte avec cette adresse e-mail existe déjà. Veuillez vous connecter.")
        return email


class RegisterStep3Form(forms.Form):
    """Étape 3 : Justificatif et SIRET."""
    # max_length généreux : l'utilisateur peut saisir le SIRET avec des espaces (cf. placeholder). La vérification
    # « 14 chiffres » se fait dans clean_siret APRÈS avoir retiré espaces et points — sinon un SIRET espacé
    # dépasse 14 caractères et le bouton « Créer mon compte » semble ne rien faire.
    siret = forms.CharField(
        max_length=20,
        required=True,
        error_messages={'required': 'Le numéro SIRET est obligatoire (14 chiffres).'}
    )
    # Non obligatoire au niveau du champ : la vue accepte aussi un document déjà fourni (conservé en session),
    # pour ne pas perdre le fichier quand un AUTRE champ est invalide.
    document = forms.FileField(required=False)
    attestation = forms.BooleanField(
        required=True,
        error_messages={'required': "Vous devez attester sur l'honneur l'exactitude des informations."}
    )

    def clean_siret(self):
        siret = self.cleaned_data['siret'].replace(' ', '').replace('.', '')
        if not siret.isdigit() or len(siret) != 14:
            raise ValidationError("Le numéro SIRET doit comporter exactement 14 chiffres.")
        # La clé de Luhn n'est pas bloquante : un administrateur vérifie le justificatif officiel. On la garde
        # seulement comme information (le format à 14 chiffres suffit pour soumettre le dossier).
        return siret

    def clean_document(self):
        doc = self.cleaned_data.get('document')
        if doc:
            max_size = 5 * 1024 * 1024  # 5 Mo
            if doc.size > max_size:
                raise ValidationError("Le fichier est trop volumineux (5 Mo maximum).")
            # Extensions acceptées
            allowed_exts = ('.pdf', '.jpg', '.jpeg', '.png')
            if not doc.name.lower().endswith(allowed_exts):
                raise ValidationError("Format non autorisé. Formats acceptés : PDF, JPG, PNG.")
        return doc


class ActivateAccountForm(forms.Form):
    """Activation du compte et création du mot de passe."""
    email = forms.EmailField(required=True)
    code = forms.CharField(
        max_length=6,
        min_length=6,
        required=True,
        error_messages={
            'required': 'Le code de vérification à 6 chiffres est obligatoire.',
            'min_length': 'Le code doit comporter 6 chiffres.',
            'max_length': 'Le code doit comporter 6 chiffres.'
        }
    )
    password = forms.CharField(
        widget=forms.PasswordInput,
        required=True,
        min_length=8,
        error_messages={'required': 'Le mot de passe est obligatoire.'}
    )
    password_confirm = forms.CharField(
        widget=forms.PasswordInput,
        required=True,
        error_messages={'required': 'La confirmation du mot de passe est obligatoire.'}
    )

    def clean_code(self):
        code = self.cleaned_data['code'].strip()
        if not code.isdigit():
            raise ValidationError("Le code doit être numérique.")
        return code

    def clean(self):
        cleaned_data = super().clean()
        pwd = cleaned_data.get('password')
        pwd_confirm = cleaned_data.get('password_confirm')

        if pwd and pwd_confirm:
            if pwd != pwd_confirm:
                raise ValidationError({'password_confirm': "Les mots de passe ne correspondent pas."})
            # Vérification des critères de sécurité
            if len(pwd) < 8:
                raise ValidationError({'password': "Le mot de passe doit comporter au moins 8 caractères."})
            if not re.search(r'[A-Z]', pwd):
                raise ValidationError({'password': "Le mot de passe doit comporter au moins une lettre majuscule."})
            if not re.search(r'[a-z]', pwd):
                raise ValidationError({'password': "Le mot de passe doit comporter au moins une lettre minuscule."})
            if not re.search(r'\d', pwd):
                raise ValidationError({'password': "Le mot de passe doit comporter au moins un chiffre."})
            if not re.search(r'[!@#$%^&*(),.?":{}|<>_\-+=/~`]', pwd):
                raise ValidationError({'password': "Le mot de passe doit comporter au moins un caractère spécial."})

        return cleaned_data


class ForgotPasswordForm(forms.Form):
    email = forms.EmailField(
        required=True,
        error_messages={'required': "Veuillez renseigner votre adresse e-mail."}
    )


class ResetPasswordConfirmForm(forms.Form):
    email = forms.EmailField(required=True)
    code = forms.CharField(max_length=6, min_length=6, required=True)
    password = forms.CharField(widget=forms.PasswordInput, min_length=8, required=True)
    password_confirm = forms.CharField(widget=forms.PasswordInput, required=True)

    def clean(self):
        cleaned_data = super().clean()
        p1 = cleaned_data.get('password')
        p2 = cleaned_data.get('password_confirm')
        if p1 and p2 and p1 != p2:
            raise ValidationError({'password_confirm': "Les mots de passe ne correspondent pas."})
        return cleaned_data


class RecruiterMFAForm(forms.Form):
    """Code à usage unique (6 chiffres) envoyé par e-mail à la connexion recruteur."""
    code = forms.CharField(
        max_length=6,
        min_length=6,
        required=True,
        error_messages={
            'required': 'Le code de sécurité à 6 chiffres est obligatoire.',
            'min_length': 'Le code doit comporter 6 chiffres.',
            'max_length': 'Le code doit comporter 6 chiffres.',
        },
    )

    def clean_code(self):
        code = self.cleaned_data['code'].strip()
        if not code.isdigit():
            raise ValidationError("Le code doit être composé de 6 chiffres.")
        return code
