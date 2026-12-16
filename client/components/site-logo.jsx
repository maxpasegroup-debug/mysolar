import Image from 'next/image';

// The same pre-sized asset is available to the legacy header and offline page.
export function SiteLogo() {
  return <Image className="site-logo" src="/assets/my-solar-logo.webp" width={648} height={216}
    alt="MY SOLAR" loading="eager" unoptimized/>;
}
