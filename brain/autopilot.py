"""Constrained executive inference. Only aggregate numbers and anonymous choices enter the model."""
from itertools import permutations

from typing import Literal

from pydantic import Field

from .dialogue import Strict
from .model import VERSION


class Option(Strict):
    case: int = Field(ge=0, le=9)
    staff: int = Field(ge=0, le=12)
    kind: Literal["allocate", "followup", "service", "project", "collection"]
    priority: Literal["low", "normal", "high", "urgent"]
    days: int = Field(ge=0, le=36500)
    load: int = Field(ge=0, le=10000)
    fit: int = Field(ge=0, le=100)


class Planning(Strict):
    model: Literal[VERSION]
    mode: Literal["autopilot"]
    goal: Literal["balanced", "leads", "delivery", "collections"]
    limit: int = Field(ge=1, le=3)
    options: list[Option] = Field(min_length=1, max_length=8)
    openLeads: int = Field(ge=0, le=100000000)
    expected: int | None = Field(ge=0, le=100000000)
    overdue: int = Field(ge=0, le=100000000)


def sequences(request):
    # One employee per case, at most one new job per employee per pass.
    yield "X"
    for size in range(1, request.limit + 1):
        for ids in permutations(range(len(request.options)), size):
            rows = [request.options[i] for i in ids]
            if len({o.case for o in rows}) == size and len({o.staff for o in rows}) == size:
                yield "".join(chr(65 + i) for i in ids)


def ranking_prompt(request, order):
    table = "\n".join(
        f"{chr(65+i)}: case {o.case} {o.kind} {o.priority}, {o.days} days waiting, "
        f"staff {o.staff} workload {o.load}, suitability {o.fit}/100"
        for i, o in enumerate(request.options[j] for j in order))
    prompt = (
        "<|im_start|>system\nYou are Ummukulsu, a solar operations planner. "
        "Pick the best job to schedule now. Prefer urgent work, "
        "long waits, lower workloads and higher suitability. All listed options passed permission and capacity checks. "
        "Answer with its letter only.<|im_end|>\n"
        f"<|im_start|>user\nFocus: {request.goal}. Open leads: {request.openLeads}. "
        f"Expected incoming: {request.expected}. Overdue tasks: {request.overdue}.\n{table}\nX: leave all work unassigned if every option is unsuitable.\nBest choice? /no_think<|im_end|>\n"
        "<|im_start|>assistant\n<think>\n\n</think>\n\n"
    )
    if len(order) == 1:
        prompt = (
            "<|im_start|>system\nYou review one internal solar business task. The employee is eligible, "
            "has capacity and permission. Decide whether this task is worthwhile. "
            "Reply Yes or No.<|im_end|>\n"
            f"<|im_start|>user\nGoal: {request.goal}. Overdue tasks: {request.overdue}. "
            f"Open leads: {request.openLeads}. Expected incoming: {request.expected}.\n{table}\n"
            "Should we schedule this task now? /no_think<|im_end|>\n"
            "<|im_start|>assistant\n<think>\n\n</think>\n\n"
        )
    return prompt


def rank(llm, request, order):
    """Average both orders while sharing only this decision's identical tokens."""
    from math import isfinite
    orders = [order, order[::-1]] if len(order) > 1 else [order]
    scores = dict.fromkeys([*order, -1], 0.0)
    previous = []
    llm.reset()
    try:
        for current in orders:
            tokens = llm.tokenize(ranking_prompt(request, current).encode(), special=True)
            if previous:
                # Tokenize complete prompts so subword boundaries match. Re-evaluate
                # at least the last token to obtain fresh next-token scores.
                keep = llm.longest_token_prefix(previous, tokens[:-1])
                if keep and llm._ctx.kv_cache_seq_rm(-1, keep, -1):
                    llm.n_tokens = keep
                else:
                    llm.reset()
            llm.eval(tokens[llm.n_tokens:])
            previous = tokens
            logits = llm._ctx.get_logits()
            for i, index in enumerate([*current, -1]):
                label = "X" if index == -1 else chr(65+i)
                if len(order) == 1:
                    label = "No" if index == -1 else "Yes"
                token, = llm.tokenize(label.encode(), add_bos=False)
                score = float(logits[token])
                if not isfinite(score):
                    raise ValueError("Invalid decision scores")
                scores[index] += score / len(orders)
        return scores
    finally:
        llm.reset()


def decide(writer, request):
    from math import tanh
    # Score the same records in both directions. A label/position preference
    # cancels for a pair; sorting canonical input keeps this order-independent.
    order = sorted(range(len(request.options)), key=lambda i: (
        request.options[i].case, request.options[i].staff, request.options[i].kind))
    scores = rank(writer.llm, request, order)
    top = max(scores.values())
    if scores[-1] >= top:
        return {"picks": []}
    focus = {"delivery": {"project", "service"}, "leads": {"allocate", "followup"},
             "collections": {"collection"}}.get(request.goal, set())
    utility = {}
    for i in order:
        o = request.options[i]
        if scores[i] <= scores[-1]:
            continue
        # A strictly dominated choice cannot displace an urgent eligible job.
        pressure = {"low": 0, "normal": .2, "high": .45, "urgent": 2.5}[o.priority]
        utility[i] = (1 + tanh((scores[i]-top)/4) + pressure + .35*(o.kind in focus)
                      + .25*min(o.days, 14)/14 + .4*o.fit/100)
    best, value = [], 0
    for sequence in sequences(request):
        picks = [ord(c)-65 for c in sequence]
        if all(i in utility for i in picks):
            # Jointly optimize distinct cases, coverage and order under capacity.
            objective = sum(utility[i] * .78**step for step, i in enumerate(picks))
            if objective > value:
                best, value = picks, objective
    return {"picks": best}



class Brief(Strict):
    model: Literal[VERSION]
    mode: Literal["executive_brief"]
    topic: Literal["workload", "sales", "planning", "explain", "next"]
    open: int = Field(ge=0)
    unassigned: int = Field(ge=0)
    overdue: int = Field(ge=0)
    due: int = Field(ge=0)
    expected: int | None = Field(ge=0)
    capacity: int | None = Field(ge=0)
    orderTrend: Literal["above", "below", "flat", "unknown"]


def advise(writer, data):
    """Generate a recommendation from the verified, de-identified current snapshot."""
    import re
    facts = (f"{data.open} open leads, {data.unassigned} without an owner. "
             f"{data.overdue} overdue tasks. {data.due} total tasks due including overdue.")
    if data.expected is not None:
        facts += f" Estimated new leads next week: {data.expected}."
    if data.capacity is not None:
        facts += f" Estimated tasks completed next week: {data.capacity}."
    if data.topic == "sales" and data.orderTrend != "unknown":
        facts += f" Expected order value vs last week: {data.orderTrend}."
    prompt = (
        "<|im_start|>system\nYou advise a solar company owner. They already see the figures. "
        "Give a practical recommendation in a single sentence of at most eighteen words. "
        "Focus on overdue work and lead ownership. Omit financial effects. "
        "Use only the evidence. No numbers, markdown, names, speculation on causes, promises, "
        "staff judgements or completed actions. Start with a verb.<|im_end|>\n"
        f"<|im_start|>user\nFocus: {data.topic}. {facts} What should I prioritize and why? /no_think"
        "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"
    )
    writer.llm.reset()
    try:
        choice = writer.llm(prompt, temperature=0, max_tokens=85, top_p=0.85,
                            stop=["<|im_end|>", "<|im_start|>"])["choices"][0]
        text = " ".join(choice["text"].split()).split(". ")[0].rstrip(".")
        if (choice["finish_reason"] != "stop" or not re.fullmatch(r"[a-zA-Z ,’'\-–—]{15,270}", text)
                or (not data.overdue and "overdue" in text.lower())
                or (not data.unassigned and "unassigned" in text.lower())
                or (not data.open and re.search(r"\b(?:open|existing) leads?\b", text, re.I))
                or re.search(r"\b(?:guarantee|pay|paid|sign|wire|fire|terminate|demote|hire|salary|"
                             r"sent|approved|I|we|will|ensures|allotted|transferred|created|profit|spend|"
                             r"credit|loan|approve|reject|zero|one|two|three|four|five|six|seven|eight|nine|ten)\b", text, re.I)):
            return {"unavailable": True}
        return {"advice": text+"."}
    finally:
        writer.llm.reset()
