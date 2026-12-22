"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { act } from "@/server/action";
import { categoryInput, orgInput, saveCategory, saveOrg } from "@/server/catalog";

export async function saveRestaurant(data: FormData) {
  const r = await act(async (tx, ctx) => saveOrg(tx, ctx.orgId, orgInput.parse(Object.fromEntries(data))));
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

export async function saveCategoryAction(id: string | null, data: FormData) {
  const r = await act(async (tx, ctx) => saveCategory(tx, ctx.orgId, z.uuid().nullable().parse(id), categoryInput.parse(Object.fromEntries(data))));
  if (r.ok) revalidatePath("/", "layout");
  return r;
}
