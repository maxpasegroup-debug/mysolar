"""Ground business answers in this turn's scoped evidence. Never execute actions."""

import re
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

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
    prompt: Prompt | None = None
    welcome: bool = False
    evidence: str = Field(default="", max_length=2400)
    intent: str = Field(default="", pattern=r"^[a-zA-Z_]{0,40}$")
    mode: Literal["company", "setup", "customer", "select"]
    social: Literal["wellbeing", "hello", "positive", "low", "thanks", "farewell", "present", "reciprocal"] | None = None
    history: list[Prompt] = Field(default_factory=list, max_length=6)
    language: str = Field(default="", pattern=r"^[a-zA-Z0-9-]{0,24}$")
    live: bool = False
    facts: list[Fact] = Field(default_factory=list, max_length=40)
    questions: list[Question] = Field(default_factory=list, max_length=24)


    @model_validator(mode="after")
    def check_prompt(self):
        if self.welcome:
            if (self.mode == "select" or self.prompt is not None or self.facts or self.questions or
                    self.social or self.history or self.evidence or self.intent):
                raise ValueError("A greeting has no conversation context")
        elif not self.prompt:
            raise ValueError("Missing prompt")
        return self


# Short labels are assigned only to known fields calculated by the application.
LABELS = {
    "Enabled reminder rules": ("Approved rules enabled", "സജീവമായ അംഗീകൃത നിയമങ്ങൾ"),
    "Pending reminders": ("Pending or running reminders", "അയയ്ക്കാനുള്ളതും പുരോഗമിക്കുന്നതുമായ റിമൈൻഡറുകൾ"),
    "Failed deliveries": ("Failed deliveries", "വീണ്ടും ശ്രമിച്ചിട്ടും അയയ്ക്കാനാകാത്തവ"),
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
        # Never infer a staff or business lookup for credentials.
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


def projection(turn, topic):
    """Return only current, typed values relevant to the predicted topic."""
    if turn.mode != "company" or turn.intent or turn.social or not SKILLS[topic].sources:
        return {}
    subject, period = context(turn)
    week = bool(re.search(r"\bweek\b|ആഴ്ച", period))
    if (OTHER_PERIOD.search(period) or
            (week and topic in ("sales", "dashboard")) or
            (topic != "target" and re.search(r"\b(?:forecast|predict)\b", period))):
        return {}
    daily = bool(TODAY.search(period))
    kinds = list(SKILLS[topic].sources)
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
    records = {}
    for kind in kinds:
        fact = facts.get(kind)
        if not fact:
            continue
        allowed = FOCUS.get(topic, LABELS) if kind == "dashboard" else LABELS
        if fact.kind in ("daily", "sales"):
            focus = {"leads": "Leads created in period", "quotes": "Quotation versions created"}.get(topic)
            if focus:
                allowed = {focus}
        metrics = {LABELS[m.label][0]: m.value for m in fact.metrics if m.label in allowed}
        if metrics:
            record = {"scope": kind, "metrics": dict(list(metrics.items())[:5])}
            if fact.start and fact.end:
                record["period"] = [fact.start, fact.end]
            records[fact.id] = record
    return records
