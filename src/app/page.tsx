import { Alert, Button, Card, Col, Empty, Flex, Row, Statistic, Tag } from "antd";
import Title from "antd/es/typography/Title";
import Text from "antd/es/typography/Text";
import Paragraph from "antd/es/typography/Paragraph";
import { ArrowRightOutlined, PlusOutlined, SettingOutlined } from "@/components/antd-icons";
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
    <Flex vertical gap={24}>
      <Flex justify="space-between" align="center" wrap gap={16}>
        <div>
          <Title level={3} style={{ margin: 0 }}>プロジェクト</Title>
          <Paragraph type="secondary" style={{ marginBottom: 0, marginTop: 8 }}>
            ブランドを選んで、AI検索での見え方と改善の進捗を確認します。
          </Paragraph>
        </div>
        <Flex gap={8} wrap>
          <form action={createDemoAction}>
            <SubmitButton ghost pending="デモを準備中…">デモを追加</SubmitButton>
          </form>
          <Button type="primary" href="/projects/new" icon={<PlusOutlined />}>
            プロジェクトを作成
          </Button>
        </Flex>
      </Flex>
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Text strong>すべてのプロジェクト（{projects.length}）</Text>
        <Flex align="center" gap={8} wrap>
          <Tag color={engines.length ? "success" : "default"}>
            {engines.length ? engines.length + "モデル接続済み" : "検索モデル未接続"}
          </Tag>
          <Button type="link" href="/settings" icon={<SettingOutlined />}>接続設定</Button>
        </Flex>
      </Flex>
      {!projects.length ? (
        <Card>
          <Empty description="まだプロジェクトがありません">
            <Paragraph type="secondary">
              ブランド・競合・対象トピックを登録して計測を始めます。APIキーがなくてもデモで画面を確認できます。
            </Paragraph>
            <Button type="primary" href="/projects/new" icon={<PlusOutlined />}>自社ブランドを登録</Button>
          </Empty>
        </Card>
      ) : (
        <Row gutter={[24, 24]}>
          {projects.map((project) => {
            const run = latestDoneRun(project.id);
            const own = run
              ? entityStats(loadDataset(project.id, [run.id])).find((stat) => stat.type === "own")
              : null;
            return (
              <Col xs={24} md={12} xl={8} key={project.id}>
                <Card
                  title={project.name}
                  extra={project.is_demo ? <Tag>デモ</Tag> : null}
                  style={{ height: "100%" }}
                >
                  <Flex vertical gap={24}>
                    <div>
                      <Paragraph style={{ marginBottom: 4 }}>{project.category || "カテゴリ未設定"}</Paragraph>
                      <Text type="secondary" style={{ overflowWrap: "anywhere" }}>
                        {project.own_domains[0] || "ドメイン未設定"}
                      </Text>
                    </div>
                    <Row gutter={16}>
                      <Col span={12}>
                        <Statistic
                          title="言及率"
                          value={own?.n ? own.rate * 100 : "—"}
                          precision={0}
                          suffix={own?.n ? "%" : undefined}
                        />
                      </Col>
                      <Col span={12}>
                        <Statistic title="登録質問" value={listPrompts(project.id).length} suffix="件" />
                      </Col>
                    </Row>
                    <Text type="secondary">
                      最終計測：{run ? run.started_at.slice(0, 16) : "未計測"}
                    </Text>
                    <Button block href={"/projects/" + project.id} icon={<ArrowRightOutlined />} iconPlacement="end">
                      分析を開く
                    </Button>
                  </Flex>
                </Card>
              </Col>
            );
          })}
        </Row>
      )}
      {!engines.length && (
        <Alert
          type="info"
          showIcon
          title="実データの計測には検索モデルの接続が必要です"
          action={<Button size="small" href="/settings">接続設定へ</Button>}
        />
      )}
    </Flex>
  );
}
