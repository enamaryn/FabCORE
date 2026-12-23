import { projectRoutes, type ProjectDependencies } from './projects.ts';
import type { RouteModule } from '../app.ts';
import { accountRoutes, type AccountDependencies } from './accounts.ts';
import { alertRoutes, type AlertDependencies } from './alerts.ts';
import { auditRoutes, type AuditDependencies } from './audit.ts';
import { diagnosticsRoutes, type DiagnosticsDependencies } from './diagnostics.ts';
import { eventRoutes, type EventHandlers } from './events.ts';
import { fleetRoutes, type FleetDependencies } from './fleet.ts';
import { healthRoutes, type HealthDependencies } from './health.ts';
import { historyRoutes, type HistoryDependencies } from './history.ts';
import { libraryRoutes, type LibraryDependencies } from './library.ts';
import { logRoutes, type LogDependencies } from './logs.ts';
import { machineRoutes, type MachineDependencies } from './machines.ts';
import { notificationRoutes, type NotificationDependencies } from './notifications.ts';
import { oidcSettingsRoutes, type OidcSettingsDependencies } from './oidc-settings.ts';
import { operationRoutes, type OperationHandlers } from './operations.ts';
import { pageRoutes, type PageHandlers } from './pages.ts';
import { sessionRoutes, type SessionDependencies } from './session.ts';
import { slicerRoutes, type SlicerDependencies } from './slicer.ts';
import { versionRoutes, type VersionDependencies } from './version.ts';

export interface RouteDependencies {
  projects: ProjectDependencies;
  accounts: AccountDependencies;
  session: SessionDependencies;
  diagnostics: DiagnosticsDependencies;
  audit: AuditDependencies;
  alerts: AlertDependencies;
  history: HistoryDependencies;
  library: LibraryDependencies;
  slicer: SlicerDependencies;
  health: HealthDependencies;
  fleet: FleetDependencies;
  machines: MachineDependencies;
  notifications: NotificationDependencies;
  oidcSettings: OidcSettingsDependencies;
  logs: LogDependencies;
  events: EventHandlers;
  version: VersionDependencies;
  operations: OperationHandlers;
  pages: PageHandlers;
}

/** Liste unique des routes du serveur : utilisée par le serveur et par la génération OpenAPI. */
export const migratedRoutes = (dependencies: RouteDependencies): RouteModule[] => [
  sessionRoutes(dependencies.session),
  projectRoutes(dependencies.projects),
  accountRoutes(dependencies.accounts),
  diagnosticsRoutes(dependencies.diagnostics),
  auditRoutes(dependencies.audit),
  alertRoutes(dependencies.alerts),
  historyRoutes(dependencies.history),
  libraryRoutes(dependencies.library),
  slicerRoutes(dependencies.slicer),
  healthRoutes(dependencies.health),
  fleetRoutes(dependencies.fleet),
  machineRoutes(dependencies.machines),
  notificationRoutes(dependencies.notifications),
  oidcSettingsRoutes(dependencies.oidcSettings),
  logRoutes(dependencies.logs),
  eventRoutes(dependencies.events),
  versionRoutes(dependencies.version),
  operationRoutes(dependencies.operations),
  pageRoutes(dependencies.pages),
];
