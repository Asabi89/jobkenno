"""
Enregistrement Django Admin (/amios/) pour l'ensemble des modèles Kenno.
Donne au superutilisateur un contrôle complet (CRUD, recherche, filtres, permissions).
"""
from django.apps import apps
from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.contrib.auth.forms import UserChangeForm, UserCreationForm
from django.db import models

from kenno.accounts.models import User

admin.site.site_header = 'Kenno — Administration Django'
admin.site.site_title = 'Kenno Admin'
admin.site.index_title = 'Gestion complète de la plateforme'


class KennoUserCreationForm(UserCreationForm):
    class Meta(UserCreationForm.Meta):
        model = User
        fields = ('email', 'first_name', 'last_name', 'role', 'status')


class KennoUserChangeForm(UserChangeForm):
    class Meta(UserChangeForm.Meta):
        model = User
        fields = '__all__'


@admin.register(User)
class KennoUserAdmin(BaseUserAdmin):
    form = KennoUserChangeForm
    add_form = KennoUserCreationForm
    ordering = ('-created_at',)
    list_display = (
        'email',
        'first_name',
        'last_name',
        'role',
        'status',
        'is_staff',
        'is_superuser',
        'mfa_enabled',
        'created_at',
    )
    list_filter = ('role', 'status', 'is_staff', 'is_superuser', 'mfa_enabled')
    search_fields = ('email', 'first_name', 'last_name', 'phone')
    readonly_fields = ('last_login', 'created_at', 'updated_at')
    filter_horizontal = ('groups', 'user_permissions')

    fieldsets = (
        ('Identifiants', {'fields': ('email', 'password')}),
        ('Profil', {'fields': ('first_name', 'last_name', 'phone', 'locale', 'avatar')}),
        ('Rôle & statut', {'fields': ('role', 'status', 'suspended_reason', 'email_verified_at')}),
        ('Sécurité & MFA', {'fields': ('mfa_enabled', 'mfa_secret')}),
        ('Permissions Django', {'fields': ('is_staff', 'is_superuser', 'groups', 'user_permissions')}),
        ('Dates', {'fields': ('last_login', 'deletion_requested_at', 'deleted_at', 'created_at', 'updated_at')}),
    )
    add_fieldsets = (
        (
            None,
            {
                'classes': ('wide',),
                'fields': ('email', 'first_name', 'last_name', 'role', 'status', 'is_staff', 'is_superuser', 'password1', 'password2'),
            },
        ),
    )


def _build_default_admin(model):
    concrete_fields = [
        f for f in model._meta.fields
        if not isinstance(f, (models.TextField, models.BinaryField, models.JSONField))
    ]
    display = tuple(f.name for f in concrete_fields[:6]) or ('pk',)
    searchable = tuple(
        f.name for f in model._meta.fields
        if isinstance(f, (models.CharField, models.EmailField, models.SlugField))
    )[:4]
    filterable = tuple(
        f.name for f in model._meta.fields
        if f.choices or isinstance(f, models.BooleanField)
    )[:5]
    readonly = tuple(
        f.name for f in model._meta.fields
        if f.name in ('created_at', 'updated_at')
    )
    attrs = {
        'list_display': display,
        'list_per_page': 50,
    }
    if searchable:
        attrs['search_fields'] = searchable
    if filterable:
        attrs['list_filter'] = filterable
    if readonly:
        attrs['readonly_fields'] = readonly
    return type(f'{model.__name__}AutoAdmin', (admin.ModelAdmin,), attrs)


for app_config in apps.get_app_configs():
    if not app_config.name.startswith('kenno.'):
        continue
    for model in app_config.get_models():
        if model._meta.auto_created or admin.site.is_registered(model):
            continue
        admin.site.register(model, _build_default_admin(model))
