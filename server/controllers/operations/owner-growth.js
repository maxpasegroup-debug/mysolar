import * as c from '../../operations/core.js';
import {HttpError} from '../../errors.js';
import {audit} from '../../db/pool.js';
import {limit} from '../../auth/security.js';
import {acquisitionLinks,pipeline} from '../../models/operations/owner-growth.js';

const kinds=['channel','campaign','chatbot'];
const channels=['website','facebook','instagram','whatsapp','search','other'];

function owner(req,write,work){
  return c.context(req,async(db,ctx)=>{
    if(ctx.role!=='owner')throw new HttpError(403,'OWNER_REQUIRED','Only the company owner can use the growth dashboard.');
    c.permit(ctx,'leads.read');
    c.permit(ctx,'crm.read');
    if(write){
      c.permit(ctx,'crm.manage');
      c.permit(ctx,'company.manage');
    }
    return work(db,ctx);
  });
}

function pageNumber(input){
  const page=Number(input??1);
  if(!Number.isSafeInteger(page)||page<1||page>10000)throw c.badInput('Invalid page.');
  return page;
}

export async function getPipeline(req,res){
  c.v.body(req.query,['page','origin','status','search'],[]);
  const {origin,status,search,page}=req.query;
  const filters={
    page:pageNumber(page),
    origin:origin && c.v.choice(origin,['direct','marketplace','digital'],'lead source'),
    status:status && c.v.choice(status,['open','won','lost','unassigned','due','incoming'],'lead status'),
    search:c.plain(search??'','search',100)
  };
  res.json(await owner(req,false,(db,ctx)=>pipeline(db,ctx,filters)));
}

export async function getLinks(req,res){
  c.v.body(req.query,['kind','page'],['kind']);
  const kind=c.v.choice(req.query.kind,kinds,'link type');
  res.json(await owner(req,false,(db,ctx)=>acquisitionLinks(db,ctx,kind,pageNumber(req.query.page))));
}

export function linkAnswers(kind,answers){
  if(!Array.isArray(answers) || (kind==='chatbot' ? !answers.length||answers.length>6 : answers.length))
    throw c.badInput('Add one to six questions and answers for a chatbot.');
  const cleaned=answers.map(row=>{
    c.v.body(row,['question','answer']);
    const question=c.plain(row.question,'question',120,2);
    const answer=c.paragraph(row.answer,'answer',500);
    if(!answer)throw c.badInput('Enter an answer for every question.');
    return {question,answer};
  });
  if(new Set(cleaned.map(item=>item.question.toLowerCase())).size!==cleaned.length)
    throw c.badInput('Use a different question for each answer.');
  return cleaned;
}

export async function createLink(req,res){
  c.v.body(req.body,['operationKey','label','kind','channel','answers']);
  const kind=c.v.choice(req.body.kind,kinds,'link type');
  const channel=c.v.choice(req.body.channel,channels,'channel');
  const label=c.plain(req.body.label,'name',100,2);
  const answers=linkAnswers(kind,req.body.answers);
  await limit(req,'growth-create',req.session.user_id,20,60);
  res.status(201).json(await owner(req,true,(db,ctx)=>
    c.once(db,ctx,req.body.operationKey,'growth.create',{kind,channel,label,answers},async()=>{
      const id=c.randomUUID();
      const added=await db.query(`INSERT INTO company_growth_links(id,company_id,kind,channel,label,answers,created_by)
        VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
        [id,ctx.companyId,kind,channel,label,JSON.stringify(answers),ctx.userId]);
      if(!added.rowCount)throw c.fail('That name is already in use. Choose a different name.');
      await audit(db,{actor:ctx.userId,company:ctx.companyId,action:'growth.link_created',target:id,metadata:{kind,channel}});
      return {id};
    })));
}

export async function updateLink(req,res){
  c.v.body(req.body,['revision','active','answers'],['revision','active']);
  const id=c.v.uuid(req.params.id);
  if(typeof req.body.active!=='boolean')throw c.badInput('Choose an active or paused status.');
  res.json(await owner(req,true,async(db,ctx)=>{
    const row=(await db.query('SELECT * FROM company_growth_links WHERE id=$1 AND company_id=$2 FOR UPDATE',
      [id,ctx.companyId])).rows[0];
    if(!row)throw c.missing();
    c.expect(row,req.body.revision);
    const answers=req.body.answers===undefined?row.answers:linkAnswers(row.kind,req.body.answers);
    await db.query(`UPDATE company_growth_links SET active=$3,answers=$4,revision=revision+1,updated_at=now()
      WHERE id=$1 AND company_id=$2`,[id,ctx.companyId,req.body.active,JSON.stringify(answers)]);
    await audit(db,{actor:ctx.userId,company:ctx.companyId,action:'growth.link_updated',target:id,
      metadata:{active:req.body.active,revision:row.revision+1}});
    return {id,revision:row.revision+1};
  }));
}
