import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';

import { canonicalLevel } from '@/features/onboarding/levels';
import { ApiError, apiClient, apiOrigin } from '@/shared/api';
import { store } from '@/shared/storage';

export type BackendSkill = {
  id: string;
  tab: 'tech' | 'soft' | 'lang';
  name: string;
  level: number; // 1: Débutant, 2: Intermédiaire, 3: Avancé, 4: Expert
  logo_url?: string | null;
};

export type BackendSkillDefinition = {
  id: number;
  name: string;
  slug: string;
  tab: 'tech' | 'soft' | 'lang';
  category: string;
  logo_url: string | null;
  popular: boolean;
};

export type BackendExperience = {
  id: string;
  title: string;
  company: string;
  logo?: string;
  place?: string;
  type?: string;
  start?: string;
  end?: string;
  text?: string;
  skills?: string[];
  hidden?: boolean;
  order?: number;
};

export type BackendEducation = {
  id: string;
  degree: string;
  school?: string;
  field?: string;
  level?: string;
  place?: string;
  start?: string;
  end?: string;
  text?: string;
  order?: number;
};

export type BackendCV = {
  id: string;
  name: string;
  title?: string;
  file?: any;
  size?: string;
  is_main: boolean;
  created_at: string;
};

export type ExtractedCvResponse = {
  success: boolean;
  filename: string;
  size: string;
  data: {
    first_name: string;
    last_name: string;
    full_name: string;
    email: string;
    phone: string;
    city: string;
    headline: string;
    summary: string;
    experience_level: 'debutant' | 'intermediaire' | 'confirme' | 'expert' | string;
    skills: string[];
    soft_skills: string[];
    languages: string[];
    experiences: Array<{
      title: string;
      company: string;
      dates: string;
      location?: string;
      description: string;
      start?: string;
      end?: string | null;
      current?: boolean;
      skills?: string[];
    }>;
    education: Array<{
      degree: string;
      school_or_field: string;
      year?: string;
      school?: string;
      field?: string;
      level?: string;
      start?: string;
      end?: string;
    }>;
    links: {
      linkedin?: string;
      github?: string;
      portfolio?: string;
    };
    raw_char_count?: number;
    method?: string;
  };
};

export type BackendLetter = {
  id: string;
  title: string;
  company?: string;
  job?: string;
  content: string;
  created_at: string;
};

export type BackendPreferences = {
  desired_roles?: string[];
  contract_types?: string[];
  locations?: string[];
  min_salary?: number;
  currency?: string;
  remote_preference?: string;
  availability?: string;
};

export type BackendSettings = {
  notification_new_offers?: boolean;
  notification_messages?: boolean;
  notification_application_status?: boolean;
  visibility?: string;
};

export type BackendProfileOverview = {
  user: {
    id: string;
    email: string;
    first_name: string;
    last_name: string;
    phone?: string;
    avatar?: string;
    role?: string;
    bio?: string;
    headline?: string;
  };
  completion: number;
  education: BackendEducation[];
  experiences: BackendExperience[];
  skills: BackendSkill[];
  main_cv?: BackendCV | null;
  preferences?: BackendPreferences | null;
};

export const LEVEL_MAP: Record<string, number> = {
  'Débutant': 1,
  'Intermédiaire': 2,
  'Avancé': 3,
  'Expert': 4,
};

export const LEVEL_NAMES: Record<number, string> = {
  1: 'Débutant',
  2: 'Intermédiaire',
  3: 'Avancé',
  4: 'Expert',
};

export type PickedCvFile = {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
  file?: any;
};

const CV_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'text/plain',
];

function normalizeMonthStr(val?: string | null): string | null {
  if (!val) return null;
  const v = String(val).trim();
  if (/^\d{4}-\d{2}$/.test(v)) return v;
  if (/^\d{4}$/.test(v)) return `${v}-01`;
  const m = v.match(/(19\d{2}|20\d{2})(?:-(\d{2}))?/);
  return m ? `${m[1]}-${m[2] || '01'}` : null;
}

function mapEmploymentTypeToBackend(uiType?: string): string {
  const t = (uiType || '').toLowerCase();
  if (t.includes('alternance')) return 'apprenticeship';
  if (t.includes('stage')) return 'internship';
  if (t.includes('freelance')) return 'freelance';
  if (t.includes('cdd') || t.includes('intérim')) return 'temporary';
  if (t.includes('partiel')) return 'part_time';
  return 'full_time';
}

function mapEmploymentTypeFromBackend(bType?: string): string {
  if (bType === 'apprenticeship') return 'Alternance';
  if (bType === 'internship') return 'Stage';
  if (bType === 'freelance') return 'Freelance';
  if (bType === 'temporary') return 'CDD';
  if (bType === 'part_time') return 'CDI';
  if (bType === 'full_time') return 'CDI';
  return bType || 'CDI';
}

function mapEduLevelToBackend(uiLevel?: string): string {
  const l = (uiLevel || '').toLowerCase();
  if (l.includes('doctorat') || l.includes('8')) return 'bac8';
  if (l.includes('5') || l.includes('master') || l.includes('ingénieur')) return 'bac5';
  if (l.includes('3') || l.includes('licence') || l.includes('bachelor')) return 'bac3';
  if (l.includes('2') || l.includes('bts') || l.includes('dut')) return 'bac2';
  if (l.includes('bac')) return 'bac';
  return 'bac5';
}

function mapEduLevelFromBackend(bLevel?: string): string {
  if (bLevel === 'bac8') return 'Doctorat';
  if (bLevel === 'bac5') return 'Bac+5 (Master, Ingénieur)';
  if (bLevel === 'bac3') return 'Bac+3 (Licence, Bachelor)';
  if (bLevel === 'bac2') return 'Bac+2 (BTS, DUT)';
  if (bLevel === 'bac') return 'Bac';
  return bLevel || 'Bac+5 (Master, Ingénieur)';
}

export const profileApi = {
  /** Sélecteur de fichier CV cross-platform (Web DOM input + Mobile DocumentPicker) */
  async pickCvFile(): Promise<PickedCvFile | null> {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept =
          '.pdf,.doc,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword,text/plain';
        input.style.position = 'fixed';
        input.style.left = '-9999px';
        document.body.appendChild(input);
        const cleanup = () => {
          setTimeout(() => {
            if (input.parentNode) input.parentNode.removeChild(input);
          }, 500);
        };
        input.addEventListener('change', () => {
          const fileObj = input.files && input.files[0];
          cleanup();
          if (!fileObj) return resolve(null);
          const blobUrl = URL.createObjectURL(fileObj);
          resolve({
            uri: blobUrl,
            name: fileObj.name,
            size: fileObj.size,
            mimeType: fileObj.type || 'application/pdf',
            file: fileObj,
          });
        });
        input.addEventListener('cancel', () => {
          cleanup();
          resolve(null);
        });
        input.click();
      });
    }

    const res = await DocumentPicker.getDocumentAsync({
      type: CV_MIME_TYPES,
      copyToCacheDirectory: true,
      base64: false,
    });
    if (res.canceled || !res.assets?.length) return null;
    const f = res.assets[0];
    return {
      uri: f.uri,
      name: f.name || 'Mon_CV.pdf',
      size: f.size ?? 0,
      mimeType: f.mimeType || 'application/pdf',
      file: (f as any).file,
    };
  },

  /** Synthèse globale du profil candidat connecté */
  async getProfile(): Promise<any> {
    return apiClient.get<any>('/me/profile/', undefined, { auth: true });
  },

  /** Synchronise toutes les données du profil depuis PostgreSQL vers le store local */
  async syncAllProfileToStore(): Promise<void> {
    try {
      const [prof, cvs, exps, edus, skills, prefs] = await Promise.all([
        this.getProfile().catch(() => null),
        this.getCVs().catch(() => null),
        this.getExperiences().catch(() => null),
        this.getEducation().catch(() => null),
        this.getSkills().catch(() => null),
        this.getPreferences().catch(() => null),
      ]);

      if (prof) {
        const ident = prof.identity || prof.user || {};
        const cityStr =
          (typeof prof.city === 'object' && prof.city?.name ? prof.city.name : typeof prof.city === 'string' ? prof.city : '') ||
          prof.address ||
          '';
        const curProfile = store.get<Record<string, any>>('profile', {});
        const curUser = store.get<Record<string, any>>('user', {});
        const nextProfile = {
          ...curProfile,
          firstName: ident.first_name ?? curProfile.firstName ?? '',
          lastName: ident.last_name ?? curProfile.lastName ?? '',
          email: ident.email || curProfile.email || '',
          phone: ident.phone ?? curProfile.phone ?? '',
          city: cityStr || curProfile.city || '',
          headline: prof.headline || curProfile.headline || '',
          about: prof.summary || curProfile.about || '',
          country: prof.country ?? curProfile.country ?? '',
          zip: prof.postal_code ?? curProfile.zip ?? '',
          linkedin: prof.linkedin_url ?? curProfile.linkedin ?? '',
          website: prof.website_url ?? curProfile.website ?? '',
          birth: prof.birth_date === null ? '' : prof.birth_date ?? curProfile.birth ?? '',
          gender: prof.gender || curProfile.gender || '',
          completion: prof.completion ?? curProfile.completion ?? 0,
        };
        store.set('profile', nextProfile);
        store.set('user', {
          ...curUser,
          firstName: nextProfile.firstName,
          lastName: nextProfile.lastName,
          first_name: nextProfile.firstName,
          last_name: nextProfile.lastName,
          email: nextProfile.email,
          phone: nextProfile.phone,
          city: nextProfile.city,
        });
      }

      if (Array.isArray(cvs) && cvs.length > 0) {
        const mappedCvs = cvs.map((b: any) => {
          const rawName = b.file?.name || b.title || b.name || 'Mon_CV.pdf';
          const rawSize = b.file?.size ? `${Math.max(1, Math.round(b.file.size / 1024))} Ko` : b.size || '—';
          const fmt = (b.file?.format || rawName.split('.').pop() || 'PDF').toUpperCase();
          return {
            id: String(b.id),
            name: rawName,
            date: b.updated_at ? b.updated_at.slice(0, 10) : b.created_at ? b.created_at.slice(0, 10) : "Aujourd'hui",
            size: rawSize,
            lang: b.language === 'en' ? 'Anglais' : 'Français',
            format: fmt === 'DOC' ? 'DOCX' : fmt,
            kind: b.kind || 'uploaded',
            template: b.template || undefined,
            headline: b.headline || undefined,
            target: b.target_job?.id || undefined,
          };
        });
        store.set('cvList', mappedCvs);
        const mainItem = cvs.find((b: any) => b.is_main) || mappedCvs[0];
        if (mainItem) {
          store.set('mainCv', String(mainItem.id));
          store.set('cvImported', { name: mappedCvs[0].name, size: mappedCvs[0].size });
        }
      }

      if (Array.isArray(exps) && exps.length > 0) {
        store.set('experiences', exps);
        store.set(
          'extractedExperiences',
          exps.map((e) => ({
            title: e.title,
            company: e.company,
            dates: `${e.start} – ${e.end || "Aujourd'hui"}`,
            location: e.place,
            description: e.text,
            start: e.start,
            end: e.end,
            current: !e.end,
          }))
        );
      }

      if (Array.isArray(edus) && edus.length > 0) {
        store.set('education', edus);
        store.set(
          'extractedEducation',
          edus.map((ed) => ({
            degree: ed.degree,
            school: ed.school,
            school_or_field: [ed.school, ed.field].filter(Boolean).join(' · '),
            level: ed.level,
            start: ed.start,
            end: ed.end,
          }))
        );
      }

      if (Array.isArray(skills) && skills.length > 0) {
        const techTuples: [string, string, string?][] = [];
        const softTuples: [string, string, string?][] = [];
        const langTuples: [string, string, string?][] = [];
        const allSkillNames: string[] = [];

        for (const s of skills) {
          const tup: [string, string, string?] = [
            s.name,
            LEVEL_NAMES[s.level] || 'Avancé',
            s.logo_url || undefined,
          ];
          if (s.tab === 'lang') {
            langTuples.push(tup);
          } else if (s.tab === 'soft') {
            softTuples.push(tup);
            allSkillNames.push(s.name);
          } else {
            techTuples.push(tup);
            allSkillNames.push(s.name);
          }
        }
        if (techTuples.length > 0) store.set('skills:tech', techTuples);
        if (softTuples.length > 0) store.set('skills:soft', softTuples);
        if (langTuples.length > 0) store.set('skills:lang', langTuples);
        if (allSkillNames.length > 0) {
          store.set('skills', allSkillNames);
          store.set('extracted', allSkillNames);
        }
      }

      if (prefs) {
        const curCareer = store.get<Record<string, any>>('careerPrefs', {});
        const roles = Array.isArray(prefs.keywords) && prefs.keywords.length > 0
          ? prefs.keywords
          : Array.isArray(prefs.occupations) && prefs.occupations.length > 0
            ? prefs.occupations.map((o: any) => o.label || o.code).filter(Boolean)
            : curCareer.roles || [];
        store.set('careerPrefs', {
          ...curCareer,
          roles: roles.length > 0 ? roles : curCareer.roles || [],
          city: prefs.city?.name || prefs.city_text || curCareer.city || '',
          country: prefs.country || curCareer.country || '',
          radius: typeof prefs.radius_km === 'number' ? prefs.radius_km : curCareer.radius ?? 30,
        });
      }
    } catch {
      // ignore offline errors
    }
  },

  /** Applique immédiatement le résultat d'extraction d'un CV dans tous les stores de l'application */
  applyExtractedCvToStore(
    result: ExtractedCvResponse & { cv?: BackendCV; extractionId?: string },
    fileInfo: { name: string; sizeDisplay: string; uri?: string }
  ): void {
    const data = result?.data || ({} as any);
    const extractedSkills = Array.isArray(data.skills) ? data.skills : [];
    const extractedSoft = Array.isArray(data.soft_skills) ? data.soft_skills : [];
    const extractedLangs = Array.isArray(data.languages) ? data.languages : [];
    const extractedExps = Array.isArray(data.experiences) ? data.experiences : [];
    const extractedEdu = Array.isArray(data.education) ? data.education : [];
    // Niveau d'expérience : code backend (student/junior/mid/senior/expert), normalisé, repli « mid ».
    const detectedLevel = canonicalLevel(String(data.experience_level || '')) || 'mid';

    const cvData = {
      name: fileInfo.name,
      size: fileInfo.sizeDisplay,
      skillsCount: extractedSkills.length + extractedSoft.length,
      expsCount: extractedExps.length,
      level: detectedLevel,
      headline: data.headline || '',
    };
    store.set('cvImported', cvData);
    store.set('level', detectedLevel);
    store.set('extractedHeadline', data.headline || '');
    store.set('extractedSummary', data.summary || '');

    // Identité & Profil
    const curProfile = store.get<Record<string, any>>('profile', {});
    const curUser = store.get<Record<string, any>>('user', {});
    const nextFirstName =
      data.first_name && (!curProfile.firstName || curProfile.firstName === 'Candidat')
        ? data.first_name
        : curProfile.firstName || data.first_name || '';
    const nextLastName = data.last_name || curProfile.lastName || '';
    const nextPhone = data.phone || curProfile.phone || '';
    const nextCity = data.city || curProfile.city || '';
    const nextLinkedin = data.links?.linkedin
      ? data.links.linkedin.startsWith('http')
        ? data.links.linkedin
        : `https://${data.links.linkedin}`
      : curProfile.linkedin || '';
    const nextWebsite = data.links?.portfolio
      ? data.links.portfolio.startsWith('http')
        ? data.links.portfolio
        : `https://${data.links.portfolio}`
      : curProfile.website || '';

    const updatedProfile = {
      ...curProfile,
      firstName: nextFirstName,
      lastName: nextLastName,
      phone: nextPhone,
      city: nextCity,
      headline: data.headline || curProfile.headline || '',
      about: data.summary || curProfile.about || '',
      linkedin: nextLinkedin,
      website: nextWebsite,
    };
    store.set('profile', updatedProfile);
    store.set('user', {
      ...curUser,
      firstName: nextFirstName || curUser.firstName,
      lastName: nextLastName || curUser.lastName,
      first_name: nextFirstName || curUser.first_name,
      last_name: nextLastName || curUser.last_name,
      phone: nextPhone || curUser.phone,
      city: nextCity || curUser.city,
    });
    if (nextFirstName) store.set('firstName', nextFirstName);
    if (nextLastName) store.set('lastName', nextLastName);
    if (nextCity) store.set('city', nextCity);
    store.set('extractedCandidate', {
      firstName: data.first_name || nextFirstName,
      lastName: data.last_name || nextLastName,
      email: data.email || curProfile.email || '',
      phone: data.phone || nextPhone,
      city: data.city || nextCity,
      headline: data.headline || '',
      summary: data.summary || '',
    });

    // Compétences (Format tuple [name, levelLabel, logo_url?] attendu par CompetencesScreen)
    const allSkills = Array.from(new Set([...extractedSkills, ...extractedSoft]));
    if (allSkills.length > 0) {
      store.set('extracted', allSkills);
      store.set('skills', allSkills);
    }
    if (extractedSkills.length > 0) {
      const techTuples: [string, string][] = extractedSkills.map((name: string) => [name, 'Avancé']);
      store.set('skills:tech', techTuples);
    }
    if (extractedSoft.length > 0) {
      const softTuples: [string, string][] = extractedSoft.map((name: string) => [name, 'Avancé']);
      store.set('skills:soft', softTuples);
    }
    if (extractedLangs.length > 0) {
      const langTuples: [string, string][] = extractedLangs.map((rawLang: string) => {
        const cleanName = String(rawLang).replace(/\s*\(.*\)$/, '').trim();
        const isNativeOrFluent = /native|natif|c1|c2|courant|bilingue/i.test(String(rawLang));
        return [cleanName, isNativeOrFluent ? 'Expert' : 'Avancé'];
      });
      store.set('skills:lang', langTuples);
    }

    // Expériences (Format exact attendu par ExperiencesScreen)
    const toYm = (v?: string | null, fallback = '2023-01') => {
      if (!v) return fallback;
      const m = String(v).match(/(19\d{2}|20\d{2})(?:-(\d{2}))?/);
      return m ? `${m[1]}-${m[2] || '01'}` : fallback;
    };
    if (extractedExps.length > 0) {
      store.set('extractedExperiences', extractedExps);
      store.set(
        'experiences',
        extractedExps.map((e: any, idx: number) => ({
          id: `exp-cv-${Date.now()}-${idx}`,
          title: e.title || 'Poste',
          company: e.company || 'Entreprise',
          logo: '',
          place: e.location || data.city || nextCity || 'France',
          type: 'CDI',
          start: toYm(e.start, '2023-01'),
          end: e.current ? '' : toYm(e.end, '2024-06'),
          text: e.description || '',
          skills: extractedSkills.slice(0, 4),
        }))
      );
    }

    // Formations (Format exact attendu par FormationScreen)
    if (extractedEdu.length > 0) {
      store.set('extractedEducation', extractedEdu);
      store.set(
        'education',
        extractedEdu.map((ed: any, idx: number) => ({
          id: `edu-cv-${Date.now()}-${idx}`,
          degree: ed.degree || 'Formation',
          school: ed.school || ed.school_or_field || 'Établissement',
          field: ed.field || '',
          level: mapEduLevelFromBackend(ed.level),
          place: data.city || nextCity || 'France',
          start: toYm(ed.start, '2021-09'),
          end: ed.end ? toYm(ed.end, '2023-06') : '',
          text: '',
        }))
      );
    }

    // Préférences de carrière (Métier visé pré-rempli si vide)
    if (data.headline || nextCity) {
      const curPrefs = store.get<Record<string, any>>('careerPrefs', {});
      const roles = Array.isArray(curPrefs.roles) && curPrefs.roles.length > 0
        ? curPrefs.roles
        : data.headline
          ? [data.headline]
          : [];
      store.set('careerPrefs', {
        ...curPrefs,
        roles,
        city: curPrefs.city || nextCity || 'Paris',
        radius: curPrefs.radius ?? 30,
      });
    }

    // Liste des CVs
    const ext = (fileInfo.name.split('.').pop() || 'PDF').toUpperCase();
    const fmt = (ext === 'DOC' ? 'DOCX' : ['PDF', 'DOCX', 'TXT'].includes(ext) ? ext : 'PDF') as 'PDF' | 'DOCX' | 'TXT';
    const cvId = result?.cv?.id ? String(result.cv.id) : `cv${Date.now()}`;
    const newCvItem = {
      id: cvId,
      name: fileInfo.name,
      date: new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }),
      size: fileInfo.sizeDisplay,
      lang: 'Français',
      format: fmt,
      kind: 'uploaded' as const,
      localUri: fileInfo.uri,
      headline: data.headline || undefined,
    };
    const prevList = (store.get<any[]>('cvList', []) || []).filter(
      (c) => c && c.id !== cvId && c.name !== fileInfo.name
    );
    store.set('cvList', [newCvItem, ...prevList]);
    store.set('mainCv', cvId);
  },

  /** Mise à jour de l'identité (/me/) et du profil candidat (/me/profile/) */
  async updateProfile(data: {
    firstName?: string;
    lastName?: string;
    phone?: string;
    birth?: string;
    gender?: string;
    situation?: string;
    linkedin?: string;
    website?: string;
    headline?: string;
    summary?: string;
    address?: string;
    country?: string;
    postalCode?: string;
    clearCity?: boolean;
  }): Promise<any> {
    const userPayload: Record<string, any> = {};
    if (data.firstName !== undefined) userPayload.first_name = data.firstName.trim();
    if (data.lastName !== undefined) userPayload.last_name = data.lastName.trim();
    if (data.phone !== undefined) userPayload.phone = data.phone.trim();
    if (Object.keys(userPayload).length > 0) {
      await apiClient.patch('/me/account/', userPayload, { auth: true });
    }

    const sitMap: Record<string, string> = {
      'Étudiant(e)': 'student',
      'En recherche d’emploi': 'job_seeker',
      'En poste': 'employed',
      'En alternance': 'apprentice',
      'En reconversion': 'job_seeker',
      'Freelance': 'freelance',
    };
    const profPayload: Record<string, any> = {};
    if (data.headline !== undefined) profPayload.headline = data.headline.trim().slice(0, 160);
    if (data.summary !== undefined) profPayload.summary = data.summary.trim();
    if (data.gender !== undefined) profPayload.gender = data.gender;
    if (data.situation !== undefined) profPayload.situation = sitMap[data.situation] || 'other';
    if (data.birth === '') profPayload.birth_date = null;
    else if (data.birth && /^\d{4}-\d{2}-\d{2}$/.test(data.birth)) profPayload.birth_date = data.birth;
    if (data.address !== undefined) profPayload.address = data.address;
    if (data.country !== undefined) profPayload.country = data.country;
    if (data.postalCode !== undefined) profPayload.postal_code = data.postalCode;
    if (data.clearCity) profPayload.city = null;
    if (data.linkedin !== undefined) {
      const ln = data.linkedin.trim();
      profPayload.linkedin_url = ln ? (ln.startsWith('http') ? ln : `https://${ln}`) : '';
    }
    if (data.website !== undefined) {
      const wb = data.website.trim();
      profPayload.website_url = wb ? (wb.startsWith('http') ? wb : `https://${wb}`) : '';
    }
    if (Object.keys(profPayload).length > 0) {
      return apiClient.patch('/me/profile/', profPayload, { auth: true });
    }
    return null;
  },

  // ----------------------------------------------------------- Compétences
  async getSkills(tab?: 'tech' | 'soft' | 'lang'): Promise<BackendSkill[]> {
    const res = await apiClient.get<any[] | { results: any[] }>('/me/skills/', undefined, { auth: true });
    const rawList = Array.isArray(res) ? res : res.results || [];
    const list: BackendSkill[] = rawList.map((s: any) => {
      const kind = s.tab || s.kind || 'tech';
      const mappedTab: 'tech' | 'soft' | 'lang' =
        kind === 'language' || kind === 'lang' ? 'lang' : kind === 'soft' ? 'soft' : 'tech';
      let lvl = typeof s.level === 'number' ? s.level : 3;
      if (!s.level && s.language_level) {
        lvl = s.language_level === 'native' || s.language_level === 'C2' ? 4 : s.language_level === 'C1' || s.language_level === 'B2' ? 3 : 2;
      }
      return {
        id: String(s.id),
        tab: mappedTab,
        name: s.name,
        level: lvl,
        logo_url: s.logo_url || null,
      };
    });
    return tab ? list.filter((s) => s.tab === tab) : list;
  },

  /**
   * Analyse réelle des compétences : forces, lacunes et taux de couverture calculés côté serveur
   * à partir des offres que le candidat vise. Rien n'est inventé (cf. /me/skills/analysis/).
   */
  async getSkillAnalysis(): Promise<{
    profile_ready: boolean;
    jobs_considered: number;
    coverage: number | null;
    strengths: { label: string; count: number }[];
    gaps: { label: string; count: number }[];
  }> {
    return apiClient.get('/me/skills/analysis/', undefined, { auth: true });
  },

  /** Recherche et suggestions de compétences dans le catalogue serveur */
  async searchSkills(query: string = '', tab?: 'tech' | 'soft' | 'lang'): Promise<BackendSkillDefinition[]> {
    const queryParams = new URLSearchParams();
    if (query) queryParams.append('q', query);
    if (tab) queryParams.append('kind', tab === 'lang' ? 'language' : tab);
    const qs = queryParams.toString();
    const endpoint = `/catalog/skills/${qs ? `?${qs}` : ''}`;
    const res = await apiClient.get<BackendSkillDefinition[] | { results: BackendSkillDefinition[] }>(endpoint, undefined, { auth: false });
    return Array.isArray(res) ? res : res.results || [];
  },

  async addSkill(
    nameOrObj: string | { name: string; kind?: string; level?: number },
    tab: 'tech' | 'soft' | 'lang' = 'tech',
    level = 3
  ): Promise<BackendSkill> {
    const name = typeof nameOrObj === 'string' ? nameOrObj : nameOrObj.name;
    const resolvedTab: 'tech' | 'soft' | 'lang' =
      typeof nameOrObj === 'object' && nameOrObj.kind
        ? nameOrObj.kind === 'language' || nameOrObj.kind === 'lang'
          ? 'lang'
          : nameOrObj.kind === 'soft'
            ? 'soft'
            : 'tech'
        : tab;
    const resolvedLevel = typeof nameOrObj === 'object' && typeof nameOrObj.level === 'number' ? nameOrObj.level : level;
    const isLang = resolvedTab === 'lang';
    const payload: Record<string, any> = isLang
      ? {
          name,
          kind: 'language',
          language_level: resolvedLevel >= 4 ? 'C2' : resolvedLevel === 3 ? 'C1' : resolvedLevel === 2 ? 'B1' : 'A2',
        }
      : {
          name,
          kind: resolvedTab,
          level: resolvedLevel,
        };
    const s = await apiClient.post<any>('/me/skills/', payload, { auth: true });
    return {
      id: String(s.id),
      tab: resolvedTab,
      name: s.name || name,
      level: resolvedLevel,
      logo_url: s.logo_url || null,
    };
  },

  async ensureSkill(skill: { name: string; kind: string; level: number }): Promise<void> {
    try {
      await this.addSkill(skill);
    } catch (error) {
      // The skill may already have been added by CV extraction.
      if (!(error instanceof ApiError && error.status === 409 && error.code === 'conflict')) throw error;
    }
  },

  async updateSkill(id: string, data: Partial<BackendSkill>): Promise<BackendSkill> {
    const payload: Record<string, any> = {};
    if (data.tab === 'lang' && data.level) {
      payload.language_level = data.level >= 4 ? 'C2' : data.level === 3 ? 'C1' : data.level === 2 ? 'B1' : 'A2';
    } else if (data.level !== undefined) {
      payload.level = data.level;
    }
    return apiClient.patch<BackendSkill>(`/me/skills/${id}/`, payload, { auth: true });
  },

  async deleteSkill(id: string): Promise<void> {
    return apiClient.delete(`/me/skills/${id}/`, { auth: true });
  },

  // ----------------------------------------------------------- Expériences
  async getExperiences(): Promise<BackendExperience[]> {
    const res = await apiClient.get<any[] | { results: any[] }>('/me/experiences/', undefined, { auth: true });
    const rawList = Array.isArray(res) ? res : res.results || [];
    return rawList.map((e: any) => ({
      id: String(e.id),
      title: e.title || 'Poste',
      company: e.company || '',
      logo: e.logo || '',
      place: e.location || e.place || e.city?.name || 'France',
      type: mapEmploymentTypeFromBackend(e.employment_type || e.type),
      start: e.start || '2023-01',
      end: e.current ? '' : e.end || '',
      text: e.description || e.text || '',
      skills: Array.isArray(e.skills)
        ? e.skills.map((sk: any) => (typeof sk === 'string' ? sk : sk?.name || '')).filter(Boolean)
        : [],
      hidden: Boolean(e.hidden),
      order: e.order,
    }));
  },

  async addExperience(data: Omit<BackendExperience, 'id'>): Promise<BackendExperience> {
    const start = normalizeMonthStr(data.start) || '2023-01';
    const end = data.end ? normalizeMonthStr(data.end) : null;
    const payload: Record<string, any> = {
      title: data.title,
      company: data.company || '',
      location: data.place || '',
      employment_type: mapEmploymentTypeToBackend(data.type),
      start,
      end,
      current: !end,
      description: data.text || '',
      hidden: Boolean(data.hidden),
    };
    const e = await apiClient.post<any>('/me/experiences/', payload, { auth: true });
    return {
      ...data,
      id: String(e.id),
      start: e.start || start,
      end: e.current ? '' : e.end || end || '',
    };
  },

  async updateExperience(id: string, data: Partial<BackendExperience>): Promise<BackendExperience> {
    const payload: Record<string, any> = {};
    if (data.title !== undefined) payload.title = data.title;
    if (data.company !== undefined) payload.company = data.company;
    if (data.place !== undefined) payload.location = data.place;
    if (data.type !== undefined) payload.employment_type = mapEmploymentTypeToBackend(data.type);
    if (data.start !== undefined) payload.start = normalizeMonthStr(data.start) || '2023-01';
    if (data.end !== undefined) {
      const end = data.end ? normalizeMonthStr(data.end) : null;
      payload.end = end;
      payload.current = !end;
    }
    if (data.text !== undefined) payload.description = data.text;
    if (data.hidden !== undefined) payload.hidden = Boolean(data.hidden);
    return apiClient.patch<BackendExperience>(`/me/experiences/${id}/`, payload, { auth: true });
  },

  async deleteExperience(id: string): Promise<void> {
    return apiClient.delete(`/me/experiences/${id}/`, { auth: true });
  },

  // ----------------------------------------------------------- Formations
  async getEducation(): Promise<BackendEducation[]> {
    const res = await apiClient.get<any[] | { results: any[] }>('/me/education/', undefined, { auth: true });
    const rawList = Array.isArray(res) ? res : res.results || [];
    return rawList.map((f: any) => ({
      id: String(f.id),
      degree: f.degree || 'Formation',
      school: f.school || '',
      field: f.field || '',
      level: mapEduLevelFromBackend(f.level),
      place: f.location || f.place || f.city?.name || 'France',
      start: f.start || '2022-09',
      end: f.in_progress ? '' : f.end || '',
      text: f.description || f.text || '',
      order: f.order,
    }));
  },

  async addEducation(data: Omit<BackendEducation, 'id'>): Promise<BackendEducation> {
    const start = normalizeMonthStr(data.start) || '2022-09';
    const end = data.end ? normalizeMonthStr(data.end) : null;
    const payload: Record<string, any> = {
      degree: data.degree,
      school: data.school || '',
      field: data.field || '',
      level: mapEduLevelToBackend(data.level),
      location: data.place || '',
      start,
      end,
      in_progress: !end,
      description: data.text || '',
    };
    const f = await apiClient.post<any>('/me/education/', payload, { auth: true });
    return {
      ...data,
      id: String(f.id),
      start: f.start || start,
      end: f.in_progress ? '' : f.end || end || '',
    };
  },

  async updateEducation(id: string, data: Partial<BackendEducation>): Promise<BackendEducation> {
    const payload: Record<string, any> = {};
    if (data.degree !== undefined) payload.degree = data.degree;
    if (data.school !== undefined) payload.school = data.school;
    if (data.field !== undefined) payload.field = data.field;
    if (data.level !== undefined) payload.level = mapEduLevelToBackend(data.level);
    if (data.place !== undefined) payload.location = data.place;
    if (data.start !== undefined) payload.start = normalizeMonthStr(data.start);
    if (data.end !== undefined) {
      const end = data.end ? normalizeMonthStr(data.end) : null;
      payload.end = end;
      payload.in_progress = !end;
    }
    if (data.text !== undefined) payload.description = data.text;
    return apiClient.patch<BackendEducation>(`/me/education/${id}/`, payload, { auth: true });
  },

  async deleteEducation(id: string): Promise<void> {
    return apiClient.delete(`/me/education/${id}/`, { auth: true });
  },

  // ----------------------------------------------------------- CVs & Outils IA
  async getCVs(): Promise<BackendCV[]> {
    const res = await apiClient.get<BackendCV[] | { results: BackendCV[] }>('/me/cvs/', undefined, { auth: true });
    return Array.isArray(res) ? res : res.results || [];
  },

  async getCVFileUrl(id: string, download = false): Promise<{ url: string; name: string; mime_type: string }> {
    const res = await apiClient.get<{ url: string; name: string; mime_type: string }>(
      `/me/cvs/${id}/file/?download=${download ? '1' : '0'}`,
      undefined,
      { auth: true }
    );
    let resolvedUrl = res.url || '';
    if (resolvedUrl.startsWith('/')) {
      resolvedUrl = `${apiOrigin()}${resolvedUrl}`;
    } else if (resolvedUrl.includes('0.0.0.0')) {
      resolvedUrl = resolvedUrl.replace('0.0.0.0', apiOrigin().replace(/^https?:\/\//, '').split(':')[0]);
    }
    return {
      ...res,
      url: resolvedUrl,
    };
  },

  async updateCV(id: string, data: { title?: string; headline?: string }): Promise<BackendCV> {
    return apiClient.patch<BackendCV>(`/me/cvs/${id}/`, data, { auth: true });
  },

  async generateCVFromProfile(data: {
    template: 'classic' | 'modern' | 'minimal';
    title?: string;
    headline?: string;
    language?: 'fr' | 'en';
    job_id?: string;
    summary?: string;
    featured_skills?: string[];
  }): Promise<BackendCV> {
    const tpl = data.template === 'minimal' ? 'compact' : data.template;
    return apiClient.post<BackendCV>('/me/cvs/generate/', { ...data, template: tpl }, { auth: true });
  },

  async generateTargetedCV(jobId: string): Promise<{
    headline?: string;
    summary?: string;
    featured_skills?: string[];
    advice?: string[];
    match?: any;
    method?: string;
  }> {
    return apiClient.post('/me/cvs/targeted/', { job_id: jobId }, { auth: true });
  },

  async setMainCV(id: string): Promise<BackendCV> {
    return apiClient.post<BackendCV>(`/me/cvs/${id}/main/`, {}, { auth: true });
  },

  async duplicateCV(id: string): Promise<BackendCV> {
    return apiClient.post<BackendCV>(`/me/cvs/${id}/duplicate/`, {}, { auth: true });
  },

  async deleteCV(id: string): Promise<void> {
    return apiClient.delete(`/me/cvs/${id}/`, { auth: true });
  },

  /** Crée un lien de partage public réel pour un CV (jeton + URL servis par le backend). */
  async createCVShareLink(id: string): Promise<{ token: string; url: string; expires_at?: string }> {
    return apiClient.post(`/me/cvs/${id}/share-links/`, {}, { auth: true });
  },

  /** Demande l'export RGPD de toutes ses données : le backend prépare l'archive et envoie le lien par e-mail. */
  async requestDataExport(): Promise<{ detail?: string }> {
    return apiClient.post('/me/account/export/', {}, { auth: true });
  },

  // ----------------------------------------------------------- Lettres de motivation & IA
  async getLetters(): Promise<BackendLetter[]> {
    const res = await apiClient.get<any[] | { results: any[] }>('/me/letters/', undefined, { auth: true });
    const raw = Array.isArray(res) ? res : res.results || [];
    return raw.map((b: any) => ({
      id: String(b.id),
      title: b.title || 'Lettre de motivation',
      company: b.target_job?.company || b.company || '',
      job: b.target_job?.id || b.job || '',
      content: b.body || b.content || '',
      created_at: b.updated_at || b.created_at || new Date().toISOString(),
    }));
  },

  async generateAdaptedLetter(jobId: string, baseText?: string, baseLetterId?: string): Promise<{
    title: string;
    body: string;
    content: string;
    highlighted_skills: string[];
    method?: string;
  }> {
    const res = await apiClient.post<any>('/me/letters/adapt/', { job_id: jobId, text: baseText || '', letter_id: baseLetterId }, { auth: true });
    const text = res.body || res.content || '';
    return {
      title: res.title || 'Lettre adaptée',
      body: text,
      content: text,
      highlighted_skills: res.highlighted_skills || [],
      method: res.method,
    };
  },

  async createLetter(data: { title: string; body?: string; content?: string; job?: string; company?: string; target_job_id?: string }): Promise<BackendLetter> {
    const targetId = data.target_job_id || data.job;
    const payload: Record<string, any> = {
      title: data.title,
      body: data.body || data.content || '',
    };
    if (targetId && /^[0-9a-f-]{36}$/i.test(targetId)) {
      payload.target_job_id = targetId;
    }
    return apiClient.post<BackendLetter>('/me/letters/', payload, { auth: true });
  },

  async updateLetter(id: string, data: { title?: string; body?: string; content?: string }): Promise<BackendLetter> {
    const payload: Record<string, any> = {};
    if (data.title !== undefined) payload.title = data.title;
    if (data.body !== undefined || data.content !== undefined) payload.body = data.body ?? data.content;
    return apiClient.patch<BackendLetter>(`/me/letters/${id}/`, payload, { auth: true });
  },

  async deleteLetter(id: string): Promise<void> {
    return apiClient.delete(`/me/letters/${id}/`, { auth: true });
  },

  // ----------------------------------------------------------- Préférences & Réglages
  async getPreferences(): Promise<any> {
    return apiClient.get<any>('/me/preferences/', undefined, { auth: true });
  },

  async updatePreferences(data: Record<string, any>): Promise<any> {
    const contractMap: Record<string, string> = {
      'cdi': 'cdi',
      'cdd': 'cdd',
      'alternance': 'apprenticeship',
      'stage': 'internship',
      'freelance': 'freelance',
      'intérim': 'temporary',
      'interim': 'temporary',
      'temps partiel': 'cdi',
    };
    const modeMap: Record<string, string> = {
      'télétravail': 'remote',
      'remote': 'remote',
      'hybride': 'hybrid',
      'hybrid': 'hybrid',
      'sur site': 'onsite',
      'présentiel': 'onsite',
      'onsite': 'onsite',
    };
    const payload: Record<string, any> = {};
    if (Array.isArray(data.desired_roles || data.keywords)) {
      payload.keywords = (data.desired_roles || data.keywords).map((s: string) => String(s).trim()).filter(Boolean).slice(0, 15);
    }
    // Référentiels : listes de codes (le backend valide chaque code et ignore ceux qu'il ne connaît pas via l'erreur).
    for (const key of ['objectives', 'domains', 'occupations'] as const) {
      if (Array.isArray(data[key])) {
        const codes = Array.from(new Set(data[key].map((c: unknown) => String(c).trim()).filter(Boolean)));
        if (codes.length) payload[key] = codes;
      }
    }
    if (Array.isArray(data.contract_types)) {
      payload.contract_types = Array.from(
        new Set(
          data.contract_types
            .map((c: string) => contractMap[String(c).toLowerCase().trim()])
            .filter(Boolean)
        )
      );
    }
    if (Array.isArray(data.work_modes)) {
      payload.work_modes = Array.from(
        new Set(
          data.work_modes
            .map((m: string) => modeMap[String(m).toLowerCase().trim()])
            .filter(Boolean)
        )
      );
    } else if (data.remote_preference) {
      const m = modeMap[String(data.remote_preference).toLowerCase().trim()];
      if (m) payload.work_modes = [m];
    }
    if (typeof data.radius_km === 'number') {
      payload.radius_km = Math.min(300, Math.max(0, Math.round(data.radius_km)));
    }
    if (typeof data.country === 'string') payload.country = data.country;
    if (typeof data.city_text === 'string') payload.city_text = data.city_text.trim();
    if (data.city === null || typeof data.city === 'string') payload.city = data.city;
    if (data.mobility === 'city' || data.mobility === 'radius') payload.mobility = data.mobility;
    if (typeof data.min_salary === 'number' || typeof data.salary_min === 'number') {
      payload.salary_min = data.salary_min ?? data.min_salary;
    }
    if (data.availability) {
      const av = String(data.availability).toLowerCase();
      if (av.includes('immédiat') || av === 'now') payload.availability = 'now';
      else if (av.includes('1 mois') || av === 'one_month') payload.availability = 'one_month';
      else if (av.includes('3 mois') || av === 'three_months') payload.availability = 'three_months';
      else if (av.includes('pas en recherche') || av === 'not_looking') payload.availability = 'not_looking';
    }
    return apiClient.patch<any>(`/me/preferences/`, payload, { auth: true });
  },

  async getSettings(): Promise<BackendSettings> {
    return apiClient.get<BackendSettings>('/me/settings/', undefined, { auth: true });
  },

  async updateSettings(data: Partial<BackendSettings>): Promise<BackendSettings> {
    return apiClient.patch<BackendSettings>(`/me/settings/`, data, { auth: true });
  },

  // ----------------------------------------------------------- Import & Extraction de CV
  /**
   * Prépare un FormData compatible Web (Blob/File) et Mobile natif ({ uri, name, type }).
   */
  async _buildCvFormData(
    file: { uri: string; name: string; type?: string; file?: any },
    title: string,
    extract: boolean
  ): Promise<FormData> {
    const formData = new FormData();
    const lowerName = (file.name || '').toLowerCase();
    const mime =
      file.type ||
      (lowerName.endsWith('.docx')
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : lowerName.endsWith('.doc')
          ? 'application/msword'
          : lowerName.endsWith('.txt')
            ? 'text/plain'
            : 'application/pdf');

    if (Platform.OS === 'web') {
      if (file.file && typeof Blob !== 'undefined' && file.file instanceof Blob) {
        formData.append('file', file.file, file.name || 'cv.pdf');
      } else if (file.uri && (file.uri.startsWith('blob:') || file.uri.startsWith('data:') || file.uri.startsWith('http'))) {
        const resp = await fetch(file.uri);
        const blob = await resp.blob();
        const namedBlob =
          typeof File !== 'undefined'
            ? new File([blob], file.name || 'cv.pdf', { type: mime || blob.type || 'application/pdf' })
            : blob;
        formData.append('file', namedBlob, file.name || 'cv.pdf');
      } else {
        formData.append('file', {
          uri: file.uri,
          name: file.name || 'cv.pdf',
          type: mime,
        } as any);
      }
    } else {
      // Sur React Native (Android / iOS), FormData attend un objet { uri, name, type } (2 arguments max)
      formData.append('file', {
        uri: file.uri,
        name: file.name || 'cv.pdf',
        type: mime,
      } as any);
    }
    formData.append('title', title || file.name || 'Mon CV');
    formData.append('extract', extract ? 'true' : 'false');
    return formData;
  },

  /**
   * Analyse et extraction de CV (compatible flux onboarding et profil) + synchronisation immédiate du store.
   */
  async extractCV(file: { uri: string; name: string; type?: string; size?: number; file?: any }): Promise<ExtractedCvResponse & { cv?: BackendCV; extractionId?: string }> {
    const formData = await this._buildCvFormData(file, file.name?.replace(/\.[^.]+$/, '') || 'Mon CV', true);
    const res = await apiClient.upload<any>('/me/cvs/', formData, { auth: true, timeoutMs: 90000 });
    const raw = res?.extraction?.result || res?.extraction?.data || {};
    const ident = raw.identity || {};
    const firstName = ident.first_name || raw.first_name || '';
    const lastName = ident.last_name || raw.last_name || '';
    const fullName = raw.full_name || [firstName, lastName].filter(Boolean).join(' ');

    const rawSkills = Array.isArray(raw.skills) ? raw.skills : [];
    const skills: string[] = [];
    const softSkills: string[] = [];
    for (const s of rawSkills) {
      const name = typeof s === 'string' ? s : s?.name;
      const kind = typeof s === 'object' ? s?.kind : '';
      if (!name) continue;
      if (kind === 'soft') softSkills.push(name);
      else skills.push(name);
    }

    const rawLangs = Array.isArray(raw.languages) ? raw.languages : [];
    const languages: string[] = rawLangs
      .map((l: any) => (typeof l === 'string' ? l : l?.name ? `${l.name}${l.level ? ` (${l.level})` : ''}` : ''))
      .filter(Boolean);

    const rawExps = Array.isArray(raw.experiences) ? raw.experiences : [];
    const experiences = rawExps.map((e: any) => ({
      title: e.title || 'Poste',
      company: e.company || '',
      dates: e.dates || [e.start, e.current ? "Aujourd'hui" : e.end].filter(Boolean).join(' – '),
      location: e.location || '',
      description: e.description || '',
      start: e.start || '',
      end: e.end || null,
      current: Boolean(e.current),
    }));

    const rawEdu = Array.isArray(raw.education) ? raw.education : [];
    const education = rawEdu.map((ed: any) => ({
      degree: ed.degree || 'Formation',
      school_or_field: ed.school_or_field || [ed.school, ed.field].filter(Boolean).join(' · '),
      year: ed.year || [ed.start, ed.in_progress ? 'En cours' : ed.end].filter(Boolean).join(' – '),
      school: ed.school || '',
      field: ed.field || '',
      level: ed.level || '',
      start: ed.start || '',
      end: ed.end || '',
    }));

    const levelMap: Record<string, string> = {
      student: 'debutant',
      junior: 'junior',
      mid: 'intermediaire',
      senior: 'senior',
      expert: 'expert',
    };
    const mappedLevel = levelMap[raw.experience_level] || raw.experience_level || 'junior';
    const sizeDisplay =
      res?.cv?.file?.size
        ? `${Math.max(1, Math.round(res.cv.file.size / 1024))} Ko`
        : file.size
          ? `${Math.max(1, Math.round(file.size / 1024))} Ko`
          : '45 Ko';

    const out: ExtractedCvResponse & { cv?: BackendCV; extractionId?: string } = {
      success: true,
      filename: file.name,
      size: sizeDisplay,
      cv: res?.cv,
      extractionId: res?.extraction?.id,
      data: {
        first_name: firstName,
        last_name: lastName,
        full_name: fullName,
        email: ident.email || raw.email || '',
        phone: ident.phone || raw.phone || '',
        city: ident.city || raw.city || '',
        headline: raw.headline || '',
        summary: raw.summary || '',
        experience_level: mappedLevel,
        skills,
        soft_skills: softSkills,
        languages,
        experiences,
        education,
        links: {
          linkedin: ident.linkedin_url || raw?.links?.linkedin || '',
          portfolio: ident.website_url || raw?.links?.portfolio || '',
        },
      },
    };

    // Remplissage immédiat de tous les stores locaux + synchronisation avec la base de données
    this.applyExtractedCvToStore(out, { name: file.name, sizeDisplay, uri: file.uri });
    await this.syncAllProfileToStore().catch(() => {});
    return out;
  },

  /**
   * Import et analyse de CV avec persistance pour le candidat connecté.
   */
  async importCV(file: { uri: string; name: string; type?: string; file?: any }, title = 'Mon CV', extract = true): Promise<any> {
    const formData = await this._buildCvFormData(file, title, extract);
    return apiClient.upload('/me/cvs/', formData, { auth: true, timeoutMs: 90000 });
  },
};
