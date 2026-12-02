/**
 * Postuler — étape 1/3 « Votre dossier » (mockup #16, header of #15; prototype p16-postuler.js):
 * CV, lettre de motivation, aide à la rédaction, pièces jointes, visibilité.
 */
import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { AppPage, ctaButton, useAppColumns } from '@/shared/layout';
import { colors } from '@/shared/theme/tokens';
import { Button, Icon, Text, Toggle, confirm, inputStyle, toast, type IconName } from '@/shared/ui';

import { profileApi } from '@/features/profil/api';
import { isSignedIn } from '@/shared/session';
import { ApplyAside, ApplyHeader, CvPicker, NotFound, draft, go, hasApplied, letterFromProfile, safeCompany, safeJob, saveDraft } from '../apply';

const MAX_LETTER = 1000;
const MAX_FILE = 10 * 1024 * 1024;
const TYPES = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

function Section({ icon, title, sub }: { icon: IconName; title: string; sub?: string }) {
  return (
    <>
      <View className="mt-5 flex-row items-center gap-2">
        <Icon name={icon} size={20} />
        <Text accessibilityRole="header" className="text-[14.5px] font-bold">
          {title}
        </Text>
      </View>
      {sub ? <Text className="ml-7 text-[12px] text-muted">{sub}</Text> : null}
    </>
  );
}

export function DossierScreen({ id }: { id: string }) {
  const { md } = useAppColumns('app');
  const [d, setD] = useState(() => draft(id));
  const [cvList, setCvList] = useState(false);
  const [generating, setGenerating] = useState(false);
  const j = safeJob(id);
  const c = safeCompany(j);
  const save = (patch: Parameters<typeof saveDraft>[1]) => setD(saveDraft(id, patch));

  const setLetter = (letter: string) => save({ letter });
  const generate = async () => {
    const fill = async () => {
      if (isSignedIn()) {
        try {
          setGenerating(true);
          const res = await profileApi.generateAdaptedLetter(id);
          if (res?.content) {
            setLetter(res.content.slice(0, MAX_LETTER));
            toast('Lettre adaptée avec succès par Kenno !', 'success');
            return;
          }
        } catch (err) {
          console.log('[DossierScreen] Backend letter adaptation fallback:', err);
        } finally {
          setGenerating(false);
        }
      }
      setLetter(letterFromProfile(id).slice(0, MAX_LETTER));
      toast('Brouillon prêt. Relisez-le, personnalisez-le : il le mérite.', 'success');
    };
    if (!d.letter.trim()) return fill();
    confirm({
      icon: 'file-text',
      title: 'Remplacer votre texte ?',
      message: 'Le brouillon généré remplacera votre lettre.',
      detail: 'Vous pourrez le relire et le modifier ensuite.',
      cancelLabel: 'Garder mon texte',
      confirmLabel: 'Remplacer',
    }).then((ok) => {
      if (ok) fill();
    });
  };
  const addFiles = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: TYPES, multiple: true, copyToCacheDirectory: false });
    if (res.canceled) return;
    const files = [...d.extraFiles];
    for (const f of res.assets) {
      if (!/\.(pdf|docx?)$/i.test(f.name)) {
        toast(`${f.name} : format non accepté.`, 'error');
        continue;
      }
      if ((f.size ?? 0) > MAX_FILE) {
        toast(`${f.name} dépasse 10 Mo.`, 'error');
        continue;
      }
      files.push({ name: f.name, size: `${Math.max(1, Math.round((f.size ?? 0) / 1024))} Ko` });
    }
    save({ extraFiles: files.slice(0, 5) });
  };
  const next = () => {
    if (!draft(id).cv.name) return toast('Choisissez un CV pour continuer.', 'warning');
    go(`/postuler/${id}/questions`);
  };

  return (
    <AppPage
      header={<ApplyHeader id={id} step={1} />}
      aside={<ApplyAside id={id} />}
      bottom={
        <Button className={ctaButton(md)} right={<Icon name="arrow-right" size={20} strokeWidth={2.5} />} onPress={next}>
          Suivant
        </Button>
      }
    >
      {hasApplied(id) && (
        <View className="mt-2 rounded-[12px] bg-info-soft px-3 py-2">
          <Text className="text-[12.5px] text-info">Vous avez déjà postulé à cette offre. Une seconde candidature remplacera la première.</Text>
        </View>
      )}
      <Section icon="file-user" title="Mon CV" sub="Le CV envoyé au recruteur" />
      <View className="mt-2">
        <CvPicker d={d} listOpen={cvList} onToggle={() => setCvList(!cvList)} onPick={(f) => (save({ cv: f }), setCvList(false))} />
      </View>

      <Section icon="file-text" title="Lettre de motivation" sub="Un petit mot personnalisé (facultatif, mais ça fait la différence)." />
      <View className="mt-2 rounded-[14px] border border-line bg-white p-3">
        <TextInput
          multiline
          maxLength={MAX_LETTER}
          value={d.letter}
          onChangeText={setLetter}
          placeholder="Écrivez quelques lignes pour expliquer pourquoi ce poste vous intéresse…"
          placeholderTextColor={colors.faint}
          accessibilityLabel="Lettre de motivation"
          className="w-full text-[13px] text-ink"
          // rows="5" at leading-relaxed (13 × 1.625) + the line space the browser leaves under an inline textarea.
          style={[inputStyle(), { height: 5 * 13 * 1.625, marginBottom: 5.5, lineHeight: 13 * 1.625, textAlignVertical: 'top' }]}
        />
        <Text className="text-right text-[11px] text-muted">
          {d.letter.length}/{MAX_LETTER}
        </Text>
      </View>
      <View className="mt-3 rounded-[14px] bg-field p-3.5">
        <View className="flex-row items-center gap-2">
          <Icon name="lightbulb" size={20} color={colors.brand.strong} />
          <Text className="text-[13px] font-bold">Besoin d’inspiration ?</Text>
        </View>
        <Text className="ml-7 mt-0.5 text-[12px] text-muted">On peut préparer un brouillon à partir de votre profil. Vous le relirez, promis.</Text>
        <Pressable
          accessibilityRole="button"
          onPress={generate}
          disabled={generating}
          className="ml-7 mt-2.5 h-9 flex-row items-center justify-center gap-1.5 self-start rounded-full border-[1.5px] border-brand bg-white px-4"
        >
          <Text className="text-[12.5px] font-bold">
            {generating ? 'Génération en cours...' : 'Générer avec mon profil'}
          </Text>
        </Pressable>
      </View>

      <Section icon="paperclip" title="Documents supplémentaires (facultatif)" sub="Portfolio, certificats, diplômes…" />
      <Pressable accessibilityRole="button" onPress={addFiles} className="mt-2 items-center rounded-[14px] border-[1.5px] border-dashed border-line bg-field/60 py-4">
        <View className="flex-row items-center gap-1.5">
          <Icon name="plus" size={16} strokeWidth={2.4} />
          <Text className="text-[13.5px] font-semibold">Ajouter un fichier</Text>
        </View>
        <Text className="mt-0.5 text-center text-[11px] text-muted">PDF, DOC, DOCX (max 10 Mo)</Text>
      </Pressable>
      {d.extraFiles.map((f, i) => (
        <View key={`${f.name}-${i}`} className="mt-2 flex-row items-center gap-2.5 rounded-[10px] bg-field px-3 py-2">
          <Icon name="paperclip" size={16} />
          <Text numberOfLines={1} className="min-w-0 flex-1 text-[12.5px]">
            {f.name}
          </Text>
          <Text className="text-[12.5px] text-muted">{f.size}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`Retirer ${f.name}`} onPress={() => save({ extraFiles: d.extraFiles.filter((_, k) => k !== i) })}>
            <Icon name="x" size={16} strokeWidth={2.4} />
          </Pressable>
        </View>
      ))}

      <View className="mt-5 flex-row items-start gap-3">
        <View className="mt-0.5">
          <Icon name="eye" size={20} />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-[14px] font-bold">Visibilité de ma candidature</Text>
          <Text className="text-[12px] text-muted">Votre profil sera partagé uniquement avec {c.name} pour cette candidature.</Text>
        </View>
        <Toggle on={d.visible} label="Partager mon profil avec l’entreprise" onChange={() => save({ visible: !d.visible })} />
      </View>
    </AppPage>
  );
}
