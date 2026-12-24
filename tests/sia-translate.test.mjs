import {sharedBrain} from '../server/sia/brain.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {CHAT_LANGUAGES, findChatLanguage, searchChatLanguages} from '../shared/chat-languages.js';
import {providerSettings} from '../server/sia/config.js';
import {translateText} from '../server/sia/provider.js';
import {vceoCopy} from '../client/components/ui/vceo-copy.js';

const ISO_639_1 = 'aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu'.split(' ');

test('chat translation catalogue covers every ISO 639-1 language plus regional variants', () => {
  const codes = CHAT_LANGUAGES.map(language => language.code);
  assert.equal(new Set(codes).size, codes.length);
  assert.ok(CHAT_LANGUAGES.length >= 320);
  for (const code of ISO_639_1) assert.ok(codes.includes(code), 'missing ISO 639-1 language ' + code);
  for (const code of ['zh-Hant', 'fil', 'ceb', 'bho', 'doi', 'kok', 'mai', 'mni', 'sat', 'brx', 'tcy', 'yue', 'bgc']) {
    assert.ok(codes.includes(code), 'missing regional language ' + code);
  }
  for (const language of CHAT_LANGUAGES) {
    assert.ok(language.name.trim() && language.native.trim() && language.code.trim());
  }
  assert.deepEqual(CHAT_LANGUAGES.map(language => language.name), [...CHAT_LANGUAGES.map(language => language.name)].sort((a, b) => a.localeCompare(b)));
  assert.equal(findChatLanguage('ML').name, 'Malayalam');
  assert.equal(findChatLanguage('  zh-hant  ').code, 'zh-Hant');
  assert.equal(findChatLanguage('not-a-language'), undefined);
  assert.equal(findChatLanguage(42), undefined);
});

test('language search finds native names, accented names and exact codes before partial matches', () => {
  for (const [query,code] of [
    ['  AR ','ar'], ['Tamil','ta'], ['മലയാളം','ml'], ['espanol','es'], ['francais','fr'],
    ['ತುಳು','tcy'], ['粵語','yue'], ['ZH-hant','zh-Hant'], ['Português (Brasil)','pt-BR']
  ]) {
    assert.equal(searchChatLanguages(query)[0]?.code,code,query);
  }
  assert.deepEqual(searchChatLanguages('   '),CHAT_LANGUAGES);
  assert.deepEqual(searchChatLanguages('no-such-name'),[]);
});

test('chat translate UI and copy cover the button, picker and every interface language', () => {
  const keys = [
    'Translate', 'Translating…', 'Translate message', 'Search languages', 'Languages',
    'No languages found.', 'Only this message is translated.',
    'Translated to {language}', 'Show original', 'Show translation', 'Close',
    'Couldn’t translate this message. Please try again.'
  ];
  const interfaceLanguages = ['hi', 'ml', 'ta', 'te', 'kn', 'bn', 'mr', 'gu', 'or', 'pa', 'as', 'ur'];
  for (const key of keys) {
    assert.ok(vceoCopy[key], 'missing copy key ' + key);
    for (const language of interfaceLanguages) {
      assert.ok(vceoCopy[key][language]?.trim(), 'missing ' + language + ' for ' + key);
      assert.notEqual(vceoCopy[key][language], key);
    }
  }
  assert.equal(vceoCopy['Translated to {language}']['ml'].match(/\{language\}/g)?.length, 1);
  const root = new URL('../', import.meta.url);
  const chat = readFileSync(new URL('client/components/ui/vceo-chat.jsx', root), 'utf8');
  const css = readFileSync(new URL('client/components/ui/vceo-chat.css', root), 'utf8');
  assert.match(chat, /searchChatLanguages\(query\)/);
  assert.match(chat, /function LanguagePicker\(/);
  assert.match(chat, /const generated = !owner && message\.provider==='ummukulsu'/);
  const replyTools = chat.match(/\{generated && message\.text && <div className="vc-answer-tools">([\s\S]*?)<\/div>/)?.[1];
  assert.ok(replyTools, 'only assistant replies render the message toolbar');
  assert.match(replyTools, /canTranslate && <Button[^>]*className="vc-translate-button"/);
  assert.match(replyTools, /picker && canTranslate && <LanguagePicker/);
  assert.match(chat, /translationAvailable/);
  assert.match(chat, /\/translate/);
  assert.match(css, /\.vc-translate-modal/);
  assert.match(css, /\.vc-language-option/);
});

const config=providerSettings({SIA_PROVIDER:'ummukulsu'});
const target=findChatLanguage('ml');

test('translation carries only the chosen message to the local helper',async t=>{
  const http=t.mock.method(globalThis,'fetch',()=>assert.fail('Unexpected network call'));
  const local=t.mock.method(sharedBrain,'respond',async body=>{
    assert.deepEqual(JSON.parse(body),{mode:'translate',model:config.model,text:'Hello world',language:'Malayalam',code:'ml'});
    return {translation:'നമസ്കാരം'};
  });
  assert.equal(await translateText('Hello world',target,config),'നമസ്കാരം');
  assert.equal(local.mock.callCount(),1);
  assert.equal(http.mock.callCount(),0);
});

test('rejects invented figures, malformed responses and timeouts',async t=>{
  let result;
  t.mock.method(sharedBrain,'respond',async()=>{if(result instanceof Error)throw result;return result;});
  for(result of [undefined,[],{}, {translation:' '},{translation:'<b>Hello</b>'},{translation:'x',extra:true},
      {translation:'തുക INR 991'},{translation:'തുക'},{translation:'Amount INR 990'},{translation:'a'.repeat(13000)}])
    await assert.rejects(()=>translateText('INR 990',target,config),/invalid_translation/);
  result={translation:'തുക ₹990'};
  assert.equal(await translateText('INR 990',target,config),'തുക ₹990');
  result={translation:'7, 3 ഘട്ടങ്ങൾ [1]'};
  await assert.rejects(()=>translateText('3 of 7 steps [1]',target,config),/invalid_translation/);
  for(result of [new Error('rate_limited'),new Error('service_error'),new DOMException('timeout','TimeoutError')])
    await assert.rejects(()=>translateText('Hello',target,config),/rate_limited|service_error|timeout/);
});

test('the local Malayalam model translates long replies and preserves price, capacity and sources',{
  skip:process.env.UMMUKULSU_WRITER_TEST!=='1',timeout:60000
},async t=>{
  const saved=process.env.UMMUKULSU_LOCAL_LLM;
  process.env.UMMUKULSU_LOCAL_LLM='true';
  t.after(()=>{
    sharedBrain.close();
    if(saved===undefined) delete process.env.UMMUKULSU_LOCAL_LLM;
    else process.env.UMMUKULSU_LOCAL_LLM=saved;
  });
  const source='Solar panels convert sunlight into electricity.\n'.repeat(30)+
    '\n• The installation costs ₹1,20,000. [1]\n• The system capacity is 3 kW. [2]';
  const translated=await translateText(source,target,{...config,timeout:25000});
  const lines=translated.split('\n');
  assert.equal(lines.length,33);
  for(const line of lines.slice(0,30)) assert.match(line,/\p{Script=Malayalam}{3,}/u);
  assert.equal(lines[30],'');
  assert.match(lines[31],/^• .*₹1,20,000.*\[1\]$/);
  assert.match(lines[32],/^• .*3 kW.*\[2\]$/);
  assert.equal(await translateText(translated,target,config),translated);
  const greeting=await translateText("Welcome back to MY SOLAR! I’m Ummukulsu. How can I help you today?",target,config);
  assert.match(greeting,/MY SOLAR.*Ummukulsu/u);
  const price=await translateText('The quotation is ₹1,20,000. Your discount is 10%. [2]',target,config);
  assert.match(price,/₹1,20,000.*10%.*\[2\]/u);
});

test('translation requires the local helper and bounded configuration',async t=>{
  const mock=t.mock.method(sharedBrain,'respond',()=>assert.fail('No inference expected'));
  for(const adapter of ['disabled','other','unknown'])
    await assert.rejects(()=>translateText('Hello',target,providerSettings({SIA_PROVIDER:adapter})),/service_error/);
  assert.equal(mock.mock.callCount(),0);
  const root = new URL('../', import.meta.url);
  const read = overrides => spawnSync(process.execPath, ['--input-type=module', '-e',
    "import {settings} from './server/sia/config.js'; console.log(JSON.stringify(settings))"], {
    cwd: root, env: {...process.env, ...overrides}, encoding: 'utf8', windowsHide: true
  });
  const configured = read({SIA_TRANSLATE_PER_MINUTE: '12', SIA_TRANSLATE_MAX_CHARS: '4000'});
  assert.equal(configured.status, 0);
  assert.equal(JSON.parse(configured.stdout).translatePerMinute, 12);
  assert.equal(JSON.parse(configured.stdout).translateMaxChars, 4000);
  assert.notEqual(read({SIA_TRANSLATE_PER_MINUTE: '0'}).status, 0);
  assert.notEqual(read({SIA_TRANSLATE_MAX_CHARS: '99999'}).status, 0);
});
