import {Button, Card, CardBody, Link} from '@heroui/react';

import {useProductLike} from './product-likes.js';

import {ProductPicture} from './product-gallery.jsx';

function LikeButton({product,t}) {
  const [selected,toggle] = useProductLike(window.Account.user.id,product.id);
  return <Button isIconOnly type="button" radius="full" variant="flat" className="cd-product-like"
    aria-label={t('Like')+' · '+product.name} title={t('Like')} aria-pressed={selected} onPress={toggle}>
    <svg viewBox="0 0 24 24" aria-hidden="true" fill={selected?'currentColor':'none'} stroke="currentColor" strokeWidth="1.7">
      <path d="M20.4 4.9a5.2 5.2 0 0 0-7.4 0L12 6l-1.1-1.1a5.2 5.2 0 0 0-7.4 7.3L12 21l8.4-8.8a5.2 5.2 0 0 0 0-7.3Z"/>
    </svg>
  </Button>;
}

export function CatalogueProductCard({product,category,linkClass,href}) {
  const t = window.CustomerLocale.text;
  const language = document.documentElement.lang || 'en';
  const categoryName = product.category_name || category?.name;
  const categoryLabel = category?.localized_names?.[language] || (categoryName && t(categoryName));
  const offer = product.offer_previews?.find(o=>o.price_mode==='price_available' && o.price_paise!=null);
  const paise = offer?.price_paise ?? product.demo_price_paise;
  const amount = paise!=null && new Intl.NumberFormat(language+'-IN',{style:'currency',currency:offer?.currency||'INR',
    minimumFractionDigits:0,maximumFractionDigits:2}).format(Number(paise)/100);
  return <Card as="article" isHoverable shadow="none" className="cd-shop-card">
    <div className="cd-shop-photo">
      <ProductPicture product={product} category={category}/>
      {window.Account.user?.id && <LikeButton product={product} t={t}/>}
    </div>
    <CardBody className="cd-shop-body">
      {categoryLabel && <small>{categoryLabel}</small>}
      <h4><Link className={'cd-product-title '+linkClass} href={href || '#/product?id='+encodeURIComponent(product.id)}>
        {product.name}
      </Link></h4>
      <p className="cd-shop-price">{amount?<>{!offer && <small className="cd-price-label">{t('Demo price')}</small>}
        {offer?.estimated && t('Estimated price')+' '}{amount} <small>/ {t(offer?.price_unit || product.unit)}</small>{offer?.seller_name && <small className="cd-card-seller">{offer.seller_name}</small>}</>:t('Price on request')}</p>
    </CardBody>
  </Card>;
}
