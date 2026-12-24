// The owner rail and the assistant's navigation answers use this one catalogue.
// Prices and plan eligibility stay with the commercial service. Labels here
// describe navigation only and never grant, revoke or purchase access.
const screen=(label,view,more=[])=>({label,view,more});
const page=(label,path,more=[])=>({label,path:'/distributor/'+path,more});

export const autopilotModes={paused:'Paused',review:'Review first',automatic:'Automatic assignments'};
export const planStates={planning:'Planning',pending:'Awaiting approval',completed:'Tasks created',declined:'Declined',
  deferred:'Deferred by Ummukulsu',expired:'Expired',superseded:'Out of date',failed:'No actions taken',idle:'No new work'};

export const ownerSections=[
  {id:'talk',label:'Talk to Ummukulsu',tier:'Pro',view:'chat',items:[]},
  {id:'marketplace',label:'My Solar Marketplace',tier:'Free',items:[
    page('Marketplace overview','marketplace-leads'),
    page('My Solar Leads','leads'),
    page('My business listing','public-profile',[
      page('Company setup','setup'),page('Brand identity','branding'),page('Branded website','website')
    ]),
    page('Products & services','catalogue',[page('Product offers','offers')]),
    page('Service areas','service-areas'),
    screen('Listing performance','listingPerformance')
  ]},
  {id:'autopilot',label:'Autopilot',tier:'Starter',items:[
    page('Business overview','dashboard?view=business',[page('Business partners','partners'),page('Notifications','notifications')]),
    page('Teams & employees','team',[
      page('My tasks','tasks'),page('Work updates','work-reports'),screen('People & performance','people')
    ]),
    screen('Customers & sales','pipeline',[
      page('All customers','customers'),page('Follow-ups','crm'),page('Import customers','import'),
      page('Create quotation','quotation/new'),page('All quotations','quotations'),
      page('Quotation templates','templates'),page('Orders','orders')
    ]),
    page('Projects & installation','projects',[
      page('Field work','field'),page('Equipment records','equipment'),screen('Operations','ops')
    ]),
    page('Stock & purchases','inventory',[page('Purchases','procurement'),page('Suppliers','suppliers')]),
    page('Loans & subsidies','funding'),
    page('Service & maintenance','service',[page('Maintenance plans','service-contracts')]),
    page('Accounts & finance','accounts',[page('Supplier bills','payables'),screen('Finance','money')]),
    screen('Automations','automation',[page('Reminders','automation')]),
    page('Reports','reports',[screen('Executive reports','reports'),page('Activity history','audit')])
  ]},
  {id:'ceo',label:'Virtual CEO',tier:'Pro',items:[
    screen('My Virtual CEO','overview',[screen('Workspace settings','settings')]),
    screen('CEO briefing','priorities'),
    screen('Skills & responsibilities','skills'),
    screen('Decisions & approvals','approvals'),
    screen('Growth & strategy','sales'),
    screen('Performance & risks','risks'),
    screen('CEO activity','ceoActivity')
  ]},
  {id:'booster',label:'Sales Booster',tier:'Elite',items:[
    screen('Growth dashboard','growth',[page('Contact sales','sales-booster')]),
    screen('Connect channels','channels'),
    screen('Campaigns','campaigns'),
    screen('Unified inbox','inbox'),
    screen('Chatbots','chatbots'),
    screen('Lead management','digitalLeads'),
    screen('Sales automation','salesAutomation'),
    screen('Conversion analytics','conversions'),
    screen('Sales skills','salesSkills')
  ]}
];

export const ownerDestinations=ownerSections.flatMap(section=>section.view?[section]:section.items);
export const ownerViewLabel=key=>ownerDestinations.find(entry=>entry.view===key)?.label;
