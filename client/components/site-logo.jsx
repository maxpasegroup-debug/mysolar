import Image from 'next/image';

export function SiteLogo({reverse=false}) {
  return <span className={reverse?'ms-logo ms-logo-reverse':'ms-logo'} dir="ltr" translate="no" role="img" aria-label="MY SOLAR SOLUTIONS">
    {reverse ? <svg className="site-mark" viewBox="-12 -12 387 244" fill="currentColor" aria-hidden="true">
      <use href="/assets/my-solar-reverse.svg#solar-m"/>
    </svg> : <Image className="site-mark" src="/assets/my-solar-mark.svg" width={387} height={244}
      alt="" loading="eager" unoptimized/>}
    <span className="ms-logo-copy"><span>MY SOLAR</span><span>SOLUTIONS</span></span>
  </span>;
}
