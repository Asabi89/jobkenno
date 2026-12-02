import { Redirect } from 'expo-router';

import { splashShown } from '@/features/bienvenue/screens/SplashScreen';
import { AccueilScreen } from '@/features/offres/screens/AccueilScreen';

/** Root address: the splash once per app launch (prototype main.js), then p07 — Accueil. */
export default function Index() {
  if (!splashShown()) return <Redirect href="/splash" />;
  return <AccueilScreen />;
}
