"""
Antismart Backend API (FastAPI + SQLAlchemy 2.0) — Production-Hardened Edition.
Smart City Citizen Issue Platform for Kyzylorda Region.
"""

import base64
import binascii
import hashlib
import hmac
import os
import re
import secrets
import time
import uuid
from collections import defaultdict
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import httpx
from sqlalchemy import desc
from sqlalchemy.orm import Session

from database import Base, DATABASE_URL, SessionLocal, engine, get_db
from models import (
    AdminUser,
    AIAnalyzeRequest,
    AIAnalyzeResponse,
    Issue,
    IssueAdminUpdateRequest,
    IssueCreateRequest,
    IssueResponse,
    LoginRequest,
    LoginResponse,
)
from ai_engine import DEPARTMENTS, GEMINI_MODEL, VALID_CATEGORIES, VALID_PRIORITIES, analyze_issue
from seed import DEMO_TICKET_CODES, hash_password, seed_database

BASE_DIR = Path(__file__).resolve().parent
UPLOADS_DIR = BASE_DIR / "uploads"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"

SECRET_SALT = os.getenv("SECRET_TOKEN_SALT", "antismart-kyzylorda-2026")
TOKEN_TTL_SECONDS = 12 * 3600  # 12 hours
REVOKED_TOKENS: Set[str] = set()

# Rate limiting for login attempts: client_ip -> list of failed unix timestamps
LOGIN_ATTEMPTS: Dict[str, List[float]] = defaultdict(list)
LOGIN_WINDOW_SEC = 300.0
LOGIN_MAX_FAILURES = 10

ALLOWED_DEMO_PHOTOS = {
    "/uploads/demo-road-pothole.svg",
    "/uploads/demo-open-manhole.svg",
    "/uploads/demo-water-leak.svg",
    "/uploads/demo-streetlight.svg",
    "/uploads/demo-waste-bins.svg",
    "/uploads/demo-park-bench.svg",
}

ERRORS = {
    "auth_required": {
        "ru": "Требуется авторизация администратора.",
        "kz": "Әкімші авторизациясы қажет.",
    },
    "invalid_token": {
        "ru": "Недействительный или истёкший токен сессии. Пожалуйста, войдите снова.",
        "kz": "Сессия токені жарамсыз немесе мерзімі өтіп кеткен. Қайта кіріңіз.",
    },
    "bad_credentials": {
        "ru": "Неверный логин или пароль.",
        "kz": "Логин немесе құпиясөз қате.",
    },
    "rate_limited": {
        "ru": "Слишком много неудачных попыток входа. Повторите через 5 минут.",
        "kz": "Сәтсіз кіру әрекеттері тым көп. 5 минуттан кейін қайталап көріңіз.",
    },
    "not_found": {
        "ru": "Обращение не найдено.",
        "kz": "Өтініш табылмады.",
    },
    "demo_protected": {
        "ru": "Демонстрационные обращения защищены от удаления. Вы можете менять их статус и комментарии.",
        "kz": "Демонстрациялық өтініштер өшіруден қорғалған. Олардың мәртебесі мен түсініктемесін өзгерте аласыз.",
    },
    "file_too_large": {
        "ru": "Размер изображения превышает допустимый лимит 8 МБ.",
        "kz": "Сурет көлемі рұқсат етілген 8 МБ шегінен асып кетті.",
    },
    "invalid_image": {
        "ru": "Недопустимый или повреждённый файл изображения. Разрешены форматы JPG, PNG, WebP.",
        "kz": "Жарамсыз немесе бүлінген сурет файлы. Тек JPG, PNG, WebP форматтары рұқсат етілген.",
    },
    "bad_status": {
        "ru": "Некорректный статус обращения.",
        "kz": "Өтініш мәртебесі жарамсыз.",
    },
    "bad_priority": {
        "ru": "Некорректный приоритет обращения.",
        "kz": "Өтініш басымдығы жарамсыз.",
    },
    "bad_category": {
        "ru": "Некорректная категория обращения.",
        "kz": "Өтініш санаты жарамсыз.",
    },
}


def pick_lang(accept_language: Optional[str]) -> str:
    if accept_language and ("kz" in accept_language.lower() or "kk" in accept_language.lower()):
        return "kz"
    return "ru"


def err_msg(key: str, lang: str) -> str:
    return ERRORS[key]["kz" if lang == "kz" else "ru"]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db, UPLOADS_DIR, engine=engine)
    finally:
        db.close()
    yield


app = FastAPI(
    title="Antismart API",
    description="AI-powered Urban Issue Management Platform for Kyzylorda Region",
    version="2.0.0",
    lifespan=lifespan,
)

raw_origins = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000",
)
allowed_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept-Language"],
)


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response: Response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")


def create_session_token(username: str) -> Tuple[str, datetime]:
    exp_ts = int(time.time()) + TOKEN_TTL_SECONDS
    nonce = secrets.token_hex(16)
    payload = f"{username}:{exp_ts}:{nonce}"
    sig = hmac.new(SECRET_SALT.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}", datetime.fromtimestamp(exp_ts, tz=timezone.utc)


def verify_admin(
    authorization: Optional[str] = Header(default=None),
    accept_language: Optional[str] = Header(default="ru"),
    db: Session = Depends(get_db),
) -> AdminUser:
    lang = pick_lang(accept_language)
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail=err_msg("auth_required", lang))

    token = authorization.removeprefix("Bearer ").strip()
    if token in REVOKED_TOKENS or "." not in token:
        raise HTTPException(status_code=401, detail=err_msg("invalid_token", lang))

    payload, sig = token.rsplit(".", 1)
    expected_sig = hmac.new(SECRET_SALT.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        raise HTTPException(status_code=401, detail=err_msg("invalid_token", lang))

    parts = payload.split(":")
    if len(parts) != 3:
        raise HTTPException(status_code=401, detail=err_msg("invalid_token", lang))

    username, exp_str, _nonce = parts
    try:
        exp_ts = int(exp_str)
    except ValueError:
        raise HTTPException(status_code=401, detail=err_msg("invalid_token", lang))

    if int(time.time()) > exp_ts:
        raise HTTPException(status_code=401, detail=err_msg("invalid_token", lang))

    admin = db.query(AdminUser).filter(AdminUser.username == username).first()
    if not admin:
        raise HTTPException(status_code=401, detail=err_msg("invalid_token", lang))
    return admin


def serialize_issue(issue: Issue, id_to_code: Dict[int, str]) -> IssueResponse:
    return IssueResponse(
        id=issue.id,
        ticket_code=issue.ticket_code,
        description=issue.description,
        ai_summary=issue.ai_summary,
        category=issue.category,
        priority=issue.priority,
        status=issue.status,
        department=issue.department,
        ai_confidence=issue.ai_confidence,
        ai_provider=issue.ai_provider,
        is_demo=bool(issue.is_demo or issue.ticket_code in DEMO_TICKET_CODES),
        duplicate_of_id=issue.duplicate_of_id,
        duplicate_of_code=id_to_code.get(issue.duplicate_of_id) if issue.duplicate_of_id else None,
        duplicate_score=issue.duplicate_score or 0.0,
        latitude=issue.latitude,
        longitude=issue.longitude,
        address=issue.address,
        district=issue.district,
        photo_url=issue.photo_url,
        reporter_name=issue.reporter_name,
        reporter_contact=issue.reporter_contact,
        admin_comment=issue.admin_comment,
        upvotes=issue.upvotes,
        created_at=issue.created_at,
        updated_at=issue.updated_at,
        resolved_at=issue.resolved_at,
    )


def _verify_image_magic_bytes(raw_bytes: bytes, declared_ext: str) -> bool:
    if len(raw_bytes) < 12:
        return False
    if declared_ext == "png":
        return raw_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    if declared_ext == "jpg":
        return raw_bytes.startswith(b"\xff\xd8\xff")
    if declared_ext == "webp":
        return raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP"
    return False


def save_base64_photo(data_url: str, lang: str = "ru") -> str:
    # Restrict user uploads strictly to raster formats (PNG, JPEG, WebP) to prevent SVG XSS
    match = re.match(r"^data:image/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$", data_url)
    if not match:
        raise HTTPException(status_code=400, detail=err_msg("invalid_image", lang))

    img_type, encoded = match.groups()
    ext = "jpg" if img_type in ("jpeg", "jpg") else img_type

    try:
        raw_bytes = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=400, detail=err_msg("invalid_image", lang))

    if len(raw_bytes) > 8 * 1024 * 1024:
        raise HTTPException(status_code=400, detail=err_msg("file_too_large", lang))

    if not _verify_image_magic_bytes(raw_bytes, ext):
        raise HTTPException(status_code=400, detail=err_msg("invalid_image", lang))

    fname = f"upload-{uuid.uuid4().hex[:16]}.{ext}"

    # Optional Supabase Storage upload for persistent cloud storage on ephemeral hosts (e.g. Render)
    supabase_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    supabase_key = os.getenv("SUPABASE_SERVICE_KEY", "").strip()
    supabase_bucket = os.getenv("SUPABASE_BUCKET", "uploads").strip() or "uploads"
    if supabase_url and supabase_key:
        mime = "image/jpeg" if ext == "jpg" else f"image/{ext}"
        upload_endpoint = f"{supabase_url}/storage/v1/object/{supabase_bucket}/{fname}"
        try:
            with httpx.Client(timeout=10.0) as client:
                resp = client.post(
                    upload_endpoint,
                    headers={
                        "Authorization": f"Bearer {supabase_key}",
                        "apikey": supabase_key,
                        "Content-Type": mime,
                        "x-upsert": "true",
                    },
                    content=raw_bytes,
                )
                if resp.status_code in (200, 201):
                    return f"{supabase_url}/storage/v1/object/public/{supabase_bucket}/{fname}"
        except Exception:
            pass  # Fallback to local disk if Supabase Storage is temporarily unreachable

    (UPLOADS_DIR / fname).write_bytes(raw_bytes)
    return f"/uploads/{fname}"


@app.get("/api/health")
def health_check():
    db_engine_type = "postgresql" if DATABASE_URL.startswith("postgres") else "sqlite-persistent"
    has_gemini = bool(os.getenv("GEMINI_API_KEY", "").strip())
    return {
        "status": "ok",
        "service": "Antismart Kyzylorda API",
        "database": db_engine_type,
        "ai_mode": f"gemini-llm ({GEMINI_MODEL})" if has_gemini else "local-hybrid-nlp",
        "is_llm": has_gemini,
    }


@app.post("/api/auth/login", response_model=LoginResponse)
def admin_login(
    payload: LoginRequest,
    request: Request,
    accept_language: Optional[str] = Header(default="ru"),
    db: Session = Depends(get_db),
):
    lang = pick_lang(accept_language)
    client_ip = request.client.host if request.client else "unknown"
    now_ts = time.time()

    # Prune old attempts
    LOGIN_ATTEMPTS[client_ip] = [t for t in LOGIN_ATTEMPTS[client_ip] if now_ts - t < LOGIN_WINDOW_SEC]
    if len(LOGIN_ATTEMPTS[client_ip]) >= LOGIN_MAX_FAILURES:
        raise HTTPException(status_code=429, detail=err_msg("rate_limited", lang))

    user = db.query(AdminUser).filter(AdminUser.username == payload.username.strip()).first()
    candidate_hash = hash_password(payload.password)

    if not user or not hmac.compare_digest(user.password_hash, candidate_hash):
        LOGIN_ATTEMPTS[client_ip].append(now_ts)
        raise HTTPException(status_code=401, detail=err_msg("bad_credentials", lang))

    LOGIN_ATTEMPTS.pop(client_ip, None)
    token, expires_at = create_session_token(user.username)
    return LoginResponse(
        token=token,
        username=user.username,
        full_name=user.full_name,
        role=user.role,
        expires_at=expires_at,
    )


@app.post("/api/auth/logout")
def admin_logout(
    authorization: Optional[str] = Header(default=None),
    _admin: AdminUser = Depends(verify_admin),
):
    if authorization and authorization.startswith("Bearer "):
        REVOKED_TOKENS.add(authorization.removeprefix("Bearer ").strip())
    return {"logged_out": True}


@app.get("/api/auth/me")
def admin_me(admin: AdminUser = Depends(verify_admin)):
    return {
        "username": admin.username,
        "full_name": admin.full_name,
        "role": admin.role,
    }


@app.post("/api/ai/analyze", response_model=AIAnalyzeResponse)
def api_analyze_issue(payload: AIAnalyzeRequest, db: Session = Depends(get_db)):
    existing = db.query(Issue).order_by(desc(Issue.created_at)).all()
    return analyze_issue(
        description=payload.description,
        latitude=payload.latitude,
        longitude=payload.longitude,
        existing_issues=existing,
        ui_lang=payload.lang,
    )


@app.get("/api/issues", response_model=List[IssueResponse])
def list_issues(
    category: Optional[str] = Query(default=None, max_length=32),
    status: Optional[str] = Query(default=None, max_length=32),
    priority: Optional[str] = Query(default=None, max_length=32),
    search: Optional[str] = Query(default=None, max_length=150),
    db: Session = Depends(get_db),
):
    all_rows = db.query(Issue).all()
    id_to_code = {r.id: r.ticket_code for r in all_rows}

    q = db.query(Issue)
    if category and category != "all":
        if category not in VALID_CATEGORIES:
            return []
        q = q.filter(Issue.category == category)
    if status and status != "all":
        if status not in ("new", "in_progress", "resolved"):
            return []
        q = q.filter(Issue.status == status)
    if priority and priority != "all":
        if priority not in VALID_PRIORITIES:
            return []
        q = q.filter(Issue.priority == priority)

    rows = q.order_by(desc(Issue.created_at)).all()

    if search and search.strip():
        needle = search.strip().lower()
        rows = [
            r
            for r in rows
            if needle in r.ticket_code.lower()
            or needle in r.description.lower()
            or needle in r.ai_summary.lower()
            or needle in r.address.lower()
            or needle in r.department.lower()
            or (r.reporter_name and needle in r.reporter_name.lower())
        ]

    return [serialize_issue(r, id_to_code) for r in rows]


@app.get("/api/issues/{issue_id}", response_model=IssueResponse)
def get_issue(
    issue_id: int,
    accept_language: Optional[str] = Header(default="ru"),
    db: Session = Depends(get_db),
):
    lang = pick_lang(accept_language)
    issue = db.query(Issue).filter(Issue.id == issue_id).first()
    if not issue:
        raise HTTPException(status_code=404, detail=err_msg("not_found", lang))
    all_codes = {r.id: r.ticket_code for r in db.query(Issue).all()}
    return serialize_issue(issue, all_codes)


@app.post("/api/issues", response_model=IssueResponse, status_code=201)
def create_issue(payload: IssueCreateRequest, db: Session = Depends(get_db)):
    existing = db.query(Issue).order_by(desc(Issue.created_at)).all()
    ai_res = analyze_issue(
        description=payload.description,
        latitude=payload.latitude,
        longitude=payload.longitude,
        existing_issues=existing,
        ui_lang=payload.lang,
    )

    photo_url: Optional[str] = None
    if payload.photo_base64:
        photo_url = save_base64_photo(payload.photo_base64, lang=payload.lang)
    elif payload.photo_url and payload.photo_url in ALLOWED_DEMO_PHOTOS:
        photo_url = payload.photo_url

    max_id = max((r.id for r in existing), default=0)
    next_num = max(max_id + 1, 19)
    ticket_code = f"KZO-2026-{next_num:03d}"
    while db.query(Issue).filter(Issue.ticket_code == ticket_code).first() is not None:
        next_num += 1
        ticket_code = f"KZO-2026-{next_num:03d}"

    dup_id = ai_res.duplicates[0].id if ai_res.duplicates else None
    dup_score = ai_res.duplicates[0].similarity if ai_res.duplicates else 0.0

    now = datetime.now(timezone.utc)
    new_issue = Issue(
        ticket_code=ticket_code,
        description=payload.description.strip(),
        ai_summary=ai_res.ai_summary,
        category=ai_res.category,
        priority=ai_res.priority,
        status="new",
        department=ai_res.department,
        ai_confidence=ai_res.confidence,
        ai_provider=ai_res.provider,
        is_demo=False,
        duplicate_of_id=dup_id,
        duplicate_score=dup_score,
        latitude=payload.latitude,
        longitude=payload.longitude,
        address=payload.address.strip(),
        district=(payload.district or "Центр").strip(),
        photo_url=photo_url,
        reporter_name=(payload.reporter_name or "").strip() or None,
        reporter_contact=(payload.reporter_contact or "").strip() or None,
        upvotes=1,
        created_at=now,
        updated_at=now,
    )
    db.add(new_issue)
    db.commit()
    db.refresh(new_issue)

    all_codes = {r.id: r.ticket_code for r in db.query(Issue).all()}
    return serialize_issue(new_issue, all_codes)


@app.post("/api/issues/{issue_id}/upvote", response_model=IssueResponse)
def upvote_issue(
    issue_id: int,
    accept_language: Optional[str] = Header(default="ru"),
    db: Session = Depends(get_db),
):
    lang = pick_lang(accept_language)
    issue = db.query(Issue).filter(Issue.id == issue_id).first()
    if not issue:
        raise HTTPException(status_code=404, detail=err_msg("not_found", lang))
    issue.upvotes = (issue.upvotes or 0) + 1
    issue.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(issue)
    all_codes = {r.id: r.ticket_code for r in db.query(Issue).all()}
    return serialize_issue(issue, all_codes)


@app.patch("/api/issues/{issue_id}", response_model=IssueResponse)
def update_issue_admin(
    issue_id: int,
    payload: IssueAdminUpdateRequest,
    accept_language: Optional[str] = Header(default="ru"),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(verify_admin),
):
    lang = pick_lang(accept_language)
    issue = db.query(Issue).filter(Issue.id == issue_id).first()
    if not issue:
        raise HTTPException(status_code=404, detail=err_msg("not_found", lang))

    now = datetime.now(timezone.utc)
    if payload.status is not None:
        if payload.status not in ("new", "in_progress", "resolved"):
            raise HTTPException(status_code=400, detail=err_msg("bad_status", lang))
        issue.status = payload.status
        if payload.status == "resolved":
            issue.resolved_at = issue.resolved_at or now
        else:
            issue.resolved_at = None

    if payload.priority is not None:
        if payload.priority not in VALID_PRIORITIES:
            raise HTTPException(status_code=400, detail=err_msg("bad_priority", lang))
        issue.priority = payload.priority

    if payload.category is not None:
        if payload.category not in VALID_CATEGORIES:
            raise HTTPException(status_code=400, detail=err_msg("bad_category", lang))
        issue.category = payload.category
        if payload.department is None:
            issue.department = DEPARTMENTS[payload.category]["ru"]

    if payload.department is not None and payload.department.strip():
        issue.department = payload.department.strip()

    if payload.admin_comment is not None:
        issue.admin_comment = payload.admin_comment.strip() or None

    issue.updated_at = now
    db.commit()
    db.refresh(issue)
    all_codes = {r.id: r.ticket_code for r in db.query(Issue).all()}
    return serialize_issue(issue, all_codes)


@app.delete("/api/issues/{issue_id}")
def delete_issue_admin(
    issue_id: int,
    accept_language: Optional[str] = Header(default="ru"),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(verify_admin),
):
    lang = pick_lang(accept_language)
    issue = db.query(Issue).filter(Issue.id == issue_id).first()
    if not issue:
        raise HTTPException(status_code=404, detail=err_msg("not_found", lang))

    if issue.is_demo or issue.ticket_code in DEMO_TICKET_CODES:
        raise HTTPException(status_code=403, detail=err_msg("demo_protected", lang))

    db.query(Issue).filter(Issue.duplicate_of_id == issue_id).update(
        {"duplicate_of_id": None, "duplicate_score": 0.0}
    )
    db.delete(issue)
    db.commit()
    return {"deleted": True, "id": issue_id}


@app.get("/api/analytics")
def get_analytics(db: Session = Depends(get_db)):
    issues = db.query(Issue).all()
    total = len(issues)
    demo_count = sum(1 for i in issues if i.is_demo or i.ticket_code in DEMO_TICKET_CODES)
    user_count = total - demo_count
    new_count = sum(1 for i in issues if i.status == "new")
    in_progress_count = sum(1 for i in issues if i.status == "in_progress")
    resolved_count = sum(1 for i in issues if i.status == "resolved")
    open_count = new_count + in_progress_count
    critical_open = sum(1 for i in issues if i.priority == "critical" and i.status != "resolved")
    duplicates_detected = sum(1 for i in issues if i.duplicate_of_id is not None)

    processed_count = in_progress_count + resolved_count
    processed_rate = round((processed_count / total) * 100, 1) if total > 0 else 0.0
    resolved_rate = round((resolved_count / total) * 100, 1) if total > 0 else 0.0

    by_category = []
    for cat in VALID_CATEGORIES:
        cat_items = [i for i in issues if i.category == cat]
        by_category.append(
            {
                "category": cat,
                "count": len(cat_items),
                "resolved": sum(1 for i in cat_items if i.status == "resolved"),
                "open": sum(1 for i in cat_items if i.status != "resolved"),
            }
        )

    by_priority = [
        {"priority": p, "count": sum(1 for i in issues if i.priority == p)}
        for p in VALID_PRIORITIES
    ]

    tz_kzo = timezone(timedelta(hours=5))
    today_kzo = datetime.now(tz_kzo).date()
    daily_trend = []
    for offset in range(6, -1, -1):
        day = today_kzo - timedelta(days=offset)
        day_str = day.strftime("%d.%m")
        created_on_day = 0
        resolved_on_day = 0
        for i in issues:
            c_dt = i.created_at
            if c_dt.tzinfo is None:
                c_dt = c_dt.replace(tzinfo=timezone.utc)
            if c_dt.astimezone(tz_kzo).date() == day:
                created_on_day += 1
            if i.resolved_at:
                r_dt = i.resolved_at
                if r_dt.tzinfo is None:
                    r_dt = r_dt.replace(tzinfo=timezone.utc)
                if r_dt.astimezone(tz_kzo).date() == day:
                    resolved_on_day += 1
        daily_trend.append(
            {
                "date": day_str,
                "iso_date": day.isoformat(),
                "created": created_on_day,
                "resolved": resolved_on_day,
            }
        )

    return {
        "total": total,
        "demo_count": demo_count,
        "user_count": user_count,
        "open": open_count,
        "new": new_count,
        "in_progress": in_progress_count,
        "resolved": resolved_count,
        "critical_open": critical_open,
        "duplicates_detected": duplicates_detected,
        "processed_rate": processed_rate,
        "resolved_rate": resolved_rate,
        "by_category": by_category,
        "by_priority": by_priority,
        "daily_trend": daily_trend,
    }


# Serve production SPA bundle if built
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        # Prevent path traversal outside FRONTEND_DIST
        if full_path:
            candidate = (FRONTEND_DIST / full_path).resolve()
            if str(candidate).startswith(str(FRONTEND_DIST.resolve())) and candidate.is_file():
                return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST / "index.html"))
