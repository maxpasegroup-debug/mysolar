const sections = new Set(['customer', 'distributor', 'platform', 'admin', 'account', 'vendors', 'storefront', 'product', 'search', 'sia']);

export function isWorkspacePath(path) {
  return path.startsWith('/workspace/') || sections.has(path.split('/')[1]);
}

// Recovery, invitation and account verification use one-time information in the fragment.
// A fragment stays in the browser when the document is requested from Next.
function containsSecret(target) {
  const query = target.indexOf('?');
  if (query < 0) return false;
  return Array.from(new URLSearchParams(target.slice(query + 1)).keys())
    .some(key => /token|verification|challenge|password|secret|^(pin|code|otp)$/i.test(key));
}

export function createWorkspaceNavigation(router) {
  const historicalEntry = location.pathname === '/' && location.hash.startsWith('#/');
  function fragment() {
    if (location.hash || location.pathname === '/') return location.hash;
    // /companies is public; /workspace/companies keeps the account switcher's original route name.
    const path = location.pathname.replace(/^\/workspace(?=\/)/, '');
    return '#' + path + location.search;
  }
  function navigate(value, replace) {
    const target = value.startsWith('#') ? value.slice(1) : value;
    if (!target.startsWith('/') || target.startsWith('//') || target.includes('\\')) return;
    const pathname = target.split('?')[0];
    if (historicalEntry || containsSecret(target) || pathname === '/' && target.includes('?')) {
      if (replace) history.replaceState(history.state, '', '#' + target);
      else location.hash = target;
      return;
    }
    const url = isWorkspacePath(pathname) || pathname === '/' ? target : '/workspace' + target;
    if (replace) router.replace(url, { scroll: false });
    else router.push(url, { scroll: false });
  }
  return {
    get hash() { return fragment(); },
    set hash(value) { navigate(value, false); },
    replaceFragment(value) { navigate(value, true); },
    syncFragment() {
      // Delegated links and assistive-technology activations can perform native fragment navigation.
      // Keep their new history entry, then display it at the matching App Router path.
      if (historicalEntry || !location.hash.startsWith('#/')) return;
      const value = location.hash.slice(1);
      if (!containsSecret(value) && !value.startsWith('/?')) navigate(value, true);
    },
    click(event) {
      if (historicalEntry || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest?.('a[href^="#/"]');
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      const href = link.getAttribute('href');
      if (containsSecret(href) || href.startsWith('#/?')) return;
      event.preventDefault();
      navigate(href, false);
    }
  };
}
