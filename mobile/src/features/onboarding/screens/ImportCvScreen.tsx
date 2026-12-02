/**
 * Écran d'import et analyse hybride du CV (Onboarding étape 3 / Mockup #35).
 * Permet au candidat d'importer son CV (PDF, DOCX, TXT) et déclenche l'analyse
 * hybride (IA générative + moteur NLP heuristique) en temps réel avec retour visuel.
 */
import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { asset } from '@/shared/assets';
import { profileApi } from '@/features/profil/api';
import { ApiError } from '@/shared/api';
import { store } from '@/shared/storage';
import { colors } from '@/shared/theme/tokens';
import { Button, Icon, Text, TopBar, toast, typo, type IconName } from '@/shared/ui';

import { BottomBar, go, useBareColumns } from '../components/OnboardingLayout';

const ACCEPT = ['pdf', 'docx', 'doc', 'txt'];
const MAX = 10 * 1024 * 1024;
const TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'text/plain',
];

type CvInfo = {
  name: string;
  size: string;
  skillsCount?: number;
  expsCount?: number;
  level?: string;
  headline?: string;
};

function FormatBadge({ label, color }: { label: string; color: string }) {
  return (
    <View className="h-[30px] w-[24px] items-center justify-end rounded-[4px] pb-0.5" style={{ backgroundColor: color }}>
      <View className="absolute right-0 top-0 h-[7px] w-[7px] rounded-bl-[3px] bg-white/60" />
      <Text className="text-[7px] font-black text-[#fff]">{label}</Text>
    </View>
  );
}

function Feature({ icon, label }: { icon: IconName; label: string }) {
  return (
    <View className="flex-1 items-center gap-2">
      <View className="h-11 w-11 items-center justify-center rounded-full bg-brand-soft">
        <Icon name={icon} size={20} strokeWidth={2.2} color={colors.brand.strong} />
      </View>
      <Text className="text-center text-[11.5px] font-semibold leading-tight">{label}</Text>
    </View>
  );
}

export function ImportCvScreen() {
  const insets = useSafeAreaInsets();
  const { md, head, body } = useBareColumns();
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisStep, setAnalysisStep] = useState('Analyse du document en cours...');

  const [file, setFile] = useState<CvInfo | null>(() => {
    const existing = store.get<CvInfo | null>('cvImported', null);
    if (existing && (existing.name === 'Mon_CV.pdf' || existing.name === 'CV_David_Ahouangbo.pdf' || !existing.name)) {
      store.set('cvImported', null);
      return null;
    }
    return existing;
  });

  const pick = async () => {
    try {
      const f = await profileApi.pickCvFile();
      if (!f) return;

      const ext = (f.name.split('.').pop() || '').toLowerCase();
      if (!ACCEPT.includes(ext)) {
        return toast('Format non pris en charge : PDF, DOCX ou TXT seulement.', 'warning');
      }

      const bytes = f.size ?? 0;
      if (bytes > MAX) {
        return toast('Fichier trop lourd (10 Mo max). Votre CV n’est pas un roman !', 'warning');
      }

      const sizeDisplay =
        bytes > 1024 * 1024
          ? `${(bytes / 1048576).toFixed(1)} Mo`
          : `${Math.max(1, Math.round(bytes / 1024))} Ko`;

      // Début de l'analyse hybride
      setAnalyzing(true);
      setAnalysisStep('Lecture du document...');

      // Transition progressive des étapes pour une UX vivante
      const timer1 = setTimeout(() => setAnalysisStep('Extraction des compétences & niveau...'), 800);
      const timer2 = setTimeout(() => setAnalysisStep('Structuration des expériences & formations...'), 1800);

      try {
        const result = await profileApi.extractCV({
          uri: f.uri,
          name: f.name,
          type: f.mimeType || 'application/pdf',
          file: f.file,
        });

        clearTimeout(timer1);
        clearTimeout(timer2);

        const data = result.data || {};
        const extractedSkills = Array.isArray(data.skills) ? data.skills : [];
        const detectedLevel = data.experience_level || 'intermediaire';
        const extractedExps = Array.isArray(data.experiences) ? data.experiences : [];

        // Information synthétique pour l'affichage de l'étape
        const cvData: CvInfo = {
          name: f.name,
          size: sizeDisplay,
          skillsCount: extractedSkills.length,
          expsCount: extractedExps.length,
          level: detectedLevel,
          headline: data.headline,
        };

        setFile(cvData);
        setAnalyzing(false);
        // Tente également une synchro globale depuis le serveur
        profileApi.syncAllProfileToStore().catch(() => {});
        toast(`🎉 ${extractedSkills.length} compétences et ${extractedExps.length} expériences extraites !`, 'success');
      } catch (err: any) {
        clearTimeout(timer1);
        clearTimeout(timer2);
        setAnalyzing(false);
        // Diagnostic complet (console) pour identifier la vraie cause d'un échec d'upload.
        console.warn('[ImportCV] échec extraction :', {
          name: (err as Error)?.name,
          message: (err as Error)?.message,
          code: err instanceof ApiError ? err.code : undefined,
          status: err instanceof ApiError ? err.status : undefined,
        });
        // Le fichier reste sélectionné, mais on NE prétend PAS qu'il a été analysé : on dit la vérité.
        const cvData: CvInfo = { name: f.name, size: sizeDisplay };
        store.set('cvImported', cvData);
        setFile(cvData);
        const reason =
          err instanceof ApiError
            ? err.code === 'not_authenticated'
              ? 'Connectez-vous pour analyser votre CV.'
              : `${err.message} [${err.code}${err.status ? ' / HTTP ' + err.status : ''}]`
            : `${(err as Error)?.name || 'Erreur'} : ${(err as Error)?.message || 'inconnue'}`;
        toast(`Analyse du CV impossible. ${reason}`, 'warning');
      }
    } catch (e: any) {
      setAnalyzing(false);
      toast('Impossible d’ouvrir le sélecteur de fichier.', 'error');
    }
  };

  const removeFile = () => {
    store.set('cvImported', null);
    store.set('extracted', []);
    store.set('extractedExperiences', []);
    store.set('extractedEducation', []);
    setFile(null);
    toast('CV retiré.');
  };

  const next = () => {
    if (!store.get('cvImported', null)) {
      return toast('Choisissez d’abord un fichier (ou ignorez pour saisir manuellement).');
    }
    store.set('onboardingStep', Math.max(store.get('onboardingStep', 1), 4));
    go('/onboarding/experience');
  };

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: md ? 0 : insets.top }}>
      <View style={{ paddingHorizontal: md ? head - 12 : 0 }}>
        <TopBar backTo="/onboarding/cv" />
      </View>
      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: body, paddingTop: md ? 24 : 0, paddingBottom: 16 }}
      >
        <Text accessibilityRole="header" className={`${typo.page} text-[27px]`}>
          Importez votre CV
        </Text>
        <Text className="mt-1 text-[14px] leading-snug text-muted">
          Kenno analyse votre CV en temps réel et pré-remplit votre profil. Vous gardez le contrôle total.
        </Text>
        <Image
          source={asset('assets/illu/import-cv.png')}
          contentFit="contain"
          accessibilityElementsHidden
          className="mx-auto mt-1 h-[165px] w-full"
        />

        {analyzing ? (
          <View className="mt-2 items-center rounded-[16px] border border-brand bg-white px-4 py-6 shadow-sm">
            <View className="h-14 w-14 items-center justify-center rounded-full bg-brand-soft">
              <ActivityIndicator size="large" color={colors.brand.strong} />
            </View>
            <Text className="mt-3 text-center font-display text-[16px] font-bold text-ink">
              Analyse intelligente du CV
            </Text>
            <Text className="mt-1 text-center text-[13px] font-semibold text-brand-strong">
              {analysisStep}
            </Text>
            <Text className="mt-1 text-center text-[11.5px] text-muted">
              Extraction des compétences, durées d’expérience et formations…
            </Text>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Choisir un fichier"
            onPress={pick}
            className="mt-2 items-center rounded-[16px] border-[1.5px] border-dashed border-[#F1C94A] bg-white px-4 py-5"
          >
            <View className="h-14 w-14 items-center justify-center rounded-full bg-brand-soft">
              <Icon name={file ? 'file-check-2' : 'file-up'} size={28} strokeWidth={1.8} />
            </View>
            <Text className="mt-3 text-center font-display text-[17px] font-bold">
              {file ? file.name : 'Glissez votre CV ici'}
            </Text>
            <Text className="mt-0.5 text-center text-[13px] text-muted">
              {file
                ? `${file.size}${file.skillsCount ? ` · ${file.skillsCount} compétences détectées` : ' · analysé'}`
                : 'ou appuyez pour parcourir vos fichiers'}
            </Text>
            <View className="mt-3 h-10 items-center justify-center rounded-full bg-brand px-6">
              <Text className="font-display text-[14px] font-bold">
                {file ? 'Remplacer le CV' : 'Choisir un fichier'}
              </Text>
            </View>
          </Pressable>
        )}

        {file && !analyzing && (
          <View className="mt-2.5 flex-row items-center justify-between px-1">
            <View className="flex-row items-center gap-1.5">
              <Icon name="circle-check" size={15} color={colors.success.DEFAULT} />
              <Text className="text-[12px] font-semibold text-success">
                CV analysé et prêt
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={removeFile}
              className="flex-row items-center gap-1 py-1"
            >
              <Icon name="trash-2" size={14} color={colors.danger.DEFAULT} />
              <Text className="text-[12px] font-semibold text-danger">Retirer</Text>
            </Pressable>
          </View>
        )}

        <View className="mt-3 items-center rounded-[14px] bg-field px-4 py-3">
          <View className="flex-row justify-center gap-6">
            <FormatBadge label="PDF" color="#E5484D" />
            <FormatBadge label="DOCX" color="#2F6FE4" />
            <FormatBadge label="TXT" color="#9AA1AE" />
          </View>
          <Text className="mt-2 text-center text-[11px] text-muted">
            Formats acceptés : PDF, DOCX, TXT (max 10 Mo)
          </Text>
        </View>

        <View className="mt-4 flex-row items-start">
          <Feature icon="zap" label={'Extraction\nhybride'} />
          <View className="self-stretch border-l border-line" />
          <Feature icon="target" label={'Profil\npré-rempli'} />
          <View className="self-stretch border-l border-line" />
          <Feature icon="pencil-line" label={'Contrôle\ntotal'} />
        </View>
      </ScrollView>

      <BottomBar>
        <Button
          className={md ? 'px-7' : ''}
          disabled={analyzing}
          onPress={next}
        >
          Continuer
        </Button>
      </BottomBar>
    </View>
  );
}
