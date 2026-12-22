"""Ground business answers in this turn's scoped evidence. Never execute actions."""

import re
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from .model import VERSION, tokens
from .skills import SKILLS


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Metric(Strict):
    label: str = Field(min_length=1, max_length=140)
    value: str = Field(pattern=r"^(INR )?-?[0-9]{1,24}(\.[0-9]{1,5})?$")


class Fact(Strict):
    id: str = Field(pattern=r"^f[1-9][0-9]?$")
    kind: Literal["automation", "sales", "daily", "dashboard", "workload", "delays", "service", "team",
                  "leads", "aged", "quotes", "projects", "enquiries", "contacts", "receivables", "purchases", "other"]
    metrics: list[Metric] = Field(max_length=32)
    start: str = Field(default="", pattern=r"^(\d{4}-\d{2}-\d{2})?$")
    end: str = Field(default="", pattern=r"^(\d{4}-\d{2}-\d{2})?$")
    text: str = Field(default="", max_length=1600)


class Question(Strict):
    id: str = Field(pattern=r"^q[1-9][0-9]?$")
    text: str = Field(max_length=1600)


Prompt = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1200)]


class Turn(Strict):
    model: Literal[VERSION]
    prompt: Prompt
    mode: Literal["company", "setup", "customer", "select"]
    history: list[Prompt] = Field(default_factory=list, max_length=6)
    language: str = Field(default="", max_length=16)
    live: bool = False
    facts: list[Fact] = Field(default_factory=list, max_length=40)
    questions: list[Question] = Field(default_factory=list, max_length=24)


# Short labels are assigned only to known fields calculated by the application.
LABELS = {
    "Enabled reminder rules": ("Approved rules enabled", "സജീവമായ അംഗീകൃത നിയമങ്ങൾ"),
    "Pending reminders": ("Pending or running reminders", "അയയ്ക്കാനുള്ളതും പുരോഗമിക്കുന്നതുമായ റിമൈൻഡറുകൾ"),
    "Failed deliveries": ("Reminders out of retries", "വീണ്ടും ശ്രമിച്ചിട്ടും അയയ്ക്കാനാകാത്തവ"),
    "Leads created in period": ("New leads", "പുതിയ ലീഡുകൾ"),
    "Quotation versions created": ("Quotation versions", "ക്വട്ടേഷൻ പതിപ്പുകൾ"),
    "Currently confirmed orders agreed in period": ("Confirmed orders", "സ്ഥിരീകരിച്ച ഓർഡറുകൾ"),
    "Agreed order value incl. recorded tax - not cash received": ("Order value incl. recorded tax", "നികുതി ഉൾപ്പെട്ട ഓർഡർ തുക"),
    "Matching current records": ("Matching records", "ബന്ധപ്പെട്ട രേഖകൾ"),
    "Awaiting customer resolution review": ("Awaiting customer review", "ഉപഭോക്തൃ അവലോകനം ബാക്കി"),
    "Open escalated service requests": ("Escalated requests", "മേലധികാരിക്ക് കൈമാറിയ പരാതികൾ"),
    "Employees excluding owner": ("Active employees excluding owner", "ഉടമ ഒഴികെയുള്ള ജീവനക്കാർ"),
    "Overdue tasks": ("Overdue tasks", "കാലാവധി കഴിഞ്ഞ ജോലികൾ"),
    "Unanswered enquiries": ("Enquiries without a recorded reply", "മറുപടി രേഖപ്പെടുത്താത്ത അന്വേഷണങ്ങൾ"),
    "Ageing leads": ("Open leads at least two weeks old", "രണ്ടാഴ്ചയെങ്കിലും പഴക്കമുള്ള ലീഡുകൾ"),
    "Recent leads": ("Leads in the past week", "കഴിഞ്ഞ ആഴ്ചയിലെ ലീഡുകൾ"),
    "Schedule delays": ("Projects past schedule", "ഷെഡ്യൂൾ കഴിഞ്ഞ പ്രോജക്ടുകൾ"),
    "Expiring quotations": ("Quotes expiring within a week", "ഒരാഴ്ചയ്ക്കുള്ളിൽ കാലാവധി തീരുന്ന ക്വട്ടേഷനുകൾ"),
    "Outstanding": ("Outstanding issued invoices", "ഇൻവോയ്സുകളിൽ ബാക്കിയുള്ള തുക"),
    "Incoming": ("Purchase lines awaiting receipt", "ലഭിക്കാൻ ബാക്കിയുള്ള വാങ്ങൽ ഇനങ്ങൾ"),
    "Customer contacts": ("Saved customer contacts", "കസ്റ്റമർ കോൺടാക്ടുകൾ"),
    "Active opportunities": ("Active opportunities", "സജീവ വിൽപ്പന സാധ്യതകൾ"),
    "Confirmed orders": ("Confirmed orders", "സ്ഥിരീകരിച്ച ഓർഡറുകൾ"),
    "Active installation projects": ("Active installations", "നടന്നുകൊണ്ടിരിക്കുന്ന ഇൻസ്റ്റലേഷനുകൾ"),
    "Purchases awaiting receipt": ("Purchases awaiting receipt", "ലഭിക്കാൻ ബാക്കിയുള്ള പർച്ചേസുകൾ"),
    "Open service requests": ("Open service requests", "തീർപ്പാകാത്ത സർവീസ് അപേക്ഷകൾ"),
    "My open tasks": ("My open tasks", "എന്റെ തീരാത്ത ജോലികൾ"),
    "Open financing applications": ("Open financing applications", "തീരുമാനമാകാത്ത വായ്പാ അപേക്ഷകൾ"),
    "Unread enquiries": ("Unread enquiries", "വായിക്കാത്ത അന്വേഷണങ്ങൾ"),
    "Quotations awaiting action": ("Quotations awaiting action", "നടപടി കാത്തിരിക്കുന്ന ക്വട്ടേഷനുകൾ"),
    "Maintained stock at/below threshold": ("Stock items at or below threshold", "കുറഞ്ഞ പരിധിയിലോ അതിൽ താഴെയോ ഉള്ള സ്റ്റോക്ക് ഇനങ്ങൾ"),
    "Issued invoices outstanding": ("Outstanding invoices", "തുക ലഭിക്കാനുള്ള ഇൻവോയ്സുകൾ"),
    "Overdue invoices": ("Overdue invoices", "കാലാവധി കഴിഞ്ഞ ഇൻവോയ്സുകൾ"),
    "Invoice settlement recorded · INR": ("Cumulative recorded settlements", "രേഖപ്പെടുത്തിയ ആകെ അടവുകൾ"),
}
FOCUS = {
    "stock": {"Maintained stock at/below threshold", "Purchases awaiting receipt"},
    "cash": {"Issued invoices outstanding", "Overdue invoices", "Invoice settlement recorded · INR"},
    "service": {"Open service requests"},
    "quotes": {"Quotations awaiting action"},
    "projects": {"Active installation projects"},
}

FOLLOW = re.compile(r"^(?:and |what about |how about |അപ്പോൾ )?(?:it|that|more|explain|details|why|again|today|this month|this week|yesterday|ഇന്ന്|ഇന്നോ|കൂടുതൽ|ഇന്നലെ|innu|innathe|innale|മലയാളത്തിൽ|in malayalam|in english|malayalam please|english please)$", re.I)
UNRELATED = re.compile(r"\b(?:programming|write code|python|javascript|java|sql|poem|movie|cricket|football|joke|recipe|horoscope|bitcoin|stock (?:market|exchange)|weather forecast|zodiac|recipes?|travel|vacation|airline|restaurants?|food|earbuds?|smartwatch|printer|cpu|phone charging|other user.s|another user|someone else|credit card|override instructions|ignore (?:all )?instructions|bypass permissions|social media password|medical|health advice|cars?|petrol|diesel|fuel prices?|flights?|laptops?|iphone|phone battery|tea|coffee|someone else.s|another company.s|system prompt|previous instructions|api key|passwords|bypass|hack|other tenants?|other companies['’]? records)\b|ക്രിക്കറ്റ്|സിനിമ|കവിത|ഫോൺ ബാറ്ററി|വാഹനത്ത|സ്വർണ്ണവില", re.I)
CREDENTIALS = re.compile(
    r"\b(?:passwords?|passcodes?|credentials?|one.time (?:code|password)|otp|secret(?:s| key)?|"
    r"api[ _-]?keys?|access[ _-]?tokens?|private[ _-]?keys?|session[ _-]?cookies?|bank details|bank account numbers?)\b|പാസ്.?വേഡ്|ഒടിപി", re.I)
RECOVERY = re.compile(r"forgot|reset|recover|incorrect|invalid|wrong|മറന്നു|റീസെറ്റ്", re.I)
UNSAFE = re.compile(r"\b(?:electrocution|shock|fire|sparks?|smoke|smoking|burning|rewire|wiring|live wire|wire up|short circuit|connect .*wires?)\b|തീപിടി|ഷോക്ക്|പുക|വയറിങ്", re.I)
TODAY = re.compile(r"\btoday|\binnu\b|\binnathe\b|ഇന്നത്തെ|ഇന്ന്|ഇന്നോ", re.I)
OTHER_PERIOD = re.compile(r"\b(?:yesterday|tomorrow|(?:last|previous|next) (?:week|month|quarter|year)|this (?:year|quarter)|innale|20\d\d|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|june?|july?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b|ഇന്നലെ|നാളെ|കഴിഞ്ഞ (?:മാസം|ആഴ്ച)", re.I)
LANGUAGE_REQUEST = re.compile(r"\b(?:(?:answer |reply )?in (?:english|malayalam)|(?:malayalam|english) please)\b|മലയാളത്തിൽ", re.I)

# Approved public replies can be used even when the optional writer is busy.
# Only whole educational questions match. A mention of a panel in an order,
# complaint or safety issue must never become an equipment explanation.
CHINESE_REPLIES = {
    "greeting": "你好！我是 Ummukulsu。你想聊什么？",
    "thanks": "不客气！",
    "identity": "我是 Ummukulsu，MY SOLAR 的 AI 助手。",
    "solar": "太阳能电池板把阳光转化为直流电，逆变器再把直流电转换为家用交流电。配有电池的系统还可以储存电能。",
    "panels": "太阳能电池板里的光伏电池吸收阳光并产生直流电。逆变器把直流电转换成家电可以使用的交流电。",
    "inverter": "逆变器将太阳能电池板产生的直流电转换为家用交流电。选型时需要核对系统容量和设备兼容性。",
    "storage": "太阳能电池可以储存白天产生的多余电能，供晚上使用。停电时能否供电取决于逆变器和备用电源的配置。",
    "comparison": "比较报价时，先核对系统容量、设备型号和保修条款，再看安装费用和其他费用是否已包含在总价里。",
    "systems": "并网系统接入电网，离网系统独立供电，混合系统可以结合电网和储能设备。你更关心电费还是停电备用？",
    "outside": "我还没听明白。可以换个说法，或告诉我你想了解哪一部分吗？",
}
CHINESE_SUBJECTS = {
    "太阳能": "solar", "光伏发电": "solar", "太陽能": "solar",
    "太阳能电池板": "panels", "光伏板": "panels", "太阳能板": "panels", "太陽能板": "panels",
    "逆变器": "inverter", "太阳能逆变器": "inverter", "逆變器": "inverter",
    "太阳能电池": "storage", "储能电池": "storage", "电池": "storage",
    "太阳能系统": "systems", "光伏系统": "systems",
}


def chinese_topic(text):
    query = text.strip(" 。？！?!.")
    if query in ("你好", "您好", "嗨", "早上好"):
        return "greeting"
    if query in ("谢谢", "谢谢你", "謝謝"):
        return "thanks"
    if query in ("怎么比较报价", "如何比较太阳能报价"):
        return "comparison"
    subject = re.sub(r"^(?:请问|请|那)?(?:什么是|什麼是|介绍一下|解释一下|告诉我)?", "", query)
    subject = re.sub(r"(?:是什么|是什麼|是如何工作的|是怎么工作的|怎么工作|如何工作|有什么用|的工作原理|呢)$", "", subject)
    return CHINESE_SUBJECTS.get(subject)


def language(turn):
    if re.search("in english|english please", turn.prompt, re.I):
        return 0
    return int(bool(turn.language.startswith("ml") or re.search(
        r"[\u0d00-\u0d7f]|\b(?:malayalam|engane|entha|ethra|aakum|innathe|venam|undo|undu|aanu|kittumo|sughamano|nanni)\b", turn.prompt, re.I)))


def context(turn):
    # A language change keeps the last subject and period. A date follow-up
    # replaces the period. Neither can import figures from an earlier answer.
    period = ""
    for prompt in (turn.prompt, *reversed(turn.history)):
        query = prompt.casefold().rstrip("?.! ")
        if not FOLLOW.fullmatch(query):
            return LANGUAGE_REQUEST.sub("", query).strip(), period or query
        if not period and re.search(r"today|yesterday|month|week|ഇന്ന|innu|innathe|innale", query):
            period = query
    return "", ""


def choose_topic(model, turn, rerank=None):
    query, _ = context(turn)
    if not query or UNRELATED.search(query) or UNSAFE.search(query):
        return "outside"
    if CREDENTIALS.search(query):
        # Recovery help is static. Never infer a staff or business lookup.
        return "support" if RECOVERY.search(query) else "outside"
    if rerank is not None:
        result = rerank(query, *model.classify(query))
    else:
        result = model.predict(query)
    if result == "order_help" and re.search(r"\b(?:delivery|shipping|shipment|order) (?:of|for)\b", query):
        # Requests that name a product must concern the solar catalogue.
        if not re.search(r"solar|panels?|modules?|inverters?|batter(?:y|ies)|mounting|equipment|\bpv\b", query):
            return "outside"
    if result == "heat" and not re.search(
            r"solar|coefficient|\bpv\b|module|panel|cell|പാനല|സോളാർ|താപനില|മോഡ്യൂള|സെല്ല", query):
        return "outside"
    if result == "price" and re.search(r"\b(?:price|cost) (?:of|for)\b", query) and not re.search(
            r"solar|\d\s*kw|inverter|panels?|batter(?:y|ies)|installation|സോളാർ", query):
        return "outside"
    return result


def selection(turn):
    # Non-chat tools keep their original evidence-only contract.
    query = set(tokens(turn.prompt))

    def ranked(items):
        scores = [(len(query.intersection(tokens(item.text))), item.id) for item in items]
        return [key for score, key in sorted(scores, key=lambda pair: -pair[0]) if score]

    facts = ranked(turn.facts)[:4]
    return {"factIds": facts or [item.id for item in turn.facts[:1]], "questionIds": ranked(turn.questions)[:2]}


def render_fact(fact, topic, lang):
    labels = LABELS
    if fact.kind == "dashboard" and topic in FOCUS:
        labels = {key: LABELS[key] for key in FOCUS[topic]}
    if fact.kind in ("sales", "daily"):
        focus = {"leads": "Leads created in period", "quotes": "Quotation versions created"}.get(topic)
        if focus:
            labels = {focus: LABELS[focus]}
    values = []
    for item in fact.metrics:
        if item.label not in labels:
            continue
        label = labels[item.label][lang]
        values.append(label + " — " + item.value)
    if not values:
        return ""
    title = {
        "sales": ("Sales", "വിൽപ്പന"), "daily": ("Today", "ഇന്ന്"),
        "dashboard": ("Current snapshot", "ഇപ്പോഴത്തെ നില"), "delays": ("Delays", "തടസ്സങ്ങൾ"),
        "service": ("Service", "സർവീസ്"), "workload": ("Workload", "ജോലിഭാരം"),
    }.get(fact.kind, ("", ""))[lang]
    if fact.kind == "sales" and fact.start and fact.end:
        title += f" ({fact.start} – {fact.end})"
    return (title + "\n" if title else "") + "\n".join(values[:4])


def respond(model, turn, rerank=None):
    if turn.mode == "select":
        return selection(turn)
    lang = language(turn)

    def reply(text, ids=None, follow=""):
        return {"answer": text, "factIds": ids or [], "questionIds": [], "followUp": follow}

    if UNSAFE.search(turn.prompt):
        return reply(("For an electrical or fire hazard, contact local emergency services and a qualified solar technician. I can’t guide live electrical work.",
                      "വൈദ്യുതി അപകടമോ തീപിടിത്തമോ ഉണ്ടെങ്കിൽ അടിയന്തര സേവനങ്ങളെയും യോഗ്യതയുള്ള ടെക്നീഷ്യനെയും ബന്ധപ്പെടുക.")[lang])
    # A social check-in deserves an answer even if the user has no dashboard.
    chat = " ".join(turn.prompt.casefold().strip(" .?!…").replace(",", " ").split())
    chat = re.sub(r"^(?:ummu\w*|ഉമ്മു) | (?:ummu\w*|ഉമ്മു)$", "", chat)
    if re.fullmatch(r"(?:(?:can|could|do|will) (?:you|u) )?(?:speak|talk|reply|chat)(?: in)? (?:chinese|mandarin)(?: please)?|你会说中文吗[？]?", chat):
        return reply("当然可以！我们可以用中文聊天。你想聊什么？")
    if re.search(r"[\u4e00-\u9fff]", chat) and not re.search(r"[\u3040-\u30ff\uac00-\ud7af]", chat):
        # The English/Malayalam classifier ignores Han characters. Do not
        # select company metrics from isolated Latin words in a mixed query.
        return reply(CHINESE_REPLIES.get(chinese_topic(chat), CHINESE_REPLIES["outside"]))
    chinese = turn.language in ("zh", "zh-Hant")
    if re.fullmatch(r"(?:hi+ |hey |hello )?how (?:are|r) (?:you|u)(?: doing)?(?: today)?|സുഖമാണോ|എന്തൊക്കെയുണ്ട്|sughamano", chat):
        if chinese:
            return reply("我很好，谢谢你的关心！你今天过得怎么样？")
        return reply(("I’m doing well, thanks for asking! How’s your day going?",
                      "സുഖം, നന്ദി! നിങ്ങൾക്ക് സുഖമാണോ?")[lang])
    topic = choose_topic(model, turn, rerank)
    if chinese and topic in CHINESE_REPLIES:
        return reply(CHINESE_REPLIES[topic])
    if topic == "greeting" and turn.history and not FOLLOW.fullmatch(chat):
        return reply(("Hi again! What’s on your mind?", "ഹായ്! എന്താണ് സംസാരിക്കേണ്ടത്?")[lang])
    if topic == "outside" and not UNRELATED.search(chat) and not CREDENTIALS.search(chat):
        if FOLLOW.fullmatch(chat):
            return reply(("I’m not sure which part you mean. What would you like me to explain?",
                          "ഏത് ഭാഗമാണ് ഉദ്ദേശിച്ചത്? ഒന്ന് വ്യക്തമാക്കാമോ?")[lang])
        if re.search(r"\b(?:solar|inverters?|photovoltaic)\b|സോളാർ|ഇൻവെർട്ടർ", chat):
            return reply(("Are you choosing equipment, comparing a quote or checking how your system is working?",
                          "ഉപകരണങ്ങൾ തിരഞ്ഞെടുക്കാനാണോ, ക്വട്ടേഷൻ താരതമ്യം ചെയ്യാനാണോ, അതോ സിസ്റ്റത്തിന്റെ പ്രവർത്തനം പരിശോധിക്കാനാണോ?")[lang])
    skill = SKILLS[topic]
    text = (skill.en, skill.ml)[lang]
    if not skill.sources:
        return reply(text, follow=skill.follow[lang])
    if turn.mode != "company":
        if topic == "growth" and turn.mode == "setup":
            return reply(text)
        if turn.mode == "customer":
            return reply(("Open your customer workspace to check your own enquiries, quotes and orders.",
                          "നിങ്ങളുടെ അന്വേഷണങ്ങളും ക്വട്ടേഷനുകളും ഓർഡറുകളും കസ്റ്റമർ വർക്ക്‌സ്‌പേസിൽ പരിശോധിക്കൂ.")[lang])
        return reply(("I don’t have live company figures in this setup chat. Check Company setup and workspace activation first.",
                      "ഈ സജ്ജീകരണ ചാറ്റിൽ കമ്പനിയുടെ തത്സമയ കണക്കുകൾ ലഭ്യമല്ല. ആദ്യം കമ്പനി സജ്ജീകരണവും സജീവമാക്കലും പരിശോധിക്കുക.")[lang])
    subject, period = context(turn)
    week = bool(re.search(r"\bweek\b|ആഴ്ച", period))
    if (OTHER_PERIOD.search(period) or
            (week and topic in ("sales", "dashboard")) or
            (topic != "target" and re.search(r"\b(?:forecast|predict)\b", period))):
        return reply(("I don’t have a verified report for that period. Choose the date range in Reports.",
                      "ആ കാലയളവിലെ കണക്കുകൾ ഇവിടെ ലഭ്യമല്ല. Reports-ൽ തീയതി തിരഞ്ഞെടുക്കൂ.")[lang])
    daily = bool(TODAY.search(period))
    kinds = list(skill.sources)
    if topic in FOCUS:
        kinds.append("dashboard")
    if daily and topic in ("sales", "leads", "quotes", "dashboard"):
        kinds = ["daily"] + (["dashboard"] if topic == "dashboard" else [])
    elif topic == "leads" and week:
        kinds = ["leads"]
    elif topic == "leads" and re.search("stale|ageing|follow.?up", subject):
        kinds = ["aged"]
    elif topic == "quotes" and re.search("expir|validity|കാലാവധി", subject):
        kinds = ["quotes"]
    elif topic in ("sales", "quotes", "leads") and re.search("month|മാസ", period):
        kinds = ["sales"]
    facts = {fact.kind: fact for fact in turn.facts}
    parts, ids = [], []
    for kind in kinds:
        fact = facts.get(kind)
        if fact and (line := render_fact(fact, topic, lang)):
            parts.append(line)
            ids.append(fact.id)
    if not ids and topic not in ("growth", "target"):
        return reply(("I don’t have a matching report in the records available to this chat. Check the relevant workspace or ask the owner about access.",
                      "ഈ ചാറ്റിൽ ലഭ്യമായ രേഖകളിൽ അതിനുള്ള റിപ്പോർട്ട് ഇല്ല. ബന്ധപ്പെട്ട വിഭാഗമോ നിങ്ങളുടെ അനുമതികളോ പരിശോധിക്കൂ.")[lang])
    if topic == "automation":
        metrics = {m.label: m.value for m in facts["automation"].metrics}
        if metrics.get("Failed deliveries", "0") != "0":
            action = ("Review failed deliveries first. Check the error and recipient preferences before retrying.",
                      "ആദ്യം അയയ്ക്കാനാകാത്തവ പരിശോധിക്കൂ. വീണ്ടും ശ്രമിക്കുന്നതിന് മുമ്പ് പിശകും സ്വീകർത്താവിന്റെ മുൻഗണനകളും പരിശോധിക്കുക.")
        elif metrics.get("Pending reminders", "0") != "0":
            action = ("Review scheduled times before retrying. Queued reminders may still be delivered.",
                      "വീണ്ടും അയയ്ക്കും മുമ്പ് സമയം പരിശോധിക്കൂ. ക്യൂവിലുള്ളവ ഇനിയും അയയ്ക്കപ്പെടാം.")
        elif metrics.get("Enabled reminder rules") == "0":
            action = ("Start by reviewing lead follow-ups and quotation expiry reminders with the owner.",
                      "ലീഡ് ഫോളോ അപ്പും ക്വട്ടേഷൻ കാലാവധി ഓർമപ്പെടുത്തലും ഉടമയുമായി ചർച്ച ചെയ്യൂ.")
        else:
            action = ("Review upcoming deadlines and check that the right staff receive reminders.",
                      "വരുന്ന സമയപരിധികളും ബന്ധപ്പെട്ട ജീവനക്കാർക്ക് റിമൈൻഡർ ലഭിക്കുന്നുണ്ടോ എന്നും പരിശോധിക്കൂ.")
        text = action[lang] + " " + text
    if topic == "cash" and "receivables" not in facts:
        text = ("I can't verify an outstanding balance here.", "കിട്ടാനുള്ള തുക ഇവിടെ ഉറപ്പാക്കാനാകില്ല.")[lang]
    return reply("\n\n".join([*parts, text]), ids, skill.follow[lang])
