import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { AppPage, ProfileAside, useAppColumns } from '@/shared/layout';
import { store } from '@/shared/storage';
import { colors } from '@/shared/theme/tokens';
import {
  Button,
  Chip,
  Icon,
  IconButton,
  OutlineField,
  SelectField,
  Text,
  Toggle,
  TopBar,
  cn,
  confirm,
  toast,
  type IconName,
} from '@/shared/ui';

import { Sheet } from '../components/Sheet';
import { savedApi } from '@/features/offres/savedApi';

type Alert = {
  id: string;
  title: string;
  where: string;
  tags: string[];
  freq: string;
  next: string;
  on: boolean;
  ic: IconName;
  tint: string;
};
type Prefs = { push: boolean; email: boolean; range: string };

const INITIAL: Alert[] = [];
const RANGES = ['08h00 - 20h00', '09h00 - 18h00', '07h00 - 22h00', 'Toute la journée'];
const FREQS = ['Quotidienne', 'Hebdomadaire', 'Instantanée'];
const PREFS: Prefs = { push: true, email: true, range: RANGES[0] };
const newId = () => `a${Date.now()}`;

function AlertCard({ a, onToggle, onMenu }: { a: Alert; onToggle: () => void; onMenu: () => void }) {
  const chip = (t: string) => (
    <Chip key={t} className="h-[22px] px-2" textClassName="text-[10.5px]">
      {t}
    </Chip>
  );
  return (
    <View className={cn('rounded-[16px] border border-line bg-white p-3.5', !a.on && 'opacity-60')}>
      <View className="flex-row gap-3">
        <View
          className="h-12 w-12 shrink-0 items-center justify-center rounded-[10px]"
          style={{ backgroundColor: a.tint }}
        >
          <Icon name={a.ic} size={24} strokeWidth={1.8} />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-[14px] font-bold">{a.title}</Text>
          <Text className="text-[11.5px] text-muted">{a.where}</Text>
          <View className="mt-1.5 flex-row flex-wrap gap-1.5">
            {a.tags.slice(0, 3).map(chip)}
            {a.tags.length > 3 ? chip(`+${a.tags.length - 3}`) : null}
          </View>
        </View>
        <View className="flex-row items-start gap-1">
          <Toggle on={a.on} onChange={onToggle} label={`Activer l’alerte ${a.title}`} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Options de l’alerte"
            onPress={onMenu}
            className="h-7 w-5 items-center justify-center"
          >
            <Icon name="ellipsis-vertical" size={16} strokeWidth={2} />
          </Pressable>
        </View>
      </View>
      <View className="mt-2.5 flex-row items-center gap-1.5 border-t border-line pt-2">
        <Icon name="mail" size={14} strokeWidth={2} color={colors.muted} />
        <Text className="min-w-0 flex-1 text-[11px] text-muted">
          Fréquence : {a.freq} • {a.on ? `Prochaine alerte : ${a.next}` : 'En pause'}
        </Text>
      </View>
    </View>
  );
}

function Setting({
  icon,
  title,
  sub,
  control,
  first,
}: {
  icon: IconName;
  title: string;
  sub: string;
  control: ReactNode;
  first?: boolean;
}) {
  return (
    <View className={cn('flex-row items-center gap-3 px-4 py-3', !first && 'border-t border-line')}>
      <Icon name={icon} size={20} strokeWidth={2} />
      <View className="min-w-0 flex-1">
        <Text className="text-[13px] font-semibold">{title}</Text>
        <Text className="text-[11px] text-muted">{sub}</Text>
      </View>
      {control}
    </View>
  );
}

function CreateSheet({ onClose, onCreate }: { onClose: () => void; onCreate: (a: Alert) => void }) {
  const [d, setD] = useState({ title: '', where: '', tags: '', freq: FREQS[0] });
  const set = (k: keyof typeof d) => (v: string) => setD((x) => ({ ...x, [k]: v }));
  const submit = () => {
    if (!d.title.trim()) return toast('Indiquez au moins un métier ou un mot-clé.', 'warning');
    onCreate({
      id: newId(),
      title: d.title.trim(),
      where: d.where.trim() || 'France',
      tags: d.tags
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      freq: d.freq,
      next: d.freq === 'Hebdomadaire' ? 'lundi à 9 h' : 'aujourd’hui à 18 h',
      on: true,
      ic: 'search',
      tint: '#F0EAFD',
    });
  };
  return (
    <Sheet title="Nouvelle alerte" onClose={onClose} maxWidth={520}>
      <View className="mt-3 gap-2.5">
        <OutlineField
          label="Métier ou mots-clés *"
          value={d.title}
          onChangeText={set('title')}
          placeholder="Ex : Développeur mobile"
          autoFocus
        />
        <OutlineField
          label="Lieu et contrats"
          value={d.where}
          onChangeText={set('where')}
          placeholder="Ex : Lyon • CDI, Alternance"
        />
        <OutlineField
          label="Compétences (virgules)"
          value={d.tags}
          onChangeText={set('tags')}
          placeholder="Ex : Flutter, Kotlin"
        />
        <SelectField label="Fréquence" value={d.freq} options={FREQS} onChange={set('freq')} />
      </View>
      <Button className="mt-4" onPress={submit}>
        Créer l’alerte
      </Button>
    </Sheet>
  );
}

export function AlertesScreen() {
  const { bar } = useAppColumns('narrow');
  const [alerts, setAlerts] = useState(() => store.get<Alert[]>('alerts', INITIAL));
  const [prefs, setPrefs] = useState(() => ({ ...PREFS, ...store.get<Partial<Prefs>>('alertPrefs', {}) }));
  const [banner, setBanner] = useState(() => !store.get('alertsBannerClosed', false));
  const [creating, setCreating] = useState(false);
  const save = (next: Alert[]) => setAlerts(store.set('alerts', next));
  const savePrefs = (x: Partial<Prefs>) => setPrefs(store.set('alertPrefs', { ...prefs, ...x }));

  useEffect(() => {
    let active = true;
    savedApi
      .getAlerts()
      .then((backendAlerts) => {
        if (!active) return;
        if (Array.isArray(backendAlerts)) {
          const mapped: Alert[] = backendAlerts.map((b) => ({
            id: b.id,
            title: b.label,
            where: (b.filters?.locations as string[])?.join(', ') || 'France',
            tags: b.keywords ? b.keywords.split(',').map((s) => s.trim()) : [],
            freq: b.frequency === 'weekly' ? 'Hebdomadaire' : b.frequency === 'instant' ? 'Instantanée' : 'Quotidienne',
            next: 'Quotidienne',
            on: b.active,
            ic: 'search',
            tint: '#F0EAFD',
          }));
          setAlerts(mapped);
          store.set('alerts', mapped);
        }
      })
      .catch((err) => {
        console.log('[AlertesScreen] Offline or guest, using local alerts:', err?.message);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleToggle = async (a: Alert) => {
    const nextOn = !a.on;
    save(alerts.map((x) => (x.id === a.id ? { ...x, on: nextOn } : x)));
    try {
      await savedApi.updateAlert(a.id, { active: nextOn });
    } catch (err) {
      console.warn('[AlertesScreen] Error updating alert on backend:', err);
    }
  };

  const remove = async (a: Alert) => {
    const ok = await confirm({
      icon: 'bell',
      title: `Supprimer l’alerte « ${a.title} » ?`,
      message: 'Vous ne recevrez plus ces offres.',
      cancelLabel: 'Continuer',
      confirmLabel: 'Supprimer',
    });
    if (!ok) return;
    save(alerts.filter((x) => x.id !== a.id));
    toast('Alerte supprimée.', 'success');
    try {
      await savedApi.deleteAlert(a.id);
    } catch (err) {
      console.warn('[AlertesScreen] Error deleting alert on backend:', err);
    }
  };

  return (
    <AppPage aside={<ProfileAside />}
      width="narrow"
      header={
        <View style={{ paddingHorizontal: bar }}>
          <TopBar crumbs={[['Accueil', '/accueil'], ['Mon profil', '/profil'], ['Alertes emploi']]}
            backTo="/profil"
            right={
              <IconButton
                soft
                className="h-9 w-9"
                accessibilityLabel="Aide"
                onPress={() => toast('Une alerte = une recherche enregistrée qui vous prévient des nouvelles offres.')}
              >
                <Icon name="circle-help" size={20} strokeWidth={2} />
              </IconButton>
            }
          />
        </View>
      }
    >
      <Text accessibilityRole="header" className="font-display text-[25px] font-bold leading-tight tracking-[-0.01em]">
        Gérez vos alertes emploi
      </Text>
      <Text className="mt-1 text-[13.5px] leading-snug text-muted">
        Recevez les nouvelles offres qui collent à vos critères, avant tout le monde.
      </Text>
      {banner && (
        <View className="mt-4 flex-row items-start gap-3 rounded-[16px] bg-brand-softer p-3.5">
          <View className="h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft">
            <Icon name="bell" size={20} strokeWidth={2} />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-[13.5px] font-bold">Ne ratez plus d’opportunités</Text>
            <Text className="text-[11.5px] leading-snug text-muted">
              On vous envoie les offres récentes et pertinentes selon vos préférences.
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fermer"
            onPress={() => (store.set('alertsBannerClosed', true), setBanner(false))}
          >
            <Icon name="x" size={16} strokeWidth={2.4} />
          </Pressable>
        </View>
      )}
      <Button
        className="mt-3 h-[48px]"
        textClassName="text-[15px]"
        left={<Icon name="plus" size={20} strokeWidth={2.4} />}
        onPress={() => setCreating(true)}
      >
        Créer une nouvelle alerte
      </Button>

      <Text accessibilityRole="header" className="mt-5 font-display text-[18px] font-bold">
        Mes alertes <Text className="font-display text-[18px] font-bold text-muted">({alerts.length})</Text>
      </Text>
      <View className="mt-3 gap-2.5">
        {alerts.length === 0 ? (
          <View className="items-center justify-center rounded-[16px] border border-dashed border-line bg-white p-6">
            <Icon name="bell" size={28} color={colors.muted} />
            <Text className="mt-2 text-[13.5px] font-medium text-muted">Vous n’avez aucune alerte configurée.</Text>
            <Text className="mt-0.5 text-center text-[12px] text-muted">Créez-en une pour être prévenu dès qu’une nouvelle offre correspond à vos critères.</Text>
          </View>
        ) : (
          alerts.map((a) => (
            <AlertCard
              key={a.id}
              a={a}
              onToggle={() => handleToggle(a)}
              onMenu={() => remove(a)}
            />
          ))
        )}
      </View>

      <Text accessibilityRole="header" className="mt-5 font-display text-[18px] font-bold">
        Paramètres généraux
      </Text>
      <View className="mt-3 rounded-[16px] border border-line bg-white" style={{ zIndex: 10 }}>
        <Setting
          first
          icon="bell"
          title="Notifications push"
          sub="Soyez alerté sur votre téléphone."
          control={<Toggle on={prefs.push} onChange={(push) => savePrefs({ push })} label="Notifications push" />}
        />
        <Setting
          icon="mail"
          title="Recevoir par e-mail"
          sub="Un résumé des nouvelles offres."
          control={<Toggle on={prefs.email} onChange={(email) => savePrefs({ email })} label="Recevoir par e-mail" />}
        />
        <Setting
          icon="clock-3"
          title="Plage horaire"
          sub="Quand recevoir vos alertes."
          control={
            <View className="w-[132px]">
              <SelectField value={prefs.range} options={RANGES} onChange={(range) => savePrefs({ range })} size="xs" />
            </View>
          }
        />
      </View>

      {creating && (
        <CreateSheet
          onClose={() => setCreating(false)}
          onCreate={async (a) => {
            save([a, ...alerts]);
            setCreating(false);
            toast('Alerte créée. On guette pour vous 👀', 'success');
            try {
              const freqCode = a.freq === 'Hebdomadaire' ? 'weekly' : a.freq === 'Instantanée' ? 'instant' : 'daily';
              const created = await savedApi.createAlert({
                label: a.title,
                keywords: a.tags.join(','),
                filters: { locations: [a.where] },
                frequency: freqCode,
              });
              a.id = created.id;
            } catch (err) {
              console.warn('[AlertesScreen] Error creating alert on backend:', err);
            }
          }}
        />
      )}
    </AppPage>
  );
}
