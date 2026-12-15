// MVP-08.6 · modèles des messages envoyés par le serveur (e-mail, ntfy, push), en français et en anglais.
// Une seule source pour les invitations, les liens de mot de passe, les alertes, la surveillance ntfy et la sécurité.
// Texte brut uniquement : aucun secret, aucune adresse ; seul le lien d'invitation ou de mot de passe porte un jeton,
// et il n'est envoyé qu'à son destinataire.
import type { Alert } from './alerts.ts';

export type MessageLanguage = 'fr' | 'en';
export const messageLanguages: readonly MessageLanguage[] = ['fr', 'en'];
export type SecurityEvent = 'totp-removed' | 'totp-disabled' | 'account-disabled' | 'account-enabled' | 'password-changed';
export type MessageTemplate =
  | { kind: 'invite'; username: string; link: string }
  | { kind: 'reset'; username: string; link: string }
  | { kind: 'alert'; alert: Alert; link?: string }
  | { kind: 'ntfy-failing'; link?: string }
  | { kind: 'test' }
  | { kind: 'push-test' }
  | { kind: 'security'; event: SecurityEvent; username: string; at: Date; link?: string };
export interface Message { title: string; text: string }

/** Langue des messages de l'atelier : `en` si choisie, sinon français (langue par défaut de FabCore). */
export const messageLanguage = (value: unknown): MessageLanguage => value === 'en' ? 'en' : 'fr';

const signature = { fr: '\n\n—\nFabCore, supervision de l’atelier', en: '\n\n—\nFabCore, workshop supervision' };
const when = (at: Date, language: MessageLanguage) => at.toLocaleString(language === 'fr' ? 'fr-FR' : 'en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC';

const fr = {
  invite: ({ username, link }: { username: string; link: string }): Message => ({ title: 'FabCore - Invitation',
    text: `Bonjour,\n\nUn compte FabCore « ${username} » vous attend. Choisissez votre mot de passe avec ce lien, valable 72 heures et utilisable une seule fois :\n${link}\n\nSi vous n’attendiez pas cette invitation, ignorez ce message.` }),
  reset: ({ username, link }: { username: string; link: string }): Message => ({ title: 'FabCore - Nouveau mot de passe',
    text: `Bonjour,\n\nChoisissez un nouveau mot de passe pour le compte FabCore « ${username} » avec ce lien, valable 24 heures et utilisable une seule fois :\n${link}\n\nSi vous n’avez rien demandé, prévenez l’administrateur de l’atelier.` }),
  alert(alert: Alert): Message {
    const file = alert.file ? ` (${alert.file})` : '';
    const issue = alert.issue ? `\nCode : ${alert.issue}` : '';
    switch (alert.kind) {
      case 'job-finished': return { title: `FabCore - ${alert.name} : fabrication terminée`, text: `${alert.name} signale la fin de sa fabrication${file}.` };
      case 'job-error': return { title: `FabCore - ${alert.name} : erreur`, text: `${alert.name} signale une erreur${file}.${issue}` };
      case 'machine-offline': return { title: `FabCore - ${alert.name} : hors ligne`, text: `${alert.name} ne répond plus à FabCore.${issue}` };
      case 'machine-online': return { title: `FabCore - ${alert.name} : de nouveau en ligne`, text: `${alert.name} répond de nouveau à FabCore.` };
      case 'temperature-abnormal': {
        const heater = alert.heater, part = heater?.id === 'nozzle' ? 'la buse' : heater?.id === 'bed' ? 'le plateau' : heater ? `la chauffe « ${heater.id} »` : 'une chauffe';
        return { title: `FabCore - ${alert.name} : température anormale`, text: `${alert.name} : ${part} s’écarte de sa consigne pendant la fabrication${file}` + (heater ? ` (${heater.current} °C pour ${heater.target} °C).` : '.') + ' Vérifier la machine.' };
      }
      case 'intervention-required': return { title: `FabCore - ${alert.name} : intervention requise`, text: `${alert.name} s’est mise en pause sans demande de FabCore${file} : fin de filament, porte ouverte ou pause à l’écran. Une personne doit intervenir avant de reprendre.` };
    }
  },
  ntfyFailing: (): Message => ({ title: 'FabCore - ntfy ne répond plus', text: 'Les alertes ne partent plus par ntfy. Vérifier le serveur ntfy ou le désactiver dans Notifications.' }),
  test: (): Message => ({ title: 'FabCore - Test', text: 'Notification de test envoyée par FabCore.' }),
  pushTest: (): Message => ({ title: 'FabCore', text: 'Notification d’essai : cet appareil recevra les alertes.' }),
  security: (event: SecurityEvent, username: string, at: string): Message => ({
    'totp-removed': { title: 'FabCore - Sécurité : double authentification retirée', text: `L’administrateur a retiré la double authentification du compte « ${username} » le ${at}. À la prochaine connexion, le mot de passe seul suffira jusqu’à une nouvelle activation.` },
    'totp-disabled': { title: 'FabCore - Sécurité : double authentification désactivée', text: `La double authentification du compte « ${username} » a été désactivée le ${at}.` },
    'account-disabled': { title: 'FabCore - Sécurité : compte désactivé', text: `Le compte FabCore « ${username} » a été désactivé le ${at} ; ses sessions sont fermées.` },
    'account-enabled': { title: 'FabCore - Sécurité : compte réactivé', text: `Le compte FabCore « ${username} » a été réactivé le ${at}.` },
    'password-changed': { title: 'FabCore - Sécurité : mot de passe modifié', text: `Le mot de passe du compte FabCore « ${username} » a été modifié le ${at} ; les autres sessions sont fermées.` },
  })[event],
  unexpected: 'Si vous n’êtes pas à l’origine de ce changement, prévenez l’administrateur de l’atelier.',
  open: 'Ouvrir dans FabCore :',
};

const en: typeof fr = {
  invite: ({ username, link }) => ({ title: 'FabCore - Invitation',
    text: `Hello,\n\nA FabCore account “${username}” is waiting for you. Choose your password with this link, valid for 72 hours and usable once:\n${link}\n\nIf you were not expecting this invitation, ignore this message.` }),
  reset: ({ username, link }) => ({ title: 'FabCore - New password',
    text: `Hello,\n\nChoose a new password for the FabCore account “${username}” with this link, valid for 24 hours and usable once:\n${link}\n\nIf you did not ask for this, tell the workshop administrator.` }),
  alert(alert) {
    const file = alert.file ? ` (${alert.file})` : '';
    const issue = alert.issue ? `\nCode: ${alert.issue}` : '';
    switch (alert.kind) {
      case 'job-finished': return { title: `FabCore - ${alert.name}: job finished`, text: `${alert.name} reports that its job is finished${file}.` };
      case 'job-error': return { title: `FabCore - ${alert.name}: error`, text: `${alert.name} reports an error${file}.${issue}` };
      case 'machine-offline': return { title: `FabCore - ${alert.name}: offline`, text: `${alert.name} no longer answers FabCore.${issue}` };
      case 'machine-online': return { title: `FabCore - ${alert.name}: back online`, text: `${alert.name} answers FabCore again.` };
      case 'temperature-abnormal': {
        const heater = alert.heater, part = heater?.id === 'nozzle' ? 'the nozzle' : heater?.id === 'bed' ? 'the bed' : heater ? `heater “${heater.id}”` : 'a heater';
        return { title: `FabCore - ${alert.name}: abnormal temperature`, text: `${alert.name}: ${part} is drifting from its target during the job${file}` + (heater ? ` (${heater.current} °C for ${heater.target} °C).` : '.') + ' Check the machine.' };
      }
      case 'intervention-required': return { title: `FabCore - ${alert.name}: intervention required`, text: `${alert.name} paused without a request from FabCore${file}: filament runout, open door or pause on its screen. Someone must step in before resuming.` };
    }
  },
  ntfyFailing: () => ({ title: 'FabCore - ntfy is not responding', text: 'Alerts are no longer delivered by ntfy. Check the ntfy server or turn it off in Notifications.' }),
  test: () => ({ title: 'FabCore - Test', text: 'Test notification sent by FabCore.' }),
  pushTest: () => ({ title: 'FabCore', text: 'Test notification: this device will receive alerts.' }),
  security: (event, username, at) => ({
    'totp-removed': { title: 'FabCore - Security: two-factor authentication removed', text: `The administrator removed two-factor authentication from the account “${username}” on ${at}. Until it is turned on again, the password alone will be enough to sign in.` },
    'totp-disabled': { title: 'FabCore - Security: two-factor authentication turned off', text: `Two-factor authentication was turned off for the account “${username}” on ${at}.` },
    'account-disabled': { title: 'FabCore - Security: account disabled', text: `The FabCore account “${username}” was disabled on ${at}; its sessions are closed.` },
    'account-enabled': { title: 'FabCore - Security: account enabled again', text: `The FabCore account “${username}” was enabled again on ${at}.` },
    'password-changed': { title: 'FabCore - Security: password changed', text: `The password of the FabCore account “${username}” was changed on ${at}; other sessions are closed.` },
  })[event],
  unexpected: 'If you did not make this change, tell the workshop administrator.',
  open: 'Open in FabCore:',
};

/**
 * Message prêt à envoyer. `email` ajoute la signature (texte long) ; ntfy et push gardent un texte court.
 * Les liens vers l'interface (`link`) sont ajoutés seulement pour l'e-mail.
 */
export function renderMessage(template: MessageTemplate, language: MessageLanguage, { email = false }: { email?: boolean } = {}): Message {
  const words = language === 'en' ? en : fr;
  let message: Message;
  let link: string | undefined;
  switch (template.kind) {
    case 'invite': return { ...words.invite(template), text: words.invite(template).text + signature[language] };
    case 'reset': return { ...words.reset(template), text: words.reset(template).text + signature[language] };
    case 'alert': message = words.alert(template.alert); link = template.link; break;
    case 'ntfy-failing': message = words.ntfyFailing(); link = template.link; break;
    case 'test': message = words.test(); break;
    case 'push-test': message = words.pushTest(); break;
    case 'security': {
      const base = words.security(template.event, template.username, when(template.at, language));
      message = { ...base, text: base.text + '\n\n' + words.unexpected };
      link = template.link;
      break;
    }
  }
  if (!email) return message;
  return { ...message, text: message.text + (link ? `\n\n${words.open}\n${link}` : '') + signature[language] };
}
