// Historique (MVP-09.1) : filtres de l'écran convertis en paramètres serveur.
import type { HistoryEventKind, HistoryFilter, JobOutcome } from './api.ts';

export const periods = ['day', 'week', 'month', 'all'] as const;
export type Period = typeof periods[number];
export type HistoryDraft = { type: 'job' | 'event'; machine: string; period: Period; outcome: string; kind: string; text: string };

/** Période → date de début ISO, calculée à l'application du filtre ; issue ou type selon la vue. */
export function historyFilter(draft: HistoryDraft, now = Date.now()): HistoryFilter {
  const days = { day: 1, week: 7, month: 30, all: 0 }[draft.period];
  return {
    type: draft.type, ...(draft.machine ? { machine: draft.machine } : {}), ...(days ? { from: new Date(now - days * 86_400_000).toISOString() } : {}),
    ...(draft.type === 'job' && draft.outcome ? { outcome: draft.outcome as JobOutcome } : {}),
    ...(draft.type === 'event' && draft.kind ? { kind: draft.kind as HistoryEventKind } : {}),
    ...(draft.text.trim() ? { text: draft.text.trim() } : {}),
  };
}
