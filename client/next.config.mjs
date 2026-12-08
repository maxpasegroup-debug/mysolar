import { fileURLToPath } from 'node:url';
import { publicImageHosts } from './lib/image-hosts.mjs';

const workspaceRoot = fileURLToPath(new URL('../', import.meta.url));

export default {
  poweredByHeader: false,
  turbopack: { root: workspaceRoot },
  outputFileTracingRoot: workspaceRoot,
  outputFileTracingIncludes: { '/': ['./legacy/index.html'] },
  images: {
    localPatterns: [{pathname:'/assets/**', search:''}, {pathname:'/_next/static/media/**', search:''}],
    remotePatterns: publicImageHosts().map(hostname => ({
      protocol: 'https', hostname, port: '', pathname: '/**', search: ''
    }))
  },
};
