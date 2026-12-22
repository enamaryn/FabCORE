import Type from 'typebox';

/** Commandes de fabrication réellement implémentées par un connecteur (CONNECTORS.md). */
export const CommandAction = Type.Union([Type.Literal('start'), Type.Literal('pause'), Type.Literal('resume'), Type.Literal('stop'), Type.Literal('emergencyStop')]);
export type CommandAction = Type.Static<typeof CommandAction>;

export const FileFamily = Type.Union([Type.Literal('fdm'), Type.Literal('laser')]);
export type FileFamily = Type.Static<typeof FileFamily>;

/**
 * Support de stockage d'un fichier (MVP-09.4). `machine` : stockage natif dont le support exact n'est pas connu ;
 * `cache` : dossier cache de la machine ; `fabcore` : copie gardée par FabCore après un envoi réussi, jamais l'inventaire natif.
 */
export const FileStorage = Type.Union([Type.Literal('internal'), Type.Literal('sd'), Type.Literal('usb'), Type.Literal('cache'), Type.Literal('machine'), Type.Literal('fabcore')]);
export type FileStorage = Type.Static<typeof FileStorage>;

/**
 * Capacités déclarées par un connecteur ou restreintes par une fiche modèle (ADR 0006).
 * Une capacité absente vaut `false` : rien n'est supposé disponible sans déclaration.
 */
export const Capabilities = Type.Object({
  camera: Type.Boolean(),
  commands: Type.Boolean(),
  commandActions: Type.Array(CommandAction, { uniqueItems: true }),
  files: Type.Boolean(),
  /** Seules les copies des envois FabCore sont listées, pas l'inventaire natif. */
  retainedOnly: Type.Boolean(),
  projects: Type.Boolean(),
  externalFilament: Type.Boolean(),
  terminal: Type.Boolean(),
  configuration: Type.Optional(Type.Boolean()),
  /** Système multi-filament remonté par la machine, ou `null` s'il n'y en a pas. */
  filaments: Type.Union([Type.String({ minLength: 1, maxLength: 40 }), Type.Null()]),
  temperatures: Type.Boolean(),
  printJob: Type.Boolean(),
  controls: Type.Boolean(),
  fileFamily: FileFamily,
  /** Supports dont FabCore lit l'inventaire (vide sans fichiers ; `['fabcore']` seul si `retainedOnly`). */
  storages: Type.Array(FileStorage, { uniqueItems: true }),
  /** Supports présents sur la machine mais que FabCore ne lit pas, affichés comme indisponibles. */
  unreadStorages: Type.Array(FileStorage, { uniqueItems: true }),
}, { additionalProperties: false });

export type Capabilities = Type.Static<typeof Capabilities>;

/** Une restriction (fiche modèle) ne peut jamais ajouter une capacité absente du connecteur. */
export function restrictCapabilities(base: Capabilities, restriction: Partial<Capabilities>): Capabilities {
  const flag = (key: Exclude<keyof Capabilities, 'commandActions' | 'filaments' | 'fileFamily' | 'configuration' | 'storages' | 'unreadStorages'>): boolean =>
    base[key] && (restriction[key] ?? true);
  const actions = flag('commands') ? base.commandActions.filter(action => restriction.commandActions?.includes(action) ?? true) : [];
  const files = flag('files');
  const retainedOnly = files && (base.retainedOnly || (restriction.retainedOnly ?? false));
  // Un support retiré par la restriction devient « non lu » : il existe toujours sur la machine.
  const storages: FileStorage[] = !files ? [] : retainedOnly ? ['fabcore'] : base.storages;
  const unreadStorages = [...new Set([...base.unreadStorages, ...base.storages])].filter(storage => storage !== 'fabcore' && !storages.includes(storage));
  return {
    camera: flag('camera'),
    commands: actions.length > 0,
    commandActions: actions,
    files,
    retainedOnly,
    projects: files && flag('projects'),
    externalFilament: flag('externalFilament'),
    terminal: flag('terminal'),
    ...(base.configuration === undefined ? {} : { configuration: base.configuration && restriction.configuration !== false }),
    filaments: base.filaments !== null && restriction.filaments !== null ? base.filaments : null,
    temperatures: flag('temperatures'),
    printJob: flag('printJob'),
    controls: flag('controls'),
    fileFamily: base.fileFamily,
    storages,
    unreadStorages,
  };
}
