import {createHash} from 'node:crypto';
import {config} from '../config.js';
import {seal, unseal} from '../auth/sealed.js';
import {HttpError, badInput} from '../errors.js';
import {dashboard} from '../models/operations/read.js';
import {claimsWrite} from './dialogue.js';
import {buildReply, dashboardSnapshot} from '../../shared/vceo-briefing.js';

// A new membership, assignment or permission set cannot inherit a saved reply.
export function conversationScope(ctx) {
  if (ctx.channel === 'setup' && ctx.companyId === null && ctx.role === 'business')
    return createHash('sha256').update('setup:' + ctx.userId).digest('hex');
  const setupOwner = ctx.channel==='setup' && ctx.companyId && ctx.permissions.includes('company.setup.read');
  if ((!setupOwner && ctx.channel !== 'company') || ctx.role !== 'owner' || !ctx.permissions.includes('workspace.read')) return null;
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
// Keep setup conversations available to this same owner after activation.
// If a company returns to review, only its setup turns can be read or removed.
const where = ctx => 'user_id=$1 AND company_id IS NOT DISTINCT FROM $2::uuid AND conversation_scope=$3 AND conversation_id IS NOT NULL'
  + (ctx.channel==='setup' && ctx.companyId ? " AND input->>'mode'='setup'" : '');
const visible = ctx => where(ctx) + " AND status='completed' AND created_at >= now()-interval '30 days'";

export async function checkConversation(db,ctx,conversationId,requestId) {
  if (!canSaveChat(ctx)) throw new HttpError(403,'CHAT_DISABLED','Saved conversations are unavailable.');
  // The first turn owns the conversation ID. Continuing a deleted chat cannot recreate it.
  if (requestId !== conversationId && !(await db.query(
    `SELECT 1 FROM sia_requests WHERE ${visible(ctx)} AND conversation_id=$4 LIMIT 1`, [...owner(ctx),conversationId]
  )).rowCount) throw missing();
  return conversationScope(ctx);
}

export function protectReply(scope,conversationId,requestId,reply,topic) {
  return seal({scope,conversationId,requestId,reply,topic});
}

function readTurn(row,scope) {
  try {
    const data = unseal(row.reply_sealed);
    if (data.scope === scope && data.requestId === row.id && data.conversationId === row.conversation_id) {
      const {reply,topic} = data;
      if (reply.provider && claimsWrite(reply.text))
        return {reply:{...reply,notice:'Correction: this chat did not perform a business action. Check the original record.'}};
      return {reply,topic};
    }
  } catch { /* Leave a readable question when a historic encryption key is unavailable. */ }
  return {reply:{text:'This saved reply is unavailable.'}};
}

export async function listConversations(db,ctx,page,search) {
  const limit = 30;
  const result = await db.query(`
    SELECT conversation_id AS id, (array_agg(left(prompt,120) ORDER BY created_at,id))[1] AS title,
           max(created_at) AS updated, count(*)::int AS turns
      FROM sia_requests WHERE ${visible(ctx)}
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
    WHERE ${visible(ctx)} AND conversation_id=$4 AND id=$6)` : '';
  // Resolve the latest thread and its turns in one snapshot. Match the
  // history list's order, including its tie-breaker for simultaneous turns.
  const result = await db.query(`
    SELECT id,conversation_id,prompt,created_at,reply_sealed FROM sia_requests
     WHERE ${visible(ctx)} AND conversation_id=COALESCE($4::uuid, (
       SELECT conversation_id FROM sia_requests WHERE ${visible(ctx)}
       ORDER BY created_at DESC,conversation_id DESC LIMIT 1
     )) ${older}
     ORDER BY created_at DESC,id DESC LIMIT $5`,
    [...values,limit+1,...(before?[before]:[])]);
  if (!result.rowCount) {
    if (id===null) return {id:null,turns:[],more:false};
    throw missing();
  }
  const turns = result.rows.slice(0,limit).reverse().map(row=>({
    id:row.id, prompt:row.prompt, createdAt:row.created_at, reply:readTurn(row,values[2]).reply
  }));
  return {id:result.rows[0].conversation_id,turns,more:result.rowCount>limit};
}

export async function removeConversation(db,ctx,id) {
  const deleted = await db.query(`DELETE FROM sia_requests WHERE ${where(ctx)} AND conversation_id=$4`, [...owner(ctx),id]);
  if (!deleted.rowCount) throw missing();
}

export async function clearConversations(db,ctx) {
  await db.query(`DELETE FROM sia_requests WHERE ${where(ctx)}`,owner(ctx));
}

// Local recall stays inside the same permission scope and retention window as
// the history reader. Only providerHistory may select turns for an external call.
export async function recentTurns(db,ctx,id) {
  const values = [...owner(ctx),id];
  const result = await db.query(`SELECT id,conversation_id,prompt,reply_sealed FROM sia_requests
    WHERE ${visible(ctx)} AND conversation_id=$4 ORDER BY created_at DESC,id DESC LIMIT 24`,values);
  return result.rows.reverse().map(row=>({question:row.prompt,...readTurn(row,values[2])}));
}

function money(value) {
  const amount = BigInt(value ?? 0);
  const n = amount < 0n ? -amount : amount;
  return (amount < 0n ? '-' : '') + '₹'
    + (n/100n).toLocaleString('en-IN') + '.' + String(n%100n).padStart(2,'0');
}

export function smallTalk(prompt) {
  const text = prompt.trim().toLowerCase().replace(/[.!?,…]+/gu,'').replace(/\s+/gu,' ')
    .replace(/(?:^| )(?:ummu\w*|ഉമ്മു(?:കുൽസു)?)$/u,'').trim();
  if (/^(hi+|hey+|hello+|good (morning|afternoon|evening))$/.test(text))
    return 'Hi! I’m Ummukulsu. What would you like to work on today?';
  if (/^how (are|r) (you|u)( today)?$/.test(text))
    return 'I’m here and ready to help. How’s your day going?';
  if (/^(thank you|thanks+|thank you so much)$/.test(text)) return 'You’re welcome!';
  if (/^(ഹായ്|ഹലോ|നമസ്കാരം|സുഖമാണോ)$/.test(text)) return 'ഹായ്! ഇന്ന് എന്ത് സഹായമാണ് വേണ്ടത്?';
  return null;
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
