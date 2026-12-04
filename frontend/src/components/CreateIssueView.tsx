import React, { useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import {
  Sparkles,
  MapPin,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Building2,
  Loader2,
  Send,
  Trash2,
  ArrowRight,
  Wand2,
  Info,
} from 'lucide-react';
import { api } from '../api';
import { AIAnalyzeResult, Issue, Language } from '../types';
import {
  DEMO_ISSUE_I18N,
  DEMO_PROMPTS,
  DEPARTMENT_BY_CATEGORY,
  KYZYLORDA_CENTER,
  KYZYLORDA_LANDMARKS,
  UI_TEXT,
  localizeDistrict,
} from '../i18n';
import { CategoryBadge, EngineBadge, PriorityBadge, StatusBadge } from './Badges';

interface CreateIssueViewProps {
  lang: Language;
  onIssueCreated: (issue: Issue) => void;
  onViewIssueOnMap: (issue: Issue) => void;
  onOpenExistingDuplicate: (issueId: number) => void;
}

const pinIcon = L.divIcon({
  html: `
    <div style="width:38px;height:38px;background:#0284c7;border:3px solid #ffffff;border-radius:9999px;box-shadow:0 8px 18px rgba(2,132,199,0.48);display:flex;align-items:center;justify-content:center;">
      <div style="width:10px;height:10px;background:#ffffff;border-radius:9999px;"></div>
    </div>
  `,
  className: 'antismart-picker-pin',
  iconSize: [38, 38],
  iconAnchor: [19, 19],
});

const MapClickHandler: React.FC<{
  coords: [number, number];
  onPick: (lat: number, lng: number) => void;
}> = ({ coords, onPick }) => {
  const map = useMap();
  useEffect(() => {
    map.setView(coords, map.getZoom(), { animate: true });
  }, [coords, map]);

  useMapEvents({
    click(e) {
      onPick(
        Number(e.latlng.lat.toFixed(5)),
        Number(e.latlng.lng.toFixed(5))
      );
    },
  });
  return null;
};

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

export const CreateIssueView: React.FC<CreateIssueViewProps> = ({
  lang,
  onIssueCreated,
  onViewIssueOnMap,
  onOpenExistingDuplicate,
}) => {
  const t = UI_TEXT[lang];
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const defaultLandmark = KYZYLORDA_LANDMARKS[0];
  const [description, setDescription] = useState('');
  const [coords, setCoords] = useState<[number, number]>(KYZYLORDA_CENTER);
  const [address, setAddress] = useState(
    lang === 'kz' ? defaultLandmark.addressKz : defaultLandmark.addressRu
  );
  const [addressTouched, setAddressTouched] = useState(false);
  const [district, setDistrict] = useState(defaultLandmark.district);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [samplePhotoUrl, setSamplePhotoUrl] = useState<string | null>(null);
  const [reporterName, setReporterName] = useState('');
  const [reporterContact, setReporterContact] = useState('');

  const [aiPreview, setAiPreview] = useState<AIAnalyzeResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdIssue, setCreatedIssue] = useState<Issue | null>(null);

  // Keep default untouched address localized when language switches
  useEffect(() => {
    if (!addressTouched) {
      let nearest = KYZYLORDA_LANDMARKS[0];
      let bestDist = Infinity;
      for (const lm of KYZYLORDA_LANDMARKS) {
        const d = Math.hypot(lm.lat - coords[0], lm.lng - coords[1]);
        if (d < bestDist) {
          bestDist = d;
          nearest = lm;
        }
      }
      setAddress(lang === 'kz' ? nearest.addressKz : nearest.addressRu);
    }
  }, [lang, addressTouched, coords]);

  // Debounced automatic classification when citizen types >= 12 chars
  useEffect(() => {
    const trimmed = description.trim();
    if (trimmed.length < 12) {
      setAiPreview(null);
      return;
    }
    const timer = setTimeout(async () => {
      setIsAnalyzing(true);
      try {
        const res = await api.analyzeWithAI({
          description: trimmed,
          latitude: coords[0],
          longitude: coords[1],
          lang,
        });
        setAiPreview(res);
      } catch {
        // non-blocking live preview
      } finally {
        setIsAnalyzing(false);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [description, coords, lang]);

  const handleManualAnalyze = async () => {
    if (description.trim().length < 5) {
      setErrorMsg(t.errShortAnalyze);
      return;
    }
    setErrorMsg(null);
    setIsAnalyzing(true);
    try {
      const res = await api.analyzeWithAI({
        description: description.trim(),
        latitude: coords[0],
        longitude: coords[1],
        lang,
      });
      setAiPreview(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.errShortAnalyze);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handlePickMapPoint = (lat: number, lng: number) => {
    setCoords([lat, lng]);
    let nearest = KYZYLORDA_LANDMARKS[0];
    let bestDist = Infinity;
    for (const lm of KYZYLORDA_LANDMARKS) {
      const d = Math.hypot(lm.lat - lat, lm.lng - lng);
      if (d < bestDist) {
        bestDist = d;
        nearest = lm;
      }
    }
    setDistrict(nearest.district);
    if (!addressTouched || !address.trim()) {
      const baseAddr = lang === 'kz' ? nearest.addressKz : nearest.addressRu;
      setAddress(`${baseAddr} (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setErrorMsg(t.errFileFormat);
      e.target.value = '';
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setErrorMsg(t.errFileSize);
      e.target.value = '';
      return;
    }
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoBase64(reader.result);
        setSamplePhotoUrl(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const applyDemoPrompt = (idx: number) => {
    const p = DEMO_PROMPTS[idx];
    setDescription(lang === 'kz' ? p.textKz : p.textRu);
    setCoords([p.lat, p.lng]);
    setAddress(lang === 'kz' ? p.addressKz : p.addressRu);
    setAddressTouched(true);
    setDistrict(p.district);
    setPhotoBase64(null);
    setSamplePhotoUrl(p.samplePhoto || null);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (description.trim().length < 8) {
      setErrorMsg(t.errShortDesc);
      return;
    }
    if (address.trim().length < 3) {
      setErrorMsg(t.errShortAddress);
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await api.createIssue({
        description: description.trim(),
        latitude: coords[0],
        longitude: coords[1],
        address: address.trim(),
        district,
        photo_base64: photoBase64,
        photo_url: samplePhotoUrl,
        reporter_name: reporterName.trim() || undefined,
        reporter_contact: reporterContact.trim() || undefined,
        lang,
      });
      setCreatedIssue(created);
      onIssueCreated(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.errShortDesc);
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setDescription('');
    setPhotoBase64(null);
    setSamplePhotoUrl(null);
    setAiPreview(null);
    setCreatedIssue(null);
    setErrorMsg(null);
    setAddressTouched(false);
  };

  if (createdIssue) {
    const createdDept =
      DEPARTMENT_BY_CATEGORY[createdIssue.category]?.[lang] || createdIssue.department;

    return (
      <div className="max-w-2xl mx-auto bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-card p-6 sm:p-8 space-y-6 transition-colors">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">
              {t.createdSuccessTitle}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t.createdTicketLabel}
            </p>
          </div>
        </div>

        <div className="bg-slate-50 dark:bg-slate-800/70 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-lg font-bold px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-sky-600 text-white">
              {createdIssue.ticket_code}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={createdIssue.status} lang={lang} />
              <PriorityBadge priority={createdIssue.priority} lang={lang} />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <CategoryBadge category={createdIssue.category} lang={lang} />
              <EngineBadge provider={createdIssue.ai_provider} lang={lang} />
            </div>
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              {createdIssue.ai_summary}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">{createdDept}</p>
          </div>

          {createdIssue.duplicate_of_code && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-300">
              {t.duplicateBadge}: <strong>{createdIssue.duplicate_of_code}</strong> ({t.matchWord}{' '}
              {Math.round(createdIssue.duplicate_score * 100)}%)
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => onViewIssueOnMap(createdIssue)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-sky-600 text-white hover:bg-sky-700 transition-colors"
          >
            <MapPin className="w-4 h-4" />
            <span>{t.viewOnMapBtn}</span>
          </button>
          <button
            onClick={resetForm}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            <span>{t.createAnotherBtn}</span>
          </button>
        </div>
      </div>
    );
  }

  const previewImageSrc = photoBase64 || samplePhotoUrl;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-soft p-5 sm:p-6 transition-colors">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
          {t.createTitle}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.createSub}</p>

        {/* Quick Demo Scenario Chips */}
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2.5">
            <Wand2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
            <span>{t.quickDemoLabel}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {DEMO_PROMPTS.map((dp, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => applyDemoPrompt(idx)}
                className="px-3 py-1.5 rounded-xl text-xs font-medium bg-sky-50/80 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/70 text-sky-800 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/80 transition-colors text-left"
              >
                {lang === 'kz' ? dp.labelKz : dp.labelRu}
              </button>
            ))}
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Text + AI Classification + Photo + Contacts */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-card p-5 sm:p-6 space-y-4 transition-colors">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                {t.descLabel}
              </label>
              <button
                type="button"
                onClick={handleManualAnalyze}
                disabled={isAnalyzing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900 border border-sky-200 dark:border-sky-800 transition-colors disabled:opacity-50"
              >
                {isAnalyzing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{isAnalyzing ? t.analyzing : t.runAiBtn}</span>
              </button>
            </div>

            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.descPlaceholder}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 transition-all"
            />

            {/* Live Classification Result Card */}
            {aiPreview && (
              <div className="rounded-xl border border-sky-200 dark:border-sky-900/80 bg-gradient-to-br from-sky-50/80 via-white to-slate-50 dark:from-sky-950/40 dark:via-slate-900 dark:to-slate-900 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>{t.aiReadyTitle}</span>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {t.aiConfidence}:{' '}
                    <strong className="text-slate-800 dark:text-slate-100">
                      {Math.round(aiPreview.confidence * 100)}%
                    </strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <CategoryBadge category={aiPreview.category} lang={lang} />
                  <PriorityBadge priority={aiPreview.priority} lang={lang} />
                  <EngineBadge provider={aiPreview.provider} lang={lang} />
                </div>

                {aiPreview.fallback_used && aiPreview.fallback_reason && (
                  <div className="flex items-start gap-2 rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                    <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <span>{aiPreview.fallback_reason}</span>
                  </div>
                )}

                <div className="text-sm">
                  <span className="text-xs text-slate-500 dark:text-slate-400 block">
                    {t.aiSummaryLabel}:
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {aiPreview.ai_summary}
                  </span>
                </div>

                <div className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 bg-white/80 dark:bg-slate-800/80 rounded-lg p-2.5 border border-slate-200/70 dark:border-slate-700">
                  <Building2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">
                      {t.recommendedDept}:
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {lang === 'kz' ? aiPreview.department_kz : aiPreview.department}
                    </span>
                  </div>
                </div>

                {aiPreview.reasoning.length > 0 && (
                  <ul className="text-xs text-slate-500 dark:text-slate-400 space-y-1 pl-4 list-disc">
                    {aiPreview.reasoning.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                )}

                {/* Duplicate Detection Alert */}
                {aiPreview.duplicates.length > 0 && (
                  <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 p-3.5 space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                          {t.duplicateAlertTitle}
                        </div>
                        <p className="text-xs text-amber-800 dark:text-amber-300/90 mt-0.5">
                          {t.duplicateAlertDesc}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {aiPreview.duplicates.map((dup) => {
                        const demoTr = DEMO_ISSUE_I18N[dup.ticket_code];
                        const dupTitle = demoTr
                          ? lang === 'kz'
                            ? demoTr.summaryKz
                            : demoTr.summaryRu
                          : dup.ai_summary;
                        return (
                          <div
                            key={dup.id}
                            className="bg-white dark:bg-slate-900 rounded-lg p-2.5 border border-amber-200 dark:border-amber-800/80 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-slate-900 dark:bg-sky-600 text-white">
                                  {dup.ticket_code}
                                </span>
                                <StatusBadge status={dup.status} lang={lang} />
                                <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                                  ~{dup.distance_meters} {t.metersUnit} •{' '}
                                  {Math.round(dup.similarity * 100)}%
                                </span>
                              </div>
                              <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate mt-1">
                                {dupTitle}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => onOpenExistingDuplicate(dup.id)}
                              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-100 dark:bg-amber-900/70 text-amber-900 dark:text-amber-200 hover:bg-amber-200 dark:hover:bg-amber-800 transition-colors"
                            >
                              <span>{t.openCard}</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Photo Upload */}
            <div className="pt-2">
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-100 mb-2">
                {t.photoLabel}
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handlePhotoUpload}
                className="hidden"
              />

              {previewImageSrc ? (
                <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900">
                  <img
                    src={previewImageSrc}
                    alt={t.photoPreviewAlt}
                    className="w-full h-48 object-contain mx-auto"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoBase64(null);
                      setSamplePhotoUrl(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900/85 text-white hover:bg-slate-900 border border-slate-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.photoRemove}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-sky-400 dark:hover:border-sky-500 rounded-xl p-5 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400 hover:text-sky-700 dark:hover:text-sky-300 hover:bg-sky-50/30 dark:hover:bg-sky-950/25 transition-all"
                >
                  <Upload className="w-6 h-6 text-sky-600 dark:text-sky-400" />
                  <span className="text-xs font-medium text-center">{t.photoDrop}</span>
                </button>
              )}
            </div>

            {/* Optional Reporter Contacts */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {t.reporterNameLabel}
                </label>
                <input
                  type="text"
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                  placeholder={t.reporterNamePlaceholder}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {t.reporterContactLabel}
                </label>
                <input
                  type="text"
                  value={reporterContact}
                  onChange={(e) => setReporterContact(e.target.value)}
                  placeholder={t.reporterContactPlaceholder}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Interactive Map Pin Picker + Address + Submit */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-card p-5 sm:p-6 space-y-4 transition-colors">
            <div>
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                {t.locationLabel}
              </label>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t.locationHint}
              </p>
            </div>

            <div className="h-64 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
              <MapContainer
                center={coords}
                zoom={14}
                scrollWheelZoom={true}
                className="w-full h-full"
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <MapClickHandler coords={coords} onPick={handlePickMapPoint} />
                <Marker position={coords} icon={pinIcon} />
              </MapContainer>
            </div>

            {/* Quick Landmark Chips */}
            <div className="flex flex-wrap gap-1.5">
              {KYZYLORDA_LANDMARKS.map((lm) => (
                <button
                  key={lm.id}
                  type="button"
                  onClick={() => {
                    setCoords([lm.lat, lm.lng]);
                    setAddress(lang === 'kz' ? lm.addressKz : lm.addressRu);
                    setAddressTouched(true);
                    setDistrict(lm.district);
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950 hover:text-sky-700 dark:hover:text-sky-300 text-slate-600 dark:text-slate-300 transition-colors"
                >
                  {lang === 'kz' ? lm.kz : lm.ru}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                {t.addressLabel}
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  setAddressTouched(true);
                }}
                placeholder={t.addressPlaceholder}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
              />
              <div className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500 font-mono">
                {t.gpsPrefix}: {coords[0].toFixed(5)}, {coords[1].toFixed(5)} •{' '}
                {localizeDistrict(district, lang)}
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl text-sm font-semibold bg-sky-600 text-white hover:bg-sky-700 shadow-sm transition-all disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t.submitting}</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>{t.submitBtn}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
