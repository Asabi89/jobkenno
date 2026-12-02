import { ScrollView, View } from 'react-native';

import { Card, Text, TopBar, typo } from '@/shared/ui';

/**
 * Provisional screen for a route that is not migrated yet (see MIGRATION.md).
 * Shows which prototype file it replaces, so navigation can be tested end to end meanwhile.
 */
export function ToMigrate({ code, title, source }: { code: string; title: string; source: string }) {
  return (
    <View className="flex-1 bg-canvas">
      <TopBar title={title} />
      <ScrollView contentContainerClassName="px-5 pb-10 pt-4">
        <Card soft className="p-4">
          <Text className={typo.section}>{code} · {title}</Text>
          <Text className={`${typo.sub} mt-1`}>Écran à migrer depuis le prototype : frontend/js/pages/{source}</Text>
        </Card>
      </ScrollView>
    </View>
  );
}
