import { apiRoutes } from './routes/api.js';
import { validateApiInput } from './utils/validation.js';
import {billingWebhook} from './commercial/os-routes.js';
import express from 'express';
import {publishedWebsites} from './white-label.js';
import {publicPages} from './public-pages.js';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { migrationManifest } from './db/migrations.js';
import {matchesMigrationManifest} from './db/readiness.js';
import { config } from './config.js';
import {hostnameBoundary} from './domains/resolution.js';
import { pool } from './db/pool.js';
import {runMailWorker} from './mail-worker.js';
import { HttpError, errorHandler } from './errors.js';
import { sameOrigin, limit } from './auth/security.js';
import { sessionMiddleware, csrfForApi, requireUser } from './auth/sessions.js';
import { sharedBrain } from './sia/brain.js';
import { schedule } from './automation/autopilot.js';
import { settings as assistant } from './sia/config.js';
export const app=express();
app.disable('x-powered-by');
app.set('trust proxy',config.proxyHops);
app.use(helmet({
  strictTransportSecurity:config.production?undefined:false,
  contentSecurityPolicy:{directives:{
    defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'"],imgSrc:["'self'",'data:','blob:','https://tile.openstreetmap.org',...[...new Set([...config.logoHosts,...config.productImageHosts])].map(host=>`https://${host}`)],
    connectSrc:["'self'"],mediaSrc:["'self'",'blob:'],workerSrc:["'self'"],manifestSrc:["'self'"],objectSrc:["'none'"],baseUri:["'none'"],formAction:["'self'"],frameAncestors:["'none'"],
    upgradeInsecureRequests:config.production?[]:null
  }},referrerPolicy:{policy:'no-referrer'}
}));
app.use((req,res,next)=>{req.requestId=randomUUID();res.set('X-Request-ID',req.requestId);next();});
app.use(hostnameBoundary({db:pool,origin:config.origin,production:config.production}));
app.get('/healthz',(req,res)=>{res.set('Cache-Control','no-store').json({status:'ok'});});
let readiness;
app.get('/readyz',async(req,res)=>{res.set('Cache-Control','no-store');try{readiness??=(async()=>{const expected=await migrationManifest(),result=await pool.query({text:'SELECT name,checksum FROM schema_migrations',query_timeout:1500});return matchesMigrationManifest(expected,result.rows);})().finally(()=>{readiness=null;});const ready=await readiness;res.status(ready?200:503).json({status:ready?'ready':'unavailable'});}catch{res.status(503).json({status:'unavailable'});}});
app.use('/webhooks/razorpay',billingWebhook);
app.use('/api',async(req,res,next)=>{
  res.set('Cache-Control','no-store');
  if(req.get('sec-fetch-site')==='cross-site')throw new HttpError(403,'ORIGIN_REJECTED','Use the application from its configured address.');
  req.apiAttempt=await limit(req,'api-ip',req.ip,240);
  next();
});
app.use(['/api/companies/current/files','/api/companies/current/team/personnel/:employeeId/documents'],sameOrigin,express.json({limit:'3mb',strict:true}));
app.use(['/api/companies/current/enquiries/:id/quotations','/api/companies/current/quotations/:id','/api/companies/current/operations/orders','/api/companies/current/imports/preview','/api/platform/locations/import'],sameOrigin,express.json({limit:'48kb',strict:true}));
app.use(['/api/business/sia/transcribe','/api/companies/current/setup/sia/transcribe','/api/companies/current/sia/transcribe'],sameOrigin,express.json({limit:'2mb',strict:true}));
// Authenticate the one large JSON import before accepting the encoded file.
app.post('/api/companies/current/sia/documents',sameOrigin,sessionMiddleware,requireUser,csrfForApi,
  express.json({limit:'12mb',strict:true,inflate:false}));
app.use('/api',sameOrigin,express.json({limit:'16kb',strict:true}),
  (req,res,next)=>req.session===undefined?sessionMiddleware(req,res,next):next());
app.use('/api',(req,res,next)=>{const expected=req.get('x-account-id');if(expected&&expected!==req.session?.user_id)throw new HttpError(409,'ACCOUNT_CONTEXT_CHANGED','Your signed-in account changed. Refresh before submitting this form.');next();});
app.use('/api',csrfForApi,validateApiInput,apiRoutes);
app.use('/api',(req,res)=>res.status(404).json({error:{code:'NOT_FOUND',message:'API route not found.',requestId:req.requestId}}));
// The standalone test harness can still exercise the original document and asset URLs.
if (!process.env.MYSOLAR_SPLIT_API) {
  const {legacyAssets} = await import('./routes/legacy-assets.js');
  app.use(legacyAssets);
}
app.use(publicPages);
app.use(publishedWebsites);
app.use((req,res)=>res.status(404).type('text').send('Page not found.'));
app.use(errorHandler);
export function startServer({withMail=false}={}){
const controller=new AbortController();
let mailWorker;
if (process.env.NODE_ENV !== 'test' && process.env.SIA_VOICE_ENABLED !== 'false') {
  import('./sia/speech.js').then(({speechAvailable, ensureSpeechModel}) => {
    if (speechAvailable()) return ensureSpeechModel();
  }).catch(() => {
    console.warn('Voice replies are not ready. Run `npm run voice:download` to prepare the voice model.');
  });
}
const server=app.listen(config.port,process.env.API_HOST || (config.production?'0.0.0.0':'127.0.0.1'),()=>{
  if (assistant.enabled && assistant.adapter==='ummukulsu') sharedBrain.start();
  server.once('close',schedule());
  console.log(config.production
    ? `MY SOLAR listening on port ${config.port}`
    : `MY SOLAR (Express) ready at http://localhost:${config.port}`);
  if(withMail&&config.mailEnabled&&config.dataEncryptionKey){
    console.log('MY SOLAR mail worker started ('+config.mailTransport+')');
    mailWorker=runMailWorker({signal:controller.signal,quiet:true});
  }else if(withMail){
    console.warn('MY SOLAR mail worker disabled. Check mail settings and DATA_ENCRYPTION_KEY.');
  }else if(config.mailEnabled){
    console.log('MY SOLAR mail delivery requires a separate worker or --with-mail.');
  }
});
server.on('close',()=>sharedBrain.close());
server.requestTimeout=30000;
server.headersTimeout=15000;
function shutdown() {
  if(controller.signal.aborted)return;
  controller.abort();
  server.close(async()=>{await mailWorker;await pool.end();process.exit(0);});
  setTimeout(()=>process.exit(1),10000).unref();
}
process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
return server;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)startServer();
