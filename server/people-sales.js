import * as c from './operations/core.js';
import * as controller from './controllers/business/people-sales.js';
export { peopleData, salesPolicy } from './models/business/people-sales.js';
export { pipelineInput } from './controllers/business/people-sales.js';

export const peopleSales=c.router();
export async function validateRoleProfile(db,company,base,id){if(!id)return null;c.v.uuid(id);if(base==='owner'||!(await db.query('SELECT 1 FROM company_role_profiles WHERE id=$1 AND company_id=$2 AND base_role=$3 AND active',[id,company,base])).rowCount)throw c.badInput('Choose an active company profile matching the selected staff role.');return id;}
peopleSales.get('/',controller.getPeopleSales);
peopleSales.post('/teams',controller.postTeams);
peopleSales.post('/profiles',controller.postProfiles);
peopleSales.post('/people/:id',controller.postPeopleById);
peopleSales.post('/policy',controller.postPolicy);
peopleSales.post('/people/:id/departure/preview',controller.postPeopleByIdDeparturePreview);
peopleSales.post('/people/:id/departure',controller.postPeopleByIdDeparture);
