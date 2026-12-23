"use client";

import { useSyncExternalStore } from "react";
import { EMPTY_GUIDED, readGuided, type GuidedState } from "@/domain/guided-test";

/* Fica só neste browser. Sem armazenamento (navegação privada) funciona até fechar a página. */
const KEY = "gimbrinhas-teste";
const listeners = new Set<() => void>();
let state: GuidedState | null = null;

function load(): GuidedState {
  if (state) return state;
  try {
    state = readGuided(localStorage.getItem(KEY));
  } catch {
    state = EMPTY_GUIDED;
  }
  return state;
}
export function setGuided(next: (s: GuidedState) => GuidedState) {
  state = next(load());
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** null no servidor e na primeira passagem, para não piscar um estado errado. */
export const useGuided = () => useSyncExternalStore<GuidedState | null>(subscribe, load, () => null);
