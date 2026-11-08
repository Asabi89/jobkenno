"""
CV PDF généré depuis le profil (reportlab). Quatre modèles réellement différents :
- classic       une colonne sobre, lisible par les logiciels de tri (ATS) ;
- modern        bandeau de couleur + colonne latérale (compétences, langues, contact) ;
- compact       marges et interlignes resserrés, une page ;
- international titres en anglais, sans date de naissance ni photo.
Les expériences masquées par le candidat ne figurent jamais sur un CV.
"""
import io
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (BaseDocTemplate, Frame, FrameBreak, KeepTogether, NextPageTemplate, PageTemplate,
                                Paragraph, Spacer)

ACCENTS = {'classic': '#1F2430', 'modern': '#F5C518', 'compact': '#2F6FE4', 'international': '#16A34A'}
FR = {'experience': 'Expérience professionnelle', 'education': 'Formation', 'skills': 'Compétences',
      'languages': 'Langues', 'summary': 'Profil', 'present': 'aujourd’hui', 'contact': 'Contact'}
EN = {'experience': 'Work experience', 'education': 'Education', 'skills': 'Skills', 'languages': 'Languages',
      'summary': 'Profile', 'present': 'present', 'contact': 'Contact'}
MONTHS_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']


def _e(value):
    return escape(str(value or ''))


def _period(start, end, current, labels, english):
    months = MONTHS_EN if english else MONTHS_FR

    def fmt(d):
        return f'{months[d.month - 1]} {d.year}' if d else ''
    if not start:
        return fmt(end)
    return f"{fmt(start)} – {labels['present'] if current or not end else fmt(end)}"


def _styles(template):
    accent = colors.HexColor(ACCENTS.get(template, '#1F2430'))
    compact = template == 'compact'
    base = 9 if compact else 10
    return accent, {
        'name': ParagraphStyle('name', fontName='Helvetica-Bold', fontSize=20 if not compact else 17, leading=24,
                               textColor=colors.HexColor('#111111')),
        'headline': ParagraphStyle('headline', fontName='Helvetica', fontSize=12 if not compact else 10.5,
                                   leading=15, textColor=accent if template != 'modern' else colors.HexColor('#111111')),
        'meta': ParagraphStyle('meta', fontName='Helvetica', fontSize=base - 1, leading=base + 3,
                               textColor=colors.HexColor('#5B6170')),
        'h2': ParagraphStyle('h2', fontName='Helvetica-Bold', fontSize=base + 1.5, leading=base + 6,
                             spaceBefore=8 if compact else 12, spaceAfter=3,
                             textColor=accent if template != 'modern' else colors.HexColor('#111111')),
        'item': ParagraphStyle('item', fontName='Helvetica-Bold', fontSize=base, leading=base + 3),
        'body': ParagraphStyle('body', fontName='Helvetica', fontSize=base, leading=base + (3 if compact else 4)),
        'side': ParagraphStyle('side', fontName='Helvetica', fontSize=base - 0.5, leading=base + 3),
    }


def _content(profile):
    user = profile.user
    experiences = list(profile.experiences.filter(hidden=False).order_by('-current', '-start_date'))
    education = list(profile.education.order_by('-end_date', '-start_date'))
    skills = [s.name for s in profile.skills.exclude(kind='language').order_by('order', 'name')]
    languages = [f"{s.name}{' (' + s.language_level + ')' if s.language_level else ''}"
                 for s in profile.skills.filter(kind='language')]
    contact = [x for x in (user.email, user.phone, profile.city.name if profile.city_id else '',
                           profile.linkedin_url, profile.website_url) if x]
    return user, experiences, education, skills, languages, contact


def render_cv(profile, template='classic', headline='', language='fr', summary='', featured_skills=()):
    """`summary` / `featured_skills` : ciblage d'un CV pour une offre (accroche et compétences mises en tête)."""
    english = template == 'international' or language == 'en'
    labels = EN if english else FR
    accent, st = _styles(template)
    user, experiences, education, skills, languages, contact = _content(profile)
    title = headline or profile.headline
    summary = summary or profile.summary
    if featured_skills:
        first = [s for s in featured_skills if s in skills]
        skills = first + [s for s in skills if s not in first]

    def main_story():
        story = []
        if summary:
            story += [Paragraph(labels['summary'], st['h2']), Paragraph(_e(summary), st['body'])]
        if experiences:
            story.append(Paragraph(labels['experience'], st['h2']))
            for e in experiences:
                where = ' · '.join(x for x in (e.company, e.location or (e.city.name if e.city_id else '')) if x)
                block = [Paragraph(_e(e.title), st['item']),
                         Paragraph(_e(' — '.join(x for x in (where, _period(e.start_date, e.end_date, e.current,
                                                                              labels, english)) if x)), st['meta'])]
                if e.description:
                    block.append(Paragraph(_e(e.description).replace('\n', '<br/>'), st['body']))
                block.append(Spacer(1, 5))
                story.append(KeepTogether(block))
        if education:
            story.append(Paragraph(labels['education'], st['h2']))
            for ed in education:
                block = [Paragraph(_e(ed.degree), st['item']),
                         Paragraph(_e(' — '.join(x for x in (' · '.join(y for y in (ed.school, ed.field) if y),
                                                             _period(ed.start_date, ed.end_date, ed.in_progress,
                                                                     labels, english)) if x)), st['meta']),
                         Spacer(1, 4)]
                story.append(KeepTogether(block))
        return story

    buf = io.BytesIO()
    margin = 12 * mm if template == 'compact' else 18 * mm
    page_w, page_h = A4
    width, height = page_w - 2 * margin, page_h - 2 * margin
    doc = BaseDocTemplate(buf, pagesize=A4, leftMargin=margin, rightMargin=margin, topMargin=margin,
                          bottomMargin=margin, title=f'CV — {user.full_name}', author=user.full_name)
    header = [Paragraph(_e(user.full_name) or '—', st['name'])]
    if title:
        header.append(Paragraph(_e(title), st['headline']))

    def accent_rule(canvas, _doc):
        canvas.saveState()
        canvas.setFillColor(accent)
        canvas.rect(0, page_h - 4 * mm, page_w, 4 * mm, stroke=0, fill=1)
        canvas.restoreState()

    full = Frame(margin, margin, width, height, id='full', leftPadding=0, rightPadding=0)
    if template == 'modern':
        band_h = 30 * mm
        side_w = width * 0.31
        gap = 7 * mm

        def band(canvas, _doc):
            canvas.saveState()
            canvas.setFillColor(accent)
            canvas.rect(0, page_h - band_h, page_w, band_h, stroke=0, fill=1)
            canvas.setFillColor(colors.HexColor('#111111'))
            canvas.setFont('Helvetica-Bold', 20)
            canvas.drawString(margin, page_h - 14 * mm, user.full_name or '—')
            if title:
                canvas.setFont('Helvetica', 12)
                canvas.drawString(margin, page_h - 21 * mm, title[:90])
            canvas.setStrokeColor(colors.HexColor('#E5E7EB'))
            canvas.line(margin + side_w + gap / 2, margin, margin + side_w + gap / 2, page_h - band_h - 6 * mm)
            canvas.restoreState()

        top = height - band_h + margin - 6 * mm
        side_frame = Frame(margin, margin, side_w, top, id='side', leftPadding=0, rightPadding=0)
        main_frame = Frame(margin + side_w + gap, margin, width - side_w - gap, top, id='main', leftPadding=0,
                           rightPadding=0)
        doc.addPageTemplates([PageTemplate(id='first', frames=[side_frame, main_frame], onPage=band),
                              PageTemplate(id='rest', frames=[full])])
        side = []
        if contact:
            side += [Paragraph(labels['contact'], st['h2'])] + [Paragraph(_e(c), st['side']) for c in contact]
        if skills:
            side += [Paragraph(labels['skills'], st['h2'])] + [Paragraph('• ' + _e(s), st['side']) for s in skills]
        if languages:
            side += [Paragraph(labels['languages'], st['h2'])] + [Paragraph(_e(l), st['side']) for l in languages]
        story = side + [FrameBreak(), NextPageTemplate('rest')] + main_story()
    else:
        doc.addPageTemplates([PageTemplate(id='cv', frames=[full], onPage=accent_rule)])
        story = header + [Paragraph(_e(' · '.join(contact)), st['meta']), Spacer(1, 4)]
        story += main_story()
        if skills:
            story += [Paragraph(labels['skills'], st['h2']), Paragraph(_e(' · '.join(skills)), st['body'])]
        if languages:
            story += [Paragraph(labels['languages'], st['h2']), Paragraph(_e(' · '.join(languages)), st['body'])]
    doc.build(story)
    return buf.getvalue()
