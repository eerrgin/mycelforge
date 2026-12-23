import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("exports traceable model-vs-lab pairs without same-row calibration leakage", async () => {
  const dir = await mkdtemp(join(tmpdir(), "mycel-validation-"));
  try {
    const input = join(dir, "measurements.jsonl");
    const output = join(dir, "predictions.csv");
    const record = {
      sample_id: "specimen-001", measurement_id: "lab-record-001",
      measured_at: "2026-12-23T10:00:00.000Z", instrument: "compression-tester-01",
      protocol: "documented-compression-protocol-v1", split: "test", provenance: "measured",
      brief: {intent:"load-bearing",climate:"temperate",substrates:["sawdust","hemp","straw"],
        priority:"strength",scale:"panel",press:"on",maxDays:21},
      measurements: {compressiveMPa:0.42,densityKgM3:310}
    };
    await writeFile(input, JSON.stringify(record)+"\n");
    const run = spawnSync(process.execPath, ["--experimental-strip-types","scripts/export-validation.mjs",input,output], {encoding:"utf8"});
    assert.equal(run.status,0,run.stderr);
    const csv = await readFile(output,"utf8");
    assert.match(csv,/provenance/);
    assert.match(csv,/specimen-001/);
    assert.match(csv,/compressiveMPa/);
    assert.match(csv,/densityKgM3/);
    assert.match(csv,/measured/);
    assert.match(run.stdout,/"prediction_timing": "before measurement import"/);
  } finally {
    await rm(dir,{recursive:true,force:true});
  }
});
