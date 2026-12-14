/** MVP-04.1 : l'opérateur pilote, transfère et lance sur les machines qui lui sont attribuées (le serveur ne lui renvoie que celles-ci). */
export type Role = 'admin' | 'operator' | 'observer';
export const canPilot = (role: string): boolean => role === 'admin' || role === 'operator';
