import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings.dev')
django.setup()

from kenno.core.models import StoredFile
from kenno.core import files
from kenno.candidates.extraction import extract_text, read_cv

f = StoredFile.objects.filter(original_name='test_cv.pdf').first()
if f:
    data = files.open_file(f).read()
    print('Size:', len(data))
    text, _ = extract_text(data, 'application/pdf')
    print('=== TEXT FROM test_cv.pdf (first 1000 chars) ===')
    print(text[:1000])
    parsed, method, _ = read_cv(data, 'application/pdf')
    print('=== PARSED RESULT ===')
    print('First/Last:', parsed.get('first_name'), parsed.get('last_name'))
    print('Headline:', parsed.get('headline'))
    print('Skills:', [s['name'] for s in parsed.get('skills', [])])
    print('Exps:', [(e.get('title'), e.get('company')) for e in parsed.get('experiences', [])])
    print('Edu:', [(ed.get('degree'), ed.get('school')) for ed in parsed.get('education', [])])
else:
    print('test_cv.pdf not found')
