// MVP-08.5 · surveillance de ntfy : vérification périodique du serveur (`/v1/health`) et issue réelle des envois.
// État en mémoire, relevé à nouveau au démarrage. Deux échecs de suite avant « en panne » pour ne pas alerter sur une coupure brève.

export type NtfyState = 'off' | 'unknown' | 'ok' | 'failing';
/** `unreachable` : serveur injoignable ; `unhealthy` : réponse anormale ; `rejected` : envoi refusé (sujet, identifiants). */
export type NtfyIssue = 'unreachable' | 'unhealthy' | 'rejected';
export interface NtfyStatus { state: NtfyState; checkedAt: string | null; lastSuccess: string | null; lastFailure: string | null; issue: NtfyIssue | null }

export function createNtfyHealth({ failures = 2, now = () => new Date(), onChange = () => {} }: {
  failures?: number; now?: () => Date;
  /** Passage à « en panne » ou retour à « fonctionne » (une fois par épisode). */
  onChange?: (state: 'ok' | 'failing', issue: NtfyIssue | null) => void;
} = {}) {
  let status: NtfyStatus = { state: 'unknown', checkedAt: null, lastSuccess: null, lastFailure: null, issue: null };
  let streak = 0;
  return {
    status: (enabled: boolean): NtfyStatus => enabled ? { ...status } : { ...status, state: 'off' },
    /** Résultat d'une vérification ou d'un envoi réel. */
    observe(ok: boolean, issue: NtfyIssue = 'unreachable') {
      const at = now().toISOString();
      const previous = status.state;
      if (ok) {
        streak = 0;
        status = { ...status, state: 'ok', checkedAt: at, lastSuccess: at, issue: null };
        if (previous === 'failing') onChange('ok', null);
        return;
      }
      streak++;
      const failing = streak >= failures;
      status = { ...status, state: failing ? 'failing' : previous === 'failing' ? 'failing' : previous, checkedAt: at, lastFailure: at, issue };
      if (failing && previous !== 'failing') onChange('failing', issue);
    },
    /** Réglages ntfy modifiés : l'ancien état ne vaut plus. */
    reset() { streak = 0; status = { state: 'unknown', checkedAt: null, lastSuccess: null, lastFailure: null, issue: null }; },
  };
}
export type NtfyHealth = ReturnType<typeof createNtfyHealth>;
