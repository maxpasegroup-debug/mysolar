"""Ground short conversational turns in product capabilities and live tool state.

These instructions constrain generation. No model output or chat history is a
source of account status, authority, identity or completed actions.
"""

import re
import json

from .dialogue import FOLLOW
from .prepare import WEIGHTS
from .knowledge import LIBRARY


def service_question(turn, writer):
    """Provide verifiable attributes of this running worker, never a sample reply."""
    surface = {"company": "Business Owner dashboard", "customer": "customer marketplace",
               "setup": "business onboarding"}.get(turn.mode)
    if not surface:
        return
    if turn.intent in ("modelOrigin", "baseModel", "training", "generation", "correction", "creator"):
        facts = {"product": "MY SOLAR", "assistant name": "Ummukulsu",
                 "underlying language model": WEIGHTS.stem.split("-")[0],
                 "model developer": "Alibaba Qwen team", "inference": "local",
                 "custom work by MY SOLAR": ["solar retrieval", "workspace tools", "permissions"],
                 "base trained by MY SOLAR": False, "automatic training on conversations": False,
                 "response methods": ["generated prose", "reviewed reference material", "authorized record data"]}
        goal = {
            "modelOrigin": "Name the assistant and the underlying Qwen model. Explain what MY SOLAR adds in one sentence.",
            "creator": "Credit the application integration and base language model to their separate developers.",
            "baseModel": "Define Qwen and explain its role in this app.",
            "training": "Explain how model training differs from app integration and whether chats retrain you.",
            "generation": "Explain how you combine generated text, retrieved references and workspace facts.",
            "correction": "Correct the mistaken claim about how answers are produced and explain both methods."
        }[turn.intent]
        if turn.intent == "modelOrigin":
            if re.search(r"custom|scratch|proprietary", turn.prompt, re.I):
                goal = "Clarify which features are custom and who built the underlying model. Name the model."
            elif re.search(r"qwen|openai|gemini|chatgpt|llama", turn.prompt, re.I):
                goal = "Identify the exact language model you run locally and its developer, in the first person."
    elif turn.intent == "solarSources":
        library = json.loads(LIBRARY.read_bytes())
        facts = {"solar library loaded": writer.knowledge is not None,
                 "source types": ["authored examples", "reviewed solar references"],
                 "publishers": list(dict.fromkeys(r["publisher"] for r in library["references"].values()))[:2],
                 "pretraining source list": "unknown", "customer chat training": False}
        goal = "List both named publishers of the solar references you consult. The complete pretraining sources are unknown."
    elif turn.intent == "workspaceName":
        facts = {"application": "MY SOLAR", "current workspace": surface}
        goal = "Give the full application and current workspace name in one short sentence."
    elif turn.intent == "outsideScope":
        facts = {"assistant": "Ummukulsu", "product": "MY SOLAR", "area": surface,
                 "supported topics": ["solar energy", "using this workspace"]}
        goal = "Redirect an unrelated question to your supported topics politely in one sentence."
    elif turn.intent == "workspace" and turn.evidence:
        facts = json.loads(turn.evidence)
        goal = {
            "help": "Speak as the assistant. Mention a dashboard analysis and two available draft forms. The owner confirms changes.",
            "overview": "Give one short next step for the priority shown. Name the exact screen. Do not discuss numbers or other metrics.",
            "restricted": "State the relevant access limit and what the owner can check."
        }[facts["goal"]]
        if facts["goal"] == "overview" and not facts.get("priority"):
            goal = "There is no pending work in the displayed metrics. Suggest a first step in the business overview."
        if facts["goal"] == "help" and "rawSourceAccess" in facts:
            goal = "Explain which feature definitions you use and whether you can read raw application files."
        elif facts["goal"] == "help":
            if facts.get("reviewForms"):
                facts = {"dashboard": facts["workspace"], "analysis": "current company counts",
                         "available draft forms": facts["reviewForms"], "owner approval required": True}
            else:
                goal = "Describe only the available read access. Do not offer to draft or apply changes."
    else:
        return
    return {"facts": facts, "message": goal}


def related_questions(turn):
    """Only supply a previous question when the current message refers back."""
    if turn.social or turn.intent or turn.evidence or not turn.history:
        return []
    query = turn.prompt.casefold().strip(" ?.!")
    if not (FOLLOW.fullmatch(query) or re.search(
            r"^(?:continue|elaborate|tell me more|what about|how about|why is that)\b|"
            r"\b(?:it|its|this|that|these|those|they|them|their|the same)\b", query)):
        return []
    previous = []
    for message in reversed(turn.history[-3:]):
        previous.insert(0, message)
        if not FOLLOW.fullmatch(message.casefold().strip(" ?.!")):
            break
    return previous


def about_assistant(turn):
    """Resolve the subject before generation so a leading question cannot redefine the service."""
    surface = {"customer": "customer marketplace", "company": "business dashboard",
               "setup": "business onboarding"}[turn.mode]
    scope = ("solar equipment, quotes and finding providers" if turn.mode == "customer"
             else "business registration and setup" if turn.mode == "setup"
             else "solar questions, authorized business reports, and setup guidance")
    subjects = {
        "identity": "Introduce yourself and explain your role.",
        "human": "Clarify whether you are a human or AI.",
        "purpose": "Explain why this assistant was developed and what it helps users do.",
        "abilities": "Briefly describe how you help here.",
        "example": "Give a single example of a question in scope.",
        "location": "Where in the app are you talking from? Explain that AI has no physical location.",
        "solarKnowledge": "Which solar topics can you explain? Give concrete examples like panels, inverters and storage.",
        "limits": "Explain the limits on access and actions. Mention one useful alternative.",
        "coding": "Can this assistant write or debug software? Give a direct answer about this service's scope.",
        "codingReason": "Explain why general programming is outside your solar support role.",
    }
    intent = turn.intent
    if intent not in subjects:
        return None
    facts = {"assistant": "Ummukulsu", "interface": "MY SOLAR " + surface, "scope": scope}
    if intent in ("purpose", "example"):
        facts["example"] = {
            "company": "checking which steps are pending on the account setup checklist",
            "customer": "explaining the difference between solar panels and inverters",
            "setup": "explaining the remaining registration steps",
        }[turn.mode]
        if intent == "purpose":
            if re.fullmatch(r"(?:for why|why|what for|for what|why so)[ ?.!,]*", turn.prompt.strip(), re.I):
                # A short follow-up about the creator asks for the practical purpose.
                # Keep the broader capability summary for explicit role questions.
                del facts["scope"]
                subjects[intent] = "Explain how you help me in the supplied example. Use the first person."
            else:
                subjects[intent] = "Why were you built? Briefly explain your role in the first person."
    if intent in ("limits", "coding", "codingReason"):
        facts.update(access="permitted records only", programming="unsupported",
                     business_changes="require human review and confirmation")
    return {"facts": facts, "message": subjects[intent]}


# Only selection semantics and field names belong here. The writer asks the
# actual question, while the form owns option order, consent and persistence.
_SETUP_FIELDS = {
    "offers": ("catalogue offers", ("offers", "publishedOffers"),
               "the owner's preference for listing catalogue offers, skipping the catalogue or deciding later"),
    "team": ("team access", ("employees", "invitations"),
             "the owner's preference for working solo, inviting teammates or deciding later"),
    "opening": ("opening records", ("customers", "inventory", "invoices", "imports"),
                "whether to start fresh, acknowledge a completed review of opening records or defer review. "
                "The choice never imports or erases records"),
    "communications": ("communication settings", (),
                       "whether the owner has reviewed contact and notification settings"),
}


def dashboard_request(intent, data):
    """Give the writer just the fact being asked about, without unrelated counts."""
    if intent == "navigation" and data.get("tabs"):
        subject = {
            "tools": "tabs in Virtual CEO", "talk": "tabs in Talk to Ummukulsu",
            "autopilot": "tabs in Autopilot", "booster": "tabs in Sales Booster",
            "marketplace": "tabs in My Solar Marketplace",
        }.get(data["scope"], "top-level tabs on your dashboard")
        return {"facts": {subject: len(data["tabs"])},
                "message": f"Report the number of {subject}. Use digits."}
    if intent != "setup" or "registrationDraft" in data or data.get("setupAccess") is False:
        return None
    goal = data.get("goal")
    if goal in ("profile", "identity") and "profileSaved" in data:
        subject = "public identity" if goal == "identity" else "company profile"
        return {"facts": {subject: "saved" if data["profileSaved"] else "not saved yet"},
                "message": f"State the current status of your {subject}."}
    if goal == "priority" and "profileSaved" in data:
        facts = {"company setup, first step": "company profile",
                 "status": "already saved" if data["profileSaved"] else "not saved yet"}
        if not data.get("nextTitle"):
            facts["company setup checklist"] = "complete"
        return {"facts": facts,
                "message": "State which step comes first in company setup and whether it is already saved."}
    if goal == "status" and "remaining" in data:
        return {"facts": {"company setup": {"completed": data["completed"], "total": data["total"]}},
                "message": "Report how many company setup steps you have completed out of the total. Use digits."}
    return None


def dashboard_labels(intent, data, locale):
    """Keep menu and checklist labels verbatim and in the same order as the UI."""
    if intent == "navigation":
        return ["• " + title for title in data["tabs"]]
    first = data.get("nextTitle")
    labels = []
    if first:
        if data["nextState"] == "pending":
            heading = {"en": "Awaiting acceptance", "ml": "സ്വീകാര്യത കാത്തിരിക്കുന്നു", "ta": "ஏற்புக்காகக் காத்திருக்கிறது"}
        else:
            heading = {"en": "Next", "ml": "അടുത്തത്", "ta": "அடுத்து"}
        labels.append(heading.get(locale or "en", "→") + " · " + first)
    labels.extend("• " + title for title in data.get("remaining", []) if title != first)
    return labels


def setup_request(data):
    """Prepare an instruction and real, scoped data, never a response template."""
    if data.get("setupAccess") is False:
        return {"message": "Explain the missing permission to check account setup. Do not infer its status."}
    if "registrationDraft" in data:
        return {"facts": data, "message": (
            "Explain the actual registration progress and next owner action. A draft is not a created company. "
            "If a step is supplied, report it as the current step, not the number completed. "
            "Do not infer any employees from planned positions.")}
    if "remaining" not in data:
        return None
    goal = data.get("goal")
    counts = data.get("counts", {})
    if goal == "question":
        step = data["next"]
        label, relevant, decision = _SETUP_FIELDS[step]
        key = "communicationsReviewed" if step == "communications" else step
        dashboard = {k: counts[k] for k in relevant if k in counts}
        facts = {"topic": label, "saved preference": data["choices"][key], "dashboard": dashboard}
        task = "Ask about " + decision + "."
        if step == "opening" and dashboard:
            if any(dashboard.values()):
                field = next(k for k, count in dashboard.items() if count)
                task = (f"The dashboard already shows {dashboard[field]} {field}. "
                        "Refer to that figure and ask whether the owner has reviewed those opening records.")
            elif len(dashboard) == len(relevant):
                task = "Given an empty opening record list, " + task.lower()
        return {"facts": facts, "message": task}
    facts = {"completed": data["completed"], "total": data["total"], "pending": data["pending"],
             "remaining": dict(zip(data["remaining"], data["blockers"]))}
    if "first offer missing" in data["blockers"]:
        facts["offer requirement"] = "a saved catalogue offer"
    if "no active teammate or pending invitation" in data["blockers"]:
        facts["team requirement"] = "a team member must join"
    if not data["remaining"]:
        if goal == "summary":
            facts["account status"] = data["lifecycle"].replace("_", " ")
            task = ("Briefly explain my current account status and whether any checklist work remains. "
                    "Do not imply my choices activated the business or published anything.")
        else:
            task = ("Is my setup checklist complete? Answer directly in one sentence with the exact counts. "
                    "Do not imply activation, publication or any other action.")
    elif goal == "blockers":
        task = ("Explain what is holding up setup and what the owner can do next. "
                "A preference never creates an offer, a team member or a record.")
    elif goal == "guide" and data.get("inline"):
        task = ("Address me directly in one short sentence. Explain how many setup steps I have left. "
                "No list or question here. Individual questions follow. Do not choose or claim a save.")
    else:
        task = ("Explain my progress conversationally in two short sentences. Mention the exact completed "
                "and total counts, name the remaining steps and suggest one next action. No field labels.")
    if "invitation awaiting acceptance" in data["blockers"]:
        task += " Explain that the invited employee must accept the invitation. The owner cannot accept it for them."
    if data["remaining"]:
        # Distinguish recorded preferences from completed work. Only relevant
        # dashboard counts are useful for unfinished steps.
        states = data.get("states", {})
        fields = {key for step, (_, keys, _) in _SETUP_FIELDS.items()
                  if states.get(step) in ("todo", "pending", "later") for key in keys}
        if states.get("coverage") == "todo":
            fields.add("coverage")
        facts["dashboard"] = {k: v for k, v in counts.items() if k in fields}
    return {"facts": facts, "message": task}


def automation_request(data):
    if data["access"] != "available":
        return {"message": "Explain that configuring Autopilot requires an active, authorized owner workspace. "
                           "No mode was changed. Do not suggest external tools."}
    instruction = {
        "copilot": "Explain the closest supported mode to Copilot and where to choose it. Owner approval is required.",
        "configure": "Explain where to configure Autopilot using the named screen and controls in order.",
        "pause": "How can the owner pause Autopilot? Check the current mode first.",
        "status": "What is the current Autopilot mode?",
    }[data["request"]]
    facts = {k: v for k, v in data.items() if k not in ("request", "access", "changed", "eligibleTeam")}
    if data["request"] == "copilot":
        facts["equivalent of Copilot"] = "Review first"
    if data.get("eligibleTeam") is False:
        facts["automatic assignments"] = "requires an eligible sales team"
    return {"facts": facts, "message": instruction + " No mode changed in chat. No scripts or integrations."}
