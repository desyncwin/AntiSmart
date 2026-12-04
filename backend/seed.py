"""
Seeds Antismart database with:
1. Default Admin account (`admin` / `admin123`)
2. 18 realistic urban issues across Kyzylorda districts (both Russian & Kazakh),
   spanning the last 7 days, all 6 categories, all 4 priority levels, and all 3 statuses,
   explicitly marked with `is_demo=True`.
3. Non-destructive schema migration for existing SQLite/PostgreSQL databases.
"""

import hashlib
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from models import AdminUser, Issue
from ai_engine import DEPARTMENTS

SALT = os.getenv("SECRET_TOKEN_SALT", "antismart-kyzylorda-2026")

DEMO_TICKET_CODES = {f"KZO-2026-{i:03d}" for i in range(1, 19)}


def hash_password(password: str) -> str:
    return hashlib.sha256(f"{SALT}:{password}".encode("utf-8")).hexdigest()


def ensure_schema_migrations(engine: Engine, db: Session) -> None:
    """Safely adds `is_demo` column to existing databases without losing data."""
    inspector = inspect(engine)
    if "issues" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("issues")}
        if "is_demo" not in cols:
            db.execute(text("ALTER TABLE issues ADD COLUMN is_demo BOOLEAN NOT NULL DEFAULT FALSE"))
            db.commit()
        # Ensure original 18 seeded records are marked as demo
        db.query(Issue).filter(Issue.ticket_code.in_(DEMO_TICKET_CODES)).update(
            {"is_demo": True}, synchronize_session=False
        )
        db.commit()


def ensure_demo_images(uploads_dir: Path) -> None:
    uploads_dir.mkdir(parents=True, exist_ok=True)
    demo_svgs = {
        "demo-road-pothole.svg": (
            "#0284c7", "#0f172a", "Повреждение дорожного полотна / Жол жабынының бұзылуы", "Қорқыт Ата көшесі, Қызылорда • Демо-иллюстрация"
        ),
        "demo-open-manhole.svg": (
            "#dc2626", "#450a0a", "Открытый канализационный люк / Ашық кәріз люгі", "Әйтеке би көшесі, №3 мектеп маңы • Критикалық қауіп"
        ),
        "demo-water-leak.svg": (
            "#0ea5e9", "#0c4a6e", "Прорыв водопроводной сети / Су құбырының жарылуы", "Ақмешіт мкр., 14-үй • Демо-иллюстрация"
        ),
        "demo-streetlight.svg": (
            "#f59e0b", "#1e293b", "Неисправность освещения / Көше жарығының ақауы", "Арай мкр., Қызылорда • Демо-иллюстрация"
        ),
        "demo-waste-bins.svg": (
            "#ea580c", "#1c1917", "Контейнерная площадка ТБО / Қоқыс алаңы", "Мұстафа Шоқай көшесі, 42 • Демо-иллюстрация"
        ),
        "demo-park-bench.svg": (
            "#10b981", "#064e3b", "Элемент детской площадки / Балалар алаңы", "Сырдария жағалауы • Демо-иллюстрация"
        ),
    }

    for filename, (accent, bg, title, subtitle) in demo_svgs.items():
        fpath = uploads_dir / filename
        svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 480" width="800" height="480">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{bg}"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
    <linearGradient id="acc" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="{accent}"/>
      <stop offset="100%" stop-color="#38bdf8"/>
    </linearGradient>
  </defs>
  <rect width="800" height="480" fill="url(#bg)"/>
  <circle cx="680" cy="90" r="160" fill="{accent}" opacity="0.14"/>
  <circle cx="120" cy="400" r="180" fill="#38bdf8" opacity="0.08"/>
  <rect x="48" y="48" width="210" height="34" rx="17" fill="{accent}" opacity="0.92"/>
  <text x="153" y="70" font-family="Inter, Arial, sans-serif" font-size="12" font-weight="700" fill="#ffffff" text-anchor="middle">DEMO • ANTISMART</text>
  <g opacity="0.22" stroke="#94a3b8" stroke-width="2" fill="none">
    <path d="M80 320 L260 230 L440 290 L680 190"/>
    <rect x="280" y="150" width="240" height="140" rx="16" stroke-dasharray="8 6"/>
  </g>
  <rect x="48" y="340" width="704" height="96" rx="16" fill="#0f172a" opacity="0.86" stroke="#334155"/>
  <rect x="48" y="340" width="8" height="96" rx="4" fill="url(#acc)"/>
  <text x="76" y="380" font-family="Inter, Arial, sans-serif" font-size="19" font-weight="700" fill="#f8fafc">{title}</text>
  <text x="76" y="412" font-family="Inter, Arial, sans-serif" font-size="14" fill="#94a3b8">{subtitle}</text>
</svg>"""
        fpath.write_text(svg, encoding="utf-8")


def seed_database(db: Session, uploads_dir: Path, engine: Engine | None = None) -> None:
    if engine is not None:
        ensure_schema_migrations(engine, db)

    ensure_demo_images(uploads_dir)

    admin_username = os.getenv("ADMIN_USERNAME", "admin")
    admin_password = os.getenv("ADMIN_PASSWORD", "admin123")

    existing_admin = db.query(AdminUser).filter(AdminUser.username == admin_username).first()
    if not existing_admin:
        db.add(
            AdminUser(
                username=admin_username,
                password_hash=hash_password(admin_password),
                full_name="Администратор Ситуационного Центра",
                role="admin",
            )
        )
        db.commit()

    if db.query(Issue).count() > 0:
        return

    now = datetime.now(timezone.utc)

    raw_issues = [
        # Day -6
        {
            "code": "KZO-2026-001",
            "desc": "По улице Коркыт Ата возле пересечения с ул. Токтыбаева образовалась глубокая яма на правой полосе. Машины резко объезжают, создаётся аварийная обстановка.",
            "summary": "Глубокая выбоина на правой полосе по ул. Коркыт Ата",
            "cat": "roads",
            "prio": "high",
            "status": "resolved",
            "lat": 44.8469,
            "lng": 65.4932,
            "addr": "ул. Коркыт Ата, 78",
            "dist": "Центр",
            "photo": "/uploads/demo-road-pothole.svg",
            "name": "Ержан Сейткалиев",
            "comment": "Выполнен ямочный ремонт асфальтобетонного покрытия дорожной бригадой.",
            "upvotes": 14,
            "days_ago": 6,
            "resolved_days_ago": 4,
        },
        {
            "code": "KZO-2026-002",
            "desc": "Арай шағын ауданында 12-үйдің маңында үш күннен бері көше шамдары жанбайды. Кешкі уақытта балалар мектептен қайтқанда өте қараңғы.",
            "summary": "Арай шағын ауданы, 12-үй маңында көше шамдары жанбайды",
            "cat": "electricity",
            "prio": "high",
            "status": "resolved",
            "lat": 44.8312,
            "lng": 65.5124,
            "addr": "мкр. Арай, дом 12",
            "dist": "Арай",
            "photo": "/uploads/demo-streetlight.svg",
            "name": "Айгүл Нұрмағанбетова",
            "comment": "Заменён автоматический выключатель и 4 светодиодных светильника на линии.",
            "upvotes": 9,
            "days_ago": 6,
            "resolved_days_ago": 5,
        },
        # Day -5
        {
            "code": "KZO-2026-003",
            "desc": "В сквере по улице Казыбек би сломаны две деревянные скамейки и переполнены урны возле пешеходной дорожки.",
            "summary": "Сломаны скамейки в сквере по ул. Казыбек би",
            "cat": "landscaping",
            "prio": "low",
            "status": "resolved",
            "lat": 44.8428,
            "lng": 65.4875,
            "addr": "ул. Казыбек би, сквер",
            "dist": "Центр",
            "photo": None,
            "name": "Динара Оспанова",
            "comment": "Рейки скамеек восстановлены и окрашены, территория очищена.",
            "upvotes": 5,
            "days_ago": 5,
            "resolved_days_ago": 3,
        },
        {
            "code": "KZO-2026-004",
            "desc": "На улице Жибек Жолы рядом с торговым домом не работает пешеходный светофор, мигает только жёлтый сигнал уже второй день.",
            "summary": "Неисправен пешеходный светофор на ул. Жибек Жолы",
            "cat": "roads",
            "prio": "high",
            "status": "resolved",
            "lat": 44.8535,
            "lng": 65.4998,
            "addr": "ул. Жибек Жолы, 34",
            "dist": "Центр",
            "photo": None,
            "name": "Марат Байжанов",
            "comment": "Перепрограммирован контроллер светофорного объекта, работа восстановлена.",
            "upvotes": 19,
            "days_ago": 5,
            "resolved_days_ago": 4,
        },
        # Day -4
        {
            "code": "KZO-2026-005",
            "desc": "Ақмешіт шағын ауданы, 14-үйдің ауласында су құбыры жарылып, ауыз су жолға ағып жатыр. Подъезге кіру қиындап кетті.",
            "summary": "Ақмешіт мкр. 14-үй ауласында су құбыры жарылды",
            "cat": "water",
            "prio": "critical",
            "status": "in_progress",
            "lat": 44.8588,
            "lng": 65.4754,
            "addr": "мкр. Акмешит, дом 14",
            "dist": "Акмешит",
            "photo": "/uploads/demo-water-leak.svg",
            "name": "Болатбек Әбдірейімов",
            "comment": "Аварийная бригада перекрыла участок, ведётся раскопка и замена муфты.",
            "upvotes": 23,
            "days_ago": 4,
            "resolved_days_ago": None,
        },
        {
            "code": "KZO-2026-006",
            "desc": "Во дворе по ул. Мустафы Шокая, 42 уже 4 дня переполнены мусорные контейнеры, ветер разносит пакеты по детской площадке.",
            "summary": "Переполнены мусорные баки во дворе на ул. Мустафы Шокая, 42",
            "cat": "waste",
            "prio": "medium",
            "status": "resolved",
            "lat": 44.8511,
            "lng": 65.5065,
            "addr": "ул. Мустафы Шокая, 42",
            "dist": "Центр",
            "photo": "/uploads/demo-waste-bins.svg",
            "name": "Светлана Ким",
            "comment": "Выполнен вывоз ТБО и подбор разлетевшегося мусора вокруг площадки.",
            "upvotes": 11,
            "days_ago": 4,
            "resolved_days_ago": 2,
        },
        # Day -3
        {
            "code": "KZO-2026-007",
            "desc": "По проспекту Нурсултана Назарбаева в районе остановки «Университет» разрушена тротуарная плитка и просел бордюр, коляскам невозможно проехать.",
            "summary": "Разрушена тротуарная плитка на пр. Н. Назарбаева",
            "cat": "roads",
            "prio": "medium",
            "status": "in_progress",
            "lat": 44.8384,
            "lng": 65.5042,
            "addr": "пр. Нурсултана Назарбаева, 51",
            "dist": "Центр",
            "photo": None,
            "name": "Алия Жумабекова",
            "comment": "Участок включён в график текущего ремонта тротуаров на текущую неделю.",
            "upvotes": 8,
            "days_ago": 3,
            "resolved_days_ago": None,
        },
        {
            "code": "KZO-2026-008",
            "desc": "Тасбөгет кентінде Амангелді көшесінде кешке электр қуаты жиі өшіп қалады, бағанадағы сымнан ұшқын шығады!",
            "summary": "Тасбөгет, Амангелді көшесінде бағанадағы электр сымы ұшқындайды",
            "cat": "electricity",
            "prio": "critical",
            "status": "resolved",
            "lat": 44.7985,
            "lng": 65.5340,
            "addr": "п. Тасбогет, ул. Амангельды, 19",
            "dist": "Тасбогет",
            "photo": None,
            "name": "Нұрлан Төлегенов",
            "comment": "Устранён обрыв изолятора на опоре ВЛ-0,4 кВ, линия проверена под нагрузкой.",
            "upvotes": 17,
            "days_ago": 3,
            "resolved_days_ago": 2,
        },
        {
            "code": "KZO-2026-009",
            "desc": "На набережной реки Сырдарья на детской площадке оторвалось крепление у качелей и торчит острый металлический угол.",
            "summary": "Сломано крепление детских качелей на набережной Сырдарьи",
            "cat": "landscaping",
            "prio": "high",
            "status": "in_progress",
            "lat": 44.8348,
            "lng": 65.4898,
            "addr": "Набережная р. Сырдарья, сектор Б",
            "dist": "Набережная",
            "photo": "/uploads/demo-park-bench.svg",
            "name": "Тимур Ибраев",
            "comment": "Опасный элемент временно ограждён, заказан новый подвесной узел.",
            "upvotes": 12,
            "days_ago": 3,
            "resolved_days_ago": None,
        },
        # Day -2
        {
            "code": "KZO-2026-010",
            "desc": "Внимание! На улице Айтеке би возле школы-лицея №3 полностью открыт канализационный люк прямо на пешеходном проходе! Очень опасно для школьников!",
            "summary": "Открытый люк без крышки возле школы №3 по ул. Айтеке би",
            "cat": "safety",
            "prio": "critical",
            "status": "in_progress",
            "lat": 44.8442,
            "lng": 65.4915,
            "addr": "ул. Айтеке би, 64 (у школы №3)",
            "dist": "Центр",
            "photo": "/uploads/demo-open-manhole.svg",
            "name": "Гульнара Садыкова",
            "comment": "Установлено временное сигнальное ограждение, направлен запрос на установку полимерного люка.",
            "upvotes": 31,
            "days_ago": 2,
            "resolved_days_ago": None,
        },
        {
            "code": "KZO-2026-011",
            "desc": "Шұғыла шағын ауданында 7-үйдің артында құрылыс қоқыстары мен ескі жиһаздарды үйіп тастаған, бір аптадан бері шығарылмай жатыр.",
            "summary": "Шұғыла мкр. 7-үй маңында рұқсатсыз құрылыс қоқысы жиналған",
            "cat": "waste",
            "prio": "medium",
            "status": "new",
            "lat": 44.8634,
            "lng": 65.4832,
            "addr": "мкр. Шугыла, дом 7",
            "dist": "Шугыла",
            "photo": None,
            "name": "Серікжан Қалымов",
            "comment": None,
            "upvotes": 7,
            "days_ago": 2,
            "resolved_days_ago": None,
        },
        {
            "code": "KZO-2026-012",
            "desc": "В микрорайоне Сырдарья (Левый берег) с утра очень слабый напор холодной воды на верхних этажах, вода идёт рыжего цвета.",
            "summary": "Слабый напор и ржавая вода в мкр. Левый берег",
            "cat": "water",
            "prio": "medium",
            "status": "in_progress",
            "lat": 44.8260,
            "lng": 65.4790,
            "addr": "Левый берег, мкр. Сырдарья, 8",
            "dist": "Левый берег",
            "photo": None,
            "name": "Аскар Досмухамедов",
            "comment": "Проводится промывка внутриквартальной водопроводной ветки и проверка насосной станции.",
            "upvotes": 15,
            "days_ago": 2,
            "resolved_days_ago": None,
        },
        # Day -1
        {
            "code": "KZO-2026-013",
            "desc": "По улице Султана Бейбарыса не горит целый ряд уличных фонарей вдоль проезжей части (около 8 столбов подряд), пешеходный переход в полной темноте.",
            "summary": "Отсутствует освещение на 8 опорах по ул. Султана Бейбарыса",
            "cat": "electricity",
            "prio": "high",
            "status": "new",
            "lat": 44.8495,
            "lng": 65.4680,
            "addr": "ул. Султана Бейбарыса, 22",
            "dist": "Западный",
            "photo": "/uploads/demo-streetlight.svg",
            "name": "Руслан Ахметов",
            "comment": None,
            "upvotes": 13,
            "days_ago": 1,
            "resolved_days_ago": None,
        },
        {
            "code": "KZO-2026-014",
            "desc": "Возле пустыря в районе КБИ (ул. Гагарина) бегает стая бродячих собак около 6-7 особей, лают на прохожих утром.",
            "summary": "Стая бродячих собак возле жилых домов по ул. Гагарина",
            "cat": "safety",
            "prio": "high",
            "status": "new",
            "lat": 44.8672,
            "lng": 65.4960,
            "addr": "ул. Гагарина, 105 (район КБИ)",
            "dist": "КБИ",
            "photo": None,
            "name": "Наталья Власова",
            "comment": None,
            "upvotes": 10,
            "days_ago": 1,
            "resolved_days_ago": None,
        },
        {
            "code": "KZO-2026-015",
            "desc": "В парке Первого Президента забит поливной арык сухими ветками и листвой, просим очистить и подрезать сухостой вдоль аллеи.",
            "summary": "Забит арык и сухие ветки в парке Первого Президента",
            "cat": "landscaping",
            "prio": "low",
            "status": "resolved",
            "lat": 44.8365,
            "lng": 65.5180,
            "addr": "Парк Первого Президента",
            "dist": "Арай",
            "photo": None,
            "name": "Жансая Бекенова",
            "comment": "Арычная сеть прочищена, выполнена санитарная обрезка сухих ветвей.",
            "upvotes": 4,
            "days_ago": 1,
            "resolved_days_ago": 0,
        },
        # Today (Day 0)
        {
            "code": "KZO-2026-016",
            "desc": "Қорқыт Ата көшесі мен Байтұрсынов қиылысында асфальт қатты ойылып кеткен, терең шұңқыр көлік дөңгелегін жарады.",
            "summary": "Қорқыт Ата — Байтұрсынов қиылысында терең жол шұңқыры",
            "cat": "roads",
            "prio": "high",
            "status": "new",
            "lat": 44.8478,
            "lng": 65.4968,
            "addr": "ул. Коркыт Ата / ул. Байтурсынова",
            "dist": "Центр",
            "photo": "/uploads/demo-road-pothole.svg",
            "name": "Дәурен Ерімбетов",
            "comment": None,
            "upvotes": 8,
            "days_ago": 0,
            "resolved_days_ago": None,
        },
        {
            "code": "KZO-2026-017",
            "desc": "На улице Айтеке би рядом со школой №3 открыт колодец без люка, дети идут со второй смены и могут провалиться!",
            "summary": "Повторный сигнал: открыт люк у школы №3 по ул. Айтеке би",
            "cat": "safety",
            "prio": "critical",
            "status": "new",
            "lat": 44.8445,
            "lng": 65.4919,
            "addr": "ул. Айтеке би, 66",
            "dist": "Центр",
            "photo": None,
            "name": "Канат Омаров",
            "comment": None,
            "upvotes": 6,
            "days_ago": 0,
            "resolved_days_ago": None,
            "dup_code": "KZO-2026-010",
            "dup_score": 0.89,
        },
        {
            "code": "KZO-2026-018",
            "desc": "Переполнены мусорные контейнеры на углу ул. Толе би и ул. Ауэзова, отходы лежат прямо на тротуаре.",
            "summary": "Переполнены контейнеры ТБО на углу ул. Толе би и Ауэзова",
            "cat": "waste",
            "prio": "medium",
            "status": "new",
            "lat": 44.8410,
            "lng": 65.4835,
            "addr": "ул. Толе би / ул. Ауэзова",
            "dist": "Центр",
            "photo": "/uploads/demo-waste-bins.svg",
            "name": "Мадина Смагулова",
            "comment": None,
            "upvotes": 5,
            "days_ago": 0,
            "resolved_days_ago": None,
        },
    ]

    code_to_id = {}
    for idx, item in enumerate(raw_issues):
        created_dt = now - timedelta(days=item["days_ago"], hours=(idx % 6) + 1)
        resolved_dt = (
            now - timedelta(days=item["resolved_days_ago"], hours=1)
            if item["resolved_days_ago"] is not None
            else None
        )
        dup_id = code_to_id.get(item.get("dup_code")) if item.get("dup_code") else None

        issue = Issue(
            ticket_code=item["code"],
            description=item["desc"],
            ai_summary=item["summary"],
            category=item["cat"],
            priority=item["prio"],
            status=item["status"],
            department=DEPARTMENTS[item["cat"]]["ru"],
            ai_confidence=0.93,
            ai_provider="local-hybrid-nlp",
            is_demo=True,
            duplicate_of_id=dup_id,
            duplicate_score=item.get("dup_score", 0.0),
            latitude=item["lat"],
            longitude=item["lng"],
            address=item["addr"],
            district=item["dist"],
            photo_url=item["photo"],
            reporter_name=item["name"],
            reporter_contact=None,
            admin_comment=item["comment"],
            upvotes=item["upvotes"],
            created_at=created_dt,
            updated_at=resolved_dt or created_dt,
            resolved_at=resolved_dt,
        )
        db.add(issue)
        db.flush()
        code_to_id[item["code"]] = issue.id

    db.commit()
