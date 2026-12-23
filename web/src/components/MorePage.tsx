import { useTranslation } from 'react-i18next';
import { morePages } from '../route.ts';
import { Icon } from './Icon.js';

type Role = 'admin' | 'operator' | 'observer';

/** MVP-02.1 : page « Plus » de la barre du bas, rubriques absentes de la barre ; administration pour l’administrateur. */
export function MorePage({ role }: { role: Role }) {
  const { t } = useTranslation('common');
  return <>
    <div className="hero"><div><h1 tabIndex={-1}>{t('more.title')}</h1><p>{t('more.description')}</p></div></div>
    <nav className="panel more-links" aria-label={t('more.sections')}>{morePages.map(id => <a key={id} href={'#' + id}><Icon name={id} /><span>{t('nav.' + id)}</span><Icon name="arrow" /></a>)}</nav>
    {role === 'admin' && <section className="panel stack more-admin" aria-labelledby="more-admin"><h2 id="more-admin">{t('more.admin')}</h2>
      <nav className="more-links" aria-labelledby="more-admin">{(['connectors', 'access', 'notifications', 'diagnostics', 'audit', 'setup'] as const).map(id => <a key={id} href={'#' + id}><span>{t('nav.' + (id === 'access' ? 'observer' : id))}</span><Icon name="arrow" /></a>)}</nav>
    </section>}
  </>;
}

/** MVP-02.18 : écran d’administration ouvert sans le droit correspondant (le serveur refuse aussi ses données). */
export function AdminOnly({ role }: { role: Role }) {
  const { t } = useTranslation('common');
  return <section className="panel stack" role="status"><h1 tabIndex={-1}>{t('adminOnly.title')}</h1><p>{t('adminOnly.text', { role: t('role.' + role) })}</p><a className="button ghost" href="#home">{t('adminOnly.back')}<Icon name="arrow" /></a></section>;
}
