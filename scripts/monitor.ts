/**
 * 定期計測用CLI（cron / GitHub Actions / Cloud Scheduler 等から実行）
 *   npm run monitor -- --project 1 --samples 3 [--engines chatgpt,gemini,claude]
 * --engines 省略時は APIキーが設定済みのエンジンすべて。
 */
import { configuredEngines } from "../src/lib/engines";
import { createRun, estimateRun, executeRun } from "../src/lib/runner";
import { generateActions } from "../src/lib/actions";
import { getRun, type EngineId } from "../src/lib/models";

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const projectId = Number(arg("project"));
  if (!projectId) throw new Error("--project <id> が必要です");
  const samples = Number(arg("samples") ?? 3);
  const engines = (arg("engines")?.split(",") ?? configuredEngines().map((e) => e.id)) as EngineId[];
  if (!engines.length) throw new Error("APIキーが設定されたエンジンがありません（.env を確認）");
  const est = estimateRun({ projectId, engines, samples });
  console.log(`質問 ${est.prompts}件 × エンジン ${engines.length} × ${samples}回 = ${est.calls}コール（概算 $${est.costUsd}）`);
  const runId = createRun({ projectId, engines, samples, label: arg("label") });
  await executeRun(runId);
  const run = getRun(runId)!;
  console.log(`完了: run=${runId} status=${run.status} 成功=${run.done - run.failed} 失敗=${run.failed}`);
  console.log(`新規アクション: ${generateActions(projectId)}件`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
