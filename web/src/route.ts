import { safeFilePath } from './files.ts';

/** Visualiseur : fichier de la machine (`path`, suivi éventuel du fichier en cours), fichier local du navigateur ou
 *  fichier de la bibliothèque FabCore (MVP-09.3). */
export type ViewerSource = { kind: 'machine'; path: string; follow: boolean } | { kind: 'local' } | { kind: 'library'; id: string; name: string; family: 'fdm' | 'laser' };
export type Route = { kind: 'home' | 'more' | 'connectors' | 'machines' | 'library' | 'history' | 'alerts' | 'cameras' | 'notifications' | 'diagnostics' | 'audit' | 'access' | 'security' | 'projects' | 'production' | 'setup' } | { kind: 'machine-add'; connector?: string } | { kind: 'machine'; id: string; tab?: 'files' | 'logs' | 'config' | 'tramming' | 'settings' | 'console' } | { kind: 'viewer'; id: string; source: ViewerSource } | { kind: 'library-viewer'; id: string };
export type ShellPage = 'home' | 'more' | 'machines' | 'library' | 'cameras' | 'history' | 'alerts' | 'projects' | 'production' | 'security' | 'diagnostics' | 'audit' | 'notifications' | 'access' | 'setup';
/** Entrée de navigation de l’écran : un écran du menu Compte n’allume aucun lien latéral ni de la barre du bas.
 *  Écran d’administration demandé sans en avoir le droit : le message « réservé à l’administrateur » n’allume aucun lien. */
export function shellPage(route: Route): ShellPage {
  if (route.kind === 'machine' || route.kind === 'viewer' || route.kind === 'machine-add' || route.kind === 'connectors') return 'machines';
  if (route.kind === 'library-viewer') return 'library';
  return route.kind;
}
/** Rubriques de la page « Plus » (MVP-02.1) : le lien Plus de la barre du bas s’allume sur chacune d’elles. */
export const morePages = ['cameras', 'library', 'projects', 'production', 'history'] as const;
/** Le lien d’accès au contenu (#content) ne change pas d’écran. Chemins validés, jamais utilisés comme HTML. */
export function parseRoute(hash: string): Route | null {
  if (hash === '#more') return { kind: 'more' };
  if (hash === '#connectors') return { kind: 'connectors' };
  if (['', '#home', '#machines', '#history'].includes(hash)) return { kind: hash === '#machines' ? 'machines' : hash === '#history' ? 'history' : 'home' };
  if (hash === '#alerts') return { kind: 'alerts' };
  if (hash === '#cameras') return { kind: 'cameras' };
  if (hash === '#library') return { kind: 'library' };
  const stored = /^#library\/([a-f0-9-]{36})\/view$/.exec(hash);
  if (stored) return { kind: 'library-viewer', id: stored[1]! };
  if (['#notifications', '#diagnostics', '#audit', '#access', '#security', '#projects', '#production', '#setup'].includes(hash)) return { kind: hash.slice(1) as 'security' | 'notifications' | 'diagnostics' | 'audit' | 'access' | 'projects' | 'production' | 'setup' };
  // Retour de la connexion d’essai Pocket ID (MVP-04.3) : écran Comptes et accès.
  if (hash === '#access-oidc') return { kind: 'access' };
  if (hash === '#machines/add') return { kind: 'machine-add' };
  // Ajout depuis le catalogue (MVP-02.16) : type présélectionné, vérifié ensuite dans le catalogue du serveur.
  const preset = /^#machines\/add\/([a-z][a-z0-9-]{0,39})$/.exec(hash);
  if (preset) return { kind: 'machine-add', connector: preset[1]! };
  const match = /^#machine\/([a-f0-9-]{36})(?:\/(files|logs|config|tramming|settings|console))?$/.exec(hash);
  if (match) return { kind: 'machine', id: match[1]!, ...(match[2] ? { tab: match[2] as 'files' | 'logs' | 'config' | 'tramming' | 'settings' | 'console' } : {}) };
  const viewer = /^#machine\/([a-f0-9-]{36})\/(?:view\/([^/]{1,1024})(\/follow)?|(view-local))$/.exec(hash);
  if (!viewer) return null;
  if (viewer[4]) return { kind: 'viewer', id: viewer[1]!, source: { kind: 'local' } };
  let path: string;
  try { path = decodeURIComponent(viewer[2]!); } catch { return null; }
  // Les projets `.3mf` sont lus par le serveur (extraction du plateau) ; le G-code binaire est décodé dans le navigateur.
  return safeFilePath(path) ? { kind: 'viewer', id: viewer[1]!, source: { kind: 'machine', path, follow: Boolean(viewer[3]) } } : null;
}

/** MVP-04.4 : jeton d’un lien d’invitation (#invite=…) ou de réinitialisation (#reset=…), ou `null`. */
export function invitationToken(hash: string): string | null {
  const match = /^#(?:invite|reset)=([\w-]{32})$/.exec(hash);
  return match ? match[1]! : null;
}
