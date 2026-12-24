import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {sharedBrain} from '../server/sia/brain.js';

test('V-CEO owner imports a datasheet, follows a source and removes it on mobile',{
  skip:!process.env.TEST_DATABASE_URL||!process.env.VCEO_CHAT_BROWSER,timeout:120000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  const real=process.env.UMMUKULSU_WRITER_TEST==='1';
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_PROVIDER:'ummukulsu',UMMUKULSU_LOCAL_LLM:String(real),SIA_TIMEOUT_MS:'20000'});
  if(real){sharedBrain.start();t.after(()=>sharedBrain.close());}
  const {go,js,as,press,click,shot,type,wd}=await workspaceBrowser(t,{webPort,api:await app.start(),artifactDirectory:'.verification/documents'});
  const a=app.client();await a.register('docs-browser');await a.createCompany('docs-browser');
  await as(a);await go('/distributor/vceo?view=documents');
  const contains=word=>waitFor(()=>js("return document.querySelector('.vc-docs')?.textContent.includes(arguments[0])",word),word,24000);
  try{
    await contains('Start with a document');
    await shot('library');
    await js(`const input=document.querySelector('.vc-docs input[type=file]');
      const files=new DataTransfer();
      files.items.add(new File(['Model,Power (W),Warranty\\nSunstar,580,25 years\\nNova,440,20 years\\n'],
        'Solar modules.csv',{type:'text/csv'}));
      input.files=files.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));`);
    await press('Upload','.vc-docs ');
    await contains('Ready for questions');
    await type('.vc-docs textarea','What is the warranty for the Sunstar module?');
    if(real)await waitFor(()=>sharedBrain.writerReady,'local writer',65000);
    await press('Ask','.vc-docs ');
    if(real){
      await contains('Answer with sources');
      assert.ok(await js("return document.querySelector('.vc-doc-answer > p')?.innerText.includes('25 years')"));
      await click('.vc-doc-cite');
    }else{
      await contains('Matching passages');
      assert.ok(await js("return !document.querySelector('.vc-doc-answer > p, .vc-doc-cite')"));
      await click('.vc-doc-source button');
    }
    await waitFor(()=>js("return document.querySelector('.vc-doc-source blockquote:not([hidden])')?.textContent.includes('Sunstar')"),'source');
    assert.ok(await js("return document.querySelector('.vc-doc-source').innerText.includes('Row 2')"));
    await shot('answer');
    await wd('POST','/window/rect',{width:405,height:860});
    assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth+1'));
    await shot('mobile');
    await click('.vc-doc-remove');
    await press('Delete','.vc-doc-confirm ');
    await contains('Start with a document');
    assert.equal((await app.db.query('SELECT 1 FROM executive_passages')).rowCount,0);
  }catch(error){
    await shot('failure').catch(()=>{});
    console.log(await js("return document.body.innerText.slice(0,850)"));
    throw error;
  }
});
