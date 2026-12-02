import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import {
  BottomCta,
  Button,
  Card,
  CompanyLogo,
  MatchLocked,
  MatchRing,
  PageHeading,
  StatusPill,
  TabBar,
  TechIcon,
  TopBar,
  TwoToneTitle,
  CheckDot,
  Checkbox,
  Chip,
  DividerLabel,
  Field,
  Icon,
  IconButton,
  Label,
  Logo,
  MatchBadge,
  Text,
  Tile,
  Toggle,
  toast,
  typo,
} from '@/shared/ui';

/**
 * Development screen: every migrated component, in the same order as the prototype's catalogue
 * (used for the side-by-side parity check, see MIGRATION.md). Not linked from the app.
 */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="mt-6">
      <Text className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-faint">{title}</Text>
      {children}
    </View>
  );
}

export default function Catalogue() {
  const [toggle, setToggle] = useState(true);
  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="mx-auto w-full max-w-[390px] px-5 pb-16 pt-6">
      <Text className={`${typo.display} text-[32px]`}>Catalogue</Text>
      <Text className={`${typo.sub} mt-1`}>Composants migrés du prototype</Text>

      <Section title="Logo">
        <View className="gap-3">
          <Logo size="sm" />
          <Logo size="md" />
          <Logo size="lg" />
          <View className="flex-row items-center gap-4">
            <Logo size="md" variant="gradient" />
            <Logo size="md" mark />
          </View>
        </View>
      </Section>

      <Section title="Typographie">
        <Text className={`${typo.display} text-[40px]`}>Bon retour !</Text>
        <Text className={`${typo.page} mt-2`}>Informations personnelles</Text>
        <Text className={`${typo.section} mt-2`}>Compétences clés</Text>
        <Text className={`${typo.sub} mt-2`}>Vos offres vous attendent (sans râler).</Text>
        <Text className={`${typo.label} mt-2`}>Adresse e-mail</Text>
        <Text className={typo.link}>Mot de passe oublié ?</Text>
        <Text className={typo.error}>Cette adresse e-mail a l’air un peu bancale.</Text>
      </Section>

      <Section title="Boutons">
        <View className="gap-3">
          <Button>Se connecter</Button>
          <Button variant="outline">Enregistrer</Button>
          <View className="flex-row items-center gap-3">
            <Button variant="pill">Postuler</Button>
            <Button variant="ghost" left={<Icon name="pencil" size={16} strokeWidth={2.2} />}>
              Modifier
            </Button>
            <IconButton>
              <Icon name="chevron-left" size={24} strokeWidth={2.2} />
            </IconButton>
            <IconButton soft>
              <Icon name="bell" size={20} />
            </IconButton>
          </View>
          <Button disabled>Continuer (0)</Button>
        </View>
      </Section>

      <Section title="Champs">
        <Label>Adresse e-mail</Label>
        <Field icon="mail" placeholder="Entrez votre e-mail" height={46} />
        <View className="h-3" />
        <Field icon="lock-keyhole" placeholder="Entrez votre mot de passe" reveal height={46} />
        <View className="h-3" />
        <Field outline icon="search" placeholder="Rechercher une compétence" />
        <View className="h-3" />
        <Field icon="user-round" placeholder="Nom complet" error="Votre nom, s’il vous plaît." />
      </Section>

      <Section title="Puces et badges">
        <View className="flex-row flex-wrap gap-2">
          <Chip>C#</Chip>
          <Chip outline>Télétravail</Chip>
          <Chip outline active>
            CDI
          </Chip>
          <Chip outline softActive>
            Alternance
          </Chip>
          <MatchBadge value={86} />
        </View>
      </Section>

      <Section title="Sélection">
        <View className="flex-row items-center gap-4">
          <CheckDot on />
          <CheckDot on={false} />
          <Checkbox on />
          <Checkbox on={false} />
          <Toggle on={toggle} onChange={setToggle} label="Exemple" />
          <Toggle on={false} />
        </View>
      </Section>

      <Section title="Surfaces">
        <View className="gap-3">
          <Card className="p-4">
            <Text className="text-[14px] font-bold">Card</Text>
          </Card>
          <Card soft className="p-4">
            <Text className="text-[14px] font-bold">Card soft</Text>
          </Card>
          <View className="flex-row gap-3">
            <Tile className="flex-1 p-3">
              <Text className="text-[13px] font-semibold">Tile</Text>
            </Tile>
            <Tile selected className="flex-1 p-3">
              <Text className="text-[13px] font-semibold">Tile sélectionnée</Text>
            </Tile>
          </View>
          <DividerLabel>Ou continuer avec</DividerLabel>
        </View>
      </Section>

      <Section title="Visuels">
        <View className="flex-row items-center gap-4">
          <MatchRing value={86} label="Match" />
          <MatchRing value={72} size={64} stroke={7} />
          <CompanyLogo company={{ name: 'N2JSoft', logo: require('../../assets/logos/n2jsoft.png') }} size={52} />
          <CompanyLogo company={{ name: 'Kenno' }} size={52} />
          <TechIcon tech={{ label: 'React', img: require('../../assets/tech/react.png') }} />
          <TechIcon tech={{ label: 'Go', bg: '#E0F7FB', color: '#00ADD8' }} />
        </View>
        <View className="mt-3 gap-3">
          <MatchLocked />
          <MatchLocked compact />
        </View>
        <View className="mt-3 flex-row flex-wrap gap-2">
          <StatusPill status="sent" />
          <StatusPill status="in_progress" />
          <StatusPill status="interview" />
          <StatusPill status="rejected" />
          <StatusPill status="external_pending" />
        </View>
        <View className="mt-3">
          <TwoToneTitle black="Votre prochaine" yellow="opportunité commence ici" />
        </View>
        <View className="-mx-5 mt-3">
          <PageHeading title="Informations personnelles" subtitle="Elles servent à votre profil et à vos candidatures. Rien d’autre, promis." />
        </View>
      </Section>

      <Section title="Coquille (téléphone)">
        <View className="-mx-5 gap-3">
          <View className="border-y border-line">
            <TopBar title="Postuler" right={<IconButton><Icon name="x" size={22} strokeWidth={2.4} /></IconButton>} />
          </View>
          <BottomCta>
            <Button>Suivant</Button>
          </BottomCta>
          <TabBar active="accueil" />
          <TabBar active="candidatures" />
        </View>
      </Section>

      <Section title="Alertes">
        <View className="flex-row flex-wrap gap-2">
          <Button variant="pill" onPress={() => toast('Votre réponse a bien été prise en compte.', 'success', 'Réponse enregistrée.')}>
            Succès
          </Button>
          <Button variant="pill" onPress={() => toast('Veuillez répondre à toutes les questions pour continuer.', 'warning', 'Certaines questions sont obligatoires.')}>
            Avertissement
          </Button>
          <Button variant="pill" onPress={() => toast('Veuillez corriger les erreurs ci-dessous pour passer à l’étape suivante.', 'error')}>
            Erreur
          </Button>
          <Button variant="pill" onPress={() => toast('Paramètres du compte : bientôt disponibles.')}>
            Info
          </Button>
        </View>
      </Section>
    </ScrollView>
  );
}
