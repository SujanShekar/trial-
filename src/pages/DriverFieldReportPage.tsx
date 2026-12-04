import React, { useMemo, useRef, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MapPin,
  User as UserIcon,
  PawPrint,
  CheckCircle,
  AlertCircle,
  Loader2,
  ChevronDown,
  Plus,
  X,
} from 'lucide-react';
import { MYSURU_AREAS as GLOBAL_MYSURU_AREAS } from '../constants';
import { apiFetch } from '../lib/api';

const getFormattedNow = () => {
  const now = new Date();
  const date = now.toISOString().split('T')[0];
  const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${date} ${time}`;
};

type FieldErrors = Partial<
  Record<
    | 'caseNumber'
    | 'rescueDateTime'
    | 'rescueArea'
    | 'detailedAddress'
    | 'reporterName'
    | 'reporterPhone'
    | 'reporterAddress'
    | 'customAnimalType'
    | 'form',
    string
  >
>;

const DriverFieldReportPage: React.FC = () => {
  const { t } = useTranslation();
  const areaRef = useRef<HTMLDivElement>(null);

  const [availableAreas, setAvailableAreas] = useState<string[]>(GLOBAL_MYSURU_AREAS);
  const [areaSearch, setAreaSearch] = useState('');
  const [showAreaSuggestions, setShowAreaSuggestions] = useState(false);
  const [isCustomAreaMode, setIsCustomAreaMode] = useState(false);
  const [customAreaInput, setCustomAreaInput] = useState('');

  const [form, setForm] = useState({
    caseNumber: '',
    rescueDateTime: getFormattedNow(),
    rescueArea: '',
    detailedAddress: '',
    reporterName: '',
    reporterPhone: '',
    reporterAddress: '',
    animalType: 'Dog',
    customAnimalType: '',
  });

  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedCaseNumber, setSubmittedCaseNumber] = useState<string | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (areaRef.current && !areaRef.current.contains(event.target as Node)) {
        setShowAreaSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredAreas = useMemo(() => {
    if (!areaSearch.trim()) return availableAreas;
    return availableAreas.filter(a => a.toLowerCase().includes(areaSearch.toLowerCase()));
  }, [areaSearch, availableAreas]);

  const handleAreaSelect = (area: string) => {
    if (area === 'Others') {
      setIsCustomAreaMode(true);
      setShowAreaSuggestions(false);
      return;
    }
    setForm(prev => ({ ...prev, rescueArea: area }));
    setAreaSearch(area);
    setShowAreaSuggestions(false);
    setErrors(prev => ({ ...prev, rescueArea: undefined }));
  };

  const handleAddCustomArea = () => {
    const nextArea = customAreaInput.trim();
    if (!nextArea) return;
    if (!availableAreas.includes(nextArea)) {
      setAvailableAreas(prev => [...prev, nextArea].sort());
    }
    setForm(prev => ({ ...prev, rescueArea: nextArea }));
    setAreaSearch(nextArea);
    setIsCustomAreaMode(false);
    setCustomAreaInput('');
    setErrors(prev => ({ ...prev, rescueArea: undefined }));
  };

  const validate = (): FieldErrors => {
    const next: FieldErrors = {};
    if (!form.caseNumber.trim()) next.caseNumber = t('driver.requiredError');
    if (!form.rescueDateTime.trim()) next.rescueDateTime = t('driver.requiredError');
    if (!form.rescueArea.trim()) next.rescueArea = t('driver.requiredError');
    if (!form.detailedAddress.trim()) next.detailedAddress = t('driver.requiredError');
    if (!form.reporterName.trim()) next.reporterName = t('driver.requiredError');
    if (!/^[0-9]\d{9}$/.test(form.reporterPhone.trim())) next.reporterPhone = t('driver.phoneError');
    if (!form.reporterAddress.trim()) next.reporterAddress = t('driver.requiredError');
    if (form.animalType === 'Other' && !form.customAnimalType.trim()) {
      next.customAnimalType = t('driver.requiredError');
    }
    return next;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);
    try {
      const res = await apiFetch('/api/cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseNumber: form.caseNumber.trim(),
          rescueDateTime: form.rescueDateTime.trim(),
          rescueArea: form.rescueArea.trim(),
          detailedAddress: form.detailedAddress.trim(),
          reporterName: form.reporterName.trim(),
          reporterPhone: form.reporterPhone.trim(),
          reporterAddress: form.reporterAddress.trim(),
          animalType: form.animalType,
          ...(form.animalType === 'Other' ? { customAnimalType: form.customAnimalType.trim() } : {}),
        }),
      });

      if (res.status === 409) {
        setErrors({ caseNumber: t('driver.duplicateCaseError') });
        return;
      }

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setErrors({ form: body.error || t('driver.submitFailed') });
        return;
      }

      const created = await res.json();
      setSubmittedCaseNumber(created.caseNumber || form.caseNumber.trim());
    } catch {
      setErrors({ form: t('driver.submitFailed') });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReportAnother = () => {
    setSubmittedCaseNumber(null);
    setAreaSearch('');
    setErrors({});
    setForm({
      caseNumber: '',
      rescueDateTime: getFormattedNow(),
      rescueArea: '',
      detailedAddress: '',
      reporterName: '',
      reporterPhone: '',
      reporterAddress: '',
      animalType: 'Dog',
      customAnimalType: '',
    });
  };

  if (submittedCaseNumber) {
    return (
      <div className="max-w-lg mx-auto py-6 px-1">
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6 sm:p-8 text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-full bg-emerald-50 text-[#005F54] flex items-center justify-center">
            <CheckCircle size={32} />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-black text-slate-900 break-words">{t('driver.successTitle')}</h1>
            <p className="text-sm text-slate-600 leading-relaxed break-words">{t('driver.successMessage')}</p>
          </div>
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {t('driver.caseNumberLabel')}
            </p>
            <p className="mt-1 text-xl font-black text-[#005F54] break-all">{submittedCaseNumber}</p>
          </div>
          <button
            type="button"
            onClick={handleReportAnother}
            className="w-full min-h-12 rounded-2xl bg-[#005F54] hover:bg-[#004a42] text-white font-black text-sm uppercase tracking-wider px-6 py-4 transition-all"
          >
            {t('driver.reportAnother')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto pb-12 overflow-x-hidden">
      <div className="mb-6 space-y-1">
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 leading-tight break-words">
          {t('driver.pageTitle')}
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed break-words">{t('driver.pageSubtitle')}</p>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="bg-white rounded-3xl border border-slate-100 shadow-sm p-5 sm:p-8 space-y-8"
      >
        {errors.form && (
          <div role="alert" className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex items-start gap-3 text-rose-700">
            <AlertCircle size={20} className="shrink-0 mt-0.5" />
            <p className="text-sm font-bold break-words">{errors.form}</p>
          </div>
        )}

        {/* Rescue Details */}
        <section className="space-y-4">
          <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#005F54] flex items-center justify-center shrink-0">
              <MapPin size={18} />
            </div>
            <h2 className="text-base font-black text-slate-800 break-words">{t('driver.rescueSection')}</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="driver-caseNumber" className="block text-xs font-bold text-slate-700">
                {t('driver.caseNumber')} *
              </label>
              <input
                id="driver-caseNumber"
                type="text"
                placeholder={t('driver.caseNumberPlaceholder')}
                value={form.caseNumber}
                onChange={e => {
                  setForm({ ...form, caseNumber: e.target.value });
                  setErrors(prev => ({ ...prev, caseNumber: undefined }));
                }}
                className="w-full min-h-11 px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-base sm:text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#005F54]"
              />
              {errors.caseNumber && <p className="text-xs font-bold text-rose-600">{errors.caseNumber}</p>}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="driver-rescueDateTime" className="block text-xs font-bold text-slate-700">
                {t('driver.rescueDateTime')} *
              </label>
              <input
                id="driver-rescueDateTime"
                type="text"
                value={form.rescueDateTime}
                onChange={e => {
                  setForm({ ...form, rescueDateTime: e.target.value });
                  setErrors(prev => ({ ...prev, rescueDateTime: undefined }));
                }}
                className="w-full min-h-11 px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-base sm:text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#005F54]"
              />
              {errors.rescueDateTime && <p className="text-xs font-bold text-rose-600">{errors.rescueDateTime}</p>}
            </div>
          </div>

          <div className="space-y-1.5 relative" ref={areaRef}>
            <label htmlFor="driver-rescueArea" className="block text-xs font-bold text-slate-700">
              {t('driver.rescueArea')} *
            </label>
            <div className="relative">
              <input
                id="driver-rescueArea"
                type="text"
                placeholder={t('driver.rescueAreaPlaceholder')}
                value={areaSearch}
                onFocus={() => setShowAreaSuggestions(true)}
                onChange={e => {
                  setAreaSearch(e.target.value);
                  setForm(prev => ({ ...prev, rescueArea: e.target.value }));
                  setShowAreaSuggestions(true);
                  setErrors(prev => ({ ...prev, rescueArea: undefined }));
                }}
                className="w-full min-h-11 pl-4 pr-10 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-base sm:text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#005F54]"
              />
              <ChevronDown size={16} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
            {showAreaSuggestions && (
              <div className="absolute z-40 left-0 right-0 top-full mt-1 bg-white border border-slate-200 shadow-xl rounded-2xl max-h-56 overflow-y-auto">
                {filteredAreas.map(area => (
                  <button
                    key={area}
                    type="button"
                    onClick={() => handleAreaSelect(area)}
                    className="w-full text-left px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-emerald-50 hover:text-[#005F54] border-b border-slate-50 last:border-none"
                  >
                    {area}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleAreaSelect('Others')}
                  className="w-full text-left px-4 py-3 text-sm font-bold text-[#005F54] bg-emerald-50/40 hover:bg-emerald-50 flex items-center justify-between"
                >
                  <span>{t('driver.otherArea')}</span>
                  <Plus size={16} />
                </button>
              </div>
            )}
            {isCustomAreaMode && (
              <div className="mt-2 p-3 bg-emerald-50/50 border border-[#005F54]/20 rounded-2xl flex flex-wrap gap-2">
                <input
                  type="text"
                  placeholder={t('driver.customAreaPlaceholder')}
                  value={customAreaInput}
                  onChange={e => setCustomAreaInput(e.target.value)}
                  className="flex-1 min-w-[160px] min-h-11 px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-semibold"
                />
                <button
                  type="button"
                  onClick={handleAddCustomArea}
                  className="min-h-11 px-4 py-2 rounded-xl bg-[#005F54] text-white text-xs font-bold"
                >
                  {t('driver.addArea')}
                </button>
                <button
                  type="button"
                  onClick={() => setIsCustomAreaMode(false)}
                  className="min-h-11 p-2 text-slate-500"
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>
            )}
            {errors.rescueArea && <p className="text-xs font-bold text-rose-600">{errors.rescueArea}</p>}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="driver-detailedAddress" className="block text-xs font-bold text-slate-700">
              {t('driver.detailedAddress')} *
            </label>
            <input
              id="driver-detailedAddress"
              type="text"
              placeholder={t('driver.detailedAddressPlaceholder')}
              value={form.detailedAddress}
              onChange={e => {
                setForm({ ...form, detailedAddress: e.target.value });
                setErrors(prev => ({ ...prev, detailedAddress: undefined }));
              }}
              className="w-full min-h-11 px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-base sm:text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#005F54]"
            />
            {errors.detailedAddress && <p className="text-xs font-bold text-rose-600">{errors.detailedAddress}</p>}
          </div>
        </section>

        {/* Reporter Details */}
        <section className="space-y-4">
          <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <UserIcon size={18} />
            </div>
            <h2 className="text-base font-black text-slate-800 break-words">{t('driver.reporterSection')}</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="driver-reporterName" className="block text-xs font-bold text-slate-700">
                {t('driver.reporterName')} *
              </label>
              <input
                id="driver-reporterName"
                type="text"
                placeholder={t('driver.reporterNamePlaceholder')}
                value={form.reporterName}
                onChange={e => {
                  setForm({ ...form, reporterName: e.target.value });
                  setErrors(prev => ({ ...prev, reporterName: undefined }));
                }}
                className="w-full min-h-11 px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-base sm:text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#005F54]"
              />
              {errors.reporterName && <p className="text-xs font-bold text-rose-600">{errors.reporterName}</p>}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="driver-reporterPhone" className="block text-xs font-bold text-slate-700">
                {t('driver.reporterPhone')} *
              </label>
              <input
                id="driver-reporterPhone"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                placeholder={t('driver.reporterPhonePlaceholder')}
                value={form.reporterPhone}
                onChange={e => {
                  setForm({ ...form, reporterPhone: e.target.value.replace(/\D/g, '') });
                  setErrors(prev => ({ ...prev, reporterPhone: undefined }));
                }}
                className="w-full min-h-11 px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-base sm:text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#005F54]"
              />
              {errors.reporterPhone && <p className="text-xs font-bold text-rose-600">{errors.reporterPhone}</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="driver-reporterAddress" className="block text-xs font-bold text-slate-700">
              {t('driver.reporterAddress')} *
            </label>
            <textarea
              id="driver-reporterAddress"
              rows={2}
              placeholder={t('driver.reporterAddressPlaceholder')}
              value={form.reporterAddress}
              onChange={e => {
                setForm({ ...form, reporterAddress: e.target.value });
                setErrors(prev => ({ ...prev, reporterAddress: undefined }));
              }}
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-base sm:text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#005F54]"
            />
            {errors.reporterAddress && <p className="text-xs font-bold text-rose-600">{errors.reporterAddress}</p>}
          </div>
        </section>

        {/* Animal Category */}
        <section className="space-y-4">
          <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100">
            <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
              <PawPrint size={18} />
            </div>
            <h2 className="text-base font-black text-slate-800 break-words">{t('driver.animalSection')}</h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {(['Dog', 'Cat', 'Cow', 'Other'] as const).map(type => {
              const labelKey =
                type === 'Dog'
                  ? 'driver.dog'
                  : type === 'Cat'
                  ? 'driver.cat'
                  : type === 'Cow'
                  ? 'driver.cow'
                  : 'driver.other';
              const active = form.animalType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => {
                    setForm(prev => ({ ...prev, animalType: type }));
                    setErrors(prev => ({ ...prev, customAnimalType: undefined }));
                  }}
                  className={`min-h-11 rounded-2xl border-2 px-3 py-2.5 text-sm font-bold transition-all break-words ${
                    active
                      ? 'border-[#005F54] bg-emerald-50 text-[#005F54]'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {t(labelKey)}
                </button>
              );
            })}
          </div>

          {form.animalType === 'Other' && (
            <div className="space-y-1.5">
              <label htmlFor="driver-customAnimalType" className="block text-xs font-bold text-slate-700">
                {t('driver.customAnimalType')} *
              </label>
              <input
                id="driver-customAnimalType"
                type="text"
                placeholder={t('driver.customAnimalTypePlaceholder')}
                value={form.customAnimalType}
                onChange={e => {
                  setForm({ ...form, customAnimalType: e.target.value });
                  setErrors(prev => ({ ...prev, customAnimalType: undefined }));
                }}
                className="w-full min-h-11 px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-base sm:text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#005F54]"
              />
              {errors.customAnimalType && <p className="text-xs font-bold text-rose-600">{errors.customAnimalType}</p>}
            </div>
          )}
        </section>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full min-h-12 rounded-2xl bg-[#005F54] hover:bg-[#004a42] disabled:opacity-60 text-white py-4 px-6 font-black text-sm uppercase tracking-wider shadow-lg transition-all flex items-center justify-center gap-2"
        >
          {isSubmitting && <Loader2 size={18} className="animate-spin" />}
          {isSubmitting ? t('driver.submitting') : t('driver.submit')}
        </button>
      </form>
    </div>
  );
};

export default DriverFieldReportPage;
