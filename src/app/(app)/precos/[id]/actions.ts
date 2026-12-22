"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { act } from "@/server/action";
import { articleName, renameArticle } from "@/server/catalog";

export async function renameArticleAction(id: string, data: FormData) {
  const r = await act((tx) => renameArticle(tx, z.uuid().parse(id), articleName.parse(data.get("name"))));
  if (r.ok) revalidatePath("/", "layout");
  return r;
}
