import { createHttpApp } from './app.ts';
import { migratedRoutes } from './routes/index.ts';

/** Document OpenAPI des routes migrées, produit sans aucune dépendance réelle (stockage, sessions, machines). */
export async function openApiDocument(): Promise<unknown> {
  const unused = () => { throw new Error('unused'); };
  const http = createHttpApp({ allowedHost: 'fabcore.invalid', origin: 'https://fabcore.invalid', limit: () => true, viewer: () => null }, migratedRoutes({
    projects: { list: () => ({ version: 1, projects: [], work: [] }), create: async () => { throw new Error('unused'); }, update: async () => { throw new Error('unused'); }, beginExecution: async () => { throw new Error('unused'); }, finishExecution: async () => { throw new Error('unused'); }, observeExecution: async () => { throw new Error('unused'); }, previewReplan: async () => { throw new Error('unused'); }, applyReplan: async () => { throw new Error('unused'); }, saveWork: async () => { throw new Error('unused'); } },
    accounts: { enrollment: async () => ({ active: false }), checkSetup: async () => ({ oidc: 'disabled' as const }), installed: unused, setup: unused, login: unused, logout: unused, addObserver: unused, users: unused, invite: unused, resetLink: unused, cancelInvitation: unused, inspectInvitation: unused, acceptInvitation: unused, setDisabled: unused, removeTotp: unused, setAccess: unused, groups: unused, saveGroup: unused, deleteGroup: unused, setPreferences: unused },
    session: { installed: unused, oidcEnabled: unused, viewer: () => null },
    diagnostics: { view: unused, fleet: unused },
    audit: { read: unused },
    history: { read: unused },
    library: { list: unused, remove: unused, send: unused, upload: unused, download: unused },
    slicer: { status: unused, options: unused, job: unused, start: unused, cancel: unused },
    alerts: { list: unused, markRead: unused, setPreferences: unused, routing: unused, setRouting: unused, push: { status: unused, subscribe: unused, unsubscribe: unused, test: unused } },
    health: { storage: unused, uptimeSeconds: unused },
    fleet: { list: unused },
    machines: { write: unused, spool: unused, networks: unused, catalog: unused, discover: unused },
    oidcSettings: { view: unused, check: unused, save: unused, mode: unused, linkAdmin: unused },
    notifications: { view: unused, save: unused, test: unused, check: unused },
    logs: { machine: unused, machineLog: unused },
    events: { stream: unused },
    version: { status: async () => ({ current: null, latest: null, updateAvailable: false, checkedAt: null }) },
    operations: { klipperConfig: unused, tramming: unused, camera: unused, command: unused, controls: unused, terminal: unused, files: unused },
    pages: { asset: unused, oidc: unused },
  }));
  await http.ready;
  const document = http.app.swagger();
  await http.close();
  return document;
}
