/**
 * Configuration dynamique : reprend app.json et ajoute ce qui dépend des identifiants OAuth (fichier .env) :
 * - schémas de redirection Google natifs (identifiant client inversé), sinon le retour d'autorisation n'arrive
 *   pas dans l'app ;
 * - « Se connecter avec Apple » sur iOS.
 */
const reverse = (clientId) =>
  clientId ? `com.googleusercontent.apps.${clientId.replace('.apps.googleusercontent.com', '')}` : null;

module.exports = ({ config }) => {
  const schemes = [
    config.scheme,
    reverse(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID),
    reverse(process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID),
  ].filter(Boolean);
  return {
    ...config,
    scheme: schemes.length > 1 ? schemes : config.scheme,
    ios: { ...config.ios, usesAppleSignIn: true },
    plugins: [...(config.plugins || []), 'expo-apple-authentication'],
  };
};
