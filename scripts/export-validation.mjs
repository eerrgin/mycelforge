#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { formulate, parseLabImport } from "../src/lib/mycel/index.ts";

const properties = {
  compressiveMPa: ["compressiveMPa", "MPa"],
  densityKgM3: ["densityKgM3", "kg/m3"],
  lambdaWmK: ["lambdaWmK", "W/(m·K)"],
  waterGPerG: ["waterGPerG", "g/g"],
  sorptionMgPerG: ["sorptionMgPerG", "mg/g"],
};
function cell(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}
const columns = ["sample_id","property","predicted","measured","unit","provenance","split","measurement_id","measured_at","instrument","protocol","model_version","formulation_id"];
async function main() {
  const [, , input, output] = process.argv;
  if (!input || !output) throw new Error("Usage: node --experimental-strip-types scripts/export-validation.mjs measurements.jsonl predictions.csv");
  const rows = [];
  const source = await readFile(input, "utf8");
  for (const [index, line] of source.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const record = JSON.parse(line);
    for (const key of ["sample_id","measurement_id","measured_at","instrument","protocol","brief","measurements","split","provenance"]) {
      if (record[key] === undefined || record[key] === null || record[key] === "") throw new Error("Line " + (index+1) + ": missing " + key);
    }
    if (record.provenance !== "measured") throw new Error("Line " + (index+1) + ": provenance must be measured");
    if (!["train","validation","test"].includes(record.split)) throw new Error("Line " + (index+1) + ": invalid split");
    const found = Object.keys(properties).filter(key => record.measurements[key] !== undefined);
    if (!found.length) throw new Error("Line " + (index+1) + ": no supported measured properties");
    for (const key of found) {
      const value = record.measurements[key];
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new Error("Line " + (index+1) + ": invalid " + key);
    }
    const generated = formulate(record.brief);
    if (!generated.result) throw new Error("Line " + (index+1) + ": formulation failed: " + generated.error);
    const formulation = generated.result.primary;
    const imported = parseLabImport(record.measurements, formulation, record.measured_at);
    if (!imported.ok) throw new Error("Line " + (index+1) + ": lab import rejected: " + imported.error);
    // Score the pre-measurement prediction; never calibrate on the same held-out target.
    for (const property of found) {
      const [predictionKey, unit] = properties[property];
      rows.push({sample_id:record.sample_id,property,predicted:formulation.prediction[predictionKey],
        measured:record.measurements[property],unit,provenance:record.provenance,split:record.split,
        measurement_id:record.measurement_id,measured_at:record.measured_at,instrument:record.instrument,
        protocol:record.protocol,model_version:formulation.modelVersion,formulation_id:formulation.id});
    }
  }
  if (!rows.length) throw new Error("No measurement records found");
  const csv = [columns.join(","), ...rows.map(row => columns.map(key => cell(row[key])).join(","))].join("\n") + "\n";
  await writeFile(output,csv,"utf8");
  console.log(JSON.stringify({project:"MycelForge",rows:rows.length,output,
    split_counts:Object.fromEntries(["train","validation","test"].map(split=>[split,rows.filter(row=>row.split===split).length])),
    provenance:"measured",prediction_timing:"before measurement import"},null,2));
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
