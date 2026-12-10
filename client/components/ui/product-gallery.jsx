'use client';

import {useEffect, useId, useState} from 'react';
import Image from 'next/image';
import {Button, Skeleton} from '@heroui/react';
import {SolarModelViewer} from './solar-model-viewer.jsx';
import {productFamilyArt} from '../../../shared/product-family-art.js';

const illustrations = {
  panels:[15,340], inverters:[370,320], storage:[710,370],
  heating:[1080,380], mounting:[1470,380], electrical:[1850,322]
};

function isListingPhoto(value) {
  if (typeof value !== 'string') return false;
  if (/^\/assets\/(?:[\w-]+\/)*[\w-]+\.(?:png|jpe?g|webp)$/i.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      !url.search && !url.hash && /\.(?:png|jpe?g|webp)$/i.test(url.pathname);
  } catch {
    return false;
  }
}

function Picture({url,artwork,product,category,alt='',loading,onError,directPhoto=false}) {
  const clip = useId();
  const key = category?.discovery_key ?? product.category_discovery_key;
  const illustration = !url && !artwork && illustrations[key];
  const src = url || artwork || (illustration ? '/assets/dashboard-category-illustrations.webp' :
    key==='lighting-pumps' ? '/assets/solar-lighting-pumps.svg' : '/assets/dashboard-solar-home.webp');
  const [settled,setSettled] = useState('');
  // SVG image load events can precede hydration. Check the shared sprite in the browser cache as well.
  useEffect(() => {
    if (!illustration) return;
    const sprite = new window.Image();
    sprite.onload = () => setSettled(src);
    sprite.src = src;
    return () => { sprite.onload = null; };
  }, [illustration,src]);
  const events = {
    onLoad:()=>setSettled(src),
    onError:()=>{setSettled(src);if(url || artwork)onError(src);}
  };
  const [x,width] = illustration || [];
  return <>
    {illustration ? <svg viewBox={`${x} 105 ${width} 490`} width={width} height="490"
      role={alt?'img':undefined} aria-label={alt||undefined} aria-hidden={!alt} focusable="false">
      <defs><clipPath id={clip}><rect x={x} y="105" width={width} height="490"/></clipPath></defs>
      <image href={src} width="2172" height="724" clipPath={`url(#${clip})`} {...events}/>
    </svg> : <Image key={src} src={src} alt={alt} width={720} height={490} sizes="(max-width: 680px) 85vw, 420px" loading={loading}
      unoptimized={Boolean(directPhoto && url && !url.startsWith('/'))} referrerPolicy="no-referrer" {...events}/>}
    {settled!==src && <Skeleton aria-hidden="true" className="cd-photo-skeleton"/>}
  </>;
}

// A catalogue photo may be unavailable on its publisher's host or blocked by its referrer policy.
function usePhotos(product) {
  const [failed,setFailed] = useState([]);
  const urls = [...new Set(Array.isArray(product.image_urls) ? product.image_urls : [])].filter(url=>url && !failed.includes(url));
  const fail = url=>setFailed(list=>list.includes(url)?list:[...list,url]);
  return {urls,fail,failed};
}

export function ProductPicture({product,category,showIllustrationLabel=false}) {
  const {urls,fail,failed} = usePhotos(product);
  const photo = showIllustrationLabel ? urls.find(isListingPhoto) : urls[0];
  const family = product.name?.split(' · ', 1)[0].trim().toLowerCase();
  const path = showIllustrationLabel && !photo && productFamilyArt.get(family);
  const artwork = path ? '/' + path : undefined;
  return <>
    <Picture url={photo} artwork={failed.includes(artwork) ? undefined : artwork}
      product={product} category={category} loading="lazy" onError={fail} directPhoto={showIllustrationLabel}/>
    {showIllustrationLabel && !photo && <small className="sm-illustration-label">
      {globalThis.CustomerLocale?.text('Category illustration') || 'Category illustration'}
    </small>}
  </>;
}

const galleryModels={
  panels:['panels','monocrystalline solar panel'], inverters:['inverters','hybrid solar inverter'],
  storage:['batteries','12 v deep-cycle agm battery'], mounting:['mounting','aluminium module mounting rail'],
  electrical:['equipment','black solar dc cable']
};

export function ProductGallery({product,category,language}) {
  const {urls,fail} = usePhotos(product);
  const [selected,setSelected] = useState('');
  const [showModel,setShowModel] = useState(false);
  const example=galleryModels[category?.discovery_key || product.category_discovery_key];
  const active = urls.includes(selected)?selected:urls[0];
  const t = globalThis.CustomerLocale?.text || (value=>value);
  const lang = language || globalThis.document?.documentElement.lang || 'en';
  const label = t('Product images');
  const categoryName = category?.localized_names?.[lang] || t(product.category_name || product.name);
  return <figure className="cd-product-gallery" aria-label={label}>
    <div className="cd-gallery-stage">
      {example && showModel ? <SolarModelViewer key={example[0]} model={example[0]} poster={'/'+productFamilyArt.get(example[1])}/> :
        <Picture url={active} product={product} category={category} alt={active?product.name:categoryName} onError={fail}/>}
    </div>
    {example && <Button type="button" className="cd-model-toggle" variant="flat" aria-pressed={showModel}
      onPress={()=>setShowModel(value=>!value)}>{t('3D category illustration')}</Button>}
    {!active && !showModel && <figcaption>{t('Category illustration')}</figcaption>}
    {urls.length>1 && <div role="group" aria-label={label} className="cd-gallery-thumbnails">
      {urls.map((url,index)=><Button key={url} type="button" isIconOnly variant="flat" radius="md"
        aria-label={`${label} · ${product.name} (${index+1}/${urls.length})`} aria-pressed={!showModel && url===active}
        onPress={()=>{setSelected(url);setShowModel(false);}}>
        <Image src={url} width={52} height={48} alt="" referrerPolicy="no-referrer" onError={()=>fail(url)}/>
      </Button>)}
    </div>}
  </figure>;
}
