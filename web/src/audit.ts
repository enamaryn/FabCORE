// Journal d'audit (MVP-04.5) : libellés des actions.
/** `POST /api/machines/:id/command` → `machines-command`, clé de libellé stable. */
export const auditActionKey = (action: string) => action.toLowerCase().replace(/^[a-z]+ \/api\//, '').replace(/:[a-z]+\/?/g, '').replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
