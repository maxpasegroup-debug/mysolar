import {findChatLanguage} from './chat-languages.js';
import {conversationText,requestedLanguage,voiceConfirmations} from './voice-language.js';

// These are short, self-contained social turns. Longer requests, record
// lookups and actions must continue through the normal permission checks.
const social=[
  [/^(?:(?:what|which|how many) languages? (?:can|do) you (?:speak|know|understand|support)|can you speak (?:any )?other languages|are you multilingual|你会说哪些语言|你会几种语言)$/u,
    'You can ask me to switch languages. Try “Speak Malayalam”, “Reply in Chinese” or “Switch back to English”.',
    '可以用中文、英语或马拉雅拉姆语和我聊天。你想用哪种语言？',
    'മലയാളം, ഇംഗ്ലീഷ്, ചൈനീസ് തുടങ്ങി പല ഭാഷകളിൽ സംസാരിക്കാം. ഏത് ഭാഷയാണ് ഇഷ്ടം?', 'languages'],
  [/^(?:can we (?:just )?(?:chat|talk)(?: for a (?:bit|minute|while))?|can i (?:talk to you|ask you (?:a question|something))|can you (?:talk|chat)(?: (?:with|to) me)?|are you (?:there|online|free|available)|you there|在吗|可以聊聊吗)$/u,
    'Of course. I’m here. What’s on your mind?', '我在。你想聊什么？', 'ഞാനിവിടെയുണ്ട്. എന്താണ് പറയാനുള്ളത്?'],
  [/^(?:can you (?:hear|understand) me(?: (?:now|clearly))?|did you (?:hear|get) (?:me|that)|听得到吗|你能听到我吗)$/u,
    'Your message came through. What would you like to ask?', '我收到你的消息了。你想问什么？', 'നിങ്ങളുടെ സന്ദേശം കിട്ടി. എന്താണ് ചോദിക്കാനുള്ളത്?'],
  [/^(?:what(?:'s| is|s) up|what are you (?:up to|doing)(?: now| right now)?|what do you do for fun|你在做什么|你在干嘛)$/u,
    'I’m here chatting with you. How’s your day going?', '我在和你聊天呀。今天过得怎么样？', 'ഞാൻ നിങ്ങളോട് സംസാരിക്കുകയാണ്. ഇന്നത്തെ ദിവസം എങ്ങനെയുണ്ട്?'],
  [/^(?:how(?:'s| is|s) (?:it going|your day(?: going)?|everything)|how (?:have you been|was your day)|are you (?:ok|okay|doing well)|and you|what about you|今天过得怎么样)$/u,
    'I’m doing well, thanks for asking. How about you?', '我很好，谢谢！你呢？', 'സുഖം, നന്ദി! നിങ്ങൾക്കോ?'],
  [/^(?:where (?:are you from|do you live|are you based)|where is your home|你来自哪里|你住在哪里)$/u,
    'I’m an AI assistant built by the MY SOLAR team. I don’t have a hometown. Where are you from?',
    '我是 MY SOLAR 团队开发的 AI 助手，没有自己的家乡。你来自哪里？',
    'മൈ സോളാർ ടീം തയ്യാറാക്കിയ എഐ സഹായിയാണ് ഞാൻ. എനിക്ക് സ്വന്തമായി ഒരു നാടില്ല. നിങ്ങളുടെ നാട് എവിടെയാണ്?'],
  [/^(?:how old are you|what(?:'s| is) your age|when (?:were you born|is your birthday)|你多大了)$/u,
    'I’m an AI, so I don’t have a human age or a birthday.', '我是 AI，没有人类的年龄或生日。', 'ഞാൻ എഐ ആയതിനാൽ മനുഷ്യരെപ്പോലെ പ്രായമോ ജന്മദിനമോ ഇല്ല.'],
  [/^(?:nice to (?:meet|talk to) you|pleased to meet you|很高兴认识你)$/u,
    'Nice to meet you too! What would you like to talk about?', '我也很高兴认识你！', 'നിങ്ങളെ പരിചയപ്പെട്ടതിൽ എനിക്കും സന്തോഷം!'],
  [/^(?:i(?:'m| am) (?:not (?:good|great|okay|fine)|sad|upset|tired|having a (?:bad|rough) day)|not (?:good|great|so good)|bad day|今天不太好)$/u,
    'I’m sorry it’s been tough. Want to tell me what happened?', '听起来今天不太顺利。愿意说说发生了什么吗？', 'കേട്ടതിൽ വിഷമമുണ്ട്. എന്താണ് സംഭവിച്ചതെന്ന് പറയാമോ?']
];

const chinese=[
  [/^(?:say something(?: in chinese)?|give me an example|yes|sure|好|可以)$/u,'你好，很高兴认识你！你今天过得怎么样？'],
  [/^(?:你好呀?|您好|嗨|早上好|晚上好|hi+|hello+|hey|good (?:morning|evening))$/u,'你好！我是 Ummukulsu。今天想聊什么？'],
  [/^(?:你好[吗嗎]|最近怎么样|你怎么样|你还好吗|how (?:are|r) you(?: doing)?(?: today)?)$/u,'我很好，谢谢你的关心！你今天过得怎么样？'],
  [/^(?:你是谁|你是誰|你叫什么名字|你叫什麼名字|who are you|what(?:'s| is) your name)$/u,'我是 Ummukulsu，MY SOLAR 的 AI 助手。'],
  [/^(?:你会做什么|你能做什么|你能帮我什么|what can you do|how can you help me)$/u,'我可以解释太阳能设备的工作原理，帮你比较报价，也可以一起梳理安装步骤。'],
  [/^(?:我很好|挺好的|还好|i(?:'m| am) (?:fine|good|great)|good|fine)$/u,'很高兴听到你这么说！今天有什么想聊的吗？'],
  [/^(?:谢谢你?|謝謝你?|感谢|thanks|thank you)$/u,'不客气！'],
  [/^(?:再见|再見|bye|goodbye)$/u,'再见，下次聊！']
];

export function conversationReply(prompt,{language,subject}={}) {
  if (prompt.length>180) return null;
  const phrase=conversationText(prompt);
  if (/^(?:say (?:something|hello|hi)|how (?:do|would) you say (?:hello|hi)) in (?:mandarin|chinese)$/u.test(phrase))
    return {text:'你好！(Nǐ hǎo!) That means “Hello!”',subject:'phrase'};
  const code=requestedLanguage(prompt,subject==='languages');
  if (code) {
    if (Object.hasOwn(voiceConfirmations,code))
      return {text:voiceConfirmations[code],language:code,subject:'languages'};
    return {text:`I can try translating a message into ${findChatLanguage(code).name}. What would you like to say?`,subject:'languages'};
  }
  const zh=language==='zh' || language==='zh-Hant' || /\p{Script=Han}/u.test(phrase);
  if (zh) {
    if (subject==='languages' && /^(?:what (?:does|did) that mean|what did you say|translate that)$/u.test(phrase))
      return {text:'I said, “Of course! We can chat in Chinese. What would you like to talk about?”',subject:'conversation'};
    const reply=chinese.find(([pattern])=>pattern.test(phrase));
    if (reply) return {text:reply[1],subject:'conversation'};
  }
  for (const [pattern,en,cn,ml,topic] of social) {
    if (pattern.test(phrase)) return {text:zh ? cn : language==='ml' ? ml : en,subject:topic || 'conversation'};
  }
  return null;
}
