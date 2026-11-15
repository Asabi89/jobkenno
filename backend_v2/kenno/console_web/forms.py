"""
Formulaires pour la Console d'Administration Kenno.
"""
from django import forms
from django.contrib.auth.models import Group, Permission
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError

from kenno.accounts.models import User
from kenno.accounts.services import authenticate as kenno_authenticate


class AdminLoginForm(forms.Form):
    email = forms.EmailField(
        required=True,
        error_messages={'required': "L'adresse e-mail administrateur est requise."}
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

            if user.role != User.Role.ADMIN and not user.is_staff:
                raise ValidationError("Accès refusé. Ce compte ne dispose pas des droits d'administration.")

            cleaned_data['user'] = user

        return cleaned_data


class AdminMFAForm(forms.Form):
    code = forms.CharField(
        max_length=6,
        min_length=6,
        required=True,
        error_messages={
            'required': 'Le code de sécurité à 6 chiffres est obligatoire.',
            'min_length': 'Le code doit comporter 6 chiffres.',
            'max_length': 'Le code doit comporter 6 chiffres.'
        }
    )

    def clean_code(self):
        code = self.cleaned_data['code'].strip()
        if not code.isdigit():
            raise ValidationError("Le code doit être composé de 6 chiffres.")
        return code


class ConsoleUserCreateForm(forms.Form):
    email = forms.EmailField(max_length=254, required=True)
    first_name = forms.CharField(max_length=80, required=False)
    last_name = forms.CharField(max_length=80, required=False)
    phone = forms.CharField(max_length=30, required=False)
    locale = forms.ChoiceField(choices=[('fr', 'Français'), ('en', 'English')], initial='fr', required=False)
    role = forms.ChoiceField(choices=User.Role.choices, initial=User.Role.CANDIDATE)
    status = forms.ChoiceField(choices=User.Status.choices, initial=User.Status.ACTIVE)
    is_staff = forms.BooleanField(required=False)
    is_superuser = forms.BooleanField(required=False)
    verify_email = forms.BooleanField(required=False, initial=True)
    password1 = forms.CharField(widget=forms.PasswordInput, required=True, min_length=8)
    password2 = forms.CharField(widget=forms.PasswordInput, required=True)

    def clean_email(self):
        email = self.cleaned_data['email'].strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise ValidationError("Un compte existe déjà avec cette adresse e-mail.")
        return email

    def clean(self):
        cleaned = super().clean()
        p1, p2 = cleaned.get('password1'), cleaned.get('password2')
        if p1 and p2 and p1 != p2:
            self.add_error('password2', "Les deux mots de passe ne correspondent pas.")
        elif p1:
            try:
                validate_password(p1)
            except ValidationError as exc:
                self.add_error('password1', exc)
        return cleaned


class ConsoleUserEditForm(forms.ModelForm):
    groups = forms.ModelMultipleChoiceField(queryset=Group.objects.all().order_by('name'), required=False)
    user_permissions = forms.ModelMultipleChoiceField(
        queryset=Permission.objects.select_related('content_type').order_by('content_type__app_label', 'codename'),
        required=False,
    )

    class Meta:
        model = User
        fields = [
            'email', 'first_name', 'last_name', 'phone', 'locale',
            'role', 'status', 'suspended_reason',
            'is_staff', 'is_superuser', 'groups', 'user_permissions',
        ]

    def clean_email(self):
        email = self.cleaned_data['email'].strip().lower()
        if User.objects.filter(email__iexact=email).exclude(pk=self.instance.pk).exists():
            raise ValidationError("Cette adresse e-mail est déjà utilisée par un autre compte.")
        return email


class ConsoleUserPasswordForm(forms.Form):
    new_password1 = forms.CharField(widget=forms.PasswordInput, required=True, min_length=8)
    new_password2 = forms.CharField(widget=forms.PasswordInput, required=True)

    def __init__(self, user, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.target_user = user

    def clean(self):
        cleaned = super().clean()
        p1, p2 = cleaned.get('new_password1'), cleaned.get('new_password2')
        if p1 and p2 and p1 != p2:
            self.add_error('new_password2', "Les deux mots de passe ne correspondent pas.")
        elif p1:
            try:
                validate_password(p1, self.target_user)
            except ValidationError as exc:
                self.add_error('new_password1', exc)
        return cleaned
