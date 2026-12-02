/**
 * Catalogue console (lot B, 24/10/2026) — every building block of Kenno Recruit and Kenno Admin on one page, with
 * the same fixed data as the prototype page frontend/js/pages/c00-catalogue-console.js (route /catalogue-console),
 * against which it is compared pixel by pixel. Not linked from the app.
 */
import { View, useWindowDimensions } from 'react-native';

import { Card, ConsoleButton, ConsoleLayout, DataTable, Donut, HBars, Head, Kpis, Legend, LineChart, Pager, Panel, Person, Pill, ScoreRing, SkillTags, StatusPill, Tabs, wave, type Kpi, type Slice } from '@/shared/console';
import { Text } from '@/shared/ui';

const KPIS: Kpi[] = [
  ['briefcase-business', 'Active jobs', '24', '12%', true, true, '#2F6FE4', '#E8F0FE'],
  ['users', 'Candidates', '1,248', '8%', true, true, '#7C3AED', '#F0EAFD'],
  ['calendar-days', 'Interviews', '36', '4%', false, false, '#E8A800', '#FFF4CC'],
  ['user-check', 'Hires', '9', '', true, true, '#16A34A', '#E4F7EA'],
];
const MONTHS = ['Jan', 'Mar', 'May', 'Jul', 'Sep', 'Oct'];
const DONUT: Slice[] = [['Kenno Jobboard', 42, '#2F6FE4'], ['Career page', 26, '#16A34A'], ['LinkedIn', 15, '#F59E0B'], ['Referrals', 9, '#7C3AED'], ['Other', 8, '#9AA1AE']];
const BARS: Slice[] = [['Engineering', 412, '#2F6FE4', '29%'], ['Design', 231, '#7C3AED', '16%'], ['Product', 189, '#16A34A', '13%'], ['Marketing', 142, '#F59E0B', '10%']];
type Row = [name: string, who: string, job: string, status: string, applied: string, match: number];
const ROWS: Row[] = [
  ['Sophie Martin', 'SM', 'Frontend Developer', 'Active', 'Oct 20, 2026', 94],
  ['Moussa Diallo', 'MD', 'Backend Developer', 'Pending', 'Oct 18, 2026', 81],
  ['Julie Bernard', 'JB', 'Product Designer', 'Rejected', 'Oct 15, 2026', 67],
  ['Antoine Leroy', 'AL', 'DevOps Engineer', 'Approved', 'Oct 12, 2026', 72],
];
const PILLS = ['Active', 'Pending', 'Under review', 'Running', 'Rejected', 'Expired', 'High', 'Medium', 'Low'];
const STATUS = ['Active', 'Paused', 'Closed', 'Draft'];
const SKILLS = ['React', 'TypeScript', 'Next.js', 'Node.js', 'GraphQL'];

/** xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-3: side by side from 1280 px, stacked below. */
function Row2({ left, right }: { left: React.ReactNode; right: React.ReactNode }) {
  const { width } = useWindowDimensions();
  if (width < 1280) {
    return (
      <View className="mt-3 gap-3">
        {left}
        {right}
      </View>
    );
  }
  return (
    <View className="mt-3 flex-row items-start gap-3">
      <View className="min-w-0" style={{ flex: 1.4 }}>
        {left}
      </View>
      <View className="min-w-0 flex-1">{right}</View>
    </View>
  );
}

export function CatalogueConsoleScreen() {
  return (
    <ConsoleLayout space="recruit" active="dashboard">
      <Head
        title="Catalogue console"
        sub="Building blocks of Kenno Recruit and Kenno Admin."
        actions={
          <>
            <ConsoleButton className="h-10" icon="download" label="Export" />
            <ConsoleButton className="h-10" variant="primary" icon="plus" label="Create" />
          </>
        }
      />
      <Kpis items={KPIS} xl={4} />
      <Tabs items={[['overview', 'Overview'], ['table', 'Table'], ['charts', 'Charts']]} active="overview" />
      <View className="mt-1">
        <Row2
          left={
            <Card title="Line chart">
              <LineChart series={[['Applications', '#2F6FE4', wave(30, 140, 40, 3, 2.1)], ['Hires', '#16A34A', wave(30, 40, 15, 1, 2.6, 1)]]} xLabels={MONTHS} yMax={300} />
            </Card>
          }
          right={
            <Card title="Donut">
              <View className="mt-3 flex-row flex-wrap items-center gap-4">
                <Donut items={DONUT} total="1,248" caption="candidates" size={140} />
                <Legend items={DONUT} />
              </View>
            </Card>
          }
        />
      </View>
      <Row2
        left={
          <Card title="Table">
            <View className="mt-2">
              <DataTable<Row>
                rowKey={(r) => r[1]}
                minWidth={560}
                rows={ROWS}
                columns={[
                  {
                    title: 'Candidate',
                    flex: 2,
                    cell: (r) => (
                      <View className="flex-row items-center gap-2.5">
                        <Person who={r[1]} size={32} />
                        <View className="min-w-0">
                          <Text numberOfLines={1} className="text-[12.5px] font-semibold">
                            {r[0]}
                          </Text>
                          <Text numberOfLines={1} className="text-[11.5px] text-muted">
                            {r[2]}
                          </Text>
                        </View>
                      </View>
                    ),
                  },
                  { title: 'Status', cell: (r) => <Pill status={r[3]} /> },
                  { title: 'Applied', cell: (r) => r[4] },
                  { title: 'Match', flex: 0.6, cell: (r) => <ScoreRing value={r[5]} color={r[5] >= 80 ? '#16A34A' : '#F59E0B'} size={36} stroke={3.5} /> },
                ]}
              />
            </View>
            <Pager shown={4} total={24} label="candidates" />
          </Card>
        }
        right={
          <View className="gap-3">
            <Card title="Horizontal bars">
              <HBars items={BARS} max={412} />
            </Card>
            <Panel title="Pills & tags" sub="Statuses, skills, scores, people.">
              <View className="mt-3 flex-row flex-wrap gap-1.5">
                {PILLS.map((p) => (
                  <Pill key={p} status={p} />
                ))}
              </View>
              <View className="mt-3 flex-row flex-wrap gap-1.5">
                {STATUS.map((p) => (
                  <StatusPill key={p} status={p} />
                ))}
              </View>
              <View className="mt-3 flex-row flex-wrap gap-1.5">
                <SkillTags skills={SKILLS} max={3} />
              </View>
              <View className="mt-3 flex-row items-center gap-3">
                <ScoreRing value={94} color="#16A34A" />
                <ScoreRing value={72} color="#F59E0B" />
                <ScoreRing value={45} color="#E5484D" />
                <Person who="SM" size={40} />
                <Person who="MD" size={40} />
                <Person who="JB" size={40} />
              </View>
              <View className="mt-3 flex-row flex-wrap gap-2">
                <ConsoleButton label="Default" />
                <ConsoleButton variant="primary" label="Primary" />
                <ConsoleButton variant="navy" label="Navy" />
              </View>
            </Panel>
          </View>
        }
      />
    </ConsoleLayout>
  );
}
