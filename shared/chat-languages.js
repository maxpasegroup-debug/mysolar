// Target languages for chat message translation. Includes the ISO 639-1 set,
// widely used regional variants and the scheduled languages of India.
const entries = [
  ['aa','Afar','Qafar af'], ['ab','Abkhaz','Аҧсуа'], ['af','Afrikaans','Afrikaans'],
  ['ak','Akan','Akan'], ['sq','Albanian','Shqip'], ['am','Amharic','አማርኛ'],
  ['ar','Arabic','العربية'], ['an','Aragonese','Aragonés'], ['hy','Armenian','Հայերեն'],
  ['as','Assamese','অসমীয়া'], ['av','Avar','авар мацӀ'], ['ae','Avestan','avesta'],
  ['ay','Aymara','Aymar aru'], ['az','Azerbaijani','Azərbaycan dili'], ['bm','Bambara','Bamanankan'],
  ['ba','Bashkir','Башҡорт теле'], ['eu','Basque','Euskara'], ['be','Belarusian','Беларуская'],
  ['bn','Bengali','বাংলা'], ['bh','Bihari','भोजपुरी'], ['bho','Bhojpuri','भोजपुरी'],
  ['bi','Bislama','Bislama'], ['brx','Bodo','बर’'], ['bs','Bosnian','Bosanski'],
  ['br','Breton','Brezhoneg'],
  ['bg','Bulgarian','Български'], ['my','Burmese','မြန်မာဘာသာ'], ['ca','Catalan','Català'],
  ['ceb','Cebuano','Cebuano'], ['ch','Chamorro','Chamoru'], ['ce','Chechen','Нохчийн'],
  ['zh','Chinese (Simplified)','简体中文'], ['zh-Hant','Chinese (Traditional)','繁體中文'],
  ['cu','Church Slavonic','Словѣньскъ'], ['cv','Chuvash','Чӑвашла'], ['co','Corsican','Corsu'],
  ['cr','Cree','ᓀᐦᐃᔭᐍᐏᐣ'], ['hr','Croatian','Hrvatski'], ['cs','Czech','Čeština'],
  ['da','Danish','Dansk'], ['dv','Dhivehi','ދިވެހި'], ['doi','Dogri','डोगरी'],
  ['nl','Dutch','Nederlands'], ['dz','Dzongkha','རྫོང་ཁ'], ['en','English','English'],
  ['eo','Esperanto','Esperanto'], ['et','Estonian','Eesti'], ['ee','Ewe','Eʋegbe'],
  ['fo','Faroese','Føroyskt'], ['fj','Fijian','Na Vosa Vakaviti'], ['fil','Filipino','Filipino'],
  ['fi','Finnish','Suomi'], ['fr','French','Français'], ['fy','Frisian','Frysk'],
  ['ff','Fulfulde','Fulfulde'], ['gl','Galician','Galego'], ['ka','Georgian','ქართული'],
  ['de','German','Deutsch'], ['el','Greek','Ελληνικά'], ['gn','Guarani','Avañe’ẽ'],
  ['gu','Gujarati','ગુજરાતી'], ['ht','Haitian Creole','Kreyòl ayisyen'], ['ha','Hausa','Hausa'],
  ['haw','Hawaiian','ʻŌlelo Hawaiʻi'], ['he','Hebrew','עברית'],
  ['hz','Herero','Otjiherero'], ['hi','Hindi','हिन्दी'], ['ho','Hiri Motu','Hiri Motu'],
  ['hmn','Hmong','Hmoob'], ['hu','Hungarian','Magyar'], ['is','Icelandic','Íslenska'],
  ['io','Ido','Ido'], ['ig','Igbo','Igbo'], ['id','Indonesian','Bahasa Indonesia'],
  ['ia','Interlingua','Interlingua'], ['ie','Interlingue','Interlingue'], ['iu','Inuktitut','ᐃᓄᒃᑎᑐᑦ'],
  ['ik','Inupiaq','Iñupiaq'], ['ga','Irish','Gaeilge'], ['it','Italian','Italiano'],
  ['ja','Japanese','日本語'], ['jv','Javanese','Basa Jawa'], ['kn','Kannada','ಕನ್ನಡ'],
  ['kr','Kanuri','Kanuri'], ['ks','Kashmiri','کٲشُر'], ['kk','Kazakh','Қазақ тілі'],
  ['km','Khmer','ភាសាខ្មែរ'], ['rw','Kinyarwanda','Ikinyarwanda'], ['ki','Kikuyu','Gĩkũyũ'],
  ['kj','Kuanyama','Kuanyama'], ['kl','Kalaallisut','Kalaallisut'], ['kv','Komi','Коми кыв'],
  ['kg','Kongo','Kikongo'], ['kok','Konkani','कोंकणी'], ['ko','Korean','한국어'],
  ['kw','Cornish','Kernewek'], ['ku','Kurdish (Kurmanji)','Kurdî'],
  ['ckb','Kurdish (Sorani)','کوردی'], ['ky','Kyrgyz','Кыргызча'], ['lo','Lao','ລາວ'],
  ['la','Latin','Latina'], ['lv','Latvian','Latviešu'], ['ln','Lingala','Lingála'],
  ['lt','Lithuanian','Lietuvių'], ['lg','Ganda','Luganda'], ['li','Limburgish','Limburgs'],
  ['lu','Luba-Katanga','Kiluba'],
  ['lb','Luxembourgish','Lëtzebuergesch'], ['mk','Macedonian','Македонски'],
  ['mai','Maithili','मैथिली'], ['mg','Malagasy','Malagasy'], ['ms','Malay','Bahasa Melayu'],
  ['ml','Malayalam','മലയാളം'], ['mt','Maltese','Malti'], ['gv','Manx','Gaelg'],
  ['mi','Maori','Māori'], ['mr','Marathi','मराठी'], ['mh','Marshallese','Kajin M̧ajeļ'],
  ['mni','Meitei (Manipuri)','মৈতৈলোন্'], ['lus','Mizo','Mizo ṭawng'], ['mn','Mongolian','Монгол'],
  ['na','Nauru','Dorerin Naoero'], ['nv','Navajo','Diné bizaad'], ['nd','North Ndebele','isiNdebele'],
  ['ne','Nepali','नेपाली'], ['ng','Ndonga','Owambo'], ['no','Norwegian','Norsk'],
  ['nb','Norwegian Bokmål','Norsk bokmål'], ['nn','Norwegian Nynorsk','Norsk nynorsk'],
  ['ny','Chichewa','Chichewa'], ['oc','Occitan','Occitan'],
  ['oj','Ojibwe','ᐊᓂᔑᓈᐯᒧᐎᓐ'], ['or','Odia','ଓଡ଼ିଆ'], ['om','Oromo','Afaan Oromoo'],
  ['os','Ossetian','Ирон æвзаг'], ['pi','Pali','पालि'], ['ps','Pashto','پښتو'],
  ['fa','Persian','فارسی'], ['pl','Polish','Polski'], ['pt','Portuguese','Português'],
  ['pa','Punjabi','ਪੰਜਾਬੀ'], ['qu','Quechua','Runasimi'], ['raj','Rajasthani','राजस्थानी'],
  ['rm','Romansh','Rumantsch'], ['rn','Kirundi','Ikirundi'], ['ro','Romanian','Română'],
  ['ru','Russian','Русский'], ['sm','Samoan','Gagana Samoa'], ['sg','Sango','Sängö'],
  ['sa','Sanskrit','संस्कृतम्'], ['sat','Santali','ᱥᱟᱱᱛᱟᱲᱤ'], ['sc','Sardinian','Sardu'],
  ['gd','Scottish Gaelic','Gàidhlig'], ['se','Northern Sami','Davvisámegiella'],
  ['sr','Serbian','Српски'], ['st','Sesotho','Sesotho'], ['sn','Shona','ChiShona'],
  ['ii','Sichuan Yi','ꆈꌠꉙ'], ['sd','Sindhi','سنڌي'], ['si','Sinhala','සිංහල'],
  ['sk','Slovak','Slovenčina'], ['sl','Slovenian','Slovenščina'], ['so','Somali','Soomaali'],
  ['nr','South Ndebele','isiNdebele'], ['es','Spanish','Español'], ['su','Sundanese','Basa Sunda'],
  ['ss','Swati','siSwati'], ['sw','Swahili','Kiswahili'], ['sv','Swedish','Svenska'],
  ['ty','Tahitian','Reo Tahiti'], ['tg','Tajik','Тоҷикӣ'], ['ta','Tamil','தமிழ்'],
  ['tt','Tatar','Татарча'], ['te','Telugu','తెలుగు'], ['th','Thai','ไทย'],
  ['bo','Tibetan','བོད་སྐད་'], ['ti','Tigrinya','ትግርኛ'], ['to','Tongan','Lea faka-Tonga'],
  ['tl','Tagalog','Tagalog'], ['ts','Tsonga','Xitsonga'], ['tn','Tswana','Setswana'],
  ['tr','Turkish','Türkçe'],
  ['tk','Turkmen','Türkmençe'], ['tw','Twi','Twi'], ['uk','Ukrainian','Українська'],
  ['ur','Urdu','اردو'], ['ug','Uyghur','ئۇيغۇرچە'], ['uz','Uzbek','Oʻzbekcha'],
  ['ve','Venda','Tshivenda'], ['vi','Vietnamese','Tiếng Việt'], ['vo','Volapük','Volapük'],
  ['wa','Walloon','Walon'], ['cy','Welsh','Cymraeg'], ['wo','Wolof','Wolof'],
  ['xh','Xhosa','IsiXhosa'], ['yi','Yiddish','ייִדיש'], ['yo','Yoruba','Yorùbá'],
  ['za','Zhuang','Vahcuengh'], ['zu','Zulu','isiZulu'],
  // Additional regional and community languages, including CLDR endonyms.
  ['ace','Acehnese','Bahsa Acèh'], ['agq','Aghem','Aghem'], ['blo','Anii','anii kagɩja'],
  ['ast','Asturian','asturianu'], ['asa','Asu','Kipare'], ['awa','Awadhi','अवधी'],
  ['ksf','Bafia','rikpa'], ['ban','Balinese','Basa Bali'], ['bal','Balochi','بلوچی'],
  ['bjn','Banjar','Basa Banjar'], ['bas','Basaa','Ɓàsàa'], ['bem','Bemba','Ichibemba'],
  ['bez','Bena','Hibena'], ['bua','Buriat','буряад'], ['yue','Cantonese','粵語'],
  ['tzm','Central Atlas Tamazight','Tamaziɣt n laṭlaṣ'], ['ccp','Chakma','𑄌𑄋𑄴𑄟𑄳𑄦'], ['chr','Cherokee','ᏣᎳᎩ'],
  ['hne','Chhattisgarhi','छत्तीसगढ़ी'], ['cgg','Chiga','Rukiga'], ['ksh','Colognian','Kölsch'],
  ['dua','Duala','duálá'], ['arz','Egyptian Arabic','مصرى'], ['ebu','Embu','Kĩembu'],
  ['ewo','Ewondo','ewondo'], ['fr-CA','French (Canada)','Français (Canada)'], ['fur','Friulian','furlan'],
  ['gaa','Ga','Gã'], ['grt','Garo','A·chik'], ['gom','Goan Konkani','गोंयची कोंकणी'],
  ['gon','Gondi','गोंडी'], ['guz','Gusii','Ekegusii'], ['bgc','Haryanvi','हरियाणवी'],
  ['hil','Hiligaynon','Ilonggo'], ['ilo','Ilocano','Ilokano'], ['smn','Inari Sami','anarâškielâ'],
  ['jam','Jamaican Patois','Patwa'], ['dyo','Jola-Fonyi','joola'], ['kea','Kabuverdianu','kabuverdianu'],
  ['kab','Kabyle','Taqbaylit'], ['kgp','Kaingang','kanhgág'], ['kkj','Kako','kakɔ'],
  ['kln','Kalenjin','Kalenjin'], ['kam','Kamba','Kikamba'], ['xnr','Kangri','कांगड़ी'],
  ['pam','Kapampangan','Kapampangan'], ['kha','Khasi','Ka Ktien Khasi'], ['khq','Koyra Chiini','Koyra ciini'],
  ['ses','Koyraboro Senni','Koyraboro senni'], ['kxv','Kuvi','kuvi'], ['nmg','Kwasio','Kwasio'],
  ['lkt','Lakota','Lakȟólʼiyapi'], ['lag','Langi','Kɨlaangi'], ['lij','Ligurian','ligure'],
  ['lmo','Lombard','Lombard'], ['nds','Low German','Neddersass’sch'], ['dsb','Lower Sorbian','dolnoserbšćina'],
  ['luo','Luo','Dholuo'], ['luy','Luyia','Luluhia'], ['jmc','Machame','Kimachame'],
  ['mad','Madurese','Madhurâ'], ['mag','Magahi','मगही'], ['vmw','Makhuwa','emakhuwa'],
  ['mgh','Makhuwa-Meetto','Makua'], ['kde','Makonde','Chimakonde'], ['mwr','Marwari','मारवाड़ी'],
  ['mas','Masai','Maa'], ['mzn','Mazanderani','مازرونی'], ['mer','Meru','Kĩmĩrũ'],
  ['mgo','Metaʼ','metaʼ'], ['min','Minangkabau','Baso Minangkabau'], ['mfe','Morisyen','kreol morisien'],
  ['ary','Moroccan Arabic','الدارجة المغربية'], ['mua','Mundang','MUNDAŊ'], ['ars','Najdi Arabic','اللهجة النجدية'],
  ['naq','Nama','Khoekhoegowab'], ['new','Nepal Bhasa','नेपाल भाषा'], ['nnh','Ngiemboon','Shwóŋò ngiembɔɔn'],
  ['jgo','Ngomba','Ndaꞌa'], ['yrl','Nheengatu','nheẽgatu'], ['pcm','Nigerian Pidgin','Naijíriá Píjin'],
  ['lrc','Northern Luri','لۊری شومالی'], ['nso','Northern Sotho','Sesotho sa Leboa'], ['nus','Nuer','Thok Nath'],
  ['nyn','Nyankole','Runyankore'], ['nqo','N’Ko','ߒߞߏ'], ['pag','Pangasinan','Pangasinan'],
  ['pms','Piedmontese','piemontèis'], ['pt-BR','Portuguese (Brazil)','Português (Brasil)'], ['prg','Prussian','prūsiskan'],
  ['rof','Rombo','Kihorombo'], ['rwk','Rwa','Kiruwa'], ['saq','Samburu','Kisampur'],
  ['sbp','Sangu','Ishisangu'], ['seh','Sena','sena'], ['ksb','Shambala','Kishambaa'],
  ['shn','Shan','တႆး'], ['scn','Sicilian','sicilianu'], ['szl','Silesian','ślōnski'],
  ['xog','Soga','Olusoga'], ['zgh','Standard Moroccan Tamazight','ⵜⴰⵎⴰⵣⵉⵖⵜ'], ['csw','Swampy Cree','ᓀᐦᐃᓇᐍᐏᐣ'],
  ['gsw','Swiss German','Schwiizertüütsch'], ['syr','Syriac','ܣܘܪܝܝܐ'], ['shi','Tachelhit','ⵜⴰⵛⵍⵃⵉⵜ'],
  ['dav','Taita','Kitaita'], ['twq','Tasawaq','Tasawaq senni'], ['teo','Teso','Kiteso'],
  ['tcy','Tulu','ತುಳು'], ['tyv','Tuvinian','Тыва'], ['hsb','Upper Sorbian','hornjoserbšćina'],
  ['vai','Vai','ꕙꔤ'], ['vec','Venetian','veneto'], ['vun','Vunjo','Kyivunjo'],
  ['wae','Walser','Walser'], ['war','Waray','Winaray'], ['pnb','Western Punjabi','پنجابی'],
  ['wuu','Wu Chinese','吴语'], ['sah','Yakut','саха тыла'], ['yav','Yangben','nuasue'],
  ['dje','Zarma','Zarmaciine']
];

export const CHAT_LANGUAGES = Object.freeze(entries
  .map(([code, name, native]) => Object.freeze({code, name, native}))
  .sort((a, b) => a.name.localeCompare(b.name)));

const byCode = new Map(CHAT_LANGUAGES.map(language => [language.code.toLowerCase(), language]));

export function findChatLanguage(code) {
  return typeof code === 'string' ? byCode.get(code.trim().toLowerCase()) : undefined;
}

// Fold Latin accents for searches such as "espanol" while retaining letters
// and vowel signs in Indic scripts. Exact codes should win over substrings.
const searchKey = value => value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/gu,'');
const searchTerms = CHAT_LANGUAGES.map(({code,name,native}) => [code,name,native].map(searchKey));

export function searchChatLanguages(query) {
  const term = searchKey(query);
  if (!term) return CHAT_LANGUAGES;
  const exact = [], prefix = [], other = [];
  CHAT_LANGUAGES.forEach((language,index)=>{
    const terms = searchTerms[index];
    if (terms.includes(term)) exact.push(language);
    else if (terms.some(value=>value.startsWith(term))) prefix.push(language);
    else if (terms.some(value=>value.includes(term))) other.push(language);
  });
  return [...exact,...prefix,...other];
}
