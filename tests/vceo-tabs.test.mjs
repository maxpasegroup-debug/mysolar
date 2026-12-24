import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {ownerDestinations,ownerSections} from '../shared/owner-workspace.js';
import {directIntent} from '../server/sia/dialogue.js';
import {dashboardTabs} from '../server/sia/dashboard-tabs.js';

const read = path => readFileSync(new URL('../client/' + path, import.meta.url), 'utf8');
const owner = {
  channel:'company', role:'owner', lifecycle:'active', companyId:'workspace-a',
  permissions:['workspace.read', 'sia.read', 'company.setup.read', 'orders.read', 'offers.read']
};
const registration = {channel:'setup', role:'business', companyId:null, permissions:[]};
const noRead = {query:()=>assert.fail('This menu needs no database access')};

test('the owner catalogue has a direct chat tab and four expandable groups', async () => {
  const tabs=['Talk to Ummukulsu','My Solar Marketplace','Autopilot','Virtual CEO','Sales Booster'];
  assert.deepEqual(ownerSections.map(item=>item.label),tabs);
  assert.equal(ownerSections[0].view,'chat');
  assert.deepEqual(ownerSections.map(item=>item.items.length),[0,6,10,7,9]);
  const targets=ownerDestinations.map(item=>item.path||item.view);
  assert.equal(new Set(targets).size,33);
  assert.equal(targets.filter(view=>view==='chat').length,1);
  assert.ok(!targets.includes('history'));
  for(const ctx of [owner,registration,{...owner,channel:'setup',lifecycle:'pending_review'}])
    assert.deepEqual(await dashboardTabs(noRead,ctx),tabs);
  for(const ctx of [{...owner,role:'staff'},{...registration,channel:'customer'},{...owner,role:'admin'}])
    for(const scope of ['tools','dashboard','autopilot','booster'])assert.deepEqual(await dashboardTabs(noRead,ctx,scope),[]);
  assert.deepEqual(await dashboardTabs(noRead,registration,'unknown'),[]);
});

test('menu questions use the correct section and remember it for follow-ups',async()=>{
  for(const section of ownerSections){
    const intent=directIntent('Which tabs are in '+section.label+'?',[],'/distributor/dashboard','en');
    const scope=section.id==='ceo'?'tools':section.id;
    assert.deepEqual(intent,{kind:'navigation',scope});
    assert.deepEqual(directIntent('list them',[{topic:intent}]),intent);
    assert.deepEqual(await dashboardTabs(noRead,registration,scope),section.items.map(t=>t.label));
  }
});

test('nested owner answers respect account permissions, including preview and assigned routes', async () => {
  const ui={addEventListener(){},document:{addEventListener(){}},location:{hash:'#/distributor/dashboard'},
    URLSearchParams,t:value=>value,icon:()=>'',link:(_,label)=>label};
  ui.window=ui;
  for(const name of ['account/account','business/boss-dashboard','workspace/workspace'])
    vm.runInNewContext(read('features/'+name+'.js'),ui);
  const compare=async ctx=>{
    Object.assign(ui.Account.session,{user:{accountType:'business'},activeCompany:ctx.companyId?ctx:null,
      permissions:ctx.permissions});
    const visible=ctx.lifecycle==='active'?ui.Account.navAllowed:ui.Account.navPreviewAllowed;
    for(const group of ownerSections){
      const titles=group.items.filter(item=>!item.path||visible(item.path.split('?')[0])).map(item=>item.label);
      assert.deepEqual(await dashboardTabs(noRead,ctx,group.id),titles,group.id+' '+ctx.permissions.join(','));
    }
  };
  await compare(registration);
  await compare({...owner,channel:'setup',lifecycle:'onboarding',permissions:['company.setup.read']});
  const names=read('features/account/account.js').split('const routePermission={')[1].split('};')[0];
  const permissions=new Set([...names.matchAll(/:'([^']+)'/g)].map(match=>match[1]));
  for (const permission of [...permissions, 'projects.assigned.read','service.assigned','funding.assigned.read'])
    await compare({...owner,permissions:[permission]});
});
