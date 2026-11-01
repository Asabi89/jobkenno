import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings.dev')
django.setup()

from kenno.core.models import StoredFile

print('StoredFiles count:', StoredFile.objects.count())
for f in StoredFile.objects.order_by('-created_at')[:10]:
    print(f.id, f.original_name, f.purpose, f.created_at, f.owner.email if f.owner else 'None')

