// Keep the model's company-specific sentences intact. Choose a complete, localised
// closing that fits the same character count as the registration textarea.
const endings={
  English:[
    ['Contact us','Get in touch','Contact our team','Send us a message','Send us an enquiry','Get in touch with us'],
    ['to discuss your solar project.','to discuss your requirements.','to explore your options.',
      'for details.','for more details.','to discuss your project.','to find out more.',
      'to ask about availability and pricing.','to discuss your requirements and request a quote.',
      'to discuss the right equipment for your project and request a detailed quote.'],
    ['','Share your location.','Tell us what you need.','Include your location and the size of the system you have in mind.',
      'Share your location and your energy needs.','Tell us about your site and your energy needs.',
      'Please include your location, energy needs and preferred timeline.',
      'It helps to include your site location, estimated power needs and preferred timeline.',
      'Please tell us where the project is located, how much power you need and when you plan to get started.',
      'Include your site location, your typical monthly electricity use and the date you would like to start the project.'],
    ['','For an upgrade, mention your existing equipment.',
      'For an upgrade, include the details of your current setup.',
      'If you already have a solar system, let us know which equipment you use.',
      'If you are expanding an existing system, include the make and model of your current equipment.',
      'For an upgrade, the capacity of your existing system and the model of your inverter are useful details to share.']
  ],
  Malayalam:[
    ['നിങ്ങളുടെ സോളാർ പദ്ധതിയെക്കുറിച്ച് സംസാരിക്കാൻ','കൂടുതൽ വിവരങ്ങൾക്ക്','കൂടുതൽ അറിയാൻ',
      'വിശദവിവരങ്ങൾക്ക്','വിലയും ലഭ്യതയും അറിയാൻ','നിങ്ങളുടെ ആവശ്യങ്ങൾ ചർച്ച ചെയ്യാൻ',
      'നിങ്ങളുടെ പദ്ധതിക്ക് അനുയോജ്യമായ ഉപകരണങ്ങളുടെ വിലയും ലഭ്യതയും അറിയാൻ'],
    ['ഞങ്ങളെ ബന്ധപ്പെടാം.','ഞങ്ങളെ ബന്ധപ്പെടൂ.','ഞങ്ങളെ ബന്ധപ്പെടുക.','സന്ദേശം അയക്കാം.','ഞങ്ങൾക്ക് സന്ദേശം അയക്കൂ.','ഞങ്ങളുടെ ടീമിനെ ബന്ധപ്പെടാം.'],
    ['','സ്ഥലവും അറിയിക്കൂ.','നിങ്ങളുടെ ആവശ്യങ്ങൾ അറിയിക്കൂ.','നിങ്ങളുടെ സ്ഥലവും വൈദ്യുതി ആവശ്യവും അറിയിക്കൂ.','സ്ഥലവും ആവശ്യമായ ശേഷിയും അറിയിക്കുമല്ലോ.',
      'സ്ഥലവും പ്രതിമാസ വൈദ്യുതി ഉപയോഗവും അറിയിക്കുന്നത് സഹായകരമാകും.',
      'സ്ഥലം, പ്രതിമാസ വൈദ്യുതി ഉപയോഗം, പദ്ധതി തുടങ്ങാൻ ഉദ്ദേശിക്കുന്ന സമയം എന്നിവ അറിയിക്കുമല്ലോ.',
      'പദ്ധതി എവിടെയാണ്, പ്രതിമാസം എത്ര യൂണിറ്റ് വൈദ്യുതി ഉപയോഗിക്കുന്നു എന്നീ വിവരങ്ങളും പങ്കുവയ്ക്കാം.',
      'നിങ്ങളുടെ സ്ഥലം, പ്രതിമാസം ഉപയോഗിക്കുന്ന വൈദ്യുതിയുടെ അളവ്, പദ്ധതി ആരംഭിക്കാൻ ഉദ്ദേശിക്കുന്ന സമയം എന്നിവ അറിയിക്കുന്നത് സഹായകരമാകും.'],
    ['','നിലവിൽ ഉപയോഗിക്കുന്ന ഉപകരണങ്ങളുടെ വിവരങ്ങളും നൽകാം.',
      'നിലവിൽ സോളാർ സംവിധാനം ഉണ്ടെങ്കിൽ അതിന്റെ ശേഷിയും അറിയിക്കാം.',
      'നിലവിലുള്ള സോളാർ സംവിധാനം വിപുലീകരിക്കാനാണ് ഉദ്ദേശിക്കുന്നതെങ്കിൽ ഉപകരണങ്ങളുടെ മോഡലും അറിയിക്കാം.',
      'നിലവിലുള്ള സംവിധാനത്തിന്റെ ശേഷി കൂട്ടാനാണെങ്കിൽ സോളാർ പാനലുകളുടെയും ഇൻവെർട്ടറിന്റെയും വിവരങ്ങളും നൽകാം.']
  ],
  Tamil:[
    ['உங்கள் சூரிய மின்சாரத் திட்டம் குறித்து பேச','மேலும் அறிய','மேலும் விவரங்களுக்கு','விவரங்களுக்கு','கூடுதல் விவரங்களுக்கு',
      'விலை மற்றும் கிடைக்கும் விவரங்களை அறிய','உங்கள் தேவைகளைப் பற்றி பேச',
      'உங்கள் திட்டத்திற்குப் பொருத்தமான சாதனங்கள் மற்றும் அவற்றின் விலை பற்றிய விவரங்களுக்கு'],
    ['எங்களைத் தொடர்புகொள்ளுங்கள்.','எங்களை அணுகலாம்.','எங்களைத் தொடர்புகொள்ளலாம்.','செய்தி அனுப்பலாம்.','எங்களுக்குச் செய்தி அனுப்புங்கள்.','எங்கள் குழுவைத் தொடர்பு கொள்ளலாம்.'],
    ['','உங்கள் ஊரைக் குறிப்பிடுங்கள்.','உங்கள் தேவையைத் தெரிவிக்கவும்.','உங்கள் மின் தேவையை விளக்குங்கள்.','உங்கள் இடத்தையும் மின் தேவையையும் குறிப்பிடுங்கள்.','உங்கள் ஊர் மற்றும் மின் தேவை பற்றிய தகவல்களைப் பகிரலாம்.',
      'உங்கள் பகுதி மற்றும் மாதாந்திர மின் பயன்பாட்டைக் குறிப்பிடுவது உதவியாக இருக்கும்.',
      'உங்கள் இடம், மாதாந்திர மின் பயன்பாடு மற்றும் திட்டத்தைத் தொடங்க விரும்பும் நேரத்தைக் குறிப்பிடலாம்.',
      'உங்கள் திட்டம் அமைந்துள்ள இடம், மாதாந்திர மின் பயன்பாடு மற்றும் திட்டத்தைத் தொடங்க விரும்பும் தேதியைப் பகிரலாம்.'],
    ['','தற்போது பயன்படுத்தும் சாதனங்களின் விவரங்களையும் பகிரலாம்.',
      'ஏற்கெனவே சூரிய மின் அமைப்பு இருந்தால் அதன் திறனையும் குறிப்பிடலாம்.',
      'தற்போதுள்ள அமைப்பை விரிவுபடுத்த விரும்பினால், பயன்படுத்தும் சாதனங்களின் மாதிரி விவரங்களையும் பகிருங்கள்.']
  ]
};

// Keep one grammatical option for each length, independent of company data.
const closings=new Map();
function closing(language,length){
  if(closings.has(language))return closings.get(language).get(length);
  let phrases=new Map([[0,'']]);
  for(const options of endings[language]){
    const next=new Map();
    for(const prefix of phrases.values()){
      for(const option of options){
        const phrase=[prefix,option].filter(Boolean).join(' ');
        if(!next.has(phrase.length))next.set(phrase.length,phrase);
      }
    }
    phrases=next;
  }
  closings.set(language,phrases);
  return phrases.get(length);
}

export function fitDescription(text,language){
  const target=300;
  if(text.length===target)return text;
  const locale={English:'en',Malayalam:'ml',Tamil:'ta'}[language];
  const sentences=Array.from(new Intl.Segmenter(locale,{granularity:'sentence'}).segment(text),item=>item.segment);
  while(sentences.length){
    const body=sentences.join('').trim().replace(/([^.!?।])$/u,'$1.');
    if(body.length===target)return body;
    const ending=closing(language,target-body.length-1);
    if(ending)return body+' '+ending;
    sentences.pop();
  }
  throw new Error('invalid_completion');
}
