import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { getCtx } from "@/server/context";
import { Capture } from "./capture";
import { readSample, SAMPLE_IDS } from "./samples";
import { Samples } from "./sample-list";

export const metadata: Metadata = { title: "Juntar fatura" };
export const maxDuration = 60;

export default async function CapturePage() {
  const { demo } = await getCtx();
  if (!demo) {
    return (
      <>
        <PageHeader title="Juntar fatura">Fotografa o papel ou escolhe o ficheiro. Confirmas os dados antes de contarem.</PageHeader>
        <Capture />
      </>
    );
  }
  const samples = await Promise.all(SAMPLE_IDS.map(async (id) => {
    const { title, hint } = await readSample(id);
    return { id, title, hint };
  }));
  return (
    <>
      <PageHeader title="Juntar fatura">Na demonstração não se enviam ficheiros. Experimenta com uma destas faturas inventadas.</PageHeader>
      <Samples samples={samples} />
    </>
  );
}
