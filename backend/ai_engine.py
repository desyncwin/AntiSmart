"""
Antismart AI Classification & Duplicate Detection Engine (v2 Production Upgrade).

Key Capabilities:
1. Honest Dual-Engine Architecture:
   - `GeminiLLMClassifier`: Uses current Google Gemini Interactions API (`gemini-4-hydrogen`)
     via `google-genai` SDK or `v1beta/interactions` structured JSON output with strict timeouts.
   - `HybridLocalNLPClassifier`: Deterministic bilingual (Russian + Kazakh) urban NLP classifier
     used as the explicit fallback/offline engine. Never masquerades as a cloud LLM (`is_llm=False`).
2. Robust Bilingual & Typo-Tolerant NLP:
   - Handles Russian & Kazakh formulations, short 1-2 word signals and multi-sentence descriptions.
   - Handles Kazakh texts typed with Russian keyboard characters (e.g., "коше шамы", "кубыр жарылды", "кокыс", "ашык люк").
   - Handles common spelling errors/typos via normalization + bounded Damerau-Levenshtein token matching.
3. Geospatial + Bilingual Semantic Duplicate Detection:
   - Cross-matches RU <-> KZ synonyms + Haversine distance in meters across Kyzylorda.
"""

import difflib
import json
import logging
import math
import os
import re
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence, Set
import httpx
from pydantic import BaseModel, Field

from models import AIAnalyzeResponse, DuplicateCandidate, Issue

logger = logging.getLogger("antismart.ai")

VALID_CATEGORIES = ("roads", "water", "electricity", "waste", "safety", "landscaping")
VALID_PRIORITIES = ("low", "medium", "high", "critical")
GEMINI_MODEL = "gemini-4-hydrogen"

DEPARTMENTS: Dict[str, Dict[str, str]] = {
    "roads": {
        "ru": "Отдел пассажирского транспорта и автомобильных дорог",
        "kz": "Жолаушылар көлігі және автомобиль жолдары бөлімі",
    },
    "water": {
        "ru": "Отдел водоснабжения и водоотведения (коммунальные сети)",
        "kz": "Сумен жабдықтау және су бұру бөлімі (коммуналдық желілер)",
    },
    "electricity": {
        "ru": "Служба наружного освещения и городских электросетей",
        "kz": "Сыртқы жарықтандыру және қалалық электр желілері қызметі",
    },
    "waste": {
        "ru": "Сектор санитарной очистки и обращения с ТБО",
        "kz": "Санитарлық тазалау және қатты тұрмыстық қалдықтар секторы",
    },
    "safety": {
        "ru": "Отдел общественной безопасности и дорожно-технического надзора",
        "kz": "Қоғамдық қауіпсіздік және жол-техникалық қадағалау бөлімі",
    },
    "landscaping": {
        "ru": "Отдел жилищно-коммунального хозяйства и благоустройства",
        "kz": "Тұрғын үй-коммуналдық шаруашылық және абаттандыру бөлімі",
    },
}

CATEGORY_LABELS: Dict[str, Dict[str, str]] = {
    "roads": {"ru": "Дороги и инфраструктура", "kz": "Жолдар мен инфрақұрылым"},
    "water": {"ru": "Водоснабжение", "kz": "Сумен жабдықтау"},
    "electricity": {"ru": "Электричество и освещение", "kz": "Электр қуаты және жарықтандыру"},
    "waste": {"ru": "Вывоз мусора", "kz": "Қоқыс шығару"},
    "safety": {"ru": "Общественная безопасность", "kz": "Қоғамдық қауіпсіздік"},
    "landscaping": {"ru": "Благоустройство", "kz": "Абаттандыру"},
}

# Normalization map for common typos and Russian-keyboard Kazakh typing
TYPO_REPLACEMENTS = {
    "освищен": "освещен",
    "освешен": "освещен",
    "свитофор": "светофор",
    "светафор": "светофор",
    "асвалт": "асфальт",
    "асвальт": "асфальт",
    "осфальт": "асфальт",
    "тратуар": "тротуар",
    "бардюр": "бордюр",
    "мусар": "мусор",
    "канализацы": "канализаци",
    "канализаци": "канализаци",
    "эликтрич": "электрич",
    "електрич": "электрич",
    "фанар": "фонар",
    "трансфарматор": "трансформатор",
    "детская плащадка": "детская площадка",
    "плащадк": "площадк",
    "скамеик": "скамейк",
    "качеля": "качел",
    # Common Kazakh words typed without Kazakh layout (Russian keyboard)
    "шункыр": "шұңқыр",
    "шуңкыр": "шұңқыр",
    "кубыр": "құбыр",
    "кокыс": "қоқыс",
    "коше шамы": "көше шамы",
    "коше жарыгы": "көше жарығы",
    "жарык жок": "жарық жоқ",
    "су жок": "су жоқ",
    "ашык люк": "ашық люк",
    "ашык кудык": "ашық құдық",
    "кангыбас ит": "қаңғыбас ит",
    "балалар аланы": "балалар алаңы",
    "багдаршам": "бағдаршам",
    "карангы": "қараңғы",
    "ушкын": "ұшқын",
    "орындык": "орындық",
    "аткеншек": "әткеншек",
    "кураган агаш": "қураған ағаш",
    "коршау": "қоршау",
    "кауипти": "қауіпті",
    "арык бителген": "арық бітелген",
}

# Comprehensive weighted bilingual lexicon (phrases & morphological stems)
CATEGORY_LEXICON: Dict[str, List[tuple[str, float]]] = {
    "roads": [
        ("глубокая яма", 5.0), ("огромная яма", 5.0), ("провал асфальта", 5.5),
        ("провалился асфальт", 5.5), ("не работает светофор", 5.0), ("сломан светофор", 5.0),
        ("разбитая дорога", 4.6), ("размыло дорогу", 4.8), ("стерлась разметка", 4.2),
        ("дорожный знак", 4.2), ("лежачий полицейский", 4.0), ("разрушен тротуар", 4.4),
        ("яма", 3.6), ("ямы", 3.6), ("выбоин", 3.8), ("колдобин", 3.8), ("рытвин", 3.6),
        ("асфальт", 3.4), ("дорог", 2.4), ("проезж", 2.8), ("полос", 2.0),
        ("тротуар", 3.1), ("брусчатк", 3.2), ("бордюр", 3.1), ("поребрик", 3.1),
        ("светофор", 4.0), ("разметк", 3.4), ("зебр", 3.0), ("пешеходн", 2.5),
        ("мост", 2.8), ("путепровод", 3.2), ("колея", 3.2), ("щебен", 2.6), ("гравий", 2.6),
        # Kazakh
        ("терең шұңқыр", 5.0), ("үлкен шұңқыр", 4.8), ("бағдаршам істемейді", 5.2),
        ("бағдаршам жанбайды", 5.0), ("жол бұзылған", 4.6), ("асфальт ойылған", 4.8),
        ("жол белгісі", 4.2), ("жаяу жүргінші жолы", 4.0), ("тротуар бұзылған", 4.4),
        ("шұңқыр", 4.0), ("ойық", 3.6), ("шұңқырлар", 4.0), ("тасжол", 3.5), ("тас жол", 3.5),
        ("жол", 2.4), ("жолда", 2.6), ("тротуар", 3.1), ("жиектас", 3.2),
        ("бағдаршам", 4.2), ("жолақ", 2.8), ("көпір", 3.0), ("өткел", 2.8),
    ],
    "water": [
        ("прорыв трубы", 5.6), ("прорвало трубу", 5.6), ("прорыв водопровода", 5.6),
        ("нет воды", 4.8), ("отключили воду", 4.8), ("течет вода", 4.5), ("утечка воды", 4.8),
        ("затопило улицу", 4.8), ("затопило двор", 4.8), ("затопило подвал", 5.0),
        ("прорвало канализацию", 5.4), ("течет канализация", 5.0), ("слабый напор", 4.2),
        ("ржавая вода", 4.4), ("грязная вода", 4.4), ("мутная вода", 4.2), ("питьевая вода", 4.0),
        ("канализац", 4.2), ("септик", 3.8), ("коллектор", 3.8), ("сточн", 3.6),
        ("водопровод", 4.2), ("водоснабжен", 4.2), ("труб", 3.0), ("вода", 3.0),
        ("воды", 3.0), ("водой", 2.8), ("водяной", 2.8), ("напор", 3.5), ("ржав", 3.0),
        ("затоп", 3.4), ("фонтаном бьет", 4.8), ("течь", 3.6), ("утечк", 3.8), ("колонк", 3.0),
        # Kazakh
        ("құбыр жарылды", 5.6), ("су құбыры жарылды", 5.8), ("су жоқ", 5.0),
        ("ауыз су жоқ", 5.2), ("су тоқтап қалды", 4.8), ("су ағып жатыр", 4.8),
        ("су кетіп жатыр", 4.6), ("су басты", 4.8), ("жертөлені су басты", 5.2),
        ("кәріз суы", 5.0), ("кәріз бітелді", 4.8), ("қысым төмен", 4.2), ("қысым әлсіз", 4.2),
        ("лай су", 4.4), ("сары су", 4.2), ("лас су", 4.4), ("ауыз су", 4.0),
        ("кәріз", 4.2), ("су құбыр", 4.4), ("құбыр", 3.2), ("сумен", 3.4),
        ("судың", 3.0), ("суы ", 2.8), ("су ", 2.8),
    ],
    "electricity": [
        ("оголенный провод", 5.8), ("оборван провод", 5.8), ("оборванный провод", 5.8),
        ("висит провод", 5.0), ("искрит столб", 5.5), ("искрит провод", 5.6), ("искрит щиток", 5.5),
        ("нет освещения", 4.8), ("не горят фонари", 4.8), ("не горит фонарь", 4.6),
        ("нет света", 4.6), ("отключили свет", 4.8), ("отключили электричество", 4.8),
        ("перегорела лампа", 4.2), ("мигает фонарь", 4.0), ("скачет напряжение", 4.2),
        ("освещен", 3.8), ("фонар", 3.8), ("светильник", 3.8), ("прожектор", 3.5),
        ("столб", 2.6), ("опор", 2.4), ("провод", 3.6), ("кабел", 3.5), ("лэп", 3.8),
        ("электрич", 4.0), ("электроэнерг", 4.0), ("электросет", 4.0), ("трансформатор", 4.2),
        ("щиток", 3.6), ("искрит", 4.2), ("замыкан", 4.2), ("темно", 2.8), ("темень", 3.0),
        ("ламп", 3.2), ("горсвет", 4.2), ("напряжен", 3.2),
        # Kazakh
        ("жалаңаш сым", 5.8), ("үзілген сым", 5.8), ("сым үзіліп тұр", 5.8),
        ("сым салбырап тұр", 5.0), ("көше шамы жанбайды", 5.0), ("шамдар жанбайды", 5.0),
        ("жарық жоқ", 4.8), ("жарық өшіп қалды", 4.8), ("электр қуаты жоқ", 5.0),
        ("бағанадан ұшқын", 5.5), ("электр қуаты", 4.2), ("жарықтандыру", 4.0),
        ("көше жарығы", 4.4), ("шам", 3.6), ("шамдар", 3.8), ("сым", 3.5),
        ("электр бағанасы", 4.2), ("бағана", 2.8), ("қараңғы", 3.0), ("ұшқын", 4.2),
        ("электр", 3.8), ("кернеу", 3.4), ("трансформатор", 4.2),
    ],
    "waste": [
        ("стихийная свалка", 5.2), ("несанкционированная свалка", 5.2),
        ("переполнен контейнер", 4.8), ("переполнены баки", 4.8), ("переполнены контейнеры", 4.8),
        ("не вывозят мусор", 5.0), ("горы мусора", 4.8), ("строительный мусор", 4.6),
        ("мусорные баки", 4.4), ("разбросан мусор", 4.6), ("мешки с мусором", 4.4),
        ("мусор", 4.0), ("свалк", 4.4), ("контейнер", 3.6), ("урн", 3.4),
        ("бак", 3.0), ("баки", 3.2), ("тбо", 4.2), ("отход", 3.6), ("хлам", 3.2),
        ("вонь", 2.8), ("тухл", 2.8), ("антисанитар", 3.8), ("крысы", 3.2),
        # Kazakh
        ("қоқыс шығарылмайды", 5.2), ("контейнер толып кетті", 5.0), ("жәшіктер толып тұр", 4.8),
        ("қоқыс үйіндісі", 5.0), ("заңсыз қоқыс", 5.0), ("құрылыс қоқысы", 4.6),
        ("қоқыс шашылып жатыр", 4.8), ("қоқыс жәшігі", 4.6),
        ("қоқыс", 4.2), ("қалдық", 3.8), ("жәшік", 3.2), ("контейнер", 3.6),
        ("үйінді", 3.6), ("жағымсыз иіс", 3.2), ("сасық иіс", 3.4), ("тазалық", 2.6),
    ],
    "safety": [
        ("канализационный люк", 6.2), ("открытый люк", 6.0), ("открыт люк", 6.0), ("нет крышки люка", 6.0),
        ("украли люк", 5.8), ("открытый колодец", 5.8), ("незакрытый колодец", 5.8),
        ("стая собак", 5.0), ("бродячие собаки", 5.0), ("бездомные собаки", 5.0),
        ("агрессивные собаки", 5.4), ("укусила собака", 5.6), ("кидаются собаки", 5.2),
        ("угроза обрушения", 5.5), ("аварийное здание", 5.0), ("падает штукатурка", 4.8),
        ("сосульки с крыши", 4.8), ("не работает камера", 4.2), ("сломано ограждение", 4.2),
        ("люк", 4.5), ("бродяч", 4.0), ("бездомн", 3.6), ("собак", 3.8), ("псы", 3.6),
        ("опасн", 3.0), ("обрушен", 4.4), ("камер", 3.2), ("сергек", 3.8),
        ("видеонаблюден", 3.6), ("огражден", 3.0), ("перил", 3.0), ("хулиган", 3.6),
        # Kazakh (including consonant voicing к -> г in possessive forms: люк -> люгі / люгінің)
        ("кәріз люг", 6.4), ("ашық люк", 6.0), ("құдық ашық", 5.8), ("люк қақпағы жоқ", 6.0),
        ("люгінің қақпағы жоқ", 6.2), ("қақпағы жоқ", 5.6), ("қақпақсыз құдық", 5.8),
        ("ашық жатыр", 4.4), ("құлап кету", 4.2),
        ("қаңғыбас ит", 5.0), ("бұралқы ит", 5.0),
        ("иттер қаптап", 4.8), ("ит қауып алды", 5.6), ("құлау қаупі", 5.5),
        ("апатты ғимарат", 5.0), ("қоршау сынған", 4.2), ("бейнебақылау камерасы", 4.2),
        ("люк", 4.5), ("люг", 4.5), ("иттер", 3.8), ("қауіпті", 3.0), ("қауіпсіздік", 3.6),
        ("бейнебақылау", 3.6), ("қоршау", 3.0), ("бұзақы", 3.6),
    ],
    "landscaping": [
        ("детская площадка", 4.8), ("сломаны качели", 4.6), ("сломана горка", 4.6),
        ("сухие деревья", 4.2), ("поваленное дерево", 4.4), ("упало дерево", 4.5),
        ("сломана скамейка", 4.5), ("сломана лавочка", 4.5), ("забит арык", 4.5),
        ("не работает фонтан", 4.2), ("высох газон", 4.0), ("обрезка деревьев", 4.0),
        ("парк", 3.2), ("сквер", 3.4), ("аллея", 3.2), ("набережн", 3.0),
        ("скамейк", 3.8), ("лавочк", 3.8), ("беседк", 3.5), ("площадк", 3.4),
        ("воркаут", 3.6), ("качел", 3.8), ("горк", 3.2), ("песочниц", 3.5),
        ("дерев", 3.0), ("ветк", 2.8), ("сухостой", 3.8), ("газон", 3.5), ("клумб", 3.5),
        ("озеленен", 3.8), ("полив", 3.0), ("арык", 3.8), ("фонтан", 3.5), ("благоустройств", 3.8),
        # Kazakh
        ("балалар алаңы", 4.8), ("ойын алаңы", 4.6), ("орындық сынған", 4.6),
        ("әткеншек сынған", 4.6), ("қураған ағаш", 4.4), ("ағаш құлап", 4.5),
        ("арық бітелген", 4.6), ("субұрқақ істемейді", 4.2), ("көгал қурап", 4.0),
        ("саябақ", 3.4), ("сквер", 3.4), ("аллея", 3.2), ("орындық", 3.8),
        ("әткеншек", 3.8), ("сырғанақ", 3.5), ("ағаш", 3.0), ("бұтақ", 2.8),
        ("көгалдандыру", 3.8), ("көгал", 3.4), ("гүлзар", 3.5), ("арық", 3.8),
        ("субұрқақ", 3.6), ("абаттандыру", 3.8),
    ],
}

# Canonical single-word stems for fuzzy typo matching when exact match misses
FUZZY_VOCAB: Dict[str, str] = {
    "светофор": "roads", "асфальт": "roads", "тротуар": "roads", "выбоина": "roads", "бордюр": "roads",
    "бағдаршам": "roads", "шұңқыр": "roads", "жиектас": "roads",
    "водопровод": "water", "канализация": "water", "затопило": "water", "құбыр": "water", "кәріз": "water",
    "освещение": "electricity", "электричество": "electricity", "фонарь": "electricity", "провод": "electricity",
    "трансформатор": "electricity", "жарықтандыру": "electricity", "бағана": "electricity",
    "мусор": "waste", "контейнер": "waste", "свалка": "waste", "қоқыс": "waste", "қалдық": "waste",
    "собаки": "safety", "бродячие": "safety", "обрушение": "safety", "видеонаблюдение": "safety", "қаңғыбас": "safety",
    "скамейка": "landscaping", "лавочка": "landscaping", "качели": "landscaping", "озеленение": "landscaping",
    "орындық": "landscaping", "әткеншек": "landscaping", "саябақ": "landscaping", "абаттандыру": "landscaping",
}

CRITICAL_SIGNALS = [
    "открытый люк", "открыт люк", "нет крышки люка", "украли люк", "открытый колодец", "незакрытый колодец",
    "оголенный провод", "оборван провод", "оборванный провод", "искрит", "бьет током", "удар током",
    "прорыв трубы", "прорвало трубу", "прорыв водопровода", "затопило подвал", "затопило улицу", "затопило двор",
    "угроза жизни", "угроза обрушения", "обрушен", "провал асфальта", "провалился асфальт",
    "укусила собака", "кидаются на детей", "дети падают", "могут провалиться", "могут упасть",
    "возле школы", "у школы", "рядом со школой", "у детского сада", "возле садика", "критич", "чп", "авария",
    # Kazakh
    "ашық люк", "люк қақпағы жоқ", "люгінің қақпағы жоқ", "қақпағы жоқ", "құдық ашық", "қақпақсыз құдық",
    "жалаңаш сым", "үзілген сым", "сым үзіліп", "ұшқын", "тоқ соғады", "құбыр жарылды", "су басты",
    "құлау қаупі", "құлап кету", "ит қауып алды", "мектеп жанында", "мектеп маңында", "мектептің",
    "балабақша маңында", "балабақша жанында", " шұғыл ", " апат ", "апатты жағдай", "өмірге қауіпті",
]

HIGH_SIGNALS = [
    "глубокая яма", "огромная яма", "пробивают колеса", "не работает светофор", "сломан светофор",
    "стая собак", "бродячие собаки", "агрессивные собаки", "нет воды", "отключили воду",
    "нет света", "отключили свет", "отключили электричество", "полная темнота", "не горят фонари",
    "ряд фонарей", "неделю не вывозят", "стихийная свалка", "перекрыт проезд", "больниц", "поликлиник",
    "острый угол", "опасно", "сильная течь", "течет канализация", "прорвало канализацию",
    # Kazakh
    "терең шұңқыр", "үлкен шұңқыр", "дөңгелегін жарады", "бағдаршам істемейді", "бағдаршам жанбайды",
    "қаңғыбас ит", "бұралқы ит", "иттер қаптап", "су жоқ", "ауыз су жоқ", "жарық жоқ",
    "жарық өшіп", "көше шамы жанбайды", "шамдар жанбайды", "мүлдем қараңғы", "апта бойы",
    "заңсыз қоқыс", "аурухана", "емхана", "қауіпті",
]

LOW_SIGNALS = [
    "покрасить", "побелить", "подкрасить", "косметич", "небольшая", "мелкий ремонт", "пожелание",
    "предлагаю", "обновить табличку", "подстричь газон", "посадить цветы", "выцвела", "скрипит",
    "сухие ветки", "забит поливной арык", "сломаны две деревянные скамейки", "сломана скамейка",
    # Kazakh
    "сырлау", "бояу", "әктеу", "кішкене", "ұсыныс", "тақтайша", "шөп шабу", "гүл егу",
    "қураған бұтақ", "арық бітелген", "орындық сынған",
]

# Cross-lingual concept equivalence for RU <-> KZ duplicate matching
BILINGUAL_CONCEPT_MAP = {
    "люк": "manhole", "люг": "manhole", "колод": "manhole", "құдық": "manhole", "қақпа": "manhole",
    "школ": "school", "мекте": "school",
    "яма": "pothole", "выбои": "pothole", "шұңқы": "pothole", "ойық": "pothole",
    "асфал": "asphalt", "жол": "road", "дорог": "road",
    "свето": "trafficlight", "бағда": "trafficlight",
    "труб": "pipe", "құбыр": "pipe", "жарыл": "burst", "проры": "burst", "прорв": "burst",
    "вода": "water", "воды": "water", "су": "water", "ауыз": "water",
    "фонар": "light", "освещ": "light", "шам": "light", "шамда": "light", "жарық": "light",
    "провод": "wire", "сым": "wire", "столб": "pole", "баған": "pole",
    "мусор": "waste", "қоқыс": "waste", "конте": "bin", "жәшік": "bin", "свалк": "dump",
    "собак": "dog", "ит": "dog", "иттер": "dog", "қаңғы": "dog",
    "скаме": "bench", "лавоч": "bench", "орынд": "bench",
    "качел": "swing", "әткен": "swing", "площа": "playground", "алаңы": "playground",
    "арык": "aryk", "арық": "aryk", "парк": "park", "саяба": "park",
}

KAZAKH_CHARS = set("әіңғүұқөһӘІҢҒҮҰҚӨҺ")
KAZAKH_WORDS = {
    "жол", "жолда", "көше", "көшесі", "шам", "шамдар", "қоқыс", "су", "құбыр",
    "ашық", "жанында", "маңында", "шағын", "аудан", "ауданында", "жоқ", "керек",
    "бітелген", "сынған", "жарылды", "жанбайды", "үйдің", "балалар",
    # Transliterated Kazakh indicators
    "коше", "шамы", "кубыр", "кокыс", "жарык", "жок", "ашык", "шункыр", "жанбайды",
}


def normalize_for_matching(text: str) -> str:
    s = text.lower().replace("ё", "е")
    # Collapse 3+ repeated letters into 1, and common accidental double vowels
    s = re.sub(r"([а-яәіңғүұқөһa-z])\1{2,}", r"\1", s)
    for typo, corr in TYPO_REPLACEMENTS.items():
        if typo in s:
            s = s.replace(typo, corr)
    return s


def detect_language(text: str) -> str:
    if any(ch in KAZAKH_CHARS for ch in text):
        return "kz"
    words = set(re.findall(r"[а-яёa-z]+", text.lower()))
    if len(words.intersection(KAZAKH_WORDS)) >= 2:
        return "kz"
    return "ru"


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


STOPWORDS = {
    "в", "на", "и", "по", "ул", "улица", "улице", "дом", "дома", "возле", "около", "рядом",
    "уже", "очень", "прошу", "пожалуйста", "это", "не", "нет", "за", "из", "от", "для", "что",
    "город", "кызылорда", "қызылорда", "көшесі", "көшесінде", "үй", "жанында", "маңында",
    "және", "мен", "бен", "үшін", "бар", "осы", "сұраймыз", "мкр",
}


def tokenize_stems(text: str) -> Set[str]:
    norm = normalize_for_matching(text)
    raw_tokens = re.findall(r"[а-яәіңғүұқөһa-z0-9]{2,}", norm)
    stems: Set[str] = set()
    for tok in raw_tokens:
        if tok in STOPWORDS:
            continue
        prefix = tok[:5] if len(tok) > 5 else tok
        stems.add(prefix)
        # Add cross-lingual concept token so RU and KZ reports about the same issue match!
        for k, concept in BILINGUAL_CONCEPT_MAP.items():
            if tok.startswith(k):
                stems.add(f"#{concept}")
    return stems


def find_duplicates(
    description: str,
    category: str,
    latitude: Optional[float],
    longitude: Optional[float],
    existing_issues: Sequence[Issue],
) -> List[DuplicateCandidate]:
    new_stems = tokenize_stems(description)
    candidates: List[DuplicateCandidate] = []

    for issue in existing_issues:
        if issue.status == "resolved":
            continue

        issue_stems = tokenize_stems(f"{issue.description} {issue.ai_summary} {issue.address}")
        union_len = len(new_stems | issue_stems)
        text_sim = (len(new_stems & issue_stems) / union_len) if union_len > 0 else 0.0

        dist_m = 999999.0
        if latitude is not None and longitude is not None:
            dist_m = haversine_meters(latitude, longitude, issue.latitude, issue.longitude)

        cat_bonus = 0.30 if issue.category == category else 0.0
        geo_score = 0.0
        if dist_m <= 150:
            geo_score = 0.45
        elif dist_m <= 350:
            geo_score = 0.35
        elif dist_m <= 650:
            geo_score = 0.20

        combined = min(0.98, round(text_sim * 0.55 + cat_bonus + geo_score, 2))

        is_probable_dup = (
            (issue.category == category and dist_m <= 450 and (text_sim >= 0.10 or dist_m <= 220))
            or (issue.category == category and text_sim >= 0.38 and dist_m <= 2000)
            or (latitude is None and issue.category == category and text_sim >= 0.34)
        )

        if is_probable_dup and combined >= 0.48:
            candidates.append(
                DuplicateCandidate(
                    id=issue.id,
                    ticket_code=issue.ticket_code,
                    ai_summary=issue.ai_summary,
                    category=issue.category,
                    priority=issue.priority,
                    status=issue.status,
                    address=issue.address,
                    distance_meters=int(round(dist_m)) if dist_m < 900000 else 0,
                    similarity=combined,
                )
            )

    candidates.sort(key=lambda c: (-c.similarity, c.distance_meters))
    return candidates[:3]


def build_concise_summary(text: str, category: str, detected_lang: str) -> str:
    cleaned = re.sub(r"\s+", " ", text).strip()
    first_part = re.split(r"[.!?;\n]+", cleaned)[0].strip()
    first_part = re.sub(
        r"^(здравствуйте|добрый день|внимание|саламатсыз ба|қайырлы күн|назар аударыңыз|прошу помочь|просим)[,\s!:-]*",
        "",
        first_part,
        flags=re.IGNORECASE,
    ).strip()

    if not first_part:
        first_part = cleaned

    if len(first_part) > 105:
        first_part = first_part[:102].rsplit(" ", 1)[0] + "…"

    if first_part:
        first_part = first_part[0].upper() + first_part[1:]

    cat_prefix = CATEGORY_LABELS[category][detected_lang]
    if len(first_part) < 18:
        return f"{cat_prefix}: {first_part}"
    return first_part


@dataclass
class ClassificationOutcome:
    category: str
    priority: str
    summary: str
    confidence: float
    provider: str
    is_llm: bool
    reasoning: List[str]
    fallback_used: bool = False
    fallback_reason: Optional[str] = None


class BaseAIClassifier(ABC):
    @abstractmethod
    def classify(self, text: str, ui_lang: str = "ru") -> ClassificationOutcome:
        """Classifies citizen issue text and returns structured outcome."""


class HybridLocalNLPClassifier(BaseAIClassifier):
    """
    Deterministic bilingual RU/KZ urban NLP classifier with typo normalization,
    fuzzy stem recovery, and severity calibration. Explicitly reports `is_llm=False`.
    """

    def classify(self, text: str, ui_lang: str = "ru") -> ClassificationOutcome:
        norm = normalize_for_matching(text)
        padded = f" {norm} "
        detected_lang = detect_language(text)
        scores: Dict[str, float] = {cat: 0.0 for cat in VALID_CATEGORIES}
        matched_terms: Dict[str, List[str]] = {cat: [] for cat in VALID_CATEGORIES}

        for cat, entries in CATEGORY_LEXICON.items():
            for phrase, weight in entries:
                target = phrase if phrase.endswith(" ") else phrase
                if target in padded:
                    scores[cat] += weight
                    matched_terms[cat].append(phrase.strip())

        # Fuzzy single-word recovery when typo prevented substring match
        if max(scores.values()) < 2.5:
            words = re.findall(r"[а-яәіңғүұқөһa-z]{4,}", norm)
            vocab_keys = list(FUZZY_VOCAB.keys())
            for w in words:
                close = difflib.get_close_matches(w, vocab_keys, n=1, cutoff=0.78)
                if close:
                    matched_word = close[0]
                    cat = FUZZY_VOCAB[matched_word]
                    scores[cat] += 3.2
                    matched_terms[cat].append(f"{w}≈{matched_word}")

        best_cat = max(scores, key=lambda k: scores[k])
        best_score = scores[best_cat]

        if best_score == 0.0:
            best_cat = "landscaping"
            confidence = 0.65
        else:
            total_score = sum(scores.values())
            dominance = best_score / total_score if total_score > 0 else 0.7
            confidence = round(min(0.96, max(0.75, 0.67 + dominance * 0.28)), 2)

        # Priority evaluation with clean word-padded matching
        padded_punct = re.sub(r"[^\w\s]", " ", norm)
        padded_words = f" {re.sub(r'\\s+', ' ', padded_punct).strip()} "

        crit_hits = [s.strip() for s in CRITICAL_SIGNALS if s in padded_words]
        high_hits = [s.strip() for s in HIGH_SIGNALS if s in padded_words]
        low_hits = [s.strip() for s in LOW_SIGNALS if s in padded_words]

        if crit_hits:
            priority = "critical"
        elif high_hits:
            priority = "high"
        elif low_hits:
            priority = "low"
        else:
            priority = "medium"

        summary = build_concise_summary(text, best_cat, detected_lang)

        reasoning: List[str] = []
        top_matches = list(dict.fromkeys(matched_terms[best_cat]))[:3]
        if ui_lang == "kz":
            if top_matches:
                reasoning.append(f"Анықталған негізгі маркерлер: {', '.join(top_matches)}")
            else:
                reasoning.append("Мәтін контексті бойынша жалпы абаттандыру санаты таңдалды")
            if crit_hits:
                reasoning.append(f"Қауіпсіздікке тікелей қатер белгісі ({crit_hits[0]}) → Критикалық басымдық")
            elif high_hits:
                reasoning.append(f"Маңыздылық белгісі анықталды ({high_hits[0]}) → Жоғары басымдық")
            elif low_hits:
                reasoning.append("Жоспарлы ағымдағы жөндеу деңгейі → Төмен басымдық")
        else:
            if top_matches:
                reasoning.append(f"Ключевые маркеры текста: {', '.join(top_matches)}")
            else:
                reasoning.append("По общему контексту отнесено к категории благоустройства")
            if crit_hits:
                reasoning.append(f"Обнаружен фактор повышенного риска ({crit_hits[0]}) → Критический приоритет")
            elif high_hits:
                reasoning.append(f"Обнаружен маркер срочности ({high_hits[0]}) → Высокий приоритет")
            elif low_hits:
                reasoning.append("Плановое косметическое обращение → Низкий приоритет")

        return ClassificationOutcome(
            category=best_cat,
            priority=priority,
            summary=summary,
            confidence=confidence,
            provider="local-hybrid-nlp",
            is_llm=False,
            reasoning=reasoning,
        )


class _GeminiSchemaModel(BaseModel):
    category: str = Field(description="One of: roads, water, electricity, waste, safety, landscaping")
    priority: str = Field(description="One of: low, medium, high, critical")
    summary: str = Field(description="Concise 1-sentence summary in the citizen's language (max 105 chars)")
    confidence: float = Field(description="Confidence score between 0.75 and 0.99")
    reasoning: List[str] = Field(description="2 short explanation points in requested UI language")


class GeminiLLMClassifier(BaseAIClassifier):
    """
    Google Gemini Interactions API (`gemini-4-hydrogen`) classifier with structured JSON output,
    strict timeouts, and transparent fallback to `HybridLocalNLPClassifier` on timeout/API failure.
    """

    def __init__(self, api_key: str, fallback: HybridLocalNLPClassifier, timeout_sec: float = 6.5):
        self.api_key = api_key
        self.fallback = fallback
        self.timeout_sec = timeout_sec

    def _localize_error(self, code: str, ui_lang: str) -> str:
        messages = {
            "timeout": {
                "ru": "Превышено время ожидания Gemini API — применён локальный резервный классификатор.",
                "kz": "Gemini API күту уақыты асып кетті — жергілікті резервтік жіктеуіш қолданылды.",
            },
            "api_error": {
                "ru": "Сервис Gemini API временно недоступен — применён локальный резервный классификатор.",
                "kz": "Gemini API уақытша қолжетімсіз — жергілікті резервтік жіктеуіш қолданылды.",
            },
        }
        return messages.get(code, messages["api_error"])["kz" if ui_lang == "kz" else "ru"]

    def classify(self, text: str, ui_lang: str = "ru") -> ClassificationOutcome:
        target_lang_name = "Kazakh" if ui_lang == "kz" else "Russian"
        prompt = (
            "You are an urban issue classifier for Kyzylorda Smart City (Antismart). "
            "Classify the citizen report (written in Russian or Kazakh) into exact JSON matching the schema.\n"
            "- category MUST be one of: roads, water, electricity, waste, safety, landscaping.\n"
            "- priority MUST be one of: low, medium, high, critical.\n"
            f"- reasoning MUST contain 2 brief bullet points in {target_lang_name}.\n\n"
            f"Citizen report:\n{text}"
        )
        schema_dict = _GeminiSchemaModel.model_json_schema()

        try:
            raw_output: Optional[str] = None
            try:
                from google import genai  # type: ignore

                client = genai.Client(
                    api_key=self.api_key,
                    http_options={"timeout": int(self.timeout_sec * 1000)},
                )
                interaction = client.interactions.create(
                    model=GEMINI_MODEL,
                    input=prompt,
                    store=False,
                    response_format={
                        "type": "text",
                        "mime_type": "application/json",
                        "schema": schema_dict,
                    },
                )
                raw_output = interaction.output_text
            except ImportError:
                # Official Interactions REST API (`v1beta/interactions`) with `gemini-4-hydrogen`
                url = "https://generativelanguage.googleapis.com/v1beta/interactions"
                headers = {
                    "x-goog-api-key": self.api_key,
                    "Content-Type": "application/json",
                    "Api-Revision": "2026-05-20",
                }
                payload = {
                    "model": GEMINI_MODEL,
                    "input": prompt,
                    "store": False,
                    "response_format": {
                        "type": "text",
                        "mime_type": "application/json",
                        "schema": schema_dict,
                    },
                }
                timeout = httpx.Timeout(self.timeout_sec, connect=3.0)
                with httpx.Client(timeout=timeout) as http_client:
                    resp = http_client.post(url, headers=headers, json=payload)
                    resp.raise_for_status()
                    body = resp.json()
                    raw_output = body.get("output_text")
                    if not raw_output:
                        for step in reversed(body.get("steps", [])):
                            for part in step.get("content", []):
                                if part.get("type") == "text" and part.get("text"):
                                    raw_output = part["text"]
                                    break
                            if raw_output:
                                break

            if not raw_output:
                raise ValueError("Empty output_text from Gemini Interactions API")

            parsed = json.loads(raw_output)
            cat = parsed.get("category", "landscaping")
            prio = parsed.get("priority", "medium")
            if cat not in VALID_CATEGORIES:
                cat = "landscaping"
            if prio not in VALID_PRIORITIES:
                prio = "medium"
            summary = str(parsed.get("summary") or "").strip()[:140] or build_concise_summary(
                text, cat, detect_language(text)
            )
            conf = round(min(0.99, max(0.75, float(parsed.get("confidence", 0.94)))), 2)
            reasons = [str(r) for r in parsed.get("reasoning", []) if r][:3]

            return ClassificationOutcome(
                category=cat,
                priority=prio,
                summary=summary,
                confidence=conf,
                provider=f"gemini-llm ({GEMINI_MODEL})",
                is_llm=True,
                reasoning=reasons,
                fallback_used=False,
            )
        except httpx.TimeoutException as exc:
            logger.warning("Gemini API timeout (%s), falling back to local NLP", exc)
            fb = self.fallback.classify(text, ui_lang)
            fb.fallback_used = True
            fb.fallback_reason = self._localize_error("timeout", ui_lang)
            return fb
        except Exception as exc:
            logger.warning("Gemini API error (%s), falling back to local NLP", exc)
            fb = self.fallback.classify(text, ui_lang)
            fb.fallback_used = True
            fb.fallback_reason = self._localize_error("api_error", ui_lang)
            return fb


def get_classifier() -> BaseAIClassifier:
    local_clf = HybridLocalNLPClassifier()
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    if gemini_key:
        return GeminiLLMClassifier(api_key=gemini_key, fallback=local_clf)
    return local_clf


def analyze_issue(
    description: str,
    latitude: Optional[float],
    longitude: Optional[float],
    existing_issues: Sequence[Issue],
    ui_lang: str = "ru",
) -> AIAnalyzeResponse:
    classifier = get_classifier()
    detected_lang = detect_language(description)
    outcome = classifier.classify(description, ui_lang=ui_lang)
    duplicates = find_duplicates(description, outcome.category, latitude, longitude, existing_issues)

    reasoning = list(outcome.reasoning)
    if duplicates:
        top = duplicates[0]
        if ui_lang == "kz":
            reasoning.append(f"Ұқсас белсенді өтініш табылды: {top.ticket_code} (~{top.distance_meters} м)")
        else:
            reasoning.append(f"Найден возможный дубликат: {top.ticket_code} (~{top.distance_meters} м)")

    return AIAnalyzeResponse(
        category=outcome.category,
        priority=outcome.priority,
        ai_summary=outcome.summary,
        department=DEPARTMENTS[outcome.category]["ru"],
        department_kz=DEPARTMENTS[outcome.category]["kz"],
        confidence=outcome.confidence,
        provider=outcome.provider,
        is_llm=outcome.is_llm,
        fallback_used=outcome.fallback_used,
        fallback_reason=outcome.fallback_reason,
        detected_language=detected_lang,
        reasoning=reasoning,
        duplicates=duplicates,
    )
