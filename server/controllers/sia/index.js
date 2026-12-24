import { randomUUID, createHash } from 'node:crypto';
import { limit, releaseAttempt, randomToken, digest, safeEqual } from '../../auth/security.js';
import { withCompany } from '../../tenancy/context.js';
import { pool, audit, transaction } from '../../db/pool.js';
import { lockedUser } from '../../auth/sessions.js';
import { privilegedProtection } from '../../auth/protection.js';
import { requireBusiness } from '../../auth/account-type.js';
import { withCustomer, active, receivedEnquiry, open, expect, sendMessage } from '../../purchase/service.js';
import * as v from '../../validation.js';
import { list, listingAreas, paragraph, plain, revision } from '../../setup/validation.js';
import { setupCatalogue } from '../../setup/sia-plan.js';
import { HttpError, badInput } from '../../errors.js';
import {isBrainReport} from '../../sia/ummukulsu.js';
import { settings, providerAvailable } from '../../sia/config.js';
import { definitions, available, validate, gather, customerPermissions } from '../../sia/tools.js';
import { generateCompanyDescription, selectEvidence, translateText } from '../../sia/provider.js';
import { findChatLanguage } from '../../../shared/chat-languages.js';
import { speechInput } from '../../sia/whisper.js';
import { voiceCommand, voiceLanguage } from '../../../shared/voice-language.js';
import { speechLanguage } from '../../../shared/speech-languages.js';
import {chatQuestion,generateGreeting,languageCode,publicContext,requireAnswer} from '../../sia/generation.js';
import { socialIntent } from '../../../shared/social.js';
import { ownerResources } from '../../../shared/vceo-owner.js';
import { companySetupReply, loadSetupGuide, setupEvidence } from '../../sia/owner-records.js';
import { conversationalTurn, resultRequest, solarPriceQuery, solarTopic, webContext, webIntent } from '../../../shared/web-search.js';
import { presentWebAnswer } from '../../../shared/web-presentation.js';
import { solarDesign } from '../../sia/solar-design.js';
import { solarProblem } from '../../sia/solar-math.js';
import { searchWeb } from '../../sia/web-search.js';
import { searchStream } from '../../sia/web-stream.js';
import { dashboardTabs } from '../../sia/dashboard-tabs.js';
import { directIntent, providerHistory } from '../../sia/dialogue.js';
import {workspaceEvidence,workspaceReadout} from '../../sia/workspace-evidence.js';
import { autopilotGuide } from '../../sia/autopilot-guide.js';
import { ownerBrief } from '../../automation/memory.js';
import { recordReply } from '../../sia/chat-records.js';
import { availableSpeechLanguages, prepareSpeechModel, speechAvailable, speechLanguages, speechHums, synthesizeSpeech } from '../../sia/speech.js';
import { directLanguages } from '../../sia/speech-models.js';
import {
  canSaveChat, chatPage, checkConversation, clearConversations, conversationScope,
  listConversations, protectReply, readConversation, recentTurns, removeConversation
} from '../../sia/conversations.js';
import { reserveSia, policy, enabled } from '../../commercial/policy.js';
import {askDocuments} from './documents.js';

const canonical = (value) =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((k) => [k, canonical(value[k])])
        )
      : value;
const hash = (value) =>
  createHash('sha256')
    .update(JSON.stringify(canonical(value)))
    .digest('hex');
const unavailable = () =>
  new HttpError(
    403,
    'SIA_UNAVAILABLE',
    'Ummukulsu is unavailable for this account or company. Existing business screens remain available.'
  );
function authorize(req, company, work, {manualTranslation=false}={}) {
  if (!settings.enabled) throw unavailable();
  const run = (db, ctx) => {
    req.siaContext = ctx;
    return work(db, ctx);
  };
  if (company === 'setup') return transaction(async db => {
    const user = await lockedUser(db,req);
    requireBusiness(user);
    if (!settings.setupChat || !user.email_verified_at || user.active_company_id || req.get('x-company-id') ||
        (await db.query("SELECT 1 FROM company_memberships WHERE user_id=$1 LIMIT 1",[user.id])).rowCount)
      throw unavailable();
    await privilegedProtection(db,req,user);
    return run(db,{userId:user.id,companyId:null,role:'business',channel:'setup',permissions:[]});
  });
  return company
    ? withCompany(req, 'sia.read', async (db, ctx) => {
        // Keep manual translation compatible with older reply cards. Only
        // the setup router can open a conversation before activation.
        if ((company==='company-setup' || manualTranslation) && ['draft','onboarding','pending_review'].includes(ctx.lifecycle)) {
          if (!settings.setupChat || ctx.role!=='owner' || !ctx.permissions.includes('company.setup.read')) throw unavailable();
          const verified=await db.query('SELECT 1 FROM users WHERE id=$1 AND email_verified_at IS NOT NULL',[ctx.userId]);
          if (!verified.rowCount) throw unavailable();
          return run(db,{...ctx,channel:'setup'});
        }
        if (company==='company-setup') throw unavailable();
        active(ctx);
        return run(db, { ...ctx, channel: 'company' });
      })
    : withCustomer(req, 'customer.sia.own', async (db, user) =>
        run(db, {
          userId: user.id,
          companyId: null,
          role: 'customer',
          channel: 'customer',
          permissions: await customerPermissions(db)
        })
      );
}
const key = (ctx) => hash([ctx.userId, ctx.companyId, ctx.role, [...ctx.permissions].sort()]);
const event = (db, ctx, id, name) =>
  db.query('INSERT INTO sia_events(user_id,company_id,request_id,event) VALUES($1,$2,$3,$4)', [
    ctx.userId,
    ctx.companyId,
    id,
    name
  ]);
async function budget(db, ctx) {
  await db.query('SAVEPOINT sia_budget');
  for (const scope of [
    'user:' + ctx.userId,
    ...(ctx.companyId ? ['company:' + ctx.companyId] : [])
  ]) {
    await db.query(
      'INSERT INTO sia_usage(scope_key,requests) VALUES($1,1) ON CONFLICT(scope_key,day) DO UPDATE SET requests=sia_usage.requests+1',
      [scope]
    );
  }
  // Unlimited chat: usage is counted for visibility, without a daily/monthly cap.
  if (ctx.channel !== 'setup' && !(await reserveSia(db, ctx))) {
    await db.query('ROLLBACK TO SAVEPOINT sia_budget');
    await db.query('RELEASE SAVEPOINT sia_budget');
    return false;
  }
  await db.query('RELEASE SAVEPOINT sia_budget');
  return true;
}

async function translateReply(req,res,live,authorizeReply) {
  const text = req.body.text;
  const language = findChatLanguage(req.body.language);
  if (!language) throw badInput('Choose a language to translate into.');
  if (typeof text !== 'string' || !text.trim() || text.trim().length > settings.translateMaxChars ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text))
    throw badInput('Choose a message that can be translated.');
  if (!live) await limit(req,'sia-translate',req.session.user_id,settings.translatePerMinute,60);
  const scope = await authorizeReply(async (db,ctx,identity)=>{
    if (!providerAvailable())
      throw new HttpError(503,'TRANSLATION_UNAVAILABLE','Translation is unavailable right now.');
    if (!await budget(db,ctx))
      throw new HttpError(503,'TRANSLATION_UNAVAILABLE','Translation is temporarily unavailable. Please try again later.');
    await event(db,ctx,null,'translation_requested');
    if (live && req.apiAttempt) await releaseAttempt(db,req.apiAttempt);
    return identity;
  });
  let translation;
  try { translation = await translateText(text.trim(),language); }
  catch (error) {
    await authorizeReply((db,ctx)=>event(db,ctx,null,'translation_failed')).catch(()=>{});
    if (error?.message === 'rate_limited')
      throw new HttpError(429,'TRANSLATION_BUSY','Translation is busy right now. Please try again in a moment.',5);
    if (error?.message === 'timeout')
      throw new HttpError(504,'TRANSLATION_TIMEOUT','Translation took too long. Please try again.');
    throw new HttpError(503,'TRANSLATION_UNAVAILABLE','Couldn’t translate this message. Please try again.');
  }
  await authorizeReply(async (db,ctx,identity)=>{
    if (identity!==scope) throw unavailable();
    await event(db,ctx,null,'translation_completed');
  });
  res.set('Cache-Control','no-store');
  res.json({translation,language:language.code});
}

export function siaControllers(company) {
  const companySetup = company === 'company-setup';
  const setup = company === 'setup' || companySetup;
  // Hands-free turns can span multiple recordings and audio clips. Do not
  // charge each part against a quota for manual button presses.
  function handsFree(body) {
    if (body.voiceMode === undefined) return false;
    if (!company || typeof body.voiceMode !== 'boolean') throw badInput();
    return body.voiceMode;
  }

  // The shared IP guard still runs before authentication and body parsing.
  // Refund only a validated live request in its authorization transaction.
  async function acceptLiveRequest(db,req) {
    if (req.apiAttempt) await releaseAttempt(db,req.apiAttempt);
  }

  // Recheck the same permission after a slow translation or voice generation.
  async function checkAccess(db,ctx) {
    if (!canSaveChat(ctx)) throw unavailable();
    if (setup) return;
    const access = await policy(db,ctx.companyId || null);
    if (company ? !enabled(access,'sia_ceo') : access.customerAssistantEnabled !== true) throw unavailable();
  }

  return {
    askDocuments: askDocuments(budget),
    getOptions: async (req, res) => {
      v.body(req.query, ['tool', 'search'], ['tool']);
      const tool = v.choice(
          req.query.tool,
          company ? ['followup'] : ['products', 'quotations', 'enquiry'],
          'record picker'
        ),
        search = v.text(req.query.search || '', 'search', 100, 0);
      res.json(
        await authorize(req, company, async (db, ctx) => {
          let sql,
            values = [search];
          if (tool === 'products')
            sql =
              "SELECT id,name AS label FROM marketplace_products WHERE name ILIKE '%'||$1||'%' OR brand ILIKE '%'||$1||'%' ORDER BY name,id LIMIT 10";
          else {
            const permission =
              tool === 'quotations'
                ? 'customer.quotations.own'
                : tool === 'enquiry'
                  ? 'customer.enquiries.own'
                  : 'enquiries.manage';
            if (!ctx.permissions.includes(permission)) throw unavailable();
            values.push(ctx.userId);
            if (tool === 'quotations')
              sql =
                "SELECT q.id,q.reference||' · version '||q.version||' · '||e.title AS label FROM quotation_versions q JOIN customer_enquiries e ON e.id=q.enquiry_id WHERE e.customer_id=$2 AND q.status<>'draft' AND (q.reference ILIKE '%'||$1||'%' OR e.title ILIKE '%'||$1||'%') ORDER BY q.created_at DESC,q.id LIMIT 10";
            else if (tool === 'enquiry')
              sql =
                "SELECT id,title AS label FROM customer_enquiries WHERE customer_id=$2 AND title ILIKE '%'||$1||'%' ORDER BY created_at DESC,id LIMIT 10";
            else {
              values[1] = ctx.companyId;
              if (!ctx.permissions.includes('leads.read')) throw unavailable();
              sql =
                "SELECT e.id,e.title AS label FROM customer_enquiries e JOIN enquiry_recipients r ON r.enquiry_id=e.id WHERE r.company_id=$2 AND e.status NOT IN ('closed','cancelled') AND e.title ILIKE '%'||$1||'%' ORDER BY e.created_at DESC,e.id LIMIT 10";
            }
          }
          return { items: (await db.query(sql, values)).rows, limit: 10 };
        })
      );
    },

    getStatus: async (req, res) => {
      v.body(req.query, []);
      if (!settings.enabled)
        return res.json({ enabled: false, providerAvailable: false, provider: null, tools: [], history: [], limits: null, voiceReplies: false, translationAvailable: false });
      const status = await authorize(req, company, async (db, ctx) => {
        const access = setup ? {status:'setup',limits:{siaDaily:settings.userDaily}} : await policy(db, ctx.companyId || null),
          general = setup && providerAvailable(),
          commercialAllowed = setup ? general : company
            ? enabled(access, 'sia_ceo')
            : access.customerAssistantEnabled === true;
        const usage = (
          await db.query(
            "SELECT requests FROM sia_usage WHERE scope_key=$1 AND day=(now() AT TIME ZONE 'UTC')::date",
            ['user:' + ctx.userId]
          )
        ).rows[0];
        const canUseProvider = commercialAllowed && providerAvailable();
        const savedChats = canSaveChat(ctx);
        return {
          enabled: true,
          providerAvailable: canUseProvider,
          webSearchAvailable: (!company || savedChats) && canUseProvider && settings.webSearch,
          provider: canUseProvider ? settings.adapter : null,
          voiceReplies: savedChats && (setup || commercialAllowed) && speechAvailable(),
          voiceTranscriber: savedChats && (setup || commercialAllowed) && speechInput.available()
            ? 'whisper' : null,
          translationAvailable: savedChats && canUseProvider,
          savedChats,
          commercialAccess: {
            status: access.status,
            externalAllowed: false,
            limits: company
              ? access.limits
              : { siaDaily: access.customerSiaDaily, siaMonthly: access.customerSiaMonthly }
          },
          tools: setup ? [] : available(ctx.channel, ctx.permissions),
          actor: { name: 'You', role: ctx.role },
          canPropose:
            company === true &&
            enabled(access, 'sia_ceo') &&
            enabled(access, 'crm') &&
            ctx.permissions.includes('enquiries.manage') &&
            ctx.permissions.includes('leads.read'),
          limits: {
            perMinute: settings.perMinute,
            voiceModePerMinute: null,
            userDaily: null,
            companyDaily: null,
            unlimited: true,
            providerAttemptsToday: usage?.requests || 0
          },
          retention: (canSaveChat(ctx) ? 'Virtual CEO saves questions and encrypted replies for 30 days. ' : '') +
            'Other briefing tools keep prompts and request metadata until cleared or removed under retention policy. Action and usage audit records are retained separately.'
        };
      });
      if (status.voiceReplies) {
        status.voiceLanguages = availableSpeechLanguages();
        status.directVoiceLanguages = directLanguages;
        status.voicePreload = settings.voicePreload;
        status.voicePauses = speechHums().length > 0;
        status.voiceMaxChars = settings.voiceMaxChars;
      }
      res.json(status);
      if (status.voiceTranscriber==='whisper' && settings.voicePreload) speechInput.warm();
      if (status.voiceReplies && settings.voicePreload) {
        prepareSpeechModel().catch(() => {
          // A click can retry a transient model or filesystem error.
          console.warn('Voice warm-up failed. Read aloud will retry when requested.');
        });
      }
    },

    getChats: async (req,res) => {
      v.body(req.query,['page','search'],[]);
      const search = v.text(req.query.search ?? '', 'search', 100, 0);
      res.json(await authorize(req,company,(db,ctx) => listConversations(db,ctx,chatPage(req.query.page),search)));
    },

    postTranscribe: async (req,res) => {
      const required=['pcm','expectedProvider','confirm'];
      v.body(req.body,[...required,'voiceMode','language','preferredLanguage'],required);
      const live=handsFree(req.body);
      const auto=req.body.language==='auto';
      const preferred=req.body.preferredLanguage;
      if (preferred!==undefined && (!live || !['ml','en'].includes(preferred))) throw badInput();
      if (req.body.language!==undefined && (!live || !auto)) throw badInput();
      if (req.body.confirm!==true || req.body.expectedProvider!=='whisper' || !speechInput.available() || (live && !auto))
        throw unavailable();
      // Mono 16 kHz, signed little-endian 16-bit samples, maximum 45 seconds.
      if (typeof req.body.pcm !== 'string' || req.body.pcm.length>1920000) throw badInput();
      const pcm = Buffer.from(req.body.pcm,'base64');
      if (pcm.length<3200 || pcm.length%2 || pcm.toString('base64')!==req.body.pcm) throw badInput();
      if (!live) await limit(req,'sia-user',req.session.user_id,settings.perMinute,60);
      const scope = await authorize(req,company,async (db,ctx)=>{
        await checkAccess(db,ctx);
        await event(db,ctx,null,'transcription_requested');
        if (live) await acceptLiveRequest(db,req);
        return conversationScope(ctx);
      });
      if (res.destroyed) return;
      const controller=new AbortController();
      const cancel=()=>controller.abort();
      res.once('close',cancel);
      let result;
      try {
        result=await speechInput.transcribe(pcm,controller.signal,live ? preferred || 'auto' : null);
      } catch {
        if (controller.signal.aborted) return;
        throw new HttpError(503,'VOICE_UNAVAILABLE','Couldn’t transcribe this recording. Try live dictation or type your message.');
      } finally { res.off('close',cancel); }
      if (res.destroyed) return;
      await authorize(req,company,async (db,ctx)=>{
        if (conversationScope(ctx)!==scope) throw unavailable();
        await checkAccess(db,ctx);
        await event(db,ctx,null,'transcription_completed');
      });
      if (!auto) return res.json(result);
      res.json(voiceCommand(result.text) || {text:result.text,language:voiceLanguage(result.text,result.language)});
    },

    getSpeechPauses: async (req,res) => {
      v.body(req.query,[]);
      await authorize(req,company,async (db,ctx)=>{
        await checkAccess(db,ctx);
        if (!speechAvailable()) throw new HttpError(503,'VOICE_UNAVAILABLE','Voice replies are unavailable right now.');
      });
      res.set('Cache-Control','no-store');
      res.json({kind:'hmm',clips:speechHums()});
    },

    postSpeech: async (req,res) => {
      v.body(req.body,['text','language','voiceMode'],['text']);
      const live=handsFree(req.body);
      const text = req.body.text;
      if (typeof text !== 'string' || !text.trim() || text.trim().length > settings.voiceMaxChars ||
          /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text) || /<\/?[a-z][^>]*>/iu.test(text))
        throw badInput('Choose a reply that can be read aloud.');
      const language = req.body.language === undefined ? speechLanguage(text) : findChatLanguage(req.body.language)?.code;
      if (!speechLanguages.includes(language)) throw badInput('Choose a supported voice language.');
      if (!live) await limit(req,'sia-voice',req.session.user_id,settings.voicePerMinute,60);
      const scope = await authorize(req,company,async (db,ctx)=>{
        await checkAccess(db,ctx);
        if (!speechAvailable(language))
          throw new HttpError(503,'VOICE_UNAVAILABLE','Voice replies are unavailable right now.');
        await event(db,ctx,null,'voice_requested');
        if (live) await acceptLiveRequest(db,req);
        return conversationScope(ctx);
      });
      if (res.destroyed) return;
      const controller = new AbortController();
      const cancel = () => controller.abort();
      res.once('close',cancel);
      let audio;
      try { audio = await synthesizeSpeech(text.trim(),language,controller.signal,live); }
      catch (error) {
        if (controller.signal.aborted) return;
        if (error?.message === 'voice_busy' || error?.code === 'voice_busy')
          throw new HttpError(429,'VOICE_BUSY','The voice is busy right now. Please try again in a moment.',5);
        throw new HttpError(503,'VOICE_UNAVAILABLE','Couldn’t prepare voice audio. Please try again.');
      } finally { res.off('close',cancel); }
      if (res.destroyed) return;
      await authorize(req,company,async (db,ctx)=>{
        if (conversationScope(ctx) !== scope) throw unavailable();
        await checkAccess(db,ctx);
        await event(db,ctx,null,'voice_completed');
      });
      res.set('Content-Type','audio/wav');
      res.set('Content-Length',String(audio.length));
      res.set('Cache-Control','no-store');
      res.send(audio);
    },

    postDescription: async (req,res) => {
      const input=v.body(req.body,['name','businessPreset','district','services','areas','language','confirm']);
      if (!setup || input.confirm!==true) throw badInput();
      const types={installer:'Solar installer / EPC',dealer:'Solar dealer',distributor:'Solar distributor',both:'Solar distributor and installer'};
      const languages={en:'English',ml:'Malayalam',ta:'Tamil'};
      const language=languages[v.choice(input.language,Object.keys(languages),'language')];
      const catalogue=new Map(setupCatalogue.services);
      const details={
        name:plain(input.name,'company name',100,1),
        businessType:types[v.choice(input.businessPreset,Object.keys(types),'business type')],
        district:plain(input.district,'district',100,1),
        services:input.services?.length===0 && Array.isArray(input.services) ? [] :
          list(input.services,'services',[...catalogue.keys()]).map(id=>catalogue.get(id)),
        serviceAreas:input.areas?.length===0 && Array.isArray(input.areas) ? [] : listingAreas(input.areas)
      };
      await limit(req,'sia-description',req.session.user_id,settings.perMinute,60);
      const scope=await authorize(req,company,async(db,ctx)=>{
        await checkAccess(db,ctx);
        if (!providerAvailable() || !await budget(db,ctx)) throw unavailable();
        await event(db,ctx,null,'description_requested');
        return conversationScope(ctx);
      });
      let description;
      try {
        description=await generateCompanyDescription(details,language);
      } catch {
        throw new HttpError(503,'DESCRIPTION_UNAVAILABLE','Ummukulsu couldn’t draft a description. Try again or write your own.');
      }
      await authorize(req,company,async(db,ctx)=>{
        if (conversationScope(ctx)!==scope) throw unavailable();
        await checkAccess(db,ctx);
        await event(db,ctx,null,'description_completed');
      });
      res.set('Cache-Control','no-store').json({description});
    },

    postTranslate: async (req,res) => {
      v.body(req.body,['text','language','voiceMode'],['text','language']);
      const live=handsFree(req.body);
      return translateReply(req,res,live,work=>authorize(req,company,async (db,ctx)=>{
        if (!companySetup && ctx.channel==='setup' && ctx.companyId) return work(db,ctx,ctx.membershipId);
        await checkAccess(db,ctx);
        return work(db,ctx,conversationScope(ctx));
      },{manualTranslation:!live}));
    },

    getChat: async (req,res) => {
      const latest=req.params.id==='latest';
      v.body(req.query,latest ? [] : ['before'],[]);
      const id=latest ? null : v.uuid(req.params.id);
      const before=req.query.before ? v.uuid(req.query.before) : null;
      res.json(await authorize(req,company,(db,ctx)=>readConversation(db,ctx,id,before)));
    },

    getHistory: async (req, res) => {
      v.body(req.query, ['page'], []);
      const page = req.query.page === undefined ? 1 : Number(req.query.page);
      if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw badInput('Invalid history page.');
      res.json(
        await authorize(req, company, async (db, ctx) => {
          const values = [ctx.userId, key(ctx), conversationScope(ctx)];
          const scope = `user_id=$1 AND access_key=$2 AND (conversation_id IS NULL OR
            (conversation_scope=$3 AND created_at >= now()-interval '30 days'))`;
          const total = (
            await db.query(
              'SELECT count(*)::int AS total FROM sia_requests WHERE '+scope,
              values
            )
          ).rows[0].total;
          const rows = (
            await db.query(
              `SELECT id,prompt,tool,status,mode,input_tokens,output_tokens,created_at FROM sia_requests
                WHERE ${scope} ORDER BY created_at DESC,id LIMIT 8 OFFSET $4`,
              [...values, (page - 1) * 8]
            )
          ).rows;
          return { items: rows, page, pageSize: 8, total };
        })
      );
    },

    deleteHistory: async (req, res) => {
      v.body(req.body, company ? ['confirm','conversationId'] : ['confirm'], ['confirm']);
      if (req.body.confirm !== true) throw badInput('Confirm clearing your history.');
      res.json(
        await authorize(req, company, async (db, ctx) => {
          if (req.body.conversationId !== undefined) {
            const id = v.uuid(req.body.conversationId);
            await removeConversation(db,ctx,id);
            await event(db,ctx,id,'conversation_deleted');
            return {message:'Chat deleted.'};
          }
          if (companySetup) await clearConversations(db,ctx);
          else await db.query('DELETE FROM sia_requests WHERE user_id=$1 AND access_key=$2 AND (conversation_id IS NULL OR conversation_scope=$3)', [
            ctx.userId,
            key(ctx),
            conversationScope(ctx)
          ]);
          if (company === true)
            await db.query(
              "UPDATE sia_proposals SET status='rejected',payload='{}',result=NULL WHERE user_id=$1 AND access_key=$2 AND status='pending'",
              [ctx.userId, key(ctx)]
            );
          await event(db, ctx, null, 'history_cleared');
          return {
            message:
              'This scope history was cleared. Pending proposals in this scope were cancelled. Business records and separate audit/usage records were retained.'
          };
        })
      );
    },

    // Inline setup is read-only. Never accept client-supplied facts, choices,
    // completion claims, or a prompt to be passed through to the model.
    postSetupGuidance: async (req,res) => {
      v.body(req.body,['step','revision','language'],['step','revision']);
      const step=v.choice(req.body.step,['offers','team','opening','communications','summary'],'setup step');
      const expected=revision(req.body.revision);
      const language=languageCode(req.body.language);
      const stale=()=>new HttpError(409,'CHAT_CONTEXT_CHANGED','Setup changed. Reload the current choices.');
      await limit(req,'sia-setup-guidance',req.session.user_id,settings.perMinute,60);
      const read=async(db,ctx)=>{
        await checkAccess(db,ctx);
        if(ctx.role!=='owner'||!ctx.companyId||!providerAvailable())throw unavailable();
        const snapshot=await loadSetupGuide(db,ctx);
        if(!snapshot.guide.canManage)throw unavailable();
        if(snapshot.company.revision!==expected)throw stale();
        const evidence=setupEvidence(snapshot,step==='summary'?{goal:'summary'}:{goal:'question',step});
        if(step!=='summary' && evidence.next!==step)throw stale();
        return {scope:conversationScope(ctx),evidence};
      };
      const original=await authorize(req,company,async(db,ctx)=>{
        const current=await read(db,ctx);
        if(!await budget(db,ctx))throw unavailable();
        await event(db,ctx,null,'setup_guidance_requested');
        return current;
      });
      // Release the database connection while the local model runs.
      const chat={intent:'setup',setup,voiceLanguage:language,evidence:original.evidence};
      const result=await selectEvidence({prompt:'setup',facts:[],chat},true);
      const answer=requireAnswer(result,req);
      await authorize(req,company,async(db,ctx)=>{
        if(hash(await read(db,ctx))!==hash(original))throw stale();
        await event(db,ctx,null,'setup_guidance_generated');
      });
      res.set('Cache-Control','private, no-store').json({answer});
    },

    postWelcome: async (req,res) => {
      v.body(req.body,['language'],[]);
      const language=languageCode(req.body.language);
      await limit(req,'assistant-welcome',req.session.user_id,10,60);
      const check=async(db,ctx)=>{
        if(company)await checkAccess(db,ctx);
        else if(!(await policy(db,null)).customerAssistantEnabled)throw unavailable();
        return key(ctx);
      };
      const scope=await authorize(req,company,async(db,ctx)=>{
        const scope=await check(db,ctx);
        if(!providerAvailable()||!await budget(db,ctx))throw unavailable();
        return scope;
      });
      const answer=await generateGreeting(req,setup?'setup':company?'company':'customer',language);
      if(scope!==await authorize(req,company,check))throw unavailable();
      res.json({answer});
    },

    postMessages: async (req, res) => {
      const required = ['requestId', 'prompt', 'tool', 'input', 'useProvider'];
      v.body(req.body, [...required, 'expectedProvider', 'conversationId', 'voiceMode', 'voiceLanguage', 'pageRecord',
        ...(company?['webSearch']:[]),
        ...(!company && req.body?.tool==='categories'?['language','previous']:[])], required);
      const conversationId = req.body.conversationId === undefined ? null : v.uuid(req.body.conversationId);
      if(req.body.webSearch!==undefined && (typeof req.body.webSearch!=='boolean'||!conversationId))throw badInput();
      if(req.body.webSearch && !settings.webSearch)
        throw new HttpError(403,'WEB_DISABLED','Web search is disabled.');
      const pageRecord=req.body.pageRecord;
      if (pageRecord!==undefined) {
        if (company!==true || !conversationId) throw badInput();
        v.body(pageRecord,['resource','id']);
        v.choice(pageRecord.resource,Object.keys(ownerResources),'record type');
        v.uuid(pageRecord.id);
      }
      if (setup) {
        if (companySetup && req.body.useProvider && req.body.expectedProvider!=='ummukulsu') throw badInput();
        if (!conversationId || req.body.tool !== 'setup' || (req.body.useProvider &&
            req.body.expectedProvider!=='ummukulsu')) throw badInput();
        v.body(req.body.input,[]);
      } else if (conversationId && (!company || req.body.tool !== 'business')) throw badInput();
      if (req.body.voiceMode!==undefined && !conversationId) throw badInput();
      const voiceMode=handsFree(req.body);
      const language=findChatLanguage(req.body.voiceLanguage)?.code;
      if (req.body.voiceLanguage!==undefined && (!voiceMode || !language)) throw badInput();
      if(conversationId && !req.body.useProvider)throw badInput('Enable the assistant to start a chat.');
      const question=chatQuestion(req.body.prompt);
      const switchLanguage=voiceMode && question && voiceCommand(question);
      const id = v.uuid(req.body.requestId),
        prompt = switchLanguage?.text || question,
        // Company conversations are stored as business turns. Only the setup
        // router can mark one as visible before activation (client input is empty).
        tool = companySetup ? 'business' : setup ? 'setup' : v.choice(req.body.tool, Object.keys(definitions), 'assistance'),
        input = companySetup ? {mode:'setup'} : setup ? {} : validate(tool, req.body.input, company ? 'company' : 'customer');
      if (!prompt || prompt.length > 1200) throw badInput('Write a question of up to 1200 characters.');
      if (typeof req.body.useProvider !== 'boolean') throw badInput('Choose whether to ask Ummukulsu.');
      // A question addressed to one provider must never be forwarded to a different one.
      if (req.body.expectedProvider !== undefined &&
          (!req.body.useProvider || req.body.expectedProvider !== settings.adapter)) {
        throw new HttpError(409, 'PROVIDER_CHANGED', 'Assistant settings changed. Reopen the chat and try again.');
      }
      try {
        if (!voiceMode) await limit(req, 'sia-user', req.session.user_id, settings.perMinute, 60);
      } catch (error) {
        await authorize(req, company, (db, ctx) => event(db, ctx, id, 'rate_limit_reached'));
        throw error;
      }
      const fingerprint = hash({ prompt, tool, input, pageRecord, language:req.body.language,previous:req.body.previous,useProvider: req.body.useProvider, ...(voiceMode ? {voiceMode} : {}), ...(language ? {voiceLanguage:language} : {}), ...(conversationId ? {conversationId} : {}),
        ...(req.body.webSearch && {webSearch:true}),
        ...(req.body.expectedProvider === undefined ? {} : {expectedProvider:req.body.expectedProvider}) });
      const chat=Boolean(conversationId);
      const customerGuide=!company && req.body.useProvider && req.body.expectedProvider==='ummukulsu';
      const generates=chat||customerGuide;
      const customer=customerGuide&&tool==='categories'?publicContext(req.body):null;
      const daily = chat && /\btoday\b|ഇന്ന/u.test(prompt.toLowerCase()) && !/\b(month|week|yesterday)\b|മാസ|ആഴ്ച/i.test(prompt);
      const contextFor = async(db,ctx,social) => {
        if (setup || social || customer)return {facts:[],questions:[]};
        const evidence=customerGuide?{tool}:undefined;
        const result=await gather(db,ctx,tool,input,{chat,daily,planning:chat,evidence});
        return {...result,evidence};
      };
      const project=async(db,ctx,intent,lastTopic)=>{
        if(intent?.kind==='workspace')return workspaceEvidence(db,ctx,intent);
        if (!intent || ['assistant','conversation','voiceLanguage','coding'].includes(intent.kind))return {};
        if (intent.kind==='web')return {actions:[]};
        if (intent.kind==='navigation') {
          const tabs=await dashboardTabs(db,ctx,intent.scope);
          if (!tabs.length) return {actions:[],evidence:{navigationAvailable:false}};
          return {actions:[],evidence:{scope:intent.scope,tabs,total:tabs.length}};
        }
        if (intent.kind==='autopilot') return autopilotGuide(db,ctx,intent);
        if (intent.kind==='guidance') {
          const fresh=await ownerBrief(db,ctx,prompt,lastTopic);
          if(!fresh)throw unavailable();
          return {evidence:fresh.evidence,source:'Company records',
            actions:[{label:'Automation Centre',path:'/distributor/vceo?view=automation'}]};
        }
        return companySetup ? companySetupReply(db,ctx,intent) : recordReply(db,ctx,intent);
      };
      const prepared = await authorize(req, company, async (db, ctx) => {
        // Tool reads check module permissions/ownership before a request can be claimed.
        const scope = conversationId ? await checkConversation(db,ctx,conversationId,id) : null;
        const turns = conversationId && conversationId !== id && !switchLanguage ? await recentTurns(db,ctx,conversationId) : [];
        // Text preferences live inside this thread's sealed turns. A call has
        // its own language control and never changes the saved chat setting.
        const preference=turns.findLast(turn=>turn.topic?.textLanguage)?.topic.textLanguage;
        const replyLanguage=voiceMode ? switchLanguage?.language || language : preference;
        const social = conversationId && !switchLanguage && socialIntent(prompt,replyLanguage);
        const local=switchLanguage ? {kind:'voiceLanguage'} : social ? null :
          conversationId && directIntent(prompt,turns,pageRecord,replyLanguage);
        const sourceTurn=webContext(prompt,turns);
        const view=resultRequest(prompt,sourceTurn)?.view;
        const conversational=social || conversationalTurn(prompt,sourceTurn) ||
          ['voiceLanguage','assistant','conversation','coding','autopilot','person','navigation','capabilities','workspace'].includes(local?.kind);
        // A generic reference to products can match the catalogue shortcut
        // even when the owner is asking a public market question.
        const workspace=local && local.kind!=='lookup' &&
          !(local.kind==='section' && local.path==='/distributor/catalogue' && (solarTopic(prompt) || view));
        const modelQuestion=req.body.webSearch && !view && !conversational && !workspace &&
          !/\b(?:search|browse|sources?|look up)\b/i.test(prompt);
        const calculation=modelQuestion && solarProblem(prompt,replyLanguage);
        // A missing unit should elicit clarification locally. A panel rating
        // supplied to filter retail prices is not an incomplete calculation.
        const technical=modelQuestion && (solarDesign(prompt) || calculation &&
          (calculation.problems || !solarPriceQuery(prompt) || /(?:₹|\b(?:inr|rs\.?))\s*\d/i.test(prompt)));
        const web=(chat || customer) && settings.webSearch && !conversational && !technical && !workspace &&
          webIntent(prompt,{requested:req.body.webSearch,last:sourceTurn,marketplace:!company});
        if(req.body.webSearch && !web && !view && !conversational && !technical &&
           (!local || /^search\b/i.test(prompt)))
          throw badInput('Enter a public topic for DeepSearch. Leave out private details, links and account information.');
        const intent = web || (view && !workspace ? null : local);
        const lastTopic=turns.at(-1)?.topic?.subject;
        const guidance=chat && !setup && !social && !intent ? await ownerBrief(db,ctx,prompt,lastTopic) : null;
        const direct = chat && !setup && intent?.subject==='abilities' && ctx.role==='owner' && ctx.lifecycle==='active'
          ? {kind:'workspace',goal:'help',subject:'abilities'}
          : guidance || (chat && !setup && isBrainReport(prompt,intent) ? null : intent);
        const projection=await project(db,ctx,direct,lastTopic);
        const context = direct ? {facts:[],questions:[]} : await contextFor(db,ctx,social),
          access = key(ctx);
        const existing = (
          await db.query('SELECT user_id,access_key,fingerprint,status FROM sia_requests WHERE id=$1', [id])
        ).rows[0];
        if (existing) {
          if (
            existing.user_id !== ctx.userId ||
            existing.access_key !== access ||
            existing.fingerprint !== fingerprint
          )
            throw badInput('This request reference is unavailable.');
          return { duplicate: true, status: existing.status, context, access };
        }
        await db.query(
          'INSERT INTO sia_requests(id,user_id,company_id,access_key,fingerprint,tool,input,prompt,conversation_id,conversation_scope) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
          [id, ctx.userId, ctx.companyId, access, fingerprint, tool, input, prompt, conversationId, scope]
        );
        req.siaClaimedId = id;
        await event(db, ctx, id, 'request_initiated');
        if (voiceMode) await acceptLiveRequest(db,req);
        await event(db, ctx, id, 'tool_' + tool);
        if(generates && !providerAvailable())throw new HttpError(503,'CHAT_UNAVAILABLE','The assistant is unavailable.');
        const providerRequested = req.body.useProvider && providerAvailable(),
          allowed = !providerRequested || (await budget(db, ctx));
        if (!allowed) await event(db, ctx, id, 'usage_limit_reached');
        const last=turns.at(-1);
        // Only a consecutive, opted-in social turn can inform a greeting.
        // A previous setup review, record lookup or calculation stays private.
        const prior=social ? (last && socialIntent(last.question) ? [last] : []) : turns;
        const history = allowed && chat && !web && !projection.evidence ? providerHistory(prior,settings.adapter) : [];
        const continuous=Boolean(last && last.reply.provider===settings.adapter && history.at(-1)?.question===last.question);
        return { context, access, allowed, scope, history, direct, projection, continuous,
          sourceWeb:web?.view ? sourceTurn.reply.web : undefined,
          replyLanguage:direct?.language || replyLanguage, social, lastTopic,
          textLanguage:!voiceMode && direct?.kind==='conversation' && direct.language ? direct.language : preference };
      });
      if (prepared.duplicate)
        return res.json({
          ...prepared.context,
          mode: 'rules',
          reason:
            'This request was already ' +
            prepared.status +
            '. Current rule-based data is shown without repeating the request.',
          usage: null,
          requestId: id
        });
      if(generates&&!prepared.allowed)throw unavailable();
      const {direct,projection}=prepared;
      const intent=direct?.language || switchLanguage ? 'language'
        : direct?.kind==='workspace' ? 'workspace' : direct?.subject || direct?.kind;
      const assistant=chat ? {setup,voiceMode,voiceLanguage:prepared.replyLanguage,history:prepared.history,
        continuous:prepared.continuous,social:prepared.social,intent,evidence:projection.evidence}
        : customer || (customerGuide ? {customer:true,evidence:prepared.context.evidence}:null);
      // Keep names, addresses, record text, draft fields and IDs out of generation.
      const privateIntent=projection.evidence && direct.kind!=='guidance';
      const message=privateIntent ? direct.kind : customerGuide && !customer ? tool : prompt;
      if (direct?.kind==='web' && !direct.view)req.webStream=searchStream(req,res);
      const presentation=prepared.sourceWeb && presentWebAnswer(prepared.sourceWeb,direct.view,direct.kinds);
      const readout=direct?.kind==='workspace' && workspaceReadout(projection);
      const selection=readout
        ? {mode:'ai_selection',factIds:[],questionIds:[],usage:null,answer:readout}
        : presentation
        ? {mode:'ai_selection',factIds:[],questionIds:[],usage:null,event:'web_sources_returned',...presentation}
        : req.webStream
        ? await searchWeb(direct.query,req.webStream,{allowGoogle:company===true,deep:direct.deep,language:prepared.replyLanguage})
        : await selectEvidence({prompt:message,...prepared.context,...(assistant&&{chat:assistant})},
          req.body.useProvider && prepared.allowed);
      if(generates)requireAnswer(selection,req);
      const result=await authorize(req, company, async (db, ctx) => {
          if (key(ctx) !== prepared.access || (conversationId && conversationScope(ctx) !== prepared.scope)) throw unavailable();
          if (customerGuide && selection.mode==='ai_selection' && (await policy(db,null)).customerAssistantEnabled!==true)
            throw unavailable();
          if (chat && !setup && selection.mode==='ai_selection' && !enabled(await policy(db,ctx.companyId),'sia_ceo'))
            throw unavailable();
          // Revalidate source access and refresh values after any provider latency. Model IDs refer to the original snapshot only.
          const current = prepared.direct ? prepared.context : await contextFor(db,ctx,prepared.social);
          await event(db, ctx, id, 'tool_revalidated_' + tool);
          let responseContext = prepared.context;
          if ((
            hash(current.facts) !== hash(prepared.context.facts) ||
            hash(current.questions) !== hash(prepared.context.questions)
          )) {
            if(generates)throw new HttpError(409,'CHAT_CONTEXT_CHANGED','Records changed. Please ask again.');
            responseContext = current;
            selection.mode = 'rules';
            selection.reason =
              'Source records changed during the request. Refreshed rule-based information is shown.';
            selection.factIds = [];
            selection.questionIds = [];
          }
          let reply;
          if (conversationId) {
            if(prepared.sourceWeb){
              const latest=webContext(prompt,await recentTurns(db,ctx,conversationId));
              if(!latest?.reply?.web || hash(latest.reply.web)!==hash(prepared.sourceWeb))
                throw new HttpError(409,'CHAT_CONTEXT_CHANGED','The conversation changed. Please ask again.');
            }
            const fresh=await project(db,ctx,direct,prepared.lastTopic);
            if(hash(fresh)!==hash(projection))
              throw new HttpError(409,'CHAT_CONTEXT_CHANGED','Records changed. Please ask again.');
            const {evidence,...controls}=fresh;
            const facts=selection.factIds.map(id=>current.facts.find(fact=>fact.id===id));
            reply={provider:settings.adapter,text:selection.answer,facts,...controls};
            if(selection.web)reply.web=selection.web;
            if (reply.review?.operation==='decisions' && prepared.replyLanguage)
              reply.review={...reply.review,language:prepared.replyLanguage};
            if(selection.followUp)reply.followUp=selection.followUp;
            if(setup&&!reply.actions&&/dashboard|status|setup|ഡാഷ്/i.test(prompt))
              reply.actions=[{label:'Set up company',path:'/distributor/setup'}];
          }
          const topic=selection.missing ? {kind:'calculation',missing:selection.missing}
            : !direct && selection.web?.mode==='library' ? {kind:'web',query:prompt}
            : direct ? {kind:direct.kind,subject:direct.subject,...(direct.kind==='autopilot'&&{request:direct.request}),
              ...(direct.kind==='workspace' && {goal:direct.goal,resource:direct.resource,operation:direct.operation}),
              ...(direct.kind==='web' && {query:direct.query,...(direct.deep && {deep:true})}),
              ...(direct.kind==='setup'&&{goal:direct.goal}),...(direct.kind==='navigation'&&{scope:direct.scope})}
            : prepared.social ? {kind:'social'} : undefined;
          const updated = await db.query(
            "UPDATE sia_requests SET status='completed',mode=$1,input_tokens=$2,output_tokens=$3,completed_at=now(),reply_sealed=$7 WHERE id=$4 AND user_id=$5 AND access_key=$6 RETURNING id,created_at",
            [
              selection.mode,
              selection.usage?.input_tokens ?? null,
              selection.usage?.output_tokens ?? null,
              id,
              ctx.userId,
              key(ctx),
              reply ? protectReply(prepared.scope,conversationId,id,reply,prepared.textLanguage
                ? {...topic,textLanguage:prepared.textLanguage} : topic) : null
            ]
          );
          if (!updated.rowCount)
            throw new HttpError(
              409,
              'SIA_HISTORY_CHANGED',
              'This request was cleared before completion. Ask again if needed.'
            );
          if (selection.event) await event(db, ctx, id, selection.event);
          if (selection.failure) await event(db,ctx,id,'chat_failure_'+selection.failure);
          await event(db, ctx, id, 'request_completed');
          if (reply) return {requestId:id, conversationId, createdAt:updated.rows[0].created_at, reply};
          return {
            ...responseContext,evidence:undefined,
            ...(customerGuide && selection.mode==='ai_selection' ? {answer:selection.answer} : {}),
            ...(selection.web && {web:selection.web}),
            mode: selection.mode,
            provider: selection.mode === 'ai_selection' ? settings.adapter : null,
            reason: selection.reason,
            usage: selection.usage || null,
            selectedFactIds: selection.factIds || [],
            selectedQuestionIds: selection.questionIds || [],
            requestId: id
          };
        });
      if(req.webStream)return req.webStream.finish(result);
      res.json(result);
    },

    postProposals: async (req, res) => {
      v.body(req.body, ['enquiryId', 'body']);
      const enquiryId = v.uuid(req.body.enquiryId),
        body = paragraph(req.body.body, 'follow-up');
      if (!body || body.length > 1200) throw badInput('Write a follow-up of up to 1200 characters.');
      await limit(req, 'sia-proposal', req.session.user_id, 10);
      res.status(201).json(
        await authorize(req, true, async (db, ctx) => {
          if (!ctx.permissions.includes('enquiries.manage') || !ctx.permissions.includes('leads.read'))
            throw unavailable();
          const enquiry = await receivedEnquiry(db, ctx, enquiryId, true);
          open(enquiry);
          const payload = { enquiryId, body, revision: enquiry.revision, kind: 'response' },
            id = randomUUID(),
            token = randomToken();
          await db.query(
            'INSERT INTO sia_proposals(id,user_id,company_id,access_key,session_hash,token_hash,payload_hash,payload) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
            [
              id,
              ctx.userId,
              ctx.companyId,
              key(ctx),
              req.session.token_hash,
              digest(token),
              hash(payload),
              payload
            ]
          );
          await event(db, ctx, null, 'action_proposed');
          await audit(db, {
            actor: ctx.userId,
            company: ctx.companyId,
            action: 'sia.action.proposed',
            target: id
          });
          return {
            id,
            token,
            payload,
            recordTitle: enquiry.title,
            actor: ctx.role,
            expiresInSeconds: 600,
            summary:
              'Save this customer-facing follow-up to the existing enquiry conversation. No email or external message will be sent.',
            impact:
              'The customer can read it in MY SOLAR. No quotation, order, stock or financial values will change.',
            reversibility: 'The sent conversation message cannot be recalled through this interface.'
          };
        })
      );
    },

    postProposalsIdDecision: async (req, res) => {
      const id = v.uuid(req.params.id);
      v.body(req.body, ['token', 'decision', 'confirm']);
      const token = v.text(req.body.token, 'confirmation token', 100),
        decision = v.choice(req.body.decision, ['approve', 'reject'], 'decision');
      if (req.body.confirm !== true) throw badInput('Explicitly confirm this decision.');
      res.json(
        await authorize(req, true, async (db, ctx) => {
          if (!ctx.permissions.includes('enquiries.manage') || !ctx.permissions.includes('leads.read'))
            throw unavailable();
          const row = (
            await db.query(
              'SELECT *,expires_at>now() AS valid FROM sia_proposals WHERE id=$1 AND user_id=$2 AND company_id=$3 FOR UPDATE',
              [id, ctx.userId, ctx.companyId]
            )
          ).rows[0];
          if (
            !row ||
            row.access_key !== key(ctx) ||
            row.session_hash !== req.session.token_hash ||
            !safeEqual(row.token_hash, digest(token))
          )
            throw unavailable();
          if (row.status === 'executed') return row.result;
          if (row.status !== 'pending' || !row.valid)
            throw new HttpError(
              409,
              'SIA_PROPOSAL_EXPIRED',
              'This proposal is no longer pending. Prepare and review a new proposal.'
            );
          if (decision === 'reject') {
            await db.query("UPDATE sia_proposals SET status='rejected',payload='{}' WHERE id=$1", [id]);
            await event(db, ctx, null, 'action_rejected');
            return { message: 'Proposal rejected. No business action was executed.' };
          }
          if (!safeEqual(row.payload_hash, hash(row.payload))) throw unavailable();
          const e = await receivedEnquiry(db, ctx, row.payload.enquiryId, true);
          expect(e, row.payload.revision);
          open(e);
          await event(db, ctx, null, 'action_approved');
          await sendMessage(db, e, {
            companyId: ctx.companyId,
            actor: ctx.userId,
            side: 'distributor',
            kind: 'response',
            body: row.payload.body
          });
          const result = {
            message:
              'Follow-up saved to the customer-visible enquiry conversation. No external message or financial action was initiated.',
            href: '/distributor/enquiry?id=' + e.id
          };
          await db.query("UPDATE sia_proposals SET status='executed',result=$1,payload='{}' WHERE id=$2", [
            result,
            id
          ]);
          await event(db, ctx, null, 'action_executed');
          await audit(db, {
            actor: ctx.userId,
            company: ctx.companyId,
            action: 'sia.action.executed',
            target: id
          });
          return result;
        })
      );
    },

    handleError: async (error, req, res, next) => {
      try {
        if (req.siaContext) {
          await event(pool, req.siaContext, req.siaClaimedId || null, 'request_failed');
          if (req.siaClaimedId) {
            await pool.query(
              "UPDATE sia_requests SET status='failed',completed_at=now() WHERE id=$1 AND user_id=$2 AND status='pending'",
              [req.siaClaimedId, req.siaContext.userId]
            );
            if (req.siaFailure) await event(pool,req.siaContext,req.siaClaimedId,'chat_failure_'+req.siaFailure);
          }
        }
      } catch {}
      if(req.webStream && res.headersSent)return req.webStream.fail(error);
      next(error);
    }
  };
}
