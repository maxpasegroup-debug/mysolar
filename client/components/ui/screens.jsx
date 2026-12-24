'use client';

import Image from 'next/image';
import {SiteLogo} from '../site-logo.jsx';
import {PrivateDemo} from './private-demo.jsx';
import {CompanyDecisionForm} from './company-decision-form.jsx';
import {AdminPageResults, AdminPageCards, useAdminPageLoading, pageSkeletonRows} from './admin-page-results.jsx';
export {updateAdminPage} from './admin-page-results.jsx';
import {AdminDefinitions} from './admin-definitions.jsx';
import {CompanyReviewDirectory, CompanyReviewTable} from './company-review-table.jsx';
import {PlatformNavigation} from './platform-navigation.jsx';
import {DistributorAccountMenu, HomeCompanyMenu, useLogoutConfirmation} from './home-company-menu.jsx';
import {BusinessMenuPreview, BusinessOverview} from './business-overview.jsx';
import {previewMenus} from '../../../shared/business-preview.js';
import {BusinessMoreIcon, RailContext, SidebarGroup} from './sidebar-group.jsx';
import {ui} from './vceo-copy.js';
import {useInterfaceLanguage} from './interface-language.js';
import {SvgGraphic} from './svg-graphic.jsx';

import {createElement, Fragment, lazy, Suspense, useContext, useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createPortal, flushSync} from 'react-dom';
import {animate, cubicBezier, motion, MotionConfig, useReducedMotion} from 'framer-motion';
import {
  Badge, Button, Card, Checkbox, Chip, Form, Progress, HeroUIProvider, Input, Link, Popover, PopoverTrigger, PopoverContent,
  Select, SelectItem,
  Table, TableHeader, TableColumn, TableBody, TableRow, TableCell
} from '@heroui/react';
import {button, card, select} from '@heroui/theme';
export {mountLandingSearch, mountLandingFeatures} from './landing-search.jsx';
export {mountPublicMobileMenu} from './public-mobile-menu.jsx';
import {SiaMotionButton} from './sia-motion-button.jsx';
import {OwnerNavigation} from './owner-navigation.jsx';
import {MarketplaceSetup,OwnerMarketplace} from './owner-marketplace.jsx';
import {CompanySetup} from './company-setup.jsx';
import {ListingAssistant} from './owner-links.jsx';
import {VceoPanel, WorkspaceAssistant} from './vceo-panel.jsx';
import {UmmukulsuAvatar} from './ummukulsu-avatar.jsx';
import {CatalogueProductCard} from './catalogue-product-card.jsx';
import {CataloguePagination} from './catalogue-pagination.jsx';
import {ProductGallery, ProductPicture} from './product-gallery.jsx';
import {useProductComparison} from './product-comparison.js';
import {VendorDirectory} from './vendor-directory.jsx';
import {DeliveryPinLookup} from './delivery-pin-lookup.jsx';
import {createProductPanels} from './product-panels.js';
import {ProductFilterPanel} from './product-filter-panel.jsx';
import {ImportHistory} from './import-history.jsx';
import {TablePages,useTablePageSize} from './table-pages.jsx';
import {OwnerSalesChart} from './owner-sales-chart.jsx';
import {LoadingSkeleton} from './loading-skeleton.jsx';
import {LikedItemsModal} from './liked-items.jsx';
import {CataloguePages} from './catalogue-pages.jsx';
import {CatalogueModal, resetCatalogueModal} from './catalogue-modal.jsx';
import {Signup} from './signup.jsx';
import {AccountPanel, AccountPolicies} from './signup-shell.jsx';
import {BusinessEmailSignIn, PasswordResetForm} from './business-email-signin.jsx';
import {ArrowLeft, ArrowUpRight, Bell, Building2, Check, ChevronDown, FileText, Headset, Languages, LayoutGrid, Lightbulb, LogOut, MapPin, MapPinOff, Menu, Package, PanelLeftClose, PanelLeftOpen, ReceiptText, Search, Sparkles, Sun} from 'lucide-react';
import {AccountField} from './auth-input.jsx';
import {QuoteSelectField, QuoteSendButton, QuoteTextField} from './quotation-controls.jsx';
import {QuoteHeading, QuoteOptional, QuoteResultRegion, QuoteWorkspace} from './quote-workspace.jsx';
import {QuoteLocationFields} from './quote-location-fields.jsx';
export {animateQuoteResultView} from './quotation-controls.jsx';
import {EnquiryFilterField} from './enquiry-filter-field.jsx';
import {CustomerEnquiryFilters} from './customer-enquiry-filters.jsx';
import {CustomerProfileDetails} from './customer-profile-details.jsx';
import {CustomerAssistant} from './customer-assistant.jsx';
import {AccountSecurityScreen} from './account-security.jsx';
import {ActiveRecordViewport, MoreActiveRecords, visibleRecordCount} from './customer-active-records.jsx';
import {CustomerQuotationFilters} from './customer-quotation-controls.jsx';
import {leavePurchaseTabs, PurchaseRouteTabs} from './purchase-route-tabs.jsx';

// The existing route presenters decide which records and actions the session can see.
// Render their semantic markup with shared components before the route binds its controls.
const routeLocation = globalThis.SolarNavigation || globalThis.location;

const panels = [
  '.panel', '.stat-card', '.boss-kpi', '.boss-panel', '.boss-tool', '.cd-product',
  '.cd-record-card', '.cd-home-group', '.cd-empty-state', '.cd-catalogue', '.cd-next-step',
  '.facility-card', '.cd-rail-card', '.cd-metric', '.state-card'
].join(',');
const headings = '.page-heading,.boss-welcome';
const attrNames = {
  class:'className', for:'htmlFor', tabindex:'tabIndex', maxlength:'maxLength',
  minlength:'minLength', autocomplete:'autoComplete', inputmode:'inputMode',
  autocorrect:'autoCorrect', autocapitalize:'autoCapitalize', spellcheck:'spellCheck', enterkeyhint:'enterKeyHint', referrerpolicy:'referrerPolicy',
  readonly:'readOnly', colspan:'colSpan', rowspan:'rowSpan', srcset:'srcSet', datetime:'dateTime',
  'stroke-linecap':'strokeLinecap', 'stroke-linejoin':'strokeLinejoin','stroke-width':'strokeWidth'
};
function attributes(node) {
  const props = {};
  for (const {name,value} of node.attributes) {
    if (name === 'style') {
      props.style = {};
      for (const key of node.style) {
        const property = key.startsWith('--') ? key : key.replace(/-([a-z])/g, (_,c)=>c.toUpperCase());
        props.style[property] = node.style.getPropertyValue(key);
      }
    } else if (['required','disabled','hidden','multiple','open','readonly','inert'].includes(name)) {
      props[attrNames[name] || name] = true;
    } else if (name !== 'selected' && !name.startsWith('on')) {
      props[attrNames[name] || name] = value;
    }
  }
  return props;
}
function children(node) {
  return Array.from(node.childNodes, (child, index) =>
    child.nodeType === Node.TEXT_NODE ? child.textContent :
    child.nodeType === Node.ELEMENT_NODE ? <Fragment key={index}>{component(child)}</Fragment> : null);
}
function labelFor(node) {
  return node.getAttribute('aria-label') || node.labels?.[0]?.firstChild?.textContent?.trim() ||
    node.placeholder || node.name;
}
function simpleTable(node) {
  if (node.tHead?.rows.length !== 1 || node.tBodies.length !== 1 || node.tFoot || node.querySelector('colgroup,[colspan],[rowspan]')) return false;
  const width = node.tHead.rows[0].cells.length;
  // Keep per-row attributes on actionable records and preserve empty-state column spans.
  return Array.from(node.rows).every(row => row.attributes.length === 0 && row.cells.length === width)
    && !node.querySelector('tbody[id],thead[id],td[id],th[id],[data-action]');
}
function ScreenTable({node,serverPaged}) {
  const columns=Array.from(node.tHead.rows[0].cells);
  const rows=Array.from(node.tBodies[0].rows);
  // Server-paged screens keep their existing URL, filters and pending state.
  const paged=serverPaged || !!node.closest('[data-admin-paged]');
  return <DashboardTable label={node.caption?.textContent || 'Records'} props={attributes(node)}
    headers={columns.map(col=>col.textContent)} columns={columns.map(children)} rows={rows}
    cells={row=>Array.from(row.cells,children)} paged={paged}/>;
}

function DashboardTable({label,props,headers,columns=headers,rows,cells,paged}) {
  const pending=useAdminPageLoading();
  const [page,setPage]=useState(1);
  const [host,size]=useTablePageSize(10,700);
  const pages=paged ? 1 : Math.ceil(rows.length/size);
  const current=Math.min(page,pages||1);
  const visible=paged?rows:rows.slice((current-1)*size,current*size);
  return <div ref={host} className="screen-table">
    <TablePages page={current} total={pages} onChange={setPage} label={label+' pages'}/>
    <Table {...props} key={current} aria-label={label} removeWrapper>
      <TableHeader>{columns.map((col,i)=><TableColumn key={i}>{col}</TableColumn>)}</TableHeader>
      <TableBody>{pending ? pageSkeletonRows(pending.count, columns.length) : visible.map((row,i)=><TableRow key={i}>{cells(row).map((cell,j)=>
        <TableCell key={j} data-label={headers[j]}>{cell}</TableCell>)}</TableRow>)}</TableBody>
    </Table>
  </div>;
}

function ImportReview({host}) {
  const [review,setReview]=useState(null);
  useEffect(()=>{
    function preview({detail}) {setReview(previous=>({...detail,version:(previous?.version||0)+1}));}
    host.addEventListener('solar-import-preview',preview);
    return ()=>host.removeEventListener('solar-import-preview',preview);
  },[host]);
  return review && <>
    <h2>Review before importing</h2><p>{review.notice}</p>
    <DashboardTable key={review.version} label="Import preview rows" headers={['Row','Record','Result']}
      rows={review.rows} cells={row=>[row.row,row.name,row.status+' · '+row.message]}/>
  </>;
}
// Route actions are delegated on document, including workspace menus and account-mode switches.
const bubblePress = event => event.continuePropagation();
const pressEvents = {
  onPressStart:bubblePress, onPressEnd:bubblePress,
  onPress(event) {
    event.continuePropagation();
    // React Aria handles Space/Enter itself for ordinary buttons. Forward that activation
    // to the existing delegated click handlers. Links and submit buttons activate natively.
    if (event.pointerType === 'keyboard' && event.target.matches('button[type=button]')) event.target.click();
  }
};

// Loading dashboard data can remount the shell while someone is using the menu.
let compactNavigation = false;
function DashboardRail({side, children}) {
  const [compact, setCompact] = useState(compactNavigation);
  function changeWidth(next) {
    compactNavigation = next;
    side.toggleAttribute('data-compact',next);
    setCompact(next);
  }
  return <RailContext.Provider value={{compact,changeWidth,side}}>{children}</RailContext.Provider>;
}
function RailSizeToggle() {
  const {compact,changeWidth,side} = useContext(RailContext);
  const label = window.CustomerLocale.text(compact ? 'Open navigation' : 'Close navigation');
  return <Button isIconOnly radius="full" variant="flat" size="sm" className="dashboard-rail-size"
    aria-controls={side.id} aria-expanded={!compact} aria-label={label} title={label} onPress={()=>changeWidth(!compact)}>
    {side.classList.contains('vceo-sidebar') ? compact ? <PanelLeftOpen size={15}/> : <PanelLeftClose size={15}/> : <Menu size={18}/>}
  </Button>;
}
const groupChoices = new Map();
function NavigationGroup({node}) {
  const key = node.querySelector('a').getAttribute('href');
  const summary = node.querySelector('summary');
  return <SidebarGroup title={summary.textContent.trim()} summary={children(summary)}
    defaultOpen={groupChoices.get(key) ?? node.open} onToggle={next=>groupChoices.set(key,next)}>
    {children(node.lastElementChild)}
  </SidebarGroup>;
}
function ProfileMenu({node}) {
  const label = node.getAttribute('aria-label') || 'Account menu';
  const [menuOpen,setMenuOpen] = useState(false);
  const [likesOpen,setLikesOpen] = useState(false);
  const logout = useLogoutConfirmation();
  const customer = node.matches('.cd-profile') && window.Account.user?.id;
  function closeLikes() {
    setLikesOpen(false);
    requestAnimationFrame(()=>document.querySelector('.solar-profile-trigger.cd-profile')?.focus({preventScroll:true}));
  }
  return <>
    <Popover isOpen={menuOpen} onOpenChange={setMenuOpen} placement="bottom-end" offset={8}>
      <PopoverTrigger>
        <Button ref={logout.trigger} type="button" variant="light" radius="md" aria-label={label}
          className={'solar-profile-trigger '+node.className}>{children(node.querySelector('summary'))}</Button>
      </PopoverTrigger>
      <PopoverContent aria-label={label} className={customer ? 'solar-profile-menu cd-profile-menu' : 'solar-profile-menu'}>
        {customer && <Button variant="light" className="solar-button cd-liked-trigger" aria-haspopup="dialog" onPress={()=>{
          setMenuOpen(false);
          setLikesOpen(true);
        }}>{window.CustomerLocale.text('Liked items')}</Button>}
        {children(node.lastElementChild)}
        {node.matches('.boss-profile') && <Button variant="light" className="solar-button" startContent={<LogOut size={17} aria-hidden="true"/>}
          onPress={()=>{setMenuOpen(false);logout.request();}}>{ui('Log out')}</Button>}
      </PopoverContent>
    </Popover>
    {customer && <LikedItemsModal open={likesOpen} onClose={closeLikes} userId={customer}/>}
    {logout.dialog}
  </>;
}

function WorkspaceLanguageSelect() {
  const language = useInterfaceLanguage();
  const label = window.CustomerLocale.text('Interface language');
  const languages = window.CustomerLocale.languages;
  const selected = languages.find(([code])=>code===language);
  function changeLanguage(keys) {
    const code = Array.from(keys)[0];
    if (!code || code === language) return;
    // Let React Aria finish selecting before the existing router remounts the page.
    queueMicrotask(()=>{
      window.setInterfaceLanguage(code);
      requestAnimationFrame(()=>document.querySelector('.cd-language-trigger')?.focus({preventScroll:true}));
    });
  }
  return <Select aria-label={label} selectionMode="single" disallowEmptySelection
    selectedKeys={[language]} onSelectionChange={changeLanguage}
    radius="full" variant="flat" startContent={<Languages size={17} aria-hidden="true" className="cd-language-icon"/>}
    selectorIcon={<ChevronDown size={15} aria-hidden="true"/>}
    renderValue={()=> <span lang={language} dir="auto">{selected?.[1]}</span>}
    maxListboxHeight={334} classNames={{
      base:'cd-language-select',trigger:'cd-language-trigger',innerWrapper:'cd-language-inner',
      value:'cd-language-value',selectorIcon:'cd-language-chevron'
    }}
    listboxProps={{'aria-label':label}}
    popoverProps={{placement:'bottom-end',offset:6,style:{minWidth:'min(248px, calc(100vw - 24px))'},
      classNames:{base:'cd-language-popover',content:'cd-language-surface'}}}>
    {languages.map(([code,native,english])=><SelectItem key={code}
      textValue={native===english ? native : native+' · '+english} className="cd-language-option"
      selectedIcon={({isSelected})=>isSelected ? <Check size={17} aria-hidden="true"/> : null}>
      <span className="cd-language-label">
        <span lang={code} dir="auto">{native}</span>
        {native!==english && <small lang="en" dir="ltr">{english}</small>}
      </span>
    </SelectItem>)}
  </Select>;
}
function VceoBrand() {
  useInterfaceLanguage();
  const company=window.Account.activeCompany;
  const role=company?.role_label || (company && company.role!=='owner' ? window.Account.roleLabel(company.role) : ui('Business owner'));
  const byline=ui('Powered by Ummukulsu');
  return <Button as="a" href="#/distributor/dashboard" className="brand vc-brand" variant="light"
    title={role} aria-label={'MY SOLAR · '+role+' · '+byline}>
    <Image className="vc-solar-mark" src="/assets/my-solar-mark.svg" width={38} height={24} alt="MY SOLAR" loading="eager" unoptimized/>
    <span className="brand-text"><bdi>{role}</bdi><small>{byline}</small></span>
  </Button>;
}
function WorkspaceIconButton({node}) {
  useInterfaceLanguage();
  const props = attributes(node);
  const notification = node.matches('a,[data-action=notifications]');
  const Icon = notification ? Bell : Menu;
  const label = window.CustomerLocale.text(notification?'Notifications':'Open navigation');
  return <Button {...props} {...pressEvents} as={node.localName} type={node.localName==='button'?'button':undefined}
    isIconOnly variant="light" radius="full" aria-label={label} title={label}
    className={props.className+' solar-button workspace-icon-button'}><Icon size={18} aria-hidden="true"/></Button>;
}
function NotificationsButton({node}) {
  const label = node.getAttribute('aria-label');
  return <Button as="a" href={node.getAttribute('href')} aria-label={label} role="link" {...pressEvents}
    isIconOnly radius="full" variant="flat" className="cd-bell solar-button">
    <Badge size="sm" color="primary" data-cd-unread aria-hidden="true" classNames={{badge:'cd-notification-count'}}
      content={node.querySelector('[data-cd-unread]')?.textContent}>
      <Bell aria-hidden="true" size={20}/>
    </Badge>
  </Button>;
}

function ProductStudioArt({node}) {
  const [loaded, setLoaded] = useState(false);
  const image = node.querySelector('img');
  return <div className="sm-discovery-art" aria-hidden="true" data-loaded={loaded}>
    <Image {...attributes(image)} alt="" fetchPriority="high" onLoad={()=>setLoaded(true)}/>
    <span className="sm-panel-glint"/>
  </div>;
}

function EmptySolarCatalogue() {
  const t = window.CustomerLocale.text;
  return <Card as="section" shadow="none" className="sm-empty-catalogue" aria-labelledby="sm-catalogue-heading">
    <Image src="/assets/solar-dealer-showroom.webp" alt="" width={990} height={750} sizes="240px"/>
    <h2 id="sm-catalogue-heading">{t('No solar products listed right now')}</h2>
    <p>{t('You can still ask a solar company about brands, prices and availability.')}</p>
    <Button as="a" {...pressEvents} href="#/vendors" radius="full" color="primary"
      endContent={<ArrowUpRight size={17} aria-hidden="true"/>}>
      {t('Find Solar Companies')}
    </Button>
  </Card>;
}

function ProductSearchInput({node,choices}) {
  const {value:initialValue,...props} = attributes(node);
  const [value,setValue] = useState(initialValue);
  const [open,setOpen] = useState(false);
  useEffect(()=>setValue(initialValue),[initialValue]);
  const term = value.trim().toLocaleLowerCase();
  const matches = open ? choices.filter(choice=>choice.title.toLocaleLowerCase().includes(term))
    .sort((a,b)=>Number(b.title.toLocaleLowerCase().startsWith(term))-Number(a.title.toLocaleLowerCase().startsWith(term)))
    .slice(0,4) : [];
  function keyboard(event) {
    const controls = Array.from(event.currentTarget.querySelectorAll('input, .sm-suggestion'));
    if (event.key==='Escape' && matches.length) {
      event.preventDefault();
      controls[0].focus();
      setOpen(false);
    } else if (matches.length && ['ArrowDown','ArrowUp'].includes(event.key)) {
      event.preventDefault();
      const step = event.key==='ArrowDown' ? 1 : -1;
      controls[(controls.indexOf(event.target)+step+controls.length)%controls.length].focus();
    }
  }
  return <div className="sm-discovery-input" onKeyDownCapture={keyboard}
    onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}}>
    <Input {...props} value={value} onValueChange={text=>{setValue(text);setOpen(true);}} aria-label={labelFor(node)}
      autoComplete="off" onFocus={event=>{setValue(event.target.value);setOpen(true);}}
      onClick={()=>setOpen(true)} radius="full" variant="flat"
      classNames={{inputWrapper:'sm-discovery-input-wrap'}}/>
    {matches.length>0 && <Card className="sm-suggestions" role="group" aria-label={labelFor(node)} shadow="sm">
      {matches.map(({title,href,category})=><Button key={category||href} type="button" variant="light"
        className="sm-suggestion" onPress={()=>{
          setOpen(false);
          if (category) {
            setValue('');
            window.SolarMarketplace.chooseCategory(category);
          } else window.Account.navigate(href.slice(1));
        }}>
        {category?<LayoutGrid size={16} aria-hidden="true"/>:<Package size={16} aria-hidden="true"/>}
        <span>{title}</span><ArrowUpRight size={16} aria-hidden="true"/>
      </Button>)}
    </Card>}
  </div>;
}

function ProductCompareChoice({node}) {
  const input = node.querySelector('input');
  const id = input.dataset.smCompare;
  const ids = useProductComparison();
  const selected = ids.includes(id);
  return <Checkbox size="sm" radius="sm" value={id} isSelected={selected} data-managed-compare=""
    onValueChange={checked=>window.SolarMarketplace.setCompared(id,checked)}
    isDisabled={!selected && ids.length >= 3} ref={element=>{if (element) element.dataset.smCompare = id;}}
    classNames={{base:'sm-compare-choice',wrapper:'sm-compare-mark',label:'sm-compare-label'}}>
    <span aria-hidden="true">{node.textContent.trim()}</span>
    <span className="sr-only">{input.getAttribute('aria-label')}</span>
  </Checkbox>;
}

const TeamManagement = lazy(() => import('../team/team-management.jsx'));
const EmploymentRecords = lazy(() => import('../team/employment-records.jsx').then(module=>({default:module.EmploymentRecords})));
function employeeDirectory(node) {
  return <Suspense fallback={<LoadingSkeleton kind="panel" count={2}/>}>
    {node.hasAttribute('data-employment-records-root') ? <EmploymentRecords view={node.dataset.view}/> : <TeamManagement view={node.dataset.view} employeeKey={node.dataset.employee}/>}
  </Suspense>;
}

function component(node) {
  if (node.hasAttribute('data-account-security')) {
    return <AccountSecurityScreen status={JSON.parse(node.dataset.accountSecurity)} pressEvents={pressEvents}
      message={node.querySelector('#account-feedback')?.textContent}/>;
  }
  if (node.hasAttribute('data-review-directory')) {
    const props=JSON.parse(node.dataset.reviewDirectory);
    return <CompanyReviewDirectory key={props.query} {...props}>{children(node)}</CompanyReviewDirectory>;
  }
  if (node.hasAttribute('data-admin-paged')) return <AdminPageResults source={node} renderChildren={children}/>;
  if (node.hasAttribute('data-admin-page-cards')) return <AdminPageCards {...attributes(node)}>{children(node)}</AdminPageCards>;
  if (node.matches('.table-scroll,.table-wrap') && node.closest('[data-admin-paged]')) {
    return <div {...attributes(node)} tabIndex={0} role="region" aria-label={node.querySelector('caption')?.textContent || 'Table records'}>{children(node)}</div>;
  }
  if (node.hasAttribute('data-company-decision')) {
    const detail=JSON.parse(node.dataset.companyDecision);
    return <CompanyDecisionForm key={detail.company.id+':'+detail.company.revision} {...detail}/>;
  }
  if (node.hasAttribute('data-admin-definitions')) return <AdminDefinitions {...JSON.parse(node.dataset.adminDefinitions)}/>;
  if (node.hasAttribute('data-company-review-table')) return <CompanyReviewTable {...JSON.parse(node.dataset.companyReviewTable)}/>;
  if (node.matches('[data-home-company-menu]')) return <HomeCompanyMenu showCompanies={node.hasAttribute('data-show-companies')}/>;
  if (node.hasAttribute('data-distributor-account')) return <DistributorAccountMenu/>;
  const tag = node.localName;
  const props = attributes(node);
  if (node.matches('[data-team-management],[data-employment-records-root]')) return employeeDirectory(node);
  if (node.hasAttribute('data-owner-sales-chart')) {
    return <OwnerSalesChart source={node}>{children(node)}</OwnerSalesChart>;
  }
  if (node.matches('.cd-home-groups')) {
    return <ActiveRecordViewport scrollable={node.querySelectorAll('.cd-record-card').length > visibleRecordCount}>{children(node)}</ActiveRecordViewport>;
  }
  if (node.hasAttribute('data-cd-more-records')) {
    const section = node.dataset.cdMoreRecords;
    const initialIds = Array.from(node.parentElement.querySelectorAll('[data-record-id]'), row=>row.dataset.recordId);
    const renderRecord = record => {
      const template = document.createElement('template');
      template.innerHTML = window.CustomerDashboard.recordMarkup(section, record);
      return component(template.content.firstElementChild);
    };
    return <MoreActiveRecords section={section} initialIds={initialIds} renderRecord={renderRecord}/>;
  }
  if (node.matches('.customer-profile-hero')) return <Card as="header" shadow="none" {...props}>{children(node)}</Card>;
  if (node.matches('.sm-discovery-hero h1') && node.closest('.customer-desktop-shell, [data-customer-products]')) {
    return <div className="sm-discovery-title">
      <span><Sun size={15} aria-hidden="true"/>{window.CustomerLocale.text('Solar Products')}</span>
      <h1 tabIndex={-1}><label htmlFor="sm-search-input">{node.textContent}</label></h1>
    </div>;
  }
  if (node.hasAttribute('data-empty-catalogue')) return <EmptySolarCatalogue/>;
  if (node.matches('.sm-category')) return <Card {...props} as="a" shadow="none">{children(node)}</Card>;
  if (node.matches('.sm-empty-art')) return <span {...props}>{children(node)}
    <Search size={24} strokeWidth={2.3} aria-hidden="true"/></span>;
  if (node.matches('.sm-round-arrow')) return <span className="sm-round-arrow"><ArrowUpRight className="icon" size={16} aria-hidden="true"/></span>;
  if (node.matches('.sm-search > svg')) return <Search className="icon" size={18} aria-hidden="true"/>;
  if (node.matches('.sm-discovery-art')) return <ProductStudioArt node={node}/>;
  if (node.matches('.enquiry-inbox-heading')) return <Card as="header" shadow="none" className="enquiry-inbox-heading">{children(node)}</Card>;
  if (node.matches('.enquiry-row')) return <Card as="a" href={props.href} className={props.className} shadow="none">{children(node)}</Card>;
  if (node.matches('.enquiry-row-status')) return <Chip size="sm" variant="flat" {...props}>{node.textContent}</Chip>;
  if (node.matches('.received-quote-card')) return <Card as="article" shadow="none" {...props}>{children(node)}</Card>;
  if (node.matches('.received-quote-status,.received-quote-count > span,.customer-record-status')) return <Chip as="span" size="sm" variant="flat" {...props}>{node.textContent}</Chip>;
  if (node.matches('article.sm-product')) return <Card as="article" className="sm-product" shadow="none">{children(node)}</Card>;
  if (node.hasAttribute('data-listing-picture')) return <div className="sm-product-media">
    <ProductPicture product={JSON.parse(node.dataset.listingPicture)} showIllustrationLabel/>
  </div>;
  if (node.matches('label.sm-compare-choice')) return <ProductCompareChoice node={node}/>;
  if (node.hasAttribute('data-solar-loading')) return skeletonFor(node);
  if (node.hasAttribute('data-customer-enquiry-pages') || node.hasAttribute('data-customer-quotation-pages')) {
    const quotations=node.hasAttribute('data-customer-quotation-pages');
    return <div className={quotations?'received-quote-pagination':'customer-enquiry-pagination'}><CataloguePagination label={window.CustomerLocale.text(quotations?'Quotations':'Enquiries')}
      page={Number(node.dataset.page)} pageSize={Number(node.dataset.pageSize)} total={Number(node.dataset.total)}
      onChange={page=>window.Account.navigate(window.Purchase.customerInboxPage(page))}/></div>;
  }
  if (node.hasAttribute('data-vendor-directory')) return <VendorDirectory/>;
  if (node.hasAttribute('data-purchase-route-tabs')) {
    const links = Array.from(node.querySelectorAll(':scope > a'), link => ({
      path:link.hash.slice(1).split('?')[0], href:link.getAttribute('href'), content:children(link)
    }));
    return <PurchaseRouteTabs links={links} path={routeLocation.hash.slice(1).split('?')[0]}
      variant={node.dataset.purchaseRouteTabs || 'purchase'} pressEvents={pressEvents}/>;
  }
  if (node.hasAttribute('data-related-product')) {
    return <CatalogueProductCard product={JSON.parse(node.dataset.relatedProduct)} href={props.href} linkClass="cd-related-product"/>;
  }
  if (node.hasAttribute('data-detail-gallery')) return <ProductGallery product={JSON.parse(node.dataset.detailGallery)}/>;

  if (node.matches('.cd-catalogue-list') && window.CustomerDashboard.catalogueData()) {
    return <CataloguePages initialData={window.CustomerDashboard.catalogueData()} onPageLoaded={window.CustomerDashboard.rememberPage}/>;
  }
  if (node.matches('a.boss-tool-link')) return <Button as="a" {...props} {...pressEvents} variant="flat"
    endContent={<ArrowUpRight size={15} aria-hidden="true"/>}>{children(node)}</Button>;
  if (node.hasAttribute('data-business-more-icon')) return <BusinessMoreIcon path={node.dataset.businessMoreIcon}/>;
  if (node.hasAttribute('data-vceo-bot')) return <UmmukulsuAvatar className="icon"/>;
  if (node.hasAttribute('data-vceo-brand')) return <VceoBrand/>;
  if (node.matches('.workspace-header .header-actions') && contentPath?.startsWith('/distributor/')
      && !window.Account.isDemo() && window.Account.activeCompany) {
    const account=window.Account;
    const key=JSON.stringify([account.user.id,account.activeCompany.id,account.activeCompany.role,account.session.permissions,contentPath]);
    return <div {...props}><WorkspaceAssistant key={key} account={account}/>{children(node)}</div>;
  }
  if (node.hasAttribute('data-vceo-navigation')) {
    const host=document.querySelector('main [data-vceo-workspace]');
    const headingHost=document.querySelector('.vc-bar [data-vceo-heading]');
    const dashboard=contentPath==='/distributor/dashboard';
    if (!host || !headingHost) return <OwnerNavigation view={dashboard?'business':null}/>;
    const initialView=dashboard ? 'chat' : new URLSearchParams((window.SolarNavigation || window.location).hash.split('?')[1]).get('view');
    const shortcutHost=document.querySelector('#app > .mobile-work-nav');
    return <VceoPanel key={JSON.stringify([window.Account.user.id, window.Account.activeCompany?.id, window.Account.session.permissions, window.Account.activeCompany?.lifecycle, window.Account.activeCompany?.osAccess?.unlocked])} initialView={initialView} host={host} headingHost={headingHost} shortcutHost={shortcutHost} closeMenu={() => {
      const side=document.querySelector('.vceo-sidebar');
      if (side?.classList.contains('open')) side.querySelector('.sidebar-close')?.click();
    }}/>;
  }
  if (node.matches('a.cd-all-products')) return <CatalogueModal/>;
  if (node.matches('.cd-language,.platform-language,.workspace-header label.language')) return <WorkspaceLanguageSelect/>;
  if (node.matches('.workspace-header .mobile-toggle,.workspace-header a.icon-button[href$="/notifications"],.workspace-header button[data-action="notifications"]'))
    return <WorkspaceIconButton node={node}/>;
  if (node.matches('button[data-sia-motion]')) return <SiaMotionButton/>;
  if (node.matches('a.cd-bell')) return <NotificationsButton node={node}/>;
  if (node.matches('.sidebar-brand,.cd-drawer-heading') && node.closest('.sidebar')) {
    return <div {...props}>{children(node)}<RailSizeToggle/></div>;
  }
  if (node.matches('details.workspace-nav-group')) return <NavigationGroup node={node}/>;
  if (node.matches('details.cd-profile,details.boss-profile')) return <ProfileMenu node={node}/>;
  if (tag === 'svg') return <SvgGraphic node={node}/>;
  if (tag === 'label' && node.closest('form[data-security],#account-reset') && node.querySelector('input')) {
    return <AccountField source={node.querySelector('input')}/>;
  }
  if (tag === 'label' && node.parentElement?.hasAttribute('data-enquiry-filters')) {
    const field = node.control;
    return <EnquiryFilterField field={field} label={labelFor(field)}/>;
  }
  if (node.matches('#quote-result-panel,[data-quote-result-pagination]')) {
    return <QuoteResultRegion attributes={props} renderChildren={children}/>;
  }
  if (node.matches('.quote-company-card')) return <Card {...props} as="article" shadow="none">{children(node)}</Card>;
  if (node.matches('.quote-company-mark')) return <span {...props}><Building2 size={20}/></span>;
  if (node.matches('.quote-no-match')) {
    return <Card {...props} as="section" shadow="none">
      <div className="quote-empty-art" aria-hidden="true">
        <Image src="/assets/solar-dealer-showroom.webp" width={990} height={750} alt="" sizes="190px"/>
        <MapPinOff size={24}/>
      </div>
      <div>{children(node)}</div>
    </Card>;
  }
  if (node.matches('.quote-company-actions .purchase-recipient')) {
    const input = node.querySelector('input');
    return <Checkbox key={input.value+input.checked} name="recipient" value={input.value} defaultSelected={input.checked}
      ref={element => { if (element) element.dataset.name=input.dataset.name; }}
      classNames={{base:'purchase-recipient',wrapper:'quote-company-check'}}>
      {node.querySelector('span').textContent}
    </Checkbox>;
  }
  if (node.matches('.quote-shortcuts a')) {
    const history = node.matches('.quote-history-link');
    const Icon = history ? FileText : ReceiptText;
    const [title,description] = node.querySelectorAll('[data-quote-copy]');
    return <Button {...props} {...pressEvents} as="a" role="link" radius="lg">
      <span className="quote-shortcut-icon"><Icon size={18} aria-hidden="true"/></span>
      <span className="quote-shortcut-copy">
        <strong>{component(title)}<ArrowUpRight size={17} aria-hidden="true"/></strong>
        <span>{component(description)}</span>
      </span>
      <Image className="quote-shortcut-art" alt="" width={history?990:1152} height={history?750:768}
        src={history?'/assets/solar-customer-rooftop.webp':'/assets/solar-product-studio.webp'} sizes="(max-width: 760px) 1px, 18vw"/>
    </Button>;
  }
  if (node.matches('.quote-step legend')) return <QuoteHeading title={node.textContent.trim()}/>;
  if (node.matches('details.quote-optional')) {
    return <QuoteOptional label={node.querySelector('summary').textContent}>{component(node.querySelector('.quote-fields'))}</QuoteOptional>;
  }
  if (node.matches('.quote-choice-check')) return <span {...props}><Check size={14} strokeWidth={3}/></span>;
  if (node.matches('.quote-help-card .quote-product-image')) return <span {...props}><Lightbulb size={24} aria-hidden="true"/></span>;
  if (node.matches('.quote-match-actions button')) {
    return <Button {...props} {...pressEvents} type="submit"><Search size={17} aria-hidden="true"/>{node.textContent.trim()}</Button>;
  }
  if (node.matches('#purchase-enquiry[data-product-first] [data-enquiry-location]')) {
    return <QuoteLocationFields initialState={node.querySelector('[name=state]').value}
      initialDistrict={node.querySelector('[name=district]').value}/>;
  }
  if (['label','input','textarea','button'].includes(tag) && node.closest('#purchase-enquiry[data-product-first]')) {
    if (tag === 'label') {
      const field = node.querySelector(':scope > select');
      if (field) return <QuoteSelectField node={field} label={labelFor(field)}/>;
    }
    if ((tag === 'input' && node.type !== 'hidden') || tag === 'textarea') {
      return <QuoteTextField node={node} attributes={props} label={labelFor(node)}/>;
    }
    if (node.matches('button[data-operation=send]')) {
      return <QuoteSendButton attributes={props} pressEvents={pressEvents}>{node.textContent.trim()}</QuoteSendButton>;
    }
    if (node.matches('button[data-quote-toggle-products]')) {
      return <Button {...props} {...pressEvents} disableRipple variant="light">{node.textContent.trim()}</Button>;
    }
  }
  if (tag === 'input') {
    const {value,required,disabled,...inputProps} = props;
    if (node.id === 'sm-search-input') {
      const source=node.closest('[data-customer-products]');
      const choices=Array.from(source?.querySelectorAll('#sm-filters select[name=category] option:not([value=""],[data-unavailable]), .sm-listing-copy h3 a') || [],item=>({
        title:item.textContent.replace(/^↳ /,'').trim(),
        href:item.getAttribute('href'),
        category:item.value
      }));
      return <ProductSearchInput node={node} choices={choices}/>;
    }
    if (node.type === 'hidden') return <input {...props} readOnly/>;
    if (['checkbox','radio'].includes(node.type)) return <input {...inputProps} value={value} required={required} disabled={disabled} defaultChecked={node.checked}/>;
    return <Input {...inputProps} className="solar-field" aria-label={labelFor(node)}
      defaultValue={value} isRequired={required} isDisabled={disabled}
      variant="bordered" radius="sm" classNames={{inputWrapper:'solar-input-wrap',input:['solar-input',props.className].filter(Boolean).join(' ')}}/>;
  }
  if (tag === 'textarea') {
    return <textarea {...props} defaultValue={node.value}/>;
  }
  if (node.matches('.platform-workspace-main .release-form select, .platform-workspace-main #market-filter select')) {
    const options=Array.from(node.options);
    return <Select aria-label={labelFor(node)} name={node.name} defaultSelectedKeys={[node.value || 'all']}
      disallowEmptySelection classNames={{trigger:'platform-filter-trigger'}}>
      {options.map(option=><SelectItem key={option.value || 'all'}>{option.textContent}</SelectItem>)}
    </Select>;
  }
  if (tag === 'select') {
    // Keep native form values, change events and mobile pickers for the router.
    const slots = select({variant:'bordered',radius:'sm'});
    return <select {...props} className={slots.trigger({class:props.className})} defaultValue={node.multiple ? Array.from(node.selectedOptions, option=>option.value) : node.value}>{children(node)}</select>;
  }
  if (tag === 'table' && simpleTable(node)) return <ScreenTable node={node}/>;
  if (node.matches('#account-password-code-request,#account-password-code-confirm')) return <PasswordResetForm source={node} pressEvents={pressEvents}/>;
  if (node.id === 'account-login') return <BusinessEmailSignIn source={node} pressEvents={pressEvents}/>;
  if (tag === 'form') return <Form {...props} validationBehavior="native">{children(node)}</Form>;
  if (node.matches('.sm-discovery-hero')) return <Card {...props} shadow="none">{children(node)}
    <Progress isIndeterminate aria-label={window.CustomerLocale.text('Loading this view. Please wait…')} size="sm"
      classNames={{base:'sm-query-progress',indicator:'sm-query-indicator'}}/>
  </Card>;
  if (node.matches(headings)) return <Card {...props} as={tag} shadow="none" className={props.className+' solar-heading'}>{children(node)}</Card>;
  if (node.matches(panels)) return <Card {...props} as={tag} shadow="none" radius="lg" className={props.className+' solar-card'}>{children(node)}</Card>;
  if (tag === 'button' || (tag === 'a' && node.matches('.btn,.cd-next-action,.cd-call,.boss-banner-link,.boss-quick-action,.nav-item,.dashboard-profile-link,.business-bottom-link,.mobile-work-nav a,.cd-profile a,.boss-profile a'))) {
    const primary = node.matches('.primary,.cd-next-action,.cd-call,.ob-submit');
    if (node.matches('.received-quote-actions a')) props['aria-describedby']=node.closest('article').getAttribute('aria-labelledby');
    // Group items are converted after the legacy sidebar children are detached.
    if (node.closest('.sidebar,.workspace-nav-group') && node.matches('.nav-item,.dashboard-profile-link')) {
      props.title ||= node.querySelector('span:not(.icon)')?.textContent.trim() || node.textContent.trim();
      if (node.matches('.dashboard-profile-link')) props.title = node.querySelector('small').textContent;
    }
    if (node.matches('.sidebar a.active,.workspace-nav-group a.active,.mobile-work-nav a.active')) props['aria-current'] = 'page';
    return <Button {...props} {...pressEvents} as={tag} type={tag==='button' ? (node.getAttribute('type') || (node.form ? 'submit' : 'button')) : undefined}
      role={tag==='a'?'link':props.role} isDisabled={node.disabled} isIconOnly={node.matches('.icon-button')} color={primary?'primary':'default'} radius="md"
      variant={primary?'solid':node.matches('.secondary')?'flat':'light'}
      className={(props.className||'')+' solar-button'}>{children(node)}</Button>;
  }
  if (tag === 'a') return <Link {...props} {...pressEvents} color="foreground">{children(node)}</Link>;
  if (node.matches('.chip,.status,.status-chip,.nav-lock,.boss-tool-status,.cd-record-kind')) {
    return <Chip {...props} variant="flat" size="sm" color="primary">{children(node)}</Chip>;
  }
  if (node.matches('.ms-logo')) return <SiteLogo reverse={node.classList.contains('ms-logo-reverse')}/>;
  if (tag === 'img' && props.src?.startsWith('/assets/') && props.width && props.height && !props.srcSet) {
    return <Image {...props} alt={props.alt || ''}/>;
  }
  if (['img','hr','br','wbr','source'].includes(tag)) return createElement(tag,props);
  return createElement(tag,props,children(node));
}

function LoginSurface({section,admin}) {
  const signingIn=Boolean(section.querySelector('#account-login'));
  return <Card as="section" aria-labelledby={admin?'admin-signin-title':'signin-title'}
    data-business-email-signin={section.hasAttribute('data-business-email-signin') ? '' : undefined}
    shadow="none" className="solar-login-card account-scene" data-signin={signingIn||undefined}>
    <AccountPanel login close={admin?undefined:window.LoginDialog.dismiss} closeLabel={ui('Close')}>
      {children(section)}
      {!admin&&signingIn&&<AccountPolicies/>}
    </AccountPanel>
  </Card>;
}
function ScreenProvider({children}) {
  const reduced = useReducedMotion();
  const language = useInterfaceLanguage();
  return <MotionConfig reducedMotion="user"><HeroUIProvider locale={language} disableAnimation={Boolean(reduced)}>
    {children}
  </HeroUIProvider></MotionConfig>;
}

let contentRoot, contentPath, navigationRoot, customerAssistantRoot, liveControls, lastView, awaitingPage, entrance;
const reminderRoutes = new Set(['/customer/notifications','/customer/reminders']);
const customerPageEase = [0.22,1,0.36,1];
const customerPageProgress = cubicBezier(...customerPageEase);
let customerExit, customerEntry;

export function leaveCustomerPage(from, to, showPage) {
  if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const main = document.querySelector('.customer-desktop-shell #main');
  if (!main) return false;
  const recordPanel = main.querySelector('[data-customer-record-panel]');
  const toRecordTab = recordPanel && Array.from(main.querySelectorAll('[data-purchase-route-tabs="operations"] a'))
    .some(link => link.hash === '#' + to);
  if (!toRecordTab && !(reminderRoutes.has(from) && reminderRoutes.has(to))) return false;
  const destination = routeLocation.hash;
  customerEntry = {path:to, recordTab:Boolean(toRecordTab)};
  entrance?.stop();
  entrance = undefined;
  customerExit?.stop();
  const exit = toRecordTab
    ? animate(recordPanel, {opacity:0.35}, {duration:0.09, ease:'easeOut'})
    : animate(main, {opacity:0}, {duration:0.13, ease:'easeIn'});
  customerExit = exit;
  exit.finished.then(() => {
    if (exit === customerExit && main.isConnected && routeLocation.hash === destination) showPage();
  });
  return true;
}

function revealCustomerPage(surface, pending, reduced) {
  const phase = pending ? 'loading' : 'ready';
  const entry = customerEntry;
  const now = performance.now();
  if (entry.phase !== phase) {
    // Fast responses share the skeleton's entrance. After a slow response, gently reveal the records.
    const continuing = entry.recordTab && entry.phase === 'loading' && now - entry.start < entry.duration * 1000;
    if (!continuing) {
      entry.start = now;
      entry.duration = pending ? 0.22 : 0.34;
      entry.fromOpacity = entry.recordTab ? (entry.phase === 'loading' ? 0.7 : 0.35) : 0;
      entry.offset = pending ? 4 : 10;
    }
    entry.phase = phase;
  }
  // A session or resource refresh can replace #main mid-animation. Resume from the same frame.
  const elapsed = (now - entry.start) / 1000;
  if (reduced || elapsed >= entry.duration) return;
  const progress = customerPageProgress(elapsed / entry.duration);
  surface.style.opacity = String(entry.fromOpacity + (1-entry.fromOpacity)*progress);
  surface.style.transform = `translateY(${entry.offset * (1-progress)}px)`;
  entrance = animate(surface, {opacity:[entry.fromOpacity,1], transform:[`translateY(${entry.offset}px)`,'none']}, {
    duration:entry.duration, delay:-elapsed, ease:customerPageEase
  });
}
// These parameters select workspace views. Searching, filtering and paging update the current view.
const viewParameters = ['tab','view','section','step','queue','report','tool','scope','range'];
function dashboardView(path) {
  const query = new URLSearchParams(routeLocation.hash.split('?')[1]);
  return JSON.stringify([path, ...viewParameters.map(name => query.get(name))]);
}
function transitionInto(path, login) {
  const main = document.querySelector('#main.workspace-main, #main.platform-workspace-main');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (login || !main) {
    const target = login?.querySelector('.solar-login-card') || document.querySelector('#main .solar-heading');
    const surface = login ? 'password' : 'public';
    const view = path + '/' + surface;
    if (!target || view === lastView) return;
    lastView = view;
    awaitingPage = false;
    if (reduced) return;
    const elements = login ? [target] : [target, ...document.querySelectorAll('#main .solar-card')].slice(0,6);
    const frames = {opacity:[0.45,1], y:[7,0]};
    entrance = animate(elements, frames, {duration:0.24, delay:index => index * 0.02, ease:[0.2,0.75,0.3,1]});
    return;
  }
  const view = dashboardView(path);
  if (customerEntry?.path === path) {
    const surface = customerEntry.recordTab ? main.querySelector('[data-customer-record-panel]') : main;
    awaitingPage = Boolean(surface?.querySelector('[data-solar-loading], [data-skeleton-kind]'));
    if (surface && !(customerEntry.phase === 'ready' && awaitingPage)) {
      lastView = view;
      revealCustomerPage(surface, awaitingPage, reduced);
      return;
    }
    customerEntry = undefined;
  }
  if (view === lastView && !awaitingPage) return;
  lastView = view;
  // A nested product or file list may load independently inside an already usable page.
  awaitingPage = Boolean(main.querySelector(':scope > [data-solar-loading], :scope > [data-skeleton-kind]'));
  if (awaitingPage || reduced) return;
  const elements = main.querySelectorAll(':scope > :not(nav, [hidden], .translation-note, .precompany-dashboard:has(.overview-stage), .boss-home)');
  if (!elements.length) return;
  entrance = animate(Array.from(elements), {opacity:[0.45,1], translate:['0 7px','none']}, {
    duration:0.24, ease:[0.2,0.75,0.3,1]
  });
}
let drawer;
export function setDrawerOpen(open, trigger) {
  if (!drawer) return false;
  const {side, overlay, media} = drawer;
  open = open && media.matches;
  if (open && trigger) drawer.opener = trigger;
  side.classList.toggle('open',open);
  side.toggleAttribute('inert',media.matches && !open);
  overlay.toggleAttribute('data-open',open);
  if (open) {
    side.setAttribute('role','dialog');
    side.setAttribute('aria-modal','true');
    side.setAttribute('aria-label',side.querySelector('nav')?.getAttribute('aria-label') || 'Workspace navigation');
  } else {
    side.removeAttribute('role');
    side.removeAttribute('aria-modal');
  }
  document.querySelector('#main')?.toggleAttribute('inert',open);
  for (const button of document.querySelectorAll('[data-action="menu"]:not(.sidebar-scrim)')) {
    button.setAttribute('aria-controls',side.id);
    button.setAttribute('aria-expanded',String(open));
    if (button.matches('.mobile-toggle')) button.setAttribute('aria-label',
      open ? button.dataset.closeLabel || window.CustomerLocale.text('Close navigation') : button.dataset.openLabel || window.CustomerLocale.text('Open navigation'));
    if (button.matches('.sidebar-close') && !side.matches('.cd-sidebar')) button.setAttribute('aria-label',window.CustomerLocale.text('Close navigation'));
  }
  if (open) side.querySelector('.sidebar-close')?.focus({preventScroll:true});
  else if (media.matches && (drawer.opener || side.contains(document.activeElement))) {
    const opener = drawer.opener?.isConnected ? drawer.opener : document.querySelector('.mobile-toggle');
    opener?.focus({preventScroll:true});
  }
  if (!open) drawer.opener = undefined;
  return true;
}

function skeletonFor(node) {
  return <LoadingSkeleton kind={node.dataset.solarLoading} count={Number(node.dataset.count) || 1} label={node.textContent}/>;
}
function loadingRegions() {
  return Array.from(document.querySelectorAll('#main [data-solar-loading]'),host=>[host,skeletonFor(host)]);
}

// Legacy forms and tables keep their original DOM and handlers while a resource is loading.
export function mountLoadingRegions() {
  contentRoot = mountRegions(loadingRegions());
}

// Editors, filters and reports update their own nodes. Apply the HeroUI component
// styles in place so form-associated controls, listeners and selection stay intact.
function styleLiveControls(main) {
  const actions = 'button.btn,button.primary,button.secondary,button.text-link,a.btn';
  function decorate(element) {
    if (element.closest('[data-product-discovery], [data-product-filters], .sm-products, [data-enquiry-filters], [data-customer-enquiry-results], [data-customer-quotation-filters], [data-customer-quotation-results], [data-customer-reminder-actions], .customer-notification-list, [data-customer-record-cards], [data-customer-profile-details]') || (element.closest('#purchase-enquiry[data-product-first]') && !element.closest('#purchase-recipients'))) return;
    if (element.matches(actions)) {
      const primary = element.matches('.primary');
      const variant = primary ? 'solid' : element.matches('.secondary') ? 'flat' : 'light';
      const classes = button({variant, color: primary ? 'primary' : 'default', radius: 'md'});
      element.classList.add('solar-button', ...classes.split(/\s+/).filter(Boolean));
    } else if (element.matches(panels)) {
      const classes = card({shadow:'none', radius:'lg'}).base();
      element.classList.add('solar-card', ...classes.split(/\s+/).filter(Boolean));
    }
  }
  function decorateTree(element) {
    if (!(element instanceof Element)) return;
    decorate(element);
    element.querySelectorAll(actions + ',' + panels).forEach(decorate);
  }
  decorateTree(main);
  const observer = new MutationObserver(records => {
    for (const record of records) record.addedNodes.forEach(decorateTree);
  });
  observer.observe(main, {childList: true, subtree: true});
  return observer;
}

function ProductToolbar({location,children}) {
  const [open,setOpen]=useState(false);
  const [supportOpen,setSupportOpen]=useState(false);
  const reduced=useReducedMotion();
  const text=window.CustomerLocale.text;
  const title=location.querySelector('strong').textContent;
  const help=text('Help');
  return <>
    <div className="sm-results-actions">
      <Button type="button" radius="full" variant="flat" className="sm-edit-button"
        onPress={()=>window.SolarMarketplace.switchPanel(false)}
        startContent={<ArrowLeft size={17} aria-hidden="true"/>}>{text('Back to search')}</Button>
      <Button type="button" radius="full" variant="flat" className="sm-location-toggle" aria-label={title}
        aria-expanded={open} aria-controls={location.id}
        onPress={()=>{location.hidden=open;setOpen(!open);}}
        startContent={<MapPin size={16} aria-hidden="true"/>}><span>{title}</span></Button>
      <Button type="button" radius="full" variant="flat" className="sm-support-toggle"
        aria-label={help} title={help} aria-expanded={supportOpen} aria-controls="sm-product-support"
        onPress={()=>setSupportOpen(value=>!value)}
        startContent={<Headset size={18} aria-hidden="true"/>}><span>{help}</span></Button>
    </div>
    <motion.div id="sm-product-support" inert={!supportOpen} aria-hidden={!supportOpen}
      initial={false} animate={supportOpen ? {height:'auto',opacity:1,visibility:'visible'}
        : {height:0,opacity:0,transitionEnd:{visibility:'hidden'}}}
      transition={{duration:reduced ? 0 : .24,ease:[.22,.75,.25,1]}}>
      <Card as="aside" aria-label={help} shadow="none" className="sm-help">{children}</Card>
    </motion.div>
  </>;
}

function productControls(market) {
  const filters = market.querySelector('[data-product-filters]');
  const results = market.querySelector('.sm-products');
  const empty = market.querySelector('.sm-empty-products');
  const pin = market.querySelector('[data-delivery-pin-control]');
  const regions = [[filters,<ProductFilterPanel details={filters.querySelector('details')}/>],
    [pin,<DeliveryPinLookup form={pin.closest('form')}/>]];
  const edit = market.querySelector('[data-edit-search]');
  if (edit && market.hasAttribute('data-customer-products')) {
    const location=market.querySelector('.sm-location');
    location.id='sm-delivery-location';
    location.hidden=true;
    const title=market.querySelector('.sm-section-title');
    const support=market.querySelector('.sm-help');
    support.remove();
    location.before(edit,title);
    regions.push([edit,<ProductToolbar location={location}>{children(support)}</ProductToolbar>]);
  }
  if (results.childElementCount) regions.push([results,children(results)]);
  if (empty) regions.push([empty,children(empty)]);
  return regions;
}

// Keep the discovery portals mounted while the catalogue query changes. In particular,
// leave the search field, illustration and open catalogue dialog in the same React tree.
let productRoot, productPanels;
function mountProductSearch(market, source=market) {
  const initial = market===source;
  source.setAttribute('data-customer-products','');
  const regions = ['[data-product-discovery]', '[data-category-grid]'].map(selector =>
    [market.querySelector(selector), children(source.querySelector(selector))]);
  if (!initial) market.querySelector('.sm-content').replaceWith(source.querySelector('.sm-content'));
  if (initial) productPanels = createProductPanels(market);
  const controls = productControls(market);
  for (const [host] of initial ? [...regions,...controls] : controls) host.replaceChildren();
  productRoot ??= createRoot(document.createElement('div'));
  const portals = [...regions,...controls].map(([host,content],i)=>createPortal(content,host,String(i)));
  flushSync(()=>productRoot.render(<ScreenProvider>{portals}</ScreenProvider>));
  productPanels.show(window.SolarMarketplace.resultsSelected());
}

export function updateProductSearch(previousHash) {
  const market = document.querySelector('.customer-desktop-shell .solar-marketplace');
  if (!market || !productRoot) return false;
  const before = new URLSearchParams(previousHash.split('?')[1]);
  const nextQuery = new URLSearchParams(routeLocation.hash.split('?')[1]);
  before.delete('view');
  nextQuery.delete('view');
  if (before.toString()===nextQuery.toString() && !market.querySelector('[aria-busy=true]')) {
    productPanels.show(window.SolarMarketplace.resultsSelected());
    return true;
  }
  const results = market.querySelector('.sm-content');
  function refresh() {
    if (!market.isConnected) return false;
    const template = document.createElement('template');
    template.innerHTML = window.Marketplace.searchPage(refresh);
    const next = template.content.querySelector('.solar-marketplace');
    if (next) {
      mountProductSearch(market,next);
    } else if (template.content.querySelector('[data-solar-loading]')) {
      results.setAttribute('aria-busy','true');
    } else {
      // Keep the regular route error and retry controls.
      return false;
    }
    return true;
  }
  return refresh();
}

export function mountScreen(path, closeDrawer, {navigationOnly = false, preserveContent = false, navigationSource} = {}) {
  if (!navigationOnly) contentPath = path;
  const login = document.querySelector('main .auth-login,main .admin-login');
  const section = login?.querySelector('section');
  const regions = [], chrome = [];
  if (section) {
    document.body.classList.add('solar-login-screen');
    regions.push([login,<LoginSurface section={section} admin={login.classList.contains('admin-login')}/>]);
  } else if (path === '/search' && document.querySelector('main.public-main')) {
    if (!navigationOnly) regions.push(...loadingRegions());
  } else if (['/product','/vendors','/vendors/sunfield'].includes(path) && document.querySelector('main.public-main')) {
    const main = document.querySelector('main.public-main');
    regions.push([main,children(main)]);
  } else {
    document.body.classList.add('solar-dashboard-screen');
    for (const host of document.querySelectorAll('#main,.sidebar,.workspace-header,.cd-header,.business-bottom-nav,.mobile-work-nav,.platform-workspace-navigation,.platform-header')) {
      if (host.id !== 'main') {
        const selector = ['.cd-sidebar','.cd-header','.mobile-work-nav'].find(value=>host.matches(value));
        const source = (selector && navigationSource?.querySelector(selector)) || host;
        if (host.matches('.platform-workspace-navigation')) {
          chrome.push([host,<PlatformNavigation nav={host.cloneNode(true)} pressEvents={pressEvents}>{children(host)}</PlatformNavigation>]);
        } else if (host.matches('#app > .mobile-work-nav') && document.querySelector('.vc-bar [data-vceo-heading]')) {
          // The Virtual CEO panel controls this bar together with the sidebar.
          host.replaceChildren();
          host.setAttribute('aria-label','Virtual CEO shortcuts');
        } else if (host.matches('.vc-bar')) {
          // The selected view owns the heading between the two persistent tool groups.
          for (const tools of host.querySelectorAll('.vc-bar-menu,.vc-bar-tools')) chrome.push([tools,children(tools)]);
        } else if (host.matches('.sidebar')) {
          host.id ||= 'dashboard-navigation';
          host.toggleAttribute('data-compact',compactNavigation);
          chrome.push([host,<DashboardRail side={host}>{children(source)}</DashboardRail>]);
        } else {
          chrome.push([host,children(source)]);
        }
      } else if (!navigationOnly) {
        // The sidebar owns the chat and renders it into this existing host.
        // Replacing #main during the Home mount would detach that portal.
        if (host.querySelector('[data-vceo-workspace]')) continue;
        const session = window.Account?.session;
        const preview = session?.user?.emailVerified && session.user.accountType==='business'
          && !session.activeCompany && !session.companies?.length;
        const menu = path.replace(/^\/distributor\//,'');
        const setupPrompt = host.querySelector(':scope > .activation-preview');
        if (setupPrompt && preview && Object.hasOwn(previewMenus,menu)) {
          regions.push([host,<BusinessMenuPreview key={menu} menu={menu} pressEvents={pressEvents}/>]);
          continue;
        }
        if (setupPrompt && (menu==='catalogue' || menu==='leads') && session?.activeCompany?.lifecycle!=='active') {
          regions.push([host,<MarketplaceSetup key={menu} view={menu}/>]);
          continue;
        }
        // The overview can also sit behind a live setup form or registration dialog.
        const overview = host.querySelector(':scope > .precompany-dashboard');
        if (preserveContent || overview) {
          liveControls = styleLiveControls(host);
          const setup=host.querySelector('[data-company-setup]');
          if(setup){
            const snapshot=window.Account.currentSetup;
            regions.push([setup,snapshot?<CompanySetup {...snapshot} step={setup.dataset.companySetup}
              key={snapshot.data.company.id+setup.dataset.companySetup} pressEvents={pressEvents}/>:
              <p role="alert">Company setup is unavailable. Refresh to check your current company.</p>]);
          }
          const marketplace=host.querySelector('[data-owner-marketplace]');
          if(marketplace){
            const route=(window.SolarNavigation||window.location).hash;
            regions.push([marketplace,<OwnerMarketplace key={session.activeCompany.id+route}
              view={marketplace.dataset.ownerMarketplace} route={route} pressEvents={pressEvents}/>]);
          }
          if (overview) regions.push([overview,<BusinessOverview companies={session.companies || []}
            charts={preview && path==='/distributor/dashboard'} pressEvents={pressEvents}/>]);
          for (const controls of host.querySelectorAll('[data-boss-controls]')) regions.push([controls,children(controls)]);
          if (host.matches('.platform-workspace-main')) {
            for (const form of host.querySelectorAll('form.release-form,form#market-filter,.market-pagination')) {
              regions.push([form,children(form)]);
            }
          }
          for (const wrap of host.querySelectorAll('.table-scroll,.table-wrap')) {
            const table = wrap.firstElementChild;
            if (wrap.childElementCount===1 && table?.matches('table') && simpleTable(table) && !table.querySelector('form,input,select,textarea,details')) {
              const serverPaged=!!wrap.closest('.panel')?.nextElementSibling?.matches('.market-pagination,.commercial-pagination');
              regions.push([wrap,<ScreenTable node={table} serverPaged={serverPaged}/>]);
            }
          }
          regions.push(...loadingRegions());
          const motionControl = host.querySelector('.sia-motion-controls');
          if (motionControl) regions.push([motionControl, <SiaMotionButton/>]);
          for (const region of host.querySelectorAll('[data-customer-reminder-actions], .customer-notification-list, [data-customer-record-cards], [data-customer-profile-heading]')) {
            regions.push([region,children(region)]);
          }
          const directory = host.querySelector('[data-team-management],[data-employment-records-root]');
          if (directory) regions.push([directory,employeeDirectory(directory)]);
          const review=host.querySelector('[data-import-review]');
          if (review) regions.push([review,<ImportReview host={review}/>]);
          const imports = host.querySelector('[data-import-history]');
          if (imports) regions.push([imports,<ImportHistory/>]);
          const profileDetails = host.querySelector('[data-customer-profile-details]');
          if (profileDetails) regions.push([profileDetails,<CustomerProfileDetails source={profileDetails.firstElementChild} pressEvents={pressEvents}/>]);

          const listingAssistant = host.querySelector('[data-listing-assistant]');
          if (listingAssistant) regions.push([listingAssistant,
            <ListingAssistant {...JSON.parse(listingAssistant.dataset.listingAssistant)}/>]);
          const quotationHeader = host.querySelector(':scope > .quote-header');
          if (quotationHeader) {
            regions.push([quotationHeader,<Card shadow="none" className="quote-header-card">
              <div className="quote-header-photo" aria-hidden="true">
                <Image src="/assets/solar-site-planning.webp" alt="" width={1200} height={800} sizes="(max-width: 660px) 150px, (max-width: 1200px) 36vw, 450px" loading="eager"/>
              </div>
              {children(quotationHeader)}
            </Card>]);
          }
          for (const form of host.querySelectorAll('form#purchase-enquiry[data-product-first], form[data-enquiry-filters]')) {
            if (form.hasAttribute('data-product-first')) {
              const workspace = document.createElement('div');
              form.before(workspace);
              regions.push([form,children(form)],[workspace,<QuoteWorkspace form={form}/>]);
              continue;
            }
            regions.push([form,form.hasAttribute('data-customer-enquiry-filters')
              ? <CustomerEnquiryFilters source={form.cloneNode(true)}/> : children(form)]);
          }
          const quoteFilters=host.querySelector('form[data-customer-quotation-filters]');
          if (quoteFilters) regions.push([quoteFilters,<CustomerQuotationFilters source={quoteFilters.cloneNode(true)}/>]);
          // Route-level navigation and heading actions can use React buttons
          // and links independently of the editable records below them.
          for (const section of host.querySelectorAll(':scope > nav, :scope > [data-customer-record-panel] > nav, :scope > .page-heading')) {
            if (section.querySelector('a,button') && !section.querySelector('form,input,select,textarea,table,dialog,details')) {
              regions.push([section,children(section)]);
            }
          }
        } else {
          regions.push([host,children(host)]);
        }
      }
    }
    const side = document.querySelector('.sidebar');
    if (side && !navigationSource) {
      document.querySelector('.sidebar-scrim')?.remove();
      const overlay = document.createElement('div');
      overlay.className = 'solar-menu-overlay';
      side.after(overlay);
      side.id ||= 'dashboard-navigation';
      const limit = side.matches('.cd-sidebar') ? 1099 : document.body.classList.contains('distributor-os') ? 1100 : 760;
      const media = matchMedia('(max-width:'+limit+'px)');
      const resize = () => {
        side.toggleAttribute('data-drawer',media.matches);
        closeDrawer();
        setDrawerOpen(false);
      };
      side.toggleAttribute('data-drawer',media.matches);
      drawer = {side, overlay, media, resize, path};
      media.addEventListener('change',resize);
    }
    if (drawer) {
      drawer.path=path;
      chrome.push([drawer.overlay,<Button {...pressEvents} type="button" disableRipple tabIndex={-1}
        className="sidebar-scrim" aria-label={side.matches('.cd-sidebar') ? side.querySelector('.sidebar-close').getAttribute('aria-label') : 'Close navigation'} data-action="menu"/>]);
    }
  }
  if (!navigationOnly) {
    const inboxResults = document.querySelector('[data-customer-enquiry-results], [data-customer-quotation-results]');
    if (inboxResults) regions.push([inboxResults,children(inboxResults)]);
    const discovery = document.querySelector('[data-product-discovery]');
    const inboxHeading = document.querySelector('[data-customer-enquiry-heading]');
    if (inboxHeading) regions.push([inboxHeading,children(inboxHeading)]);
    if (discovery) {
      const market = discovery.closest('.solar-marketplace');
      if (market.closest('.customer-desktop-shell')) mountProductSearch(market);
      else regions.push([discovery,children(discovery)],...productControls(market));
    }
    contentRoot = mountRegions(regions);
  }
  navigationRoot = mountRegions(chrome,navigationSource ? navigationRoot : null);
  // Customer pages replace their shell while loading. Keep the open chat and its position outside that shell.
  const session=window.Account?.session;
  if (document.querySelector('.customer-desktop-shell') && session?.user?.accountType==='customer' &&
      session.customerPermissions?.includes('customer.sia.own')) {
    customerAssistantRoot ??= createRoot(document.createElement('div'));
    customerAssistantRoot.render(<ScreenProvider>{createPortal(
      <CustomerAssistant key={session.user.id} userId={session.user.id} path={path} ui={ui}/>, document.body
    )}</ScreenProvider>);
  } else {
    cleanupCustomerAssistant();
  }
  if (drawer) {
    if (!drawer.media.matches) closeDrawer();
    const nextSide = navigationSource?.querySelector('.cd-sidebar') ?? drawer.side;
    setDrawerOpen(nextSide.classList.contains('open'));
  }
  if (!navigationOnly) transitionInto(path,login);
}
export function mountPrivateDemo(host, path, props) {
  document.body.classList.add('solar-dashboard-screen');
  contentPath=path;
  contentRoot=mountRegions([[host,<PrivateDemo {...props}/>]]);
}
export function mountSignup(host,props) {
  const root=mountRegions([[host,<Signup {...props}/>]]);
  return ()=>root.unmount();
}
function mountRegions(regions, existingRoot) {
  if(!regions.length)return;
  // Portals keep the provider's overlay container outside the existing grid and flex layouts.
  const root = existingRoot ?? createRoot(document.createElement('div'));
  const portals = regions.map(([host,content],index) => {
    if (!existingRoot) host.replaceChildren();
    return createPortal(content,host,String(index));
  });
  flushSync(()=>root.render(<ScreenProvider>{portals}</ScreenProvider>));
  return root;
}

export function cleanupNavigation() {
  if (drawer) {
    if (drawer.path !== routeLocation.hash.slice(1).split('?')[0]) groupChoices.clear();
    drawer.media.removeEventListener('change',drawer.resize);
    drawer.overlay.remove();
    drawer = undefined;
  }
  navigationRoot?.unmount();
  navigationRoot = undefined;
}
function cleanupCustomerAssistant() {
  customerAssistantRoot?.unmount();
  customerAssistantRoot=undefined;
}
export function cleanup({keepNavigation=false,keepCustomerAssistant=false}={}) {
  if (!keepCustomerAssistant) cleanupCustomerAssistant();
  const nextPath = routeLocation.hash.slice(1).split('?')[0];
  leavePurchaseTabs(nextPath);
  if (customerEntry?.path !== nextPath) customerEntry = undefined;
  customerExit?.cancel();
  customerExit = undefined;
  if (contentPath !== nextPath) {
    resetCatalogueModal();
    lastView = undefined;
  }
  if (!keepNavigation) cleanupNavigation();
  liveControls?.disconnect();
  liveControls = undefined;
  entrance?.cancel();
  entrance = undefined;
  productPanels?.destroy();
  productPanels = undefined;
  productRoot?.unmount();
  productRoot = undefined;
  contentRoot?.unmount();
  contentRoot = undefined;
  if (!keepNavigation) document.body.classList.remove('solar-login-screen','solar-dashboard-screen');
}
