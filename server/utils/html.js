import sanitizeHtml from 'sanitize-html';

export const escapeHtml=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');

// Website copy accepts pasted markup. Store visible text, then encode it once
// for the output context when rendering either a new or an existing record.
export function websiteText(value) {
  if (typeof value !== 'string' || !value.includes('<')) return value;
  const encoded = sanitizeHtml(value, {
    allowedTags: [], allowedAttributes: {},
    nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'template', 'iframe', 'svg', 'math']
  });
  return encoded.replace(/&(amp|lt|gt);/g, (_, name) => ({ amp: '&', lt: '<', gt: '>' })[name]);
}
