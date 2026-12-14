// MVP-08.4 · notifications push : prise en charge du navigateur, clé VAPID et abonnement de cet appareil.
import type { PushSubscriptionData } from './api.ts';

export type PushSupport = 'ok' | 'insecure' | 'install' | 'unsupported';
export interface PushEnvironment { secure: boolean; serviceWorker: boolean; pushManager: boolean; notification: boolean; ios: boolean; standalone: boolean }

/** Ce que l'appareil permet : HTTPS exigé ; sur iPhone/iPad, l'application doit être ajoutée à l'écran d'accueil. */
export function pushSupport(environment: PushEnvironment): PushSupport {
  if (!environment.secure) return 'insecure';
  if (environment.ios && !environment.standalone) return 'install';
  return environment.serviceWorker && environment.pushManager && environment.notification ? 'ok' : 'unsupported';
}

export function browserPushEnvironment(): PushEnvironment {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches === true || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return { secure: window.isSecureContext, serviceWorker: 'serviceWorker' in navigator, pushManager: 'PushManager' in window, notification: 'Notification' in window, ios, standalone };
}

/** Clé publique VAPID (base64url) au format attendu par `pushManager.subscribe`. */
export function applicationServerKey(publicKey: string): Uint8Array<ArrayBuffer> {
  const base64 = publicKey.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(publicKey.length / 4) * 4, '=');
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** Même identifiant que le serveur (SHA-256 de l'adresse, 16 caractères base64url) pour reconnaître cet appareil. */
export async function deviceId(endpoint: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)));
  return btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 16);
}

/** Abonnement du navigateur, sous la forme envoyée au serveur. */
export function subscriptionData(subscription: PushSubscription): PushSubscriptionData {
  const json = subscription.toJSON();
  return { endpoint: subscription.endpoint, keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' } };
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration('/app/');
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Enregistre le service worker, demande l'autorisation puis abonne cet appareil. `denied` si l'utilisateur refuse. */
export async function subscribeDevice(publicKey: string): Promise<PushSubscription | 'denied'> {
  const registration = await navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' });
  await navigator.serviceWorker.ready;
  if (await Notification.requestPermission() !== 'granted') return 'denied';
  const existing = await registration.pushManager.getSubscription();
  if (existing) await existing.unsubscribe();
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKey(publicKey) });
}
