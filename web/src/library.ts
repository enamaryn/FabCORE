// Bibliothèque de fichiers (MVP-09.2) : machines pouvant recevoir un fichier de la bibliothèque. Envoi vers une
// seule machine à la fois ; le serveur revérifie format, famille, droits et état.
import type { LibraryFamily, LibraryFile } from './api.ts';
import type { MachineData } from './types.ts';
import { binaryGcode, uploadProblem } from './files.ts';
import { fileFamily } from './file-batch.ts';
import { canPilot } from './roles.ts';

export const libraryExtension = /\.(gcode|gco|g|gc|nc|bgcode|bgc|3mf|stl)$/i;
/** Modèle 3D source (MVP-13b.2) : à trancher avant tout envoi. */
export const modelFile = (name: string) => /\.(stl|3mf)$/i.test(name);
/** Famille proposée au dépôt : fichiers GRBL (.gc, .nc) pour le laser, le reste pour l'impression. */
export const guessFamily = (name: string): LibraryFamily => /\.(gc|nc)$/i.test(name) ? 'laser' : 'fdm';
/** Machines compatibles : stockage, même famille, extension et taille acceptées par la machine. Un modèle sans
 * G-code tranché (STL, 3MF sans plaque) n'est envoyable nulle part. */
export const libraryCandidates = (file: LibraryFile, machines: MachineData[]) => file.model?.slicedPlates === 0 ? [] :
  machines.filter(machine => machine.capabilities?.files === true && fileFamily(machine) === file.family && !uploadProblem(machine, { name: file.name, size: file.size }));
/** Destination joignable maintenant par ce compte. */
export const canReceive = (machine: MachineData, role: string) => canPilot(role, 'files') && !['offline', 'connecting'].includes(machine.status) &&
  (machine.kind !== 'longer-ray5' || ['ready', 'done'].includes(machine.status));
/** Nom à destination : même format (binaire, projet) et accepté par la machine. */
export const sendName = (file: LibraryFile, name: string, machine: MachineData) =>
  binaryGcode(name) === binaryGcode(file.name) && /\.3mf$/i.test(name) === /\.3mf$/i.test(file.name) && !uploadProblem(machine, { name, size: file.size });
/** État affiché d'un modèle : prêt à trancher, déjà tranché sans maillage, ou vide. */
export const modelState = (file: LibraryFile): 'sliceable' | 'gcode-only' | 'empty' | null =>
  !file.model ? null : file.model.sliceable ? 'sliceable' : file.model.slicedPlates > 0 ? 'gcode-only' : 'empty';
