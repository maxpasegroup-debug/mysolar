(() => {
  const query = new URLSearchParams(location.search);
  history.replaceState(null, '', location.pathname);
  window.opener?.postMessage({
    type: 'solar-google-return', state: query.get('state'), code: query.get('code')
  }, location.origin);
  window.close();
})();
