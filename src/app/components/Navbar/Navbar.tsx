import {AGENDA_LABEL,AGENDA_PATH} from '../../../utils/agendaNavigation';
import React, {useLayoutEffect, useRef, useState} from 'react';
import {Link, NavLink, useLocation} from 'react-router-dom';
import '../../../wander.css';
import './navigation.css';
import {ESSENTIALS_LABEL,ESSENTIALS_PATH,essentialsTool} from '../../../utils/travelEssentialsNavigation';

const items = [['/','Home'], ['/attractions','Explore'], [AGENDA_PATH,AGENDA_LABEL], [ESSENTIALS_PATH,ESSENTIALS_LABEL], ['/trip','My trip']];
const mainId = 'ww-main-content';
const navigationId = 'ww-primary-navigation';

function focusMain(scrollToTop = false) {
  const main = document.getElementById(mainId);
  if (!main) return;
  main.focus({preventScroll: true});
  if (scrollToTop) main.scrollIntoView({block: 'start'});
}

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const focusNewPage = useRef(false);
  const {pathname} = useLocation();

  useLayoutEffect(() => {
    const outlet = document.querySelector('.ww-route-enter');
    if (!outlet) return;
    const resolved = (immediate = false) => {
      const main = outlet.querySelector('main');
      if (!main) return false;
      main.id = mainId;
      main.tabIndex = -1;
      if (main.hasAttribute('data-ww-route-loading')) {
        if (focusNewPage.current) focusMain();
        return false;
      }
      if (focusNewPage.current) {
        focusNewPage.current = false;
        // Don't steal focus if the visitor moved to another control while loading.
        if (immediate || document.activeElement === document.body || !document.activeElement?.isConnected) focusMain();
      }
      return true;
    };
    if (resolved(true)) return;
    const observer = new MutationObserver(() => { if (resolved()) observer.disconnect(); });
    observer.observe(outlet, {childList:true,subtree:true});
    return () => observer.disconnect();
  }, [pathname]);

  function activateLink(event: React.MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    // Otherwise, hiding the mobile links would drop focus back to the body.
    if (event.detail === 0) {
      if (event.currentTarget.pathname === pathname) focusMain(true);
      else focusNewPage.current = true;
    }
    setOpen(false);
  }

  return <header className="ww-nav"
    onKeyDown={(event) => {
      if (open && event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        toggle.current?.focus();
      }
    }}
    onBlur={(event) => {
      if (open && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
    <div className="ww-nav-inner">
      <a className="ww-skip-link" href={`#${mainId}`} onClick={(event) => {
        event.preventDefault();
        if (document.getElementById(mainId)?.hasAttribute('data-ww-route-loading')) focusNewPage.current = true;
        focusMain(true);
      }}>Skip to main content</a>
      <Link className="ww-brand" to="/" onClick={activateLink}>
        <span aria-hidden="true" className="ww-brand-mark">
          <svg width="25" height="25" viewBox="0 0 32 32" fill="none"><circle cx="16" cy="16" r="12" stroke="currentColor" strokeWidth="1.7"/><path d="m21 10-3 8-8 4 3-8 8-4Z" fill="currentColor" stroke="currentColor" strokeLinejoin="round"/><path d="M16 3v3m0 20v3M3 16h3m20 0h3" stroke="currentColor" strokeWidth="1.5"/></svg>
        </span>
        <span>Wander<span>Whiz</span><small>EXPLORE YOUR WAY</small></span>
      </Link>
      <button type="button" ref={toggle} className="ww-menu" aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} aria-controls={navigationId} onClick={() => setOpen(!open)}>
        <span aria-hidden="true">{open ? '×' : '☰'}</span>
      </button>
      <nav id={navigationId} aria-label="Main navigation" className={`ww-nav-links${open ? ' ww-nav-open' : ''}`}>
        {items.map(([to, label]) => to===ESSENTIALS_PATH
          ? <Link key={to} to={to} onClick={activateLink} className={essentialsTool(pathname)?'active':undefined} aria-current={essentialsTool(pathname)?'page':undefined}>{label}</Link>
          : <NavLink key={to} end={to === '/'} to={to} onClick={activateLink}>{label}</NavLink>)}
      </nav>
    </div>
  </header>;
}
