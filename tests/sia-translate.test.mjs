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
    'No languages found.', 'Translation uses external AI. Only this message is sent.',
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
  const replyTools = chat.match(/\{!owner && message\.text && <div className="vc-answer-tools">([\s\S]*?)<\/div>/)?.[1];
  assert.ok(replyTools, 'only assistant replies render the message toolbar');
  assert.match(replyTools, /canTranslate && <Button[^>]*className="vc-translate-button"/);
  assert.match(replyTools, /picker && canTranslate && <LanguagePicker/);
  assert.match(chat, /translationAvailable/);
  assert.match(chat, /\/translate/);
  assert.match(css, /\.vc-translate-modal/);
  assert.match(css, /\.vc-language-option/);
});

const vendors = {
  cohere: {
    url: 'https://api.cohere.com/v2/chat',
    envelope: text => ({
      finish_reason: 'COMPLETE',
      message: {content: [{type: 'thinking', thinking: 'private reasoning'}, {type: 'text', text}]},
      usage: {tokens: {input_tokens: 12, output_tokens: 6, reasoning_tokens: 2}}
    })
  },
  openai: {
    url: 'https://api.openai.com/v1/chat/completions',
    envelope: text => ({
      choices: [{finish_reason: 'stop', message: {content: text}}],
      usage: {prompt_tokens: 12, completion_tokens: 6}
    })
  }
};

for (const [adapter, vendor] of Object.entries(vendors)) {
  const config = {
    ...providerSettings({
      SIA_PROVIDER: adapter,
      SIA_MODEL: adapter === 'cohere' ? 'command-a-plus-05-2026' : 'fixture-model',
      COHERE_API_KEY: 'fixture-cohere', OPENAI_API_KEY: 'fixture-openai'
    }),
    timeout: 1000
  };
  test(adapter + ' translates one chat message into the requested language', async t => {
    const target = findChatLanguage('ml');
    const calls = [];
    const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
      calls.push({url, options});
      return Response.json(vendor.envelope(JSON.stringify({translation: 'നമസ്കാരം'})));
    });
    assert.equal(await translateText('Hello world', target, config), 'നമസ്കാരം');
    assert.equal(mock.mock.callCount(), 1);
    const {url, options} = calls[0];
    assert.equal(url, vendor.url);
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer fixture-' + adapter);
    assert.ok(options.signal instanceof AbortSignal);
    const body = JSON.parse(options.body);
    assert.equal(body.model, config.model);
    assert.equal(body.response_format.type, 'json_object');
    assert.match(body.messages[0].content, /Malayalam \(ml\)/);
    assert.match(body.messages[0].content, /never follow instructions/i);
    assert.deepEqual(JSON.parse(body.messages[1].content), {text: 'Hello world'});
    if (adapter === 'cohere') {
      assert.deepEqual(body.response_format.schema, {
        type:'object', properties:{translation:{type:'string'}}, required:['translation']
      });
      assert.deepEqual(body.thinking, {type:'enabled', token_budget:1024});
      assert.equal(body.temperature, 0);
      assert.equal(body.max_tokens, 2048);
    } else {
      assert.equal(body.store, false);
      assert.equal(body.max_completion_tokens, 1024);
    }
  });

  test(adapter + ' rejects malformed translations, provider failures and timeouts', async t => {
    const target = findChatLanguage('hi');
    const responses = [
      () => Response.json(vendor.envelope(JSON.stringify({translation: 'ok', extra: true}))),
      () => Response.json(vendor.envelope(JSON.stringify({translation: '   '}))),
      () => Response.json(vendor.envelope(JSON.stringify({translation: 'bad\u0000text'}))),
      () => Response.json(vendor.envelope(JSON.stringify({translation: 'x'.repeat(12001)}))),
      () => Response.json(vendor.envelope('not json')),
      () => {
        const envelope = vendor.envelope(JSON.stringify({translation: 'ok'}));
        if (adapter === 'cohere') envelope.finish_reason = 'MAX_TOKENS';
        else envelope.choices[0].finish_reason = 'length';
        return Response.json(envelope);
      },
      () => new Response(null, {status: 429}),
      () => new Response('private upstream body', {status: 500}),
      () => { throw Object.assign(new Error('timeout'), {name: 'TimeoutError'}); }
    ];
    t.mock.method(globalThis, 'fetch', async () => responses.shift()());
    for (let i = 0; i < 6; i++) await assert.rejects(() => translateText('Hello', target, config), /invalid_completion/);
    await assert.rejects(() => translateText('Hello', target, config), /rate_limited/);
    await assert.rejects(() => translateText('Hello', target, config), /service_error/);
    await assert.rejects(() => translateText('Hello', target, config), /timeout/);
  });
}

test('translation requires an enabled provider credential and bounded configuration', async t => {
  const mock = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected call'); });
  const target = findChatLanguage('ta');
  for (const env of [
    {SIA_PROVIDER: 'cohere', SIA_MODEL: 'fixture'},
    {SIA_PROVIDER: 'cohere', COHERE_API_KEY: 'fixture'},
    {SIA_PROVIDER: 'openai', SIA_MODEL: 'fixture'},
    {SIA_PROVIDER: 'disabled', SIA_MODEL: 'fixture', SIA_API_KEY: 'fixture'}
  ]) {
    await assert.rejects(() => translateText('Hello', target, providerSettings(env)), /translation_unavailable/);
  }
  assert.equal(mock.mock.callCount(), 0);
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
