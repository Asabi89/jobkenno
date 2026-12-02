/**
 * Profil réel du candidat : lit l'utilisateur connecté depuis le store (rempli lors du login/register)
 * et les informations personnelles renseignées dans le profil.
 * Plus de données fictives forcées "David Ahouangbo" par défaut.
 * Complétude calculée dynamiquement selon la séquence cohérente :
 * Informations -> Mon CV -> Formations -> Expériences -> Compétences -> Préférences de carrière.
 */
import type { Href } from 'expo-router';

import { asset } from '@/shared/assets';
import { queryClient } from '@/shared/api';
import { isSignedIn, SESSION_KEY, type SessionUser } from '@/shared/session';
import { store } from '@/shared/storage';

export type Me = {
  id?: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  city: string;
  country: string;
  birth: string;
  gender: string;
  situation: string;
  headline?: string;
  about?: string;
  role?: string;
  linkedin?: string;
  website?: string;
  zip?: string;
  completion: number;
  [key: string]: any;
};

export type ProfileStep = {
  id: 'informations' | 'cv' | 'formation' | 'experiences' | 'competences' | 'preferences';
  label: string;
  route: Href;
  done: boolean;
  actionText: string;
};

export function getProfileSteps(): ProfileStep[] {
  const u = store.get<Record<string, any>>('user', {});
  const p = store.get<Record<string, any>>('profile', {});
  const cvList = (store.get<any[]>('cvList', []) || []).filter(
    (c) =>
      c &&
      c.id !== 'cv1' &&
      c.id !== 'cv2' &&
      c.id !== 'cv3' &&
      c.name !== 'CV_David_Ahouangbo.pdf' &&
      c.name !== 'CV_Alternance_IT.docx' &&
      c.name !== 'CV_International.pdf',
  );
  const education = store.get<any[]>('education', []) || [];
  const extractedEdu = store.get<any[]>('extractedEducation', []) || [];
  const experiences = store.get<any[]>('experiences', []) || [];
  const extractedExps = store.get<any[]>('extractedExperiences', []) || [];
  const techSkills = store.get<any[]>('skills:tech', []) || [];
  const softSkills = store.get<any[]>('skills:soft', []) || [];
  const langSkills = store.get<any[]>('skills:lang', []) || [];
  const onboardSkills = store.get<any[]>('skills', []) || [];
  const extractedSkills = store.get<any[]>('extracted', []) || [];
  const career = store.get<Record<string, any>>('careerPrefs', {}) || {};

  const fName = (p.firstName || u.firstName || u.first_name || '').trim();
  const lName = (p.lastName || u.lastName || u.last_name || '').trim();
  const hasInfo = Boolean(
    fName &&
      fName !== 'Candidat' &&
      lName &&
      (p.phone || u.phone || p.city || u.city),
  );

  const hasCv = cvList.length > 0 || Boolean(store.get('cvImported', null));
  const hasStudies = education.length > 0 || extractedEdu.length > 0;
  const hasExp = experiences.length > 0 || extractedExps.length > 0;
  const hasSkills =
    techSkills.length + softSkills.length + langSkills.length > 0 ||
    onboardSkills.length > 0 ||
    extractedSkills.length > 0;
  const hasCareer = Boolean(
    (career.roles && career.roles.length > 0) ||
      (career.modes && career.modes.length > 0) ||
      (career.contracts && career.contracts.length > 0),
  );

  return [
    {
      id: 'informations',
      label: 'Informations personnelles',
      route: '/profil/informations' as Href,
      done: hasInfo,
      actionText: 'Renseigner mes informations',
    },
    {
      id: 'cv',
      label: 'Mon CV',
      route: '/profil/cv' as Href,
      done: hasCv,
      actionText: 'Ajouter ou importer mon CV',
    },
    {
      id: 'formation',
      label: 'Formations',
      route: '/profil/formation' as Href,
      done: hasStudies,
      actionText: 'Ajouter une formation ou un diplôme',
    },
    {
      id: 'experiences',
      label: 'Expériences',
      route: '/profil/experiences' as Href,
      done: hasExp,
      actionText: 'Ajouter une expérience professionnelle',
    },
    {
      id: 'competences',
      label: 'Compétences',
      route: '/profil/competences' as Href,
      done: hasSkills,
      actionText: 'Ajouter des compétences clés',
    },
    {
      id: 'preferences',
      label: 'Préférences de carrière',
      route: '/profil/preferences' as Href,
      done: hasCareer,
      actionText: 'Définir mes préférences de carrière',
    },
  ];
}

export function getProfileCompletion(): number {
  const steps = getProfileSteps();
  const weights = [20, 20, 15, 15, 15, 15];
  let sum = 0;
  steps.forEach((step, idx) => {
    if (step.done) sum += weights[idx];
  });
  return Math.min(100, sum);
}

export function getNextIncompleteStep(): ProfileStep | null {
  const steps = getProfileSteps();
  return steps.find((s) => !s.done) || null;
}

export const me = (): Me => {
  if (!isSignedIn()) {
    return {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      city: '',
      country: 'France',
      birth: '',
      gender: '',
      situation: '',
      completion: 0,
    };
  }
  const s = queryClient.getQueryData<SessionUser>(SESSION_KEY);
  const u = store.get<Record<string, any>>('user', {});
  const p = store.get<Record<string, any>>('profile', {});

  const rawFirst =
    (p.firstName && p.firstName !== 'Candidat' ? p.firstName : '') ||
    (u.firstName && u.firstName !== 'Candidat' ? u.firstName : '') ||
    (u.first_name && u.first_name !== 'Candidat' ? u.first_name : '') ||
    (s?.first_name && s.first_name !== 'Candidat' ? s.first_name : '') ||
    (s?.full_name ? s.full_name.split(' ')[0] : '') ||
    (u.full_name ? u.full_name.split(' ')[0] : '') ||
    '';
  const firstName = rawFirst === 'Candidat' ? '' : rawFirst;
  const lastName =
    p.lastName ||
    u.lastName ||
    u.last_name ||
    s?.last_name ||
    (s?.full_name ? s.full_name.split(' ').slice(1).join(' ') : '') ||
    (u.full_name ? u.full_name.split(' ').slice(1).join(' ') : '') ||
    '';
  const email = p.email || u.email || s?.email || '';
  const phone = p.phone || u.phone || s?.phone || '';
  const city = p.city || u.city || u.location || '';
  const country = p.country || u.country || 'France';
  const birth = p.birth || u.birth || '';
  const gender = p.gender || u.gender || '';
  const situation = p.situation || u.situation || 'En recherche d’emploi';
  const completion = getProfileCompletion();
  const fallbackFirst = email ? email.split('@')[0] : '';

  return {
    ...s,
    ...u,
    ...p,
    firstName: firstName || fallbackFirst,
    lastName: lastName || '',
    email,
    phone,
    city,
    country,
    birth,
    gender,
    situation,
    completion,
  };
};

/** Photo de profil réelle si choisie par l'utilisateur ou reçue du backend */
export function avatarSource() {
  return avatarPhoto() ?? asset('assets/avatar/david-lg.png');
}

/**
 * Photo de profil RÉELLE uniquement (uploadée ou renvoyée par le backend), sans la photo de démonstration
 * en repli. Renvoie `null` quand aucune vraie photo n'existe → l'appelant affiche un avatar générique.
 */
export function avatarPhoto(session = queryClient.getQueryData<SessionUser>(SESSION_KEY)): { uri: string } | null {
  if (!isSignedIn()) return null;
  const user = store.get<{ avatar_url?: string | null }>('user', {});
  const uri = (session ? session.avatar_url : user.avatar_url) || store.get<string>('avatarData', '');
  return uri ? { uri } : null;
}
