/** Postuler — étape 2/3 « Questions du recruteur » (questions block of mockup #15; prototype p15-postuler-questions.js). */
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { jobsApi } from '@/features/offres/api';
import { AppPage, ctaButton, useAppColumns } from '@/shared/layout';
import { Button, Icon, Text, cn, toast, typo } from '@/shared/ui';

import { ApplyAside, ApplyHeader, NotFound, draft, go, questionsForJob, saveDraft } from '../apply';

export function QuestionsScreen({ id }: { id: string }) {
  const { md } = useAppColumns('app');
  const [answers, setAnswers] = useState(() => draft(id).answers);
  const [errors, setErrors] = useState<string[]>([]);
  const [questions, setQuestions] = useState(() => questionsForJob(id));

  useEffect(() => {
    let active = true;
    jobsApi.getJobById(id).then(() => {
      if (active) setQuestions(questionsForJob(id));
    }).catch(() => {});
    return () => { active = false; };
  }, [id]);

  if (!id) return <NotFound />;

  const answer = (q: string, o: string) => {
    setAnswers(saveDraft(id, { answers: { ...draft(id).answers, [q]: o } }).answers);
    setErrors(errors.filter((e) => e !== q));
  };
  const next = () => {
    const missing = questions.filter((q) => !draft(id).answers[q.id]).map((q) => q.id);
    setErrors(missing);
    if (missing.length) return toast('Veuillez répondre à toutes les questions pour continuer.', 'warning', 'Certaines questions sont obligatoires.');
    go(`/postuler/${id}/finaliser`);
  };

  return (
    <AppPage
      header={<ApplyHeader id={id} step={2} />}
      aside={<ApplyAside id={id} />}
      bottom={
        <Button className={ctaButton(md)} right={<Icon name="arrow-right" size={20} strokeWidth={2.5} />} onPress={next}>
          Voir le récapitulatif
        </Button>
      }
    >
      <View className="mt-4">
        <Text accessibilityRole="header" className="text-[15px] font-bold">
          Questions additionnelles
        </Text>
        <Text className="mt-0.5 text-[12.5px] text-muted">Répondez aux questions du recruteur. Rapide, promis.</Text>
        <View className="mt-3 gap-2.5">
          {questions.map((q) => (
            <View key={q.id} accessibilityRole="radiogroup" accessibilityLabel={q.text} className="rounded-[14px] border border-line bg-white p-3.5">
              <Text className="text-[13px] leading-snug">
                {q.text} <Text className="text-[13px] leading-snug text-danger">*</Text>
              </Text>
              <View className="mt-3 flex-row flex-wrap gap-x-6 gap-y-2.5">
                {q.options.map((o) => {
                  const on = answers[q.id] === o;
                  return (
                    <Pressable key={o} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => answer(q.id, o)} className="flex-row items-center gap-2">
                      <View className={cn('h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px]', on ? 'border-brand' : 'border-[#C9CED6]')}>
                        {on && <View className="h-2.5 w-2.5 rounded-full bg-brand" />}
                      </View>
                      <Text className="text-[13px]">{o}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {errors.includes(q.id) && <Text className={typo.error}>Une petite réponse, s’il vous plaît.</Text>}
            </View>
          ))}
        </View>
      </View>
    </AppPage>
  );
}
