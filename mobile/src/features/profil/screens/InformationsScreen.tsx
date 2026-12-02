/** Mockup #22 — Informations personnelles : formulaire validé, photo, réseaux (prototype p22-informations.js). */
import * as ImagePicker from 'expo-image-picker';
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';

import { InlineDatePicker, frDate, openDatePicker, toIso } from '@/features/onboarding/components/pickDate';
import { useCountries } from '@/shared/api/countries';
import { CityField } from '@/shared/ui/CityField';
import { AppPage, ProfileAside, useAppColumns } from '@/shared/layout';
import { isSignedIn, SESSION_KEY, syncSessionUserToStore, useSession, type SessionUser } from '@/shared/session';
import { ApiError, api, fileField, queryClient } from '@/shared/api';
import { store } from '@/shared/storage';
import {
  Button,
  Grid,
  Icon,
  OutlineField,
  PressField,
  SelectField,
  Text,
  TopBar,
  toast,
  typo,
  type IconName,
} from '@/shared/ui';

import { profileApi } from '../api';
import { ProfileAvatar } from '../components/ProfileAvatar';
import { avatarPhoto, me } from '../profile';

const PHONE_PREFIXES: [string, string, string, string][] = [
  ['FR', 'France', '🇫🇷', '+33'],
  ['BE', 'Belgique', '🇧🇪', '+32'],
  ['CH', 'Suisse', '🇨🇭', '+41'],
  ['CA', 'Canada', '🇨🇦', '+1'],
  ['BJ', 'Bénin', '🇧🇯', '+229'],
  ['SN', 'Sénégal', '🇸🇳', '+221'],
  ['CI', 'Côte d’Ivoire', '🇨🇮', '+225'],
  ['MA', 'Maroc', '🇲🇦', '+212'],
];
const SITUATIONS = ['Étudiant(e)', 'En recherche d’emploi', 'En poste', 'En reconversion', 'Freelance'];
const GENDERS = ['Homme', 'Femme', 'Non binaire', 'Je préfère ne pas répondre'];
const NETWORKS: [string, string, IconName, string][] = [
  ['linkedin', 'LinkedIn', 'linkedin', 'https://www.linkedin.com/in/…'],
  ['website', 'Site / Portfolio', 'link', 'https://votre-site.com'],
];
type Form = Record<string, string>;

export function InformationsScreen() {
  const { md, bar } = useAppColumns('narrow');
  const { width, fontScale } = useWindowDimensions();
  const compact = width / Math.max(fontScale, 1) < 420;
  const initial = me();
  const [f, setF] = useState<Form>(() => ({
    firstName: initial.firstName || '',
    lastName: initial.lastName || '',
    email: initial.email || '',
    phone: initial.phone || '',
    birth: initial.birth || '',
    gender: initial.gender || '',
    city: initial.city || '',
    country: initial.country || '',
    zip: initial.zip || '',
    situation: initial.situation || '',
    linkedin: initial.linkedin ?? '',
    website: initial.website ?? '',
  }));
  const [errors, setErrors] = useState<Form>({});
  const [saving, setSaving] = useState(false);
  const edited = useRef(new Set<string>());
  const { data: session } = useSession();
  const avatar = avatarPhoto(session);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [iosDate, setIosDate] = useState(false);
  const set = (k: string) => (v: string) => {
    edited.current.add(k);
    setF((x) => ({ ...x, [k]: v }));
  };
  const countries = useCountries();
  const country = countries.data?.find((option) => option.code === f.country || option.label === f.country);
  const prefix = PHONE_PREFIXES.find(([code, label]) => code === f.country || label === f.country);

  useEffect(() => {
    let active = true;
    profileApi
      .syncAllProfileToStore()
      .then(() => {
        if (!active) return;
        const fresh = me();
        setF((prev) => {
          const next: Form = {
            firstName: fresh.firstName || '',
            lastName: fresh.lastName || '',
            email: fresh.email || '',
            phone: fresh.phone || '',
            birth: fresh.birth || '',
            gender: fresh.gender || '',
            city: fresh.city || '',
            country: fresh.country || '',
            zip: fresh.zip || '',
            situation: fresh.situation || '',
            linkedin: fresh.linkedin || '',
            website: fresh.website || '',
          };
          for (const key of edited.current) next[key] = prev[key];
          return next;
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const pickPhoto = async () => {
    if (!isSignedIn() || uploadingPhoto) return;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.7,
        allowsEditing: Platform.OS !== 'web',
        aspect: [1, 1],
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const size = asset.file?.size ?? asset.fileSize;
      if (size !== undefined && size > 2 * 1024 * 1024) {
        toast('Photo trop lourde (2 Mo max).', 'error');
        return;
      }
      setUploadingPhoto(true);
      const form = new FormData();
      form.append('file', fileField({
        uri: asset.uri,
        name: asset.fileName || 'photo.jpg',
        mimeType: asset.mimeType,
        file: asset.file,
      }));
      await queryClient.cancelQueries({ queryKey: SESSION_KEY });
      const user = await api.put<SessionUser>('/me/account/avatar/', form, { auth: true });
      store.set('avatarData', '');
      syncSessionUserToStore(user);
      queryClient.setQueryData(SESSION_KEY, user);
      toast('Photo de profil enregistrée.', 'success');
    } catch (error) {
      toast(error instanceof ApiError ? error.message : 'Impossible d’enregistrer la photo.', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const save = (goToNext = false) => {
    if (saving) return;
    const e: Form = {};
    if (!f.firstName?.trim()) e.firstName = 'Prénom requis.';
    if (!f.lastName?.trim()) e.lastName = 'Nom requis.';
    if (!f.city?.trim()) e.city = 'Ville requise.';
    if (f.phone && !/^[\d\s+().-]{6,20}$/.test(f.phone)) e.phone = 'Numéro invalide.';
    for (const k of ['linkedin', 'website'])
      if (f[k] && !/^https?:\/\/\S+\.\S+/.test(f[k])) e[k] = 'Lien invalide (https://…).';
    setErrors(e);
    if (Object.keys(e).length) return toast('Quelques champs à corriger avant d’enregistrer.', 'warning');
    // The e-mail is shown but not editable (disabled field: not part of the submitted form).
    const rememberSavedProfile = () => {
      const { email: _email, ...data } = f;
      store.set('profile', { ...store.get('profile', {}), ...data });
      store.set('user', {
        ...store.get('user', {}),
        firstName: f.firstName.trim(),
        lastName: f.lastName.trim(),
        first_name: f.firstName.trim(),
        last_name: f.lastName.trim(),
        phone: f.phone?.trim() || '',
      });
      store.set('firstName', f.firstName.trim());
      store.set('lastName', f.lastName.trim());
      store.set('city', f.city.trim());
    };
    const done = () => {
      if (goToNext) router.push('/profil/cv' as Href);
      else router.replace('/profil' as Href);
    };
    if (isSignedIn()) {
      setSaving(true);
      profileApi
        .updateProfile({
          firstName: f.firstName.trim(),
          lastName: f.lastName.trim(),
          phone: f.phone?.trim() || '',
          birth: f.birth || '',
          gender: f.gender || undefined,
          situation: f.situation || undefined,
          linkedin: f.linkedin || '',
          website: f.website || '',
          address: f.city.trim(),
          country: country?.code,
          postalCode: f.zip.trim(),
          clearCity: edited.current.has('city') || edited.current.has('country'),
        })
        .then(() => {
          rememberSavedProfile();
          toast('Informations enregistrées avec succès.', 'success');
          done();
        })
        .catch((err: unknown) => {
          const reason = err instanceof ApiError ? err.message : 'Vérifiez votre connexion.';
          toast(`Impossible de terminer l’enregistrement. ${reason}`, 'error');
        })
        .finally(() => setSaving(false));
    } else {
      toast('Connectez-vous pour enregistrer vos informations.', 'warning');
    }
  };

  const pickBirth = () => setIosDate(!openDatePicker(f.birth, (iso) => (set('birth')(iso), setIosDate(false))));

  return (
    <AppPage aside={<ProfileAside />}
      width="narrow"
      header={
        <View style={{ paddingHorizontal: bar }}>
          <TopBar crumbs={[['Accueil', '/accueil'], ['Mon profil', '/profil'], ['Informations personnelles']]} backTo="/profil" />
        </View>
      }
      bottom={
        <View className={md ? 'w-full max-w-[360px] gap-2' : 'w-full gap-2'}>
          <Button disabled={saving} className="h-auto min-h-[52px] px-4 py-3" textClassName="shrink text-center text-[16px]" onPress={() => save(true)}>
            Enregistrer et passer à Mon CV →
          </Button>
          <Button disabled={saving} variant="ghost" className="h-auto min-h-[44px] self-center px-4 py-2" textClassName="shrink text-center text-[13px] text-muted" onPress={() => save(false)}>
            Enregistrer et revenir au profil
          </Button>
        </View>
      }
    >
      <Text accessibilityRole="header" className={`${typo.page} ${compact ? 'text-[22px]' : 'text-[25px]'}`}>
        Informations personnelles
      </Text>
      <Text className="mt-1 text-[13.5px] leading-snug text-muted">
        Elles servent à votre profil et à vos candidatures. Rien d’autre, promis.
      </Text>

      <View className={`mt-4 gap-3 rounded-[18px] bg-field p-3.5 ${compact ? 'items-start' : 'flex-row items-center'}`}>
        <ProfileAvatar size={84} />
        <View className={compact ? 'w-full' : 'min-w-0 flex-1'}>
          <Text className="text-[14.5px] font-bold">Photo de profil</Text>
          <Text className="text-[12px] leading-snug text-muted">Une photo pro, pas celle de vos vacances.</Text>
          <Button
            variant="ghost"
            onPress={pickPhoto}
            disabled={uploadingPhoto}
            className="mt-2 h-auto min-h-[44px] self-start py-2"
            textClassName="shrink text-center text-[13px]"
            left={<Icon name="camera" size={16} />}
          >
            {uploadingPhoto ? 'Enregistrement…' : avatar ? 'Changer la photo' : 'Ajouter une photo'}
          </Button>
        </View>
      </View>

      <Text accessibilityRole="header" className={`mt-5 ${typo.section}`}>
        Informations de base
      </Text>
      <Grid
        className="mt-2.5"
        cols={compact ? 1 : 2}
        gap={10}
        items={['firstName', 'lastName', 'email', 'phone', 'birth', 'gender']}
        render={(k) => {
          if (k === 'firstName')
            return (
              <OutlineField
                label="Prénom *"
                icon="user-round"
                value={f.firstName}
                onChangeText={set('firstName')}
                error={errors.firstName}
                autoComplete="given-name"
              />
            );
          if (k === 'lastName')
            return (
              <OutlineField
                label="Nom *"
                icon="user-round"
                value={f.lastName}
                onChangeText={set('lastName')}
                error={errors.lastName}
                autoComplete="family-name"
              />
            );
          if (k === 'email') return <OutlineField label="E-mail *" icon="mail" value={f.email} disabled />;
          if (k === 'phone')
            return (
              <OutlineField
                label="Téléphone"
                icon="phone"
                className="gap-1.5 px-2.5"
                prefix={prefix && <Text className="text-[13px]">{`${prefix[2]} ${prefix[3]}`}</Text>}
                value={f.phone}
                onChangeText={set('phone')}
                keyboardType="phone-pad"
                autoComplete="tel"
                error={errors.phone}
              />
            );
          if (k === 'birth' && Platform.OS === 'web')
            return (
              <View className="min-w-0 gap-1.5">
                <label htmlFor="birth-date" style={{ fontSize: 13, fontWeight: 600, color: 'rgb(var(--c-ink))' }}>
                  Date de naissance
                </label>
                <input
                  id="birth-date"
                  type="date"
                  autoComplete="bday"
                  max={toIso(new Date())}
                  value={f.birth}
                  onChange={(event) => set('birth')(event.currentTarget.value)}
                  style={{
                    boxSizing: 'border-box',
                    width: '100%',
                    minWidth: 0,
                    minHeight: 48,
                    padding: '8px 12px',
                    border: '1px solid rgb(var(--c-line))',
                    borderRadius: 12,
                    background: 'rgb(var(--c-canvas))',
                    color: 'rgb(var(--c-ink))',
                    colorScheme: 'light dark',
                    fontSize: 16,
                  }}
                />
              </View>
            );
          if (k === 'birth')
            return (
              <PressField
                label="Date de naissance"
                icon="calendar"
                value={f.birth ? frDate(f.birth) : ''}
                placeholder="jj/mm/aaaa"
                onPress={pickBirth}
                right={<Icon name="calendar" size={16} />}
              />
            );
          return (
            <SelectField label="Genre" icon="user-round" value={f.gender} options={GENDERS} onChange={set('gender')} />
          );
        }}
      />
      {iosDate && <InlineDatePicker value={f.birth} onPick={(iso) => (set('birth')(iso), setIosDate(false))} />}

      <Text accessibilityRole="header" className={`mt-5 ${typo.section}`}>
        Localisation
      </Text>
      <View className="mt-2.5 gap-2.5">
        <CityField
          label="Ville actuelle *"
          country={country?.code}
          value={f.city}
          onChange={set('city')}
          error={errors.city}
        />
        <View className={compact ? 'gap-2.5' : 'flex-row gap-2.5'}>
          <View className={compact ? 'w-full' : 'min-w-0 flex-1'}>
            <SelectField
              label="Pays"
              value={country?.label || f.country}
              placeholder={countries.isPending ? 'Chargement des pays…' : 'Sélectionner un pays'}
              options={countries.data?.map((option) => option.label) ?? []}
              searchable
              onChange={(label) => {
                const next = countries.data?.find((option) => option.label === label);
                if (!next || next.code === country?.code) return;
                set('country')(next.code);
                set('city')('');
                set('zip')('');
              }}
            />
            {countries.isError && <Text className="mt-1 text-danger" onPress={() => void countries.refetch()}>Pays indisponibles. Réessayer</Text>}
          </View>
          <View className={compact ? 'w-full' : 'min-w-0 flex-1'}>
            <OutlineField
              label="Code postal"
              icon="hash"
              value={f.zip}
              onChangeText={set('zip')}
            />
          </View>
        </View>
      </View>

      <Text accessibilityRole="header" className={`mt-5 ${typo.section}`}>
        Informations professionnelles
      </Text>
      <View className="mt-2.5">
        <SelectField
          label="Situation actuelle"
          icon="briefcase-business"
          value={f.situation}
          options={SITUATIONS}
          onChange={set('situation')}
        />
      </View>

      <Text accessibilityRole="header" className={`mt-5 ${typo.section}`}>
        Réseaux professionnels <Text className="text-[12px] font-normal text-muted">(optionnel)</Text>
      </Text>
      <View className="mt-2.5 gap-2">
        {NETWORKS.map(([k, label, ic, ph]) => (
          <View key={k}>
            <View className={compact ? 'gap-1.5' : 'flex-row items-center gap-2'}>
              <View className="flex-row items-center gap-2" style={compact ? undefined : { width: 110 }}>
                <Icon name={ic} size={16} />
                <Text className="text-[12.5px] font-medium">{label}</Text>
              </View>
              <View className={compact ? 'w-full' : 'min-w-0 flex-1'}>
                <OutlineField
                  className="h-[42px]"
                  value={f[k]}
                  onChangeText={set(k)}
                  placeholder={ph}
                  keyboardType="url"
                  autoCapitalize="none"
                  error={errors[k] ? ' ' : undefined}
                  errorClassName="hidden"
                />
              </View>
            </View>
            {errors[k] ? <Text className={`${typo.error} ${compact ? '' : 'pl-[118px]'}`}>{errors[k]}</Text> : null}
          </View>
        ))}
      </View>
    </AppPage>
  );
}
