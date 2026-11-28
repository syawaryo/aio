import { Alert, Button, Paper, Flex, SimpleGrid, Stack, Badge, Title, Text } from "@mantine/core";
import { MetricValue } from "@/components/mantine-page-parts";
import { ArrowRightOutlined, PlusOutlined, SettingOutlined } from "@/components/client-icons";
import { listProjects, latestDoneRun, listPrompts } from "@/lib/models";
import { entityStats, loadDataset } from "@/lib/analysis/metrics";
import { configuredEngines } from "@/lib/engines";
import { createDemoAction } from "./actions";
import { SubmitButton } from "@/components/submit";

export const dynamic = "force-dynamic";

export default function Home() {
  const projects = listProjects();
  const engines = configuredEngines();

  return (
    <Flex direction="column" gap={24}>
      <Flex justify="space-between" align="center" wrap="wrap" gap={16}>
        <div>
          <Title order={3} style={{ margin: 0 }}>プロジェクト</Title>
          <Text c="dimmed" style={{ marginBottom: 0, marginTop: 8 }}>
            ブランドを選んで、AI検索での見え方と改善の進捗を確認します。
          </Text>
        </div>
        <Flex gap={8} wrap="wrap">
          <form action={createDemoAction}>
            <SubmitButton ghost pending="デモを準備中…">デモを追加</SubmitButton>
          </form>
          <Button component="a" href="/projects/new" leftSection={<PlusOutlined />}>
            プロジェクトを作成
          </Button>
        </Flex>
      </Flex>
      <Flex justify="space-between" align="center" wrap="wrap" gap={8}>
        <Text fw={600}>すべてのプロジェクト（{projects.length}）</Text>
        <Flex align="center" gap={8} wrap="wrap">
          <Badge color={engines.length ? "green" : "gray"}>
            {engines.length ? engines.length + "モデル接続済み" : "検索モデル未接続"}
          </Badge>
          <Button component="a" variant="subtle" href="/settings" leftSection={<SettingOutlined />}>接続設定</Button>
        </Flex>
      </Flex>
      {!projects.length ? (
        <Paper withBorder p="lg">
          <Stack align="center"><Title order={4}>まだプロジェクトがありません</Title>
            <Text c="dimmed">
              ブランド・競合・対象トピックを登録して計測を始めます。APIキーがなくてもデモで画面を確認できます。
            </Text>
            <Button component="a" href="/projects/new" leftSection={<PlusOutlined />}>自社ブランドを登録</Button>
          </Stack>
        </Paper>
      ) : (
        <SimpleGrid cols={{ base: 1, md: 2, xl: 3 }} spacing="lg">
          {projects.map((project) => {
            const run = latestDoneRun(project.id);
            const own = run
              ? entityStats(loadDataset(project.id, [run.id])).find((stat) => stat.type === "own")
              : null;
            return (
              <div key={project.id}>
                <Paper withBorder p="lg" h="100%"><Flex justify="space-between" mb="lg"><Title order={4}>{project.name}</Title>{project.is_demo && <Badge variant="light">デモ</Badge>}</Flex>
                  <Flex direction="column" gap={24}>
                    <div>
                      <Text style={{ marginBottom: 4 }}>{project.category || "カテゴリ未設定"}</Text>
                      <Text c="dimmed" style={{ overflowWrap: "anywhere" }}>
                        {project.own_domains[0] || "ドメイン未設定"}
                      </Text>
                    </div>
                    <SimpleGrid cols={2}>
                      <div>
                        <MetricValue
                          title="言及率"
                          value={own?.n ? own.rate * 100 : "—"}
                          precision={0}
                          suffix={own?.n ? "%" : undefined}
                        />
                      </div>
                      <div>
                        <MetricValue title="登録質問" value={listPrompts(project.id).length} suffix="件" />
                      </div>
                    </SimpleGrid>
                    <Text c="dimmed">
                      最終計測：{run ? run.started_at.slice(0, 16) : "未計測"}
                    </Text>
                    <Button component="a" fullWidth href={"/projects/" + project.id} leftSection={<ArrowRightOutlined />}>
                      分析を開く
                    </Button>
                  </Flex>
                </Paper>
              </div>
            );
          })}
        </SimpleGrid>
      )}
      {!engines.length && (
        <Alert
          color="blue"
          title="実データの計測には検索モデルの接続が必要です"
        ><Button component="a" size="xs" href="/settings">接続設定へ</Button></Alert>
      )}
    </Flex>
  );
}
