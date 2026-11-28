import { test } from "node:test";
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { createEvidenceTask, getEvidence, parseEvidenceFilters } from "../src/lib/evidence";

process.env.DATABASE_PATH = ":memory:";
test("evidence scopes citations and validates every selected answer before saving", () => {
  const d = db();
  d.exec(`INSERT INTO projects(id,name,brand_name) VALUES(1,'one','Own'),(2,'two','Other');
    INSERT INTO prompts(id,project_id,text) VALUES(1,1,'question'),(2,2,'foreign');
    INSERT INTO runs(id,project_id,status) VALUES(1,1,'done'),(2,2,'done'),(3,1,'running');
    INSERT INTO responses(id,run_id,prompt_id,engine,answer,error) VALUES
      (1,1,1,'chatgpt','mention',NULL),(2,1,1,'gemini','citation',NULL),(3,1,1,'chatgpt','failed','error'),(4,2,2,'chatgpt','foreign',NULL);
    INSERT INTO mentions(response_id,entity_type,entity_id,first_pos,rank) VALUES(1,'own',1,0,1);
    INSERT INTO citations(response_id,url,domain,cited,source_type,entity_id) VALUES
      (1,'https://own.example/retrieved','own.example',0,'own',1),(2,'https://own.example/cited','own.example',1,'own',1);`);
  assert.deepEqual(getEvidence(1,{runId:1}).responses.map(r=>r.id),[1,2]);
  assert.deepEqual(getEvidence(1,{runId:1,entityKey:'own:1',kind:'citation'}).responses.map(r=>r.id),[2]);
  assert.deepEqual(getEvidence(1,{runId:1,entityKey:'own:1',kind:'mention'}).responses.map(r=>r.id),[1]);
  assert.equal(getEvidence(1,{runId:1,engine:'chatgpt',domain:'own.example',kind:'citation'}).total,0);
  for (const filters of [{runId:2},{runId:3},{runId:1,promptId:2},{runId:1,entityKey:'own:2'}]) assert.throws(()=>getEvidence(1,filters));
  assert.throws(()=>parseEvidenceFilters({runId:1,engine:'invalid'}));
  const input = {runId:1,title:'Review evidence',detail:'Check source',category:'own_content',responseIds:[2]};
  for (const responseIds of [[],[4],[2,4],[3]]) assert.throws(()=>createEvidenceTask(1,{...input,responseIds}));
  assert.throws(()=>createEvidenceTask(1,{...input,engine:'chatgpt'}));
  assert.equal((d.prepare('SELECT count(*) AS n FROM actions').get() as {n:number}).n,0);
  const id=createEvidenceTask(1,{...input,responseIds:[1,2]});
  const row=d.prepare('SELECT evidence FROM actions WHERE id=?').get(id) as {evidence:string};
  const evidence=JSON.parse(row.evidence);
  assert.deepEqual(evidence.responseIds,[1,2]);
  assert.deepEqual(evidence.citationUrls,['https://own.example/cited']);
  assert.equal(evidence.conditions.runId,1);
  d.close();
});
