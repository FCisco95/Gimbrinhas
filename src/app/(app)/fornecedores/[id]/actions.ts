"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { act } from "@/server/action";
import { saveSupplier, supplierInput } from "@/server/catalog";

export async function saveSupplierAction(id: string, data: FormData) {
  const r = await act((tx) => saveSupplier(tx, z.uuid().parse(id), supplierInput.parse(Object.fromEntries(data))));
  if (r.ok) revalidatePath("/", "layout");
  return r;
}
