"""Local English to Malayalam translation of a single selected chat message."""

import re
from functools import lru_cache

from .prepare import EN_ML

MALAYALAM = re.compile(r"[അ-ഹൺ-ൿ]")
# Keep list markers, source references and paragraph boundaries outside the decoder.
BOUNDARY = re.compile(
    r"(\r?\n|[•·]|\[\d+(?:,\s*\d+)*\]|(?m:^[ \t]*(?:[-*]|\d+[.)])[ \t]+)|(?<=[.!?])\s+(?=[A-Z]))"
)
BRAND = re.compile(r"\b(?:MY SOLAR|Ummukulsu)\b", re.I)
RATIO = re.compile(r"\b([0-9]+)\s+(?:out of|of)\s+([0-9]+)\b", re.I)
QUANTITY = re.compile(
    r"((?:(?:INR|₹|Rs\.?|[$€£])\s*)?-?[0-9]+(?:[,.][0-9]+)*(?:/[0-9]+)?"
    r"(?:\s?%|\s?(?:[kM]?W[hp]?|Ah|V|kVA)\b)?)", re.I
)
LOCKED = re.compile(f"{BRAND.pattern}|{QUANTITY.pattern}", re.I)
MARKER = re.compile(r"\b[XYZ]\b")
CLAUSE = re.compile(r"([,;]\s+|\s+(?=for\b|and\b))", re.I)


@lru_cache(maxsize=1)
def runtime():
    # Keep only the loaded models between requests. Never cache company text.
    from ctranslate2 import Translator
    from sentencepiece import SentencePieceProcessor

    tokenizer = SentencePieceProcessor(model_file=str(EN_ML / "model.en-ml.spm"))
    translator = Translator(str(EN_ML), device="cpu", compute_type="int8",
                            inter_threads=1, intra_threads=2)
    return tokenizer, translator


def segments(text):
    for index, value in enumerate(BOUNDARY.split(text)):
        if index % 2:
            yield value, False
            continue
        # Bound even an unpunctuated paragraph without silently dropping its end.
        while len(value) > 320:
            cut = value.rfind(" ", 0, 321)
            if cut < 1:
                raise ValueError("No word boundary in translation input")
            yield value[:cut], True
            yield " ", False
            value = value[cut + 1:]
        yield value, True


def prepare_phrase(text):
    # Keep a progress fraction together even when Malayalam would put the
    # denominator first. A separated "out of" has a different meaning.
    source = RATIO.sub(r"\1/\2", text)
    source = re.sub(r"\b(about|with|using|to|of|choose|explore) solar(?=[?!.]|$)",
                    r"\1 solar energy", source, flags=re.I)
    source = re.sub(r"\bquotation(?= is (?:INR|₹|Rs\.?))", "quoted price", source, flags=re.I)
    return source


def restore_quantities(source, candidate):
    # The model can spell out the unit or move the rupee symbol after a price.
    # Only restore the exact same value and unit. Never repair a changed digit.
    candidate = re.sub(r"([0-9][0-9,.]*)\s+രൂപയാണ്", r"₹\1 ആണ്", candidate)
    candidate = re.sub(r"([0-9][0-9,.]*)\s+രൂപ\b", r"₹\1", candidate)
    candidate = re.sub(r"([0-9])\s+കിലോവാട്ട്(?=\s|[.,]|$)", r"\1 kW", candidate)

    def canonical(value):
        value = re.sub(r"^(?:INR|Rs\.?)", "₹", value, flags=re.I).replace(" ", "")
        return re.sub(r"kw(h)?$", lambda m: "kWh" if m[1] else "kW", value, flags=re.I)

    expected = QUANTITY.findall(source)
    actual = QUANTITY.findall(candidate)
    if list(map(canonical, actual)) != list(map(canonical, expected)):
        return None
    values = iter(expected)
    return QUANTITY.sub(lambda _: next(values), candidate)


def protect(source, lock_amounts):
    # Use markers only in sentences that don't already contain them.
    pattern = LOCKED if lock_amounts else BRAND
    values = [match.group() for match in pattern.finditer(source)]
    if not values or MARKER.search(source) or len(values) > 3:
        return source, {}
    markers = dict(zip("XYZ", values))
    keys = iter(markers)
    return pattern.sub(lambda _: next(keys), source), markers


def decode(phrases, lock_amounts=False):
    if not phrases:
        return {}
    if len(phrases) > 96:
        raise ValueError("Too many translation fragments")
    tokenizer, translator = runtime()
    sources = [prepare_phrase(text) for text in phrases]
    protected = [protect(text, lock_amounts) for text in sources]
    inputs = [tokenizer.encode(text, out_type=str) for text, _ in protected]
    results = translator.translate_batch(
        inputs, beam_size=3, num_hypotheses=3, max_batch_size=8,
        max_input_length=0, max_decoding_length=192, return_end_token=True,
        disable_unk=True, no_repeat_ngram_size=5,
    )
    translations = {}
    for text, source, (_, markers), result in zip(phrases, sources, protected, results, strict=True):
        for tokens in result.hypotheses:
            if not tokens or tokens[-1] != "</s>":
                continue  # Never display an answer cut off at the token limit.
            candidate = tokenizer.decode(tokens[:-1]).strip()
            if markers:
                candidate = re.sub(r"(?<!\S)എക്സ്(?=\s|[.,!?]|$)", "X", candidate)
                if MARKER.findall(candidate) != list(markers):
                    continue
                candidate = MARKER.sub(lambda match: markers[match.group()], candidate)
            candidate = restore_quantities(source, candidate)
            if candidate and MALAYALAM.search(candidate) and len(candidate) <= max(80, 5 * len(text)):
                translations[text] = candidate
                break
    return translations


def translate_english(text):
    parts = list(segments(text))

    def needs_translation(value):
        return (re.search("[A-Za-z]", value) and not MALAYALAM.search(value)
                and not LOCKED.fullmatch(value.strip()))

    phrases = dict.fromkeys(value.strip() for value, prose in parts if prose and needs_translation(value))
    translated = decode(phrases)
    # When no whole sentence preserves all amounts, retry by clause. Keeping
    # quantities in context avoids translating an isolated preposition.
    retry = {}
    for phrase in phrases.keys() - translated.keys():
        source = prepare_phrase(phrase)
        if QUANTITY.search(source):
            retry[phrase] = CLAUSE.split(source)
    fragments = dict.fromkeys(part.strip() for pieces in retry.values()
                              for part in pieces[::2] if needs_translation(part))
    replacements = decode([part for part in fragments if part not in phrases])
    replacements.update(decode([part for part in fragments if part not in replacements], lock_amounts=True))

    def render(value, mapping):
        key = value.strip()
        if not needs_translation(value):
            return value
        if key not in mapping:
            if len(key.split()) <= 2 and not QUANTITY.search(key):
                return value  # A name or acronym may be unchanged in Malayalam.
            raise ValueError("Incomplete Malayalam translation")
        return value.replace(key, mapping[key], 1)

    for phrase, pieces in retry.items():
        translated[phrase] = "".join(part if i % 2 else render(part, replacements)
                                     for i, part in enumerate(pieces))
    result = "".join(render(value, translated) if prose else value for value, prose in parts)
    if MALAYALAM.search(result) and len(result) <= 12000:
        return result
    return None
