import {ownerSections} from '../../shared/owner-workspace.js';

const routePermission={
  'marketplace-leads':'company.setup.read',leads:'leads.read','public-profile':'company.setup.read',
  catalogue:'offers.read','service-areas':'company.setup.read',dashboard:'workspace.read',team:'members.read',
  projects:'projects.read',inventory:'inventory.read',funding:'funding.read',service:'service.read',
  accounts:'finance.read',reports:'workspace.read',notifications:'workspace.read',partners:'partners.read',
  setup:'company.setup.read',branding:'company.brand.manage',website:'company.brand.read',offers:'offers.read',
  tasks:'tasks.own','work-reports':'workreports.own',customers:'customers.read',crm:'crm.read',import:'customers.manage',
  'quotation/new':'quotations.manage',quotations:'quotations.read',templates:'quotations.read',orders:'orders.read',
  field:'tasks.own',equipment:'orders.read',procurement:'procurement.read',suppliers:'procurement.read',
  'service-contracts':'service.read',payables:'finance.read',automation:'automation.read',audit:'audit.read'
};

export function visibleTab(ctx,item){
  if(!item.path)return true;
  const has=permission=>ctx.permissions.includes(permission);
  const route=item.path.split('?')[0].slice('/distributor/'.length);
  if(route==='reports' && !['crm.read','quotations.read','orders.read','tasks.own','projects.read',
    'projects.assigned.read','finance.read','procurement.read','service.read','service.assigned'].some(has))return false;
  return has(routePermission[route]) || route==='projects'&&has('projects.assigned.read') ||
    route==='funding'&&has('funding.assigned.read') || route==='service'&&has('service.assigned');
}

// Describe the same groups used by the rail. This never opens, authorizes
// or reveals record data. The account may be previewing the dashboard.
export async function dashboardTabs(db,ctx,scope='dashboard'){
  const setup=ctx.channel==='setup';
  const registration=setup && ctx.role==='business' && ctx.companyId===null;
  if(!registration && !(ctx.companyId && ctx.role==='owner' && (ctx.channel==='company'||setup)))return [];
  if(scope==='dashboard')return ownerSections.map(section=>section.label);
  const section=ownerSections.find(item=>item.id===(scope==='tools'?'ceo':scope));
  if(!section)return [];
  return section.items.filter(item=>registration||visibleTab(ctx,item)).map(item=>item.label);
}
