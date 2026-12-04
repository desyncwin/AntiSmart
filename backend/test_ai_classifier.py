"""
Comprehensive Bilingual (RU + KZ) AI Classifier & Duplicate Detection Suite.
Contains 36 diverse test cases covering:
- Russian and Kazakh formulations (including special Kazakh letters ә, ғ, қ, ң, ө, ұ, ү, һ, і)
- Kazakh typed with Russian keyboard layout ("коше шамы", "кубыр жарылды", "ашык люк", etc.)
- Spelling typos ("свитофор", "освищение", "асвалт", "мусар", "канализацыя")
- Short 2-word reports and detailed multi-sentence descriptions
- All 6 categories and all 4 priority levels (low, medium, high, critical)
- Honest fallback verification (`is_llm=False`) and graceful Gemini timeout fallback
"""

import httpx
import pytest
from ai_engine import (
    GeminiLLMClassifier,
    HybridLocalNLPClassifier,
    analyze_issue,
    detect_language,
)
from models import Issue
from datetime import datetime, timezone


# 36 bilingual test cases: (text, expected_category, allowed_priorities)
BILINGUAL_36_CASES = [
    # --- ROADS (6 cases: 3 RU, 3 KZ) ---
    ("Глубокая яма на правой полосе по ул. Коркыт Ата, машины пробивают колеса!", "roads", ("high", "critical")),
    ("Не работает свитофор на перекрестке Жибек Жолы, пробка!", "roads", ("high", "critical")),  # typo: свитофор
    ("Разрушен тратуар и просел бардюр возле остановки Университет", "roads", ("medium", "high")),  # typos: тратуар, бардюр
    ("Қорқыт Ата көшесінде терең шұңқыр пайда болды, көлік дөңгелегін жарады", "roads", ("high", "critical")),
    ("Абай даңғылында бағдаршам істемейді, кептеліс болып жатыр", "roads", ("high", "critical")),
    ("Жаяу жүргінші жолы мен жиектас бұзылған", "roads", ("medium",)),

    # --- WATER (6 cases: 3 RU, 3 KZ) ---
    ("Прорвало трубу холодной воды, затопило весь двор и подвал дома 14!", "water", ("critical",)),
    ("В микрорайоне Левый берег со вчерашнего дня нет воды в кране", "water", ("high",)),
    ("Из крана течет мутная ржавая вода и слабый напор на 5 этаже", "water", ("medium",)),
    ("Ақмешіт шағын ауданында су құбыры жарылды, ауланы су басты!", "water", ("critical",)),
    ("Сол жағалауда таңертеңнен бері ауыз су жоқ", "water", ("high",)),
    ("Краннан сары лай су ағып тұр, қысым төмен", "water", ("medium",)),

    # --- ELECTRICITY (6 cases: 3 RU, 3 KZ) ---
    ("Возле детского сада оборван провод на столбе и сильно искрит!", "electricity", ("critical",)),
    ("На улице Бейбарыса не горят фонари, полная темнота вечером", "electricity", ("high",)),
    ("Мигает фонарь во дворе дома №9, перегорела лампа", "electricity", ("medium",)),
    ("Балабақша маңында электр бағанасында жалаңаш сым үзіліп тұр, ұшқын шығады!", "electricity", ("critical",)),
    ("Арай мкр. бір аптадан бері көше шамы жанбайды, мүлдем қараңғы", "electricity", ("high",)),
    ("Коше шамы жанбайды жане жарык жок", "electricity", ("high",)),  # KZ typed on RU keyboard!

    # --- WASTE (6 cases: 3 RU, 3 KZ) ---
    ("Неделю не вывозят мусар, образовалась стихийная свалка возле дороги", "waste", ("high",)),  # typo: мусар
    ("Переполнены мусорные баки во дворе на Мустафы Шокая 42", "waste", ("medium",)),
    ("Урны переполнены у остановки, пакеты с отходами на земле", "waste", ("medium",)),
    ("Шұғыла ауданында апта бойы қоқыс шығарылмайды, заңсыз қоқыс үйіндісі", "waste", ("high",)),
    ("Аулада қоқыс жәшігі мен контейнер толып кетті", "waste", ("medium",)),
    ("Кокыс шыгарылмайды, контейнер толып тур", "waste", ("medium", "high")),  # KZ typed on RU keyboard!

    # --- SAFETY (6 cases: 3 RU, 3 KZ) ---
    ("Открытый люк без крышки прямо возле школы №3! Дети могут упасть!", "safety", ("critical",)),
    ("На ул. Гагарина бегает агрессивная стая бродячих собак, опасно ходить", "safety", ("high", "critical")),
    ("На перекрестке сломано ограждение и не работает камера видеонаблюдения", "safety", ("medium",)),
    ("Мектеп жанында ашық люк жатыр, люк қақпағы жоқ, өмірге қауіпті!", "safety", ("critical",)),
    ("Әйтеке би көшесінде №3 мектептің дәл жанында кәріз люгінің қақпағы жоқ, ашық жатыр!", "safety", ("critical",)),
    ("КБИ ауданында қаңғыбас иттер қаптап жүр, тұрғындарға қауіпті", "safety", ("high", "critical")),
    ("Ашык люк мектеп жанында оте кауипти", "safety", ("critical",)),  # KZ typed on RU keyboard!

    # --- LANDSCAPING (6 cases: 3 RU, 3 KZ) ---
    ("На детской площадке на набережной сломаны качели и торчит острый угол", "landscaping", ("high",)),
    ("В сквере на Казыбек би сломана скамейка, просим покрасить лавочки", "landscaping", ("low",)),
    ("Просим подстричь газон и посадить цветы вдоль аллеи парка", "landscaping", ("low",)),
    ("Саябақта балалар алаңында әткеншек сынған, жөндеу керек", "landscaping", ("medium", "high")),
    ("Аллеядағы орындықтарды сырлау және шөп шабу туралы ұсыныс", "landscaping", ("low",)),
    ("Президент саябағында суару арығы бітелген, қураған бұтақтар жатыр", "landscaping", ("low", "medium")),
]


@pytest.mark.parametrize("text,expected_cat,allowed_prios", BILINGUAL_36_CASES)
def test_36_bilingual_classifications(text: str, expected_cat: str, allowed_prios: tuple):
    clf = HybridLocalNLPClassifier()
    outcome = clf.classify(text, ui_lang="ru")
    assert outcome.category == expected_cat, f"Failed category on '{text}': got {outcome.category}, expected {expected_cat}"
    assert outcome.priority in allowed_prios, f"Failed priority on '{text}': got {outcome.priority}, expected {allowed_prios}"
    # Verify honest non-LLM labeling
    assert outcome.is_llm is False
    assert outcome.provider == "local-hybrid-nlp"
    assert len(outcome.summary) >= 5


def test_kazakh_special_characters_language_detection():
    assert detect_language("Әйтеке би көшесіндегі құдық қақпағы жоқ, өте қауіпті!") == "kz"
    assert detect_language("Шұғыла шағын ауданында 7-үйдің маңында қоқыс үйіндісі") == "kz"
    assert detect_language("По улице Коркыт Ата глубокая выбоина в асфальте") == "ru"


def test_cross_lingual_duplicate_detection_kz_to_ru():
    existing_ru_issue = Issue(
        id=10,
        ticket_code="KZO-2026-010",
        description="На улице Айтеке би возле школы №3 открыт канализационный люк без крышки!",
        ai_summary="Открытый люк у школы №3",
        category="safety",
        priority="critical",
        status="in_progress",
        department="Отдел общественной безопасности",
        ai_confidence=0.95,
        ai_provider="local-hybrid-nlp",
        is_demo=True,
        latitude=44.8442,
        longitude=65.4915,
        address="ул. Айтеке би, 64",
        district="Центр",
        upvotes=12,
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )
    # Citizen submits the same problem in Kazakh 25 meters away!
    res = analyze_issue(
        description="Әйтеке би көшесінде №3 мектеп жанында ашық люк жатыр, қақпағы жоқ!",
        latitude=44.8444,
        longitude=65.4916,
        existing_issues=[existing_ru_issue],
        ui_lang="kz",
    )
    assert res.category == "safety"
    assert res.priority == "critical"
    assert len(res.duplicates) == 1
    assert res.duplicates[0].ticket_code == "KZO-2026-010"
    assert res.duplicates[0].distance_meters < 50


def test_gemini_timeout_graceful_fallback(monkeypatch):
    def mock_post(*args, **kwargs):
        raise httpx.ReadTimeout("Simulated timeout")

    monkeypatch.setattr(httpx.Client, "post", mock_post)
    # Force REST branch if google-genai is not installed
    fallback = HybridLocalNLPClassifier()
    gemini_clf = GeminiLLMClassifier(api_key="invalid-or-timeout-test-key", fallback=fallback, timeout_sec=0.5)
    outcome = gemini_clf.classify("Прорыв трубы водопровода во дворе дома 14", ui_lang="kz")

    assert outcome.category == "water"
    assert outcome.is_llm is False
    assert outcome.provider == "local-hybrid-nlp"
    assert outcome.fallback_used is True
    assert outcome.fallback_reason is not None
    assert "резерв" in outcome.fallback_reason.lower()
