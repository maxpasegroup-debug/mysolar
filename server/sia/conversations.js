import {createHash} from 'node:crypto';
import {config} from '../config.js';
import {seal, unseal} from '../auth/sealed.js';
import {HttpError, badInput} from '../errors.js';
import {dashboard} from '../models/operations/read.js';
import {buildReply, dashboardSnapshot} from '../../shared/vceo-briefing.js';

// A new membership, assignment or permission set cannot inherit a saved reply.
export function conversationScope(ctx) {
  if (ctx.channel !== 'company' || ctx.role !== 'owner' || !ctx.permissions.includes('workspace.read')) return null;
  return createHash('sha256').update(JSON.stringify([
    ctx.userId, ctx.companyId, ctx.membershipId, ctx.role, ctx.employeeScope, ctx.branchId,
    ctx.departmentId, ctx.teamId, [...ctx.permissions].sort()
  ])).digest('hex');
}

export const canSaveChat = ctx => Boolean(config.dataEncryptionKey && conversationScope(ctx));
const missing = () => new HttpError(404, 'CHAT_NOT_FOUND', 'This conversation is unavailable.');
const owner = (ctx) => {
  const scope = conversationScope(ctx);
  if (!scope) throw missing();
  return [ctx.userId, ctx.companyId, scope];
};
const where = 'user_id=$1 AND company_id=$2 AND conversation_scope=$3 AND conversation_id IS NOT NULL';
const visible = where + " AND status='completed' AND created_at >= now()-interval '30 days'";

export async function checkConversation(db,ctx,conversationId,requestId) {
  if (!canSaveChat(ctx)) throw new HttpError(403,'CHAT_DISABLED','Saved conversations are unavailable.');
  // The first turn owns the conversation ID. Continuing a deleted chat cannot recreate it.
  if (requestId !== conversationId && !(await db.query(
    `SELECT 1 FROM sia_requests WHERE ${visible} AND conversation_id=$4 LIMIT 1`, [...owner(ctx),conversationId]
  )).rowCount) throw missing();
  return conversationScope(ctx);
}

export function protectReply(scope,conversationId,requestId,reply) {
  return seal({scope,conversationId,requestId,reply});
}

function readReply(row,scope) {
  try {
    const data = unseal(row.reply_sealed);
    if (data.scope === scope && data.requestId === row.id && data.conversationId === row.conversation_id)
      return data.reply;
  } catch { /* Leave a readable question when a historic encryption key is unavailable. */ }
  return {text:'This saved reply is unavailable.'};
}

export async function listConversations(db,ctx,page,search) {
  const limit = 30;
  const result = await db.query(`
    SELECT conversation_id AS id, (array_agg(left(prompt,120) ORDER BY created_at,id))[1] AS title,
           max(created_at) AS updated, count(*)::int AS turns
      FROM sia_requests WHERE ${visible}
     GROUP BY conversation_id
    HAVING bool_or(strpos(lower(prompt),lower($4))>0)
     ORDER BY updated DESC,conversation_id DESC LIMIT $5 OFFSET $6`,
    [...owner(ctx),search,limit+1,(page-1)*limit]);
  return {items:result.rows.slice(0,limit), more:result.rowCount>limit};
}

export async function readConversation(db,ctx,id,before) {
  const limit = 15;
  const values = [...owner(ctx),id];
  const older = before ? `AND (created_at,id) < (SELECT created_at,id FROM sia_requests
    WHERE ${visible} AND conversation_id=$4 AND id=$6)` : '';
  const result = await db.query(`
    SELECT id,conversation_id,prompt,created_at,reply_sealed FROM sia_requests
     WHERE ${visible} AND conversation_id=$4 ${older}
     ORDER BY created_at DESC,id DESC LIMIT $5`,
    [...values,limit+1,...(before?[before]:[])]);
  if (!result.rowCount) throw missing();
  const turns = result.rows.slice(0,limit).reverse().map(row=>({
    id:row.id, prompt:row.prompt, createdAt:row.created_at, reply:readReply(row,values[2])
  }));
  return {id,turns,more:result.rowCount>limit};
}

export async function removeConversation(db,ctx,id) {
  const deleted = await db.query(`DELETE FROM sia_requests WHERE ${where} AND conversation_id=$4`, [...owner(ctx),id]);
  if (!deleted.rowCount) throw missing();
}

function money(value) {
  const amount = BigInt(value ?? 0);
  const n = amount < 0n ? -amount : amount;
  return (amount < 0n ? '-' : '') + '₹'
    + (n/100n).toLocaleString('en-IN') + '.' + String(n%100n).padStart(2,'0');
}

export async function companyReply(db,ctx,prompt) {
  const snapshot = dashboardSnapshot(await dashboard(db,ctx),money);
  return {...buildReply(prompt,snapshot),source:'Company records'};
}

export function chatPage(value) {
  const page = Number(value ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw badInput('Invalid history page.');
  return page;
}
