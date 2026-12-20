import {getImageProps} from 'next/image';

// One small thumbnail for all sizes. Frame the face and flower from the welcome portrait.
const {props:portrait}=getImageProps({src:'/assets/ummukulsu-front.png',width:96,height:96,alt:''});

export function UmmukulsuAvatar({size=22,className=''}) {
  return <svg className={`vc-ummukulsu-avatar ${className}`} width={size} height={size}
    viewBox="284 8 672 672" aria-hidden="true" focusable="false">
    <image href={portrait.src} width="1254" height="1254"/>
  </svg>;
}
