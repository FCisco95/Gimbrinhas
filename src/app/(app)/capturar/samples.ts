import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { addDays, todayInLisbon } from "@/domain/dates";
import type { IntakeFile, IntakeOptions } from "@/server/intake";

/* As faturas de exemplo em samples/ (geradas por scripts/make-samples.ts). */

export const SAMPLE_IDS = ["azeite", "horta", "credito"] as const;
export type SampleId = (typeof SAMPLE_IDS)[number];

const schema = z.object({
  title: z.string(), hint: z.string(), file: z.string().regex(/^[\w-]+\.(png|jpg)$/), supplierName: z.string(),
  lines: z.array(z.object({
    description: z.string(), quantity: z.number(), unit: z.string(), netCents: z.number().int(), vatRate: z.number(),
    packaging: z.object({ factor: z.number(), baseUnit: z.enum(["kg", "l", "un"]) }),
  })),
});

const dir = () => path.join(process.cwd(), "samples");
export const readSample = async (id: SampleId) => schema.parse(JSON.parse(await readFile(path.join(dir(), `${id}.json`), "utf8")));

export async function loadSample(id: SampleId, today = todayInLisbon()): Promise<{ file: IntakeFile; opts: IntakeOptions }> {
  const s = await readSample(id);
  const bytes = new Uint8Array(await readFile(path.join(dir(), s.file)));
  return {
    file: { bytes, filename: `exemplo-${s.file}`, source: "sample" },
    // Os ficheiros são fixos: a data passa a ser a de ontem para a fatura parecer acabada de chegar.
    opts: { skipKnownFile: true, sample: { supplierName: s.supplierName, lines: s.lines, issueDate: addDays(today, -1) } },
  };
}
