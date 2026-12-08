import * as c from './core.js';
import * as controller from '../controllers/operations/installation.js';
import { installationState } from '../models/operations/installation.js';
export { installationState } from '../models/operations/installation.js';

export async function installationGate(db,ctx,p,code,status){
 if(!['done','not_applicable'].includes(status)&&!(code==='installation'&&status==='in_progress'))return;
 const s=await installationState(db,ctx,p);
 if(code==='survey'&&status==='done'&&!s.survey)throw c.fail('Record the actual site survey observations first.');
 if(code==='materials'&&!s.materialsReady)throw c.fail('Record and satisfy the material plan, or document external/no-material scope.');
 if(code==='schedule'&&!s.scheduleReady)throw c.fail('Record the confirmed schedule window and assign an active field-capable crew.');
 if(['installation','completion'].includes(code)){
  if(!s.approved)throw c.fail('Installation readiness needs current survey, crew, schedule, materials, required safety/technical checks and explicit manager approval.');
  if((await db.query("SELECT 1 WHERE $1::date>(now() AT TIME ZONE 'Asia/Kolkata')::date",[s.control.window_start])).rowCount)throw c.fail('The recorded installation start date is in the future.');
  if(status==='done'&&s.control.materials_mode==='stock'&&!s.materials.every(m=>m.issued))throw c.fail('Record project consumption of all required materials before completing installation. A reservation alone is not consumption.');
 }
 if(code==='completion'&&s.reservations.some(r=>BigInt(r.remaining_milli)>0n))throw c.fail('Release unused material reservations before closing the project.');
 const groups=code==='completion'?['commissioning','handover']:['commissioning','handover'].includes(code)?[code]:[];
 if(s.checks.some(x=>x.required&&groups.includes(x.category)&&(!['pass','not_applicable'].includes(x.outcome)||!x.evidence_reference)))throw c.fail('Complete the configured '+groups.join(' and ')+' checks with supporting records.');
}
export const installation=c.router();
installation.post('/projects/:id/installation/control',controller.postProjectsByIdInstallationControl);
installation.post('/projects/:id/installation/checks',controller.postProjectsByIdInstallationChecks);
installation.post('/projects/:id/installation/checks/:checkId',controller.postProjectsByIdInstallationChecksByCheckId);
installation.post('/projects/:id/installation/approve',controller.postProjectsByIdInstallationApprove);
installation.post('/projects/:id/utility',controller.postProjectsByIdUtility);
