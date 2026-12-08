// Use the API's published-logo and product-image allowlists for both CSP and next/image.
export function publicImageHosts() {
  const configured = [process.env.LOGO_ALLOWED_HOSTS, process.env.PRODUCT_IMAGE_ALLOWED_HOSTS];
  const hosts = configured.flatMap(value => (value || '').toLowerCase().split(',').map(host => host.trim()));
  const hostname = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/;
  return [...new Set(hosts.filter(host => hostname.test(host)))];
}
