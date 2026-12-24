/* Shared by the Next components, workspace screens and standalone legal centre. */
globalThis.SolarApi = (() => {
  let token = '';
  let bootstrap;
  const sessionPath = '/auth/session';
  const readQuery = 'query Read($path:String!){read(path:$path)}';
  const nearbyQuery = 'query Nearby($input:NearbyInput!){nearby(input:$input)}';
  const deliveryPinQuery = 'query DeliveryPin($latitude:Float!,$longitude:Float!){deliveryPin(latitude:$latitude,longitude:$longitude)}';

  // A UTF-8 character or a JSON line can span several network chunks.
  // Only a terminal result is a reply. A dropped stream must remain retryable.
  async function readChatStream(response, onProgress) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for (;;) {
        const {value,done} = await reader.read();
        if (done) throw new Error('Incomplete chat response');
        buffer += decoder.decode(value, {stream:true});
        if (buffer.length > 128 * 1024) throw new Error('Invalid chat response');
        let end;
        while ((end = buffer.indexOf('\n')) !== -1) {
          const frame = JSON.parse(buffer.slice(0,end));
          buffer = buffer.slice(end+1);
          if (frame.type === 'progress') onProgress({stage:frame.stage,count:frame.count});
          else if (frame.type === 'result') return {response,data:frame.data};
          else if (frame.type === 'error') return {
            response:new Response(null, {status:frame.status}),data:{error:frame.error}
          };
          else throw new Error('Invalid chat event');
        }
      }
    } finally {
      await reader.cancel().catch(()=>{});
      reader.releaseLock();
    }
  }

  async function getSession() {
    if (!bootstrap) {
      bootstrap = (async () => {
        const response = await fetch('/api' + sessionPath, {credentials:'same-origin', cache:'no-store'});
        const data = await response.json();
        token = response.ok ? data.csrfToken : '';
        return {response, data};
      })().finally(() => { bootstrap = undefined; });
    }
    return bootstrap;
  }

  async function request(path, options = {}) {
    const method = options.method || 'GET';
    if (path === sessionPath && method === 'GET') return getSession();
    if (!token) {
      const session = await getSession();
      if (!session.response.ok) return session;
    }
    let field, graph;
    if (method === 'GET') {
      field = 'read';
      graph = {query:readQuery, variables:{path}};
    } else if (method === 'POST' && path === '/public/vendors/nearby') {
      field = 'nearby';
      graph = {query:nearbyQuery, variables:{input:options.body}};
    } else if (method === 'POST' && path === '/public/locations/delivery-pin') {
      field = 'deliveryPin';
      graph = {query:deliveryPinQuery, variables:options.body};
    }
    const response = await fetch(graph ? '/api/graphql' : '/api' + path, {
      method:graph ? 'POST' : method, credentials:'same-origin', cache:'no-store', signal:options.signal,
      headers:{...options.headers, 'Content-Type':'application/json', 'X-CSRF-Token':token,
        ...(options.onProgress && {Accept:'application/x-ndjson'})},
      body:JSON.stringify(graph || options.body)
    });
    if (options.onProgress && response.headers.get('content-type')?.startsWith('application/x-ndjson'))
      return readChatStream(response,options.onProgress);
    if (options.responseType === 'blob') {
      if (response.ok) return {response, data:await response.blob()};
      let failure = {};
      try { failure = await response.json(); } catch { /* Use the generic error below. */ }
      if (failure?.error?.code === 'CSRF_REJECTED') token = '';
      return {response, data:failure};
    }
    let data = await response.json();
    if (graph && data.errors?.length) {
      const error = data.errors[0];
      data = {error:{...error.extensions, message:error.message}};
    } else if (graph && response.ok) data = data.data[field];
    if (data?.error?.code === 'CSRF_REJECTED') token = '';
    return {response, data};
  }

  async function download(url, headers = {}) {
    const path = new URL(url, location.href);
    if (path.origin !== location.origin || !path.pathname.startsWith('/api/')) throw new Error('Invalid download address.');
    if (!token) await getSession();
    return fetch(path.href, {credentials:'same-origin', cache:'no-store', headers:{...headers, 'X-CSRF-Token':token}, signal:AbortSignal.timeout(20000)});
  }
  return {request, download};
})();

// A browser navigation cannot attach a CSRF header. Fetch protected exports first,
// then hand the returned attachment to the browser's download manager.
if (typeof document !== 'undefined') document.addEventListener('click', async event => {
  const link = event.target.closest?.('a[href^="/api/"]:not([data-private-download])');
  if (!link || event.defaultPrevented) return;
  event.preventDefault();
  const preview = link.target === '_blank' && !link.hasAttribute('download');
  const tab = preview ? window.open('about:blank', '_blank') : null;
  if (tab) tab.opener = null;
  try {
    const account = globalThis.Account;
    const user = account?.user?.id;
    const company = account?.activeCompany?.id;
    const headers = user ? {'X-Account-ID':user} : {};
    if (company) headers['X-Company-ID'] = company;
    const response = await globalThis.SolarApi.download(link.href, headers);
    if (!response.ok) throw new Error('This document is unavailable. Refresh and try again.');
    const blob = await response.blob();
    if (user !== account?.user?.id || company !== account?.activeCompany?.id) throw new Error('Your account changed. Open the document again.');
    const disposition = response.headers.get('content-disposition') || '';
    if (preview && blob.type.startsWith('text/html') && !/^attachment/i.test(disposition)) {
      const host = tab?.document || document;
      const frame = host.createElement('iframe');
      frame.setAttribute('sandbox','allow-scripts allow-modals');
      frame.title = link.textContent.trim() || 'Printable document';
      frame.className = 'private-site-preview';
      frame.srcdoc = await blob.text();
      if (tab && !tab.closed) {
        host.title = frame.title;
        frame.style.cssText = 'display:block;width:100%;height:100vh;border:0';
        host.body.style.margin = '0';
        host.body.replaceChildren(frame);
      } else link.after(frame);
      return;
    }
    tab?.close();
    const file = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = file;
    const quoted = disposition.match(/filename="([^"]+)"/i);
    const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i);
    a.download = encoded ? decodeURIComponent(encoded[1]) : quoted?.[1] || 'mysolar-document';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(file), 60000);
  } catch (error) {
    tab?.close();
    const notice = document.querySelector('#legal-feedback, #announcer');
    if (notice) notice.textContent = error.message;
  }
});
