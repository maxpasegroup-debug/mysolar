import {randomUUID} from 'node:crypto';
import {withCompany} from '../../tenancy/context.js';
import {audit} from '../../db/pool.js';
import {limit,privateDigest} from '../../auth/security.js';
import {seal} from '../../auth/sealed.js';
import {config} from '../../config.js';
import {enabled,policy} from '../../commercial/policy.js';
import {osAccess} from '../../commercial/os-access.js';
import {HttpError} from '../../errors.js';
import * as v from '../../validation.js';
import {settings} from '../../sia/config.js';
import {maxBytes,maxDocuments,decodeSource,readSource} from '../../sia/document-reader.js';
import {buildIndex,openSource,retrieve} from '../../sia/document-search.js';
import {answerFromSources} from '../../sia/document-answer.js';

const missing=()=>new HttpError(404,'DOCUMENT_NOT_FOUND','This document is unavailable.');
const changed=()=>new HttpError(409,'LIBRARY_CHANGED','The library changed. Refresh it and ask again.');
const scope=ctx=>[ctx.companyId,ctx.userId,ctx.membershipId];
const where='company_id=$1 AND owner_id=$2 AND membership_id=$3';
const metadata='id,name_sealed,category,format,source_bytes AS bytes,passage_count AS passages,created_at AS "createdAt"';

async function library(req,work,previous){
  return withCompany(req,'sia.read',async(db,ctx)=>{
    if(ctx.role!=='owner'||!ctx.permissions.includes('workspace.read')||ctx.lifecycle!=='active')
      throw new HttpError(403,'OWNER_REQUIRED','Only the active business owner can use this library.');
    if(previous&&scope(previous).some((value,i)=>scope(ctx)[i]!==value))throw changed();
    if(req.method!=='DELETE'){
      if(!settings.enabled||!enabled(await policy(db,ctx.companyId),'sia_ceo')||!(await osAccess(db,ctx.companyId)).unlocked)
        throw new HttpError(403,'LIBRARY_UNAVAILABLE','Document access requires an active Virtual CEO workspace.');
      if(!config.dataEncryptionKey)
        throw new HttpError(503,'ENCRYPTION_REQUIRED','Private document storage is unavailable.');
    }
    return work(db,ctx);
  });
}

function describe(ctx,{name_sealed,...row}){
  return {...row,name:openSource(ctx,row.id,name_sealed).name};
}

export async function listDocuments(req,res){
  v.body(req.query,[]);
  res.json(await library(req,async(db,ctx)=>{
    const result=await db.query(`SELECT ${metadata} FROM executive_documents WHERE ${where} ORDER BY created_at DESC,id`,scope(ctx));
    return {documents:result.rows.map(row=>describe(ctx,row)),maxBytes,maxDocuments};
  }));
}

async function checkSpace(db,ctx,fingerprint,bytes=0){
  const duplicate=(await db.query(`SELECT ${metadata} FROM executive_documents WHERE ${where} AND fingerprint=$4`,
    [...scope(ctx),fingerprint])).rows[0];
  if(duplicate)return {duplicate:true,document:describe(ctx,duplicate)};
  const {used,total}=(await db.query(`SELECT coalesce(sum(index_bytes),0) AS used,count(*) AS total
    FROM executive_documents WHERE company_id=$1`,[ctx.companyId])).rows[0];
  if(Number(total)>=maxDocuments||Number(used)+bytes>config.fileQuotaBytes)
    throw new HttpError(409,'DOCUMENT_LIMIT','The document library is full. Remove a document to make room.');
  return null;
}

export async function addDocument(req,res){
  await limit(req,'document-import',req.session.user_id,10,60);
  const file=decodeSource(req.body);
  const prepared=await library(req,async(db,ctx)=>{
    const fingerprint=privateDigest(['source-v1',...scope(ctx),file.sha256].join('/'));
    return {ctx,fingerprint,duplicate:await checkSpace(db,ctx,fingerprint)};
  });
  if(prepared.duplicate)return res.json(prepared.duplicate);
  // No company lock is held during scanning, extraction or indexing.
  const id=randomUUID();
  const sections=await readSource(req,file);
  const index=await buildIndex(prepared.ctx,id,sections);
  res.json(await library(req,async(db,ctx)=>{
    const duplicate=await checkSpace(db,ctx,prepared.fingerprint,index.bytes);
    if(duplicate)return duplicate;
    const name=seal({id,name:file.name,company:ctx.companyId,owner:ctx.userId,membership:ctx.membershipId});
    const added=await db.query(`INSERT INTO executive_documents
      (company_id,owner_id,membership_id,id,name_sealed,category,format,source_bytes,index_bytes,passage_count,fingerprint)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING ${metadata}`,
      [...scope(ctx),id,name,file.category,file.format,file.bytes.length,index.bytes,index.rows.length,prepared.fingerprint]);
    for(let i=0;i<index.rows.length;i+=250){
      await db.query(`INSERT INTO executive_passages(company_id,document_id,ordinal,sealed,terms)
        SELECT $1,$2,p.ordinal,p.sealed,to_tsvector('simple',p.vector)
        FROM jsonb_to_recordset($3::jsonb) AS p(ordinal int,sealed text,vector text)`,
        [ctx.companyId,id,JSON.stringify(index.rows.slice(i,i+250))]);
    }
    await audit(db,{company:ctx.companyId,actor:ctx.userId,action:'ummukulsu.document_indexed',target:id,
      metadata:{format:file.format,category:file.category,passages:index.rows.length}});
    return {duplicate:false,document:describe(ctx,added.rows[0])};
  },prepared.ctx));
}

export async function removeDocument(req,res){
  v.body(req.body??{},[]);
  const id=v.uuid(req.params.id);
  res.json(await library(req,async(db,ctx)=>{
    const result=await db.query(`DELETE FROM executive_documents WHERE ${where} AND id=$4`,[...scope(ctx),id]);
    if(!result.rowCount)throw missing();
    await audit(db,{company:ctx.companyId,actor:ctx.userId,action:'ummukulsu.document_removed',target:id});
    return {removed:true};
  }));
}

async function version(db,ctx,documentId){
  const docs=(await db.query(`SELECT id FROM executive_documents WHERE ${where} AND ($4::uuid IS NULL OR id=$4)
    ORDER BY id`,[...scope(ctx),documentId])).rows;
  if(documentId&&!docs.length)throw missing();
  return docs.map(row=>row.id).join(',');
}

export function askDocuments(budget){
  return async(req,res)=>{
    v.body(req.body,['question','documentId'],['question']);
    const question=v.text(req.body.question,'question',600,3);
    const documentId=req.body.documentId===undefined?null:v.uuid(req.body.documentId);
    await limit(req,'document-ask',req.session.user_id,settings.perMinute,60);
    const prepared=await library(req,async(db,ctx)=>{
      const revision=await version(db,ctx,documentId);
      if(!await budget(db,ctx))throw new HttpError(403,'LIBRARY_UNAVAILABLE','Document questions are unavailable.');
      const sources=await retrieve(db,ctx,question,documentId);
      return {ctx,revision,sources};
    });
    const reply=await answerFromSources(question,prepared.sources);
    res.json(await library(req,async(db,ctx)=>{
      // Documents are immutable. A delete and re-import always changes the ID.
      if(await version(db,ctx,documentId)!==prepared.revision)throw changed();
      await audit(db,{company:ctx.companyId,actor:ctx.userId,action:'ummukulsu.document_question',
        metadata:{mode:reply.mode,sourceCount:reply.sources.length}});
      return reply;
    },prepared.ctx));
  };
}
