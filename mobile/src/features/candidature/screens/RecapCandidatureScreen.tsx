/**
 * Postuler — étape 3/3 « Récapitulatif » (mockup ecrana/the_step3newscreen.png, header of #15; prototype p15-postuler-final.js):
 * illustration, one row per item filled in steps 1-2 with a « Modifier » pill, then send.
 */
import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';

import { asset } from '@/shared/assets';
import { AppPage, ctaButton, useAppColumns } from '@/shared/layout';
import { colors } from '@/shared/theme/tokens';
import { Button, Icon, Text, toast, type IconName } from '@/shared/ui';

import { ApplyAside, ApplyHeader, NotFound, draft, go, questionsForJob, recordApplication, safeCompany, safeJob } from '../apply';

/** Recap row: tinted round icon, title + details, « Modifier » pill back to the step (icon only under 410 px). */
function Row({ badge, tint, title, editTo, children }: { badge: ReactNode; tint: string; title: string; editTo: string; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const wide = width >= 410;
  return (
    <View className="flex-row items-center gap-3 rounded-[18px] border border-line bg-white px-3 py-3.5" style={{ boxShadow: '0 2px 10px rgba(17,17,17,.04)' }}>
      <View className="h-12 w-12 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: tint }}>
        {badge}
      </View>
      <View className="min-w-0 flex-1">
        <Text accessibilityRole="header" className="text-[14.5px] font-bold leading-tight">
          {title}
        </Text>
        <View className="mt-0.5">{children}</View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Modifier : ${title}`}
        onPress={() => go(editTo)}
        className="h-9 min-w-9 shrink-0 flex-row items-center justify-center gap-1 rounded-full bg-[#EEF3FB]"
        style={{ paddingHorizontal: wide ? 12 : 10 }}
      >
        <Icon name="pencil" size={16} strokeWidth={2.2} color={colors.info.DEFAULT} />
        {wide && <Text className="text-[13px] font-bold text-info">Modifier</Text>}
      </Pressable>
    </View>
  );
}

const Muted = ({ children, className = '', lines }: { children: ReactNode; className?: string; lines?: number }) => (
  <Text numberOfLines={lines} className={`text-[13px] leading-snug text-muted ${className}`}>
    {children}
  </Text>
);

function CvBadge({ name }: { name: string }) {
  const ext = (name.split('.').pop() || '').toUpperCase();
  return (
    <View className="h-8 w-7 items-center justify-end rounded-[4px] pb-1" style={{ backgroundColor: ext === 'PDF' ? '#E5484D' : '#2F6FE4' }}>
      <Text className="text-[7.5px] font-black text-[#fff]">{ext}</Text>
      <View className="absolute right-0 top-0 h-2 w-2 rounded-bl-[3px] bg-white/45" />
    </View>
  );
}

export function RecapCandidatureScreen({ id }: { id: string }) {
  const { md } = useAppColumns('app');
  const [sending, setSending] = useState(false);
  const j = safeJob(id);
  const d = draft(id);
  const questions = questionsForJob(id);
  const step1 = `/postuler/${id}`;
  const step2 = `/postuler/${id}/questions`;
  const dark = (ic: IconName) => <Icon name={ic} size={22} />;
  const send = async () => {
    const now = draft(id);
    if (!now.cv.name) return toast('Un CV est nécessaire : revenez à l’étape 1.', 'warning');
    if (questions.some((q) => !now.answers[q.id])) return toast('Une question est sans réponse : revenez à l’étape 2.', 'warning');
    setSending(true);
    await recordApplication(id, 'sent');
    go(`/postuler/${id}/envoyee`, true);
  };

  return (
    <AppPage
      header={<ApplyHeader id={id} step={3} />}
      aside={<ApplyAside id={id} />}
      bottom={
        <Button className={ctaButton(md)} disabled={sending} left={<Icon name="send" size={20} strokeWidth={2.2} />} onPress={send}>
          Envoyer ma candidature
        </Button>
      }
    >
      <Text className="text-[14px] text-muted">Dernière vérification avant l’envoi. Tout est modifiable.</Text>
      {/* w-[86%] max-w-[420px], height from the picture (604 × 272); right-aligned on phones, centred from 768 px. */}
      <View className={md ? 'items-center' : 'items-end'}>
        <View className="-mb-1 mt-2 w-[86%] max-w-[420px]" style={{ aspectRatio: 604 / 272, mixBlendMode: 'multiply' }}>
          <Image source={asset('assets/illu/recap-check.png')} accessibilityLabel="Vérifiez vos informations avant d’envoyer votre candidature !" contentFit="contain" className="h-full w-full" />
        </View>
      </View>
      <View className="gap-3">
        <Row badge={d.cv.name ? <CvBadge name={d.cv.name} /> : dark('file-x')} tint="#FDECEC" title="CV" editTo={step1}>
          {d.cv.name ? (
            <>
              <Muted lines={1}>{d.cv.name}</Muted>
              {d.cv.size ? <Muted className="text-[12.5px]">{d.cv.size}</Muted> : null}
            </>
          ) : (
            <Muted className="text-danger">Aucun CV sélectionné.</Muted>
          )}
        </Row>
        <Row badge={dark('file-text')} tint="#FFF4CC" title="Lettre de motivation" editTo={step1}>
          {d.letter.trim() ? <Muted lines={2}>{/* Line breaks collapse into spaces, as in the prototype's HTML. */ d.letter.trim().replace(/\s+/g, ' ')}</Muted> : <Muted>Aucune lettre (facultatif).</Muted>}
        </Row>
        <Row badge={<Icon name="paperclip" size={22} color={colors.muted} />} tint="#F0F1F4" title="Documents supplémentaires" editTo={step1}>
          {d.extraFiles.length ? (
            d.extraFiles.map((f, i) => (
              <Muted key={`${f.name}-${i}`} lines={1}>
                {f.name} <Text className="text-[12px] leading-snug text-muted">· {f.size}</Text>
              </Muted>
            ))
          ) : (
            <Muted>Aucun document.</Muted>
          )}
        </Row>
        <Row badge={dark('eye')} tint="#FFF4CC" title="Visibilité" editTo={step1}>
          <Muted>{d.visible ? `Profil partagé avec ${safeCompany(j).name} pour cette candidature.` : 'Profil non partagé : seuls le CV et la lettre sont envoyés.'}</Muted>
        </Row>
        <Row badge={dark('message-circle-more')} tint="#FFF4CC" title="Réponses au recruteur" editTo={step2}>
          {questions.map((q) => (
            <View key={q.id}>
              <Muted>{q.text}</Muted>
              <Muted className={`mt-1 ${d.answers[q.id] ? '' : 'font-semibold text-danger'}`}>{d.answers[q.id] || 'Pas de réponse'}</Muted>
            </View>
          ))}
        </Row>
      </View>
    </AppPage>
  );
}
