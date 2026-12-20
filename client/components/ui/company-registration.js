import {listingAreasMaxLength} from '../../../shared/listing-areas.js';
// The existing registration, setup and review APIs retain ownership of each transition.
export const steps=['Account','Verify','Company','Location','Listing','Products','Team','Review'];
export function initialDraft(saved,user) {
  const fields=saved?.fields||{};
  return {
    flowVersion:3,step:saved?.flowVersion===3?saved.step:0,
    fields:{
      operationKey:crypto.randomUUID(),name:'',email:user.email,contactPerson:user.name,
      legalName:fields.name||'',businessPreset:'',language:'en',website:'',
      emergencyContact:'',whatsapp:'',countryCode:'IN',state:'',district:'',districtOther:'',
      address:'',pin:'',listingDescription:'',logoUrl:'',serviceAreas:'',otherProducts:'',
      ...fields
    },
    products:saved?.products||[],team:saved?.team||[],listingServices:saved?.listingServices||[],
    marketplaceRequested:saved?.marketplaceRequested??false
  };
}
export function areas(text){
  return [...new Set(text.split(/[,\n]/).map(area=>area.trim()).filter(Boolean))];
}
export function checkStep(draft,step) {
  const f=draft.fields;
  const phone=value=>/^\+?[\d ()-]{7,24}$/.test(value)&&/^\d{7,15}$/.test(value.replace(/\D/g,''));
  if(step===0){
    if(!f.name.trim()||!f.legalName.trim()||!f.contactPerson.trim()||!f.businessPreset)return 'Complete the company details and choose a business type.';
    if(!phone(f.emergencyContact)||f.whatsapp&&!phone(f.whatsapp))return 'Enter a valid business phone and check the optional WhatsApp number.';
    if(f.website){
      try{
        const url=new URL(f.website);
        if(url.protocol!=='https:'||url.port||url.username||url.password)throw Error();
      }catch{return 'Enter a complete HTTPS website address.';}
    }
  }
  if(step===1){
    if(!f.address.trim()||!f.state||!f.district||f.district==='__other__'&&!f.districtOther.trim())return 'Enter your address, state and district.';
    if(!/^[1-9]\d{5}$/.test(f.pin))return 'Enter a six-digit Indian postal PIN.';
  }
  if(step===2){
    if(!f.listingDescription.trim()||!draft.listingServices.length)return 'Describe the company and select at least one service.';
    const locations=areas(f.serviceAreas);
    if(!locations.length||locations.some(v=>v.length>100))return 'Add at least one service area, up to 100 characters each.';
    if(locations.join(',').length>listingAreasMaxLength)return 'The service areas exceed the listing field length.';
  }
  if(step===3&&!draft.products.length&&!f.otherProducts.trim())return 'Choose at least one product or describe another product.';
  if(step===4){
    if(draft.team.some(row=>!Number.isInteger(row.count)||row.count<1||row.count>100))return 'Enter 1–100 people per selected role.';
    if(draft.team.reduce((sum,row)=>sum+row.count,0)>250)return 'Plan up to 250 positions.';
  }
}
export async function submitRegistration(account,draft,progress) {
  const f=draft.fields;
  const district=f.district==='__other__'?f.districtOther.trim():f.district;
  const businessPreset=f.businessPreset;
  const businessType=window.Workspace.presetTypes[businessPreset];
  const workspacePlan={
    emergencyContact:f.emergencyContact,whatsapp:f.whatsapp||f.emergencyContact,website:f.website,
    products:draft.products,otherProducts:f.otherProducts,team:draft.team.map(({role,count})=>({role,count}))
  };
  const publicListing={
    publicName:f.name,description:f.listingDescription,logoUrl:f.logoUrl,services:draft.listingServices,
    areas:areas(f.serviceAreas),contactMethod:'email',marketplaceRequested:draft.marketplaceRequested
  };
  const location={state:f.state,countryCode:'IN',district};
  if(!progress.id){
    const {company}=await account.api('/companies','POST',{
      operationKey:f.operationKey,name:f.name,city:district,email:f.email,phone:f.emergencyContact,
      ...location,businessType,businessPreset,workspacePlan,publicListing
    });
    progress.id=company.id;
  }
  await account.refresh({deferRender:true});
  if(account.activeCompany?.id!==progress.id||account.activeCompany.role!=='owner')
    throw new Error('Your company selection changed. Open the saved company from Home.');
  const current=(path,method,body)=>{
    if(account.activeCompany?.id!==progress.id)throw new Error('The selected company changed. Reopen company setup.');
    return account.api('/companies/current/'+path,method,body);
  };
  const {company,brand,onboarding}=await current('setup');
  if(company.lifecycle==='pending_review')return;
  if(!['draft','onboarding'].includes(company.lifecycle))throw new Error('Open the saved company to check its review status.');
  if(progress.revision!=null && progress.revision!==company.revision)
    throw new Error('The company changed. Check the saved details in Company setup before submitting.');
  progress.revision=company.revision;
  if(!onboarding.profile_saved_at){
    const result=await current('onboarding/profile','PUT',{
      revision:progress.revision,legalName:f.legalName,displayName:f.name,businessPreset,businessType,
      contactPerson:f.contactPerson,email:f.email,phone:f.emergencyContact,address:f.address,...location,
      pin:f.pin,language:f.language,website:f.website
    });
    progress.revision=result.revision;
  }
  if(!brand.public_email){
    const result=await current('branding','PUT',{
      revision:progress.revision,publicName:f.name,logoUrl:f.logoUrl,description:f.listingDescription,
      email:f.email,phone:'',primary:brand.primary_color,secondary:brand.secondary_color,
      accent:brand.accent_color,welcome:brand.welcome_text,appearance:brand.appearance,requestedDomain:brand.requested_domain
    });
    progress.revision=result.revision;
  }
  await current('onboarding/submit','POST',{revision:progress.revision});
  await account.refresh({deferRender:true});
}
