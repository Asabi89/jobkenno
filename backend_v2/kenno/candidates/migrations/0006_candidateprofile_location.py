from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('candidates', '0005_cv_targeting')]

    operations = [
        migrations.AddField(
            model_name='careerpreferences',
            name='country',
            field=models.CharField(blank=True, max_length=2),
        ),
        migrations.AddField(
            model_name='careerpreferences',
            name='city_text',
            field=models.CharField(blank=True, max_length=160),
        ),
        migrations.AddField(
            model_name='candidateprofile',
            name='country',
            field=models.CharField(blank=True, max_length=2),
        ),
        migrations.AddField(
            model_name='candidateprofile',
            name='postal_code',
            field=models.CharField(blank=True, max_length=24),
        ),
    ]
