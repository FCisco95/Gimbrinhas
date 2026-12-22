"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { todayInLisbon } from "@/domain/dates";
import { act } from "@/server/action";
import { recurringInput, saveRecurring, setRecurringActive } from "@/server/catalog";

export async function saveRecurringAction(id: string | null, data: FormData) {
  const r = await act(async (tx, ctx) => saveRecurring(tx, ctx.orgId, z.uuid().nullable().parse(id), recurringInput.parse(Object.fromEntries(data)), todayInLisbon()));
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

export async function toggleRecurringAction(id: string, active: boolean) {
  const r = await act(async (tx, ctx) => setRecurringActive(tx, ctx.orgId, z.uuid().parse(id), z.boolean().parse(active), todayInLisbon()));
  if (r.ok) revalidatePath("/", "layout");
  return r;
}
