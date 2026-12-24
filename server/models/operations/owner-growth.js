import {Bindings,paged} from '../../marketplace/service.js';

// A marketplace recipient remains visible before conversion. Once converted,
// its existing company/enquiry unique key replaces the inbox row with a CRM row.
// User-entered text such as "marketplace" cannot forge an enquiry relationship.
const salesRows=`FROM (
  SELECT l.id,l.enquiry_id,l.title,l.stage,l.follow_up,l.next_action,l.assignee_id,l.created_at,
    CASE WHEN r.growth_link_id IS NOT NULL THEN 'digital' WHEN l.enquiry_id IS NOT NULL THEN 'marketplace'
      WHEN g.source_channel IN ('campaign','website') THEN 'digital' ELSE 'direct' END AS origin,
    coalesce(s.label,nullif(g.campaign,''),g.source_channel,l.source) AS source,
    coalesce(s.channel,g.source_channel) AS channel,
    l.stage NOT IN ('won','lost') AS open
  FROM crm_leads l
  LEFT JOIN enquiry_recipients r ON r.enquiry_id=l.enquiry_id AND r.company_id=l.company_id
  LEFT JOIN company_growth_links s ON s.id=r.growth_link_id AND s.company_id=l.company_id
  LEFT JOIN lead_growth_records g ON g.lead_id=l.id AND g.company_id=l.company_id
  WHERE l.company_id=$1
  UNION ALL
  SELECT NULL::uuid,e.id,e.title,e.status,NULL::date,''::text,NULL::uuid,r.created_at,
    CASE WHEN r.growth_link_id IS NULL THEN 'marketplace' ELSE 'digital' END,
    coalesce(s.label,'My Solar Marketplace'),s.channel,e.status NOT IN ('closed','cancelled')
  FROM enquiry_recipients r
  JOIN customer_enquiries e ON e.id=r.enquiry_id
  LEFT JOIN company_growth_links s ON s.id=r.growth_link_id AND s.company_id=r.company_id
  WHERE r.company_id=$1 AND NOT EXISTS (
    SELECT 1 FROM crm_leads l WHERE l.company_id=r.company_id AND l.enquiry_id=r.enquiry_id
  )
) p`;

export async function pipeline(db,ctx,{origin,status,search,page}){
  const bind=new Bindings();
  bind.add(ctx.companyId);
  const totals=(await db.query(`SELECT p.origin,count(*)::int AS total,
    count(*) FILTER(WHERE p.open)::int AS open,count(*) FILTER(WHERE p.stage='won')::int AS won,
    count(*) FILTER(WHERE p.stage='lost')::int AS lost,count(p.id)::int AS converted,
    count(*) FILTER(WHERE p.open AND p.id IS NULL)::int AS incoming,
    count(*) FILTER(WHERE p.open AND p.id IS NOT NULL AND p.assignee_id IS NULL)::int AS unassigned,
    count(*) FILTER(WHERE p.open AND p.follow_up<=(now() AT TIME ZONE 'Asia/Kolkata')::date)::int AS due
    ${salesRows} GROUP BY p.origin`,bind.values)).rows;
  const clauses=[];
  if(origin)clauses.push('p.origin='+bind.add(origin));
  if(status==='open')clauses.push('p.open');
  if(status==='incoming')clauses.push('p.open AND p.id IS NULL');
  if(status==='unassigned')clauses.push('p.open AND p.id IS NOT NULL AND p.assignee_id IS NULL');
  if(status==='due')clauses.push("p.open AND p.follow_up<=(now() AT TIME ZONE 'Asia/Kolkata')::date");
  if(status==='won'||status==='lost')clauses.push('p.stage='+bind.add(status));
  if(search){
    const arg=bind.add(search);
    clauses.push(`(strpos(lower(p.title),lower(${arg}))>0 OR strpos(lower(p.source),lower(${arg}))>0)`);
  }
  const list=await paged(db,`p.*,
    (SELECT m.author_side FROM enquiry_messages m WHERE m.company_id=$1 AND m.enquiry_id=p.enquiry_id
      ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS last_sender`,salesRows,clauses.join(' AND ')||'TRUE',bind,page,
    'p.created_at DESC,coalesce(p.id,p.enquiry_id)',10);
  return {...list,totals};
}

export async function acquisitionLinks(db,ctx,kind,page){
  const bind=new Bindings();
  const where='s.company_id='+bind.add(ctx.companyId)+' AND s.kind='+bind.add(kind);
  const result=await paged(db,`s.id,s.kind,s.label,s.channel,s.active,s.revision,s.answers,s.created_at,
    (SELECT count(*)::int FROM enquiry_recipients r WHERE r.company_id=s.company_id AND r.growth_link_id=s.id) AS enquiries,
    (SELECT count(*)::int FROM enquiry_recipients r JOIN crm_leads l ON l.company_id=r.company_id AND l.enquiry_id=r.enquiry_id
      WHERE r.company_id=s.company_id AND r.growth_link_id=s.id AND l.stage='won') AS won`,
    'FROM company_growth_links s',where,bind,page,'s.created_at DESC,s.id',10);
  const published=(await db.query('SELECT 1 FROM marketplace_vendors WHERE id=$1',[ctx.companyId])).rowCount>0;
  return {...result,published};
}

export async function listingPerformance(db,company,days=null){
  return (await db.query(`SELECT
    EXISTS(SELECT 1 FROM marketplace_vendors WHERE id=$1) AS published,
    (SELECT count(*)::int FROM marketplace_offers WHERE company_id=$1) AS offers,
    count(*)::int AS enquiries,count(r.viewed_at)::int AS viewed,
    count(*) FILTER(WHERE r.created_at >= now()-interval '30 days')::int AS recent,
    count(*) FILTER(WHERE EXISTS(SELECT 1 FROM enquiry_messages m WHERE m.company_id=r.company_id
      AND m.enquiry_id=r.enquiry_id AND m.author_side='distributor'))::int AS replied
    FROM enquiry_recipients r WHERE r.company_id=$1
      AND ($2::integer IS NULL OR r.created_at >= now()-make_interval(days => $2::integer))`,[company,days])).rows[0];
}
