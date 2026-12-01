import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { identifyDog, IdentifyModality } from '../lib/biometrics';
import { Upload, Loader2, Scan } from 'lucide-react';

const HistoryPage: React.FC = () => {
  const navigate = useNavigate();
  const [identifyModality, setIdentifyModality] = useState<IdentifyModality>('nose');
  const [isIdentifying, setIsIdentifying] = useState(false);
  const [identifyResult, setIdentifyResult] = useState<{
    state: 'match' | 'low_confidence' | 'none' | 'unavailable' | 'error';
    case?: any;
    score?: number;
    candidates?: Array<{ case: any; score: number }>;
    message?: string;
  } | null>(null);

  const handleIdentify = async (file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setIdentifyResult({ state: 'error', message: 'Please choose a JPEG or PNG image smaller than 10MB.' });
      return;
    }
    setIsIdentifying(true);
    try {
      const response = await identifyDog(file, identifyModality);
      if (response.status === 503) return setIdentifyResult({ state: 'unavailable' });
      const data = await response.json().catch(() => ({}));
      if (response.status === 422 || response.status === 400) {
        return setIdentifyResult({ state: 'error', message: data.error || 'Could not process image.' });
      }
      if (data.status === 'MATCH' && data.topMatch?.case) {
        setIdentifyResult({ state: 'match', case: data.topMatch.case, score: data.topMatch.score });
      } else if (data.status === 'LOW_CONFIDENCE' && Array.isArray(data.candidates) && data.candidates.length > 0) {
        setIdentifyResult({ state: 'low_confidence', candidates: data.candidates });
      } else {
        setIdentifyResult({ state: 'none' });
      }
    } catch {
      setIdentifyResult({ state: 'unavailable' });
    } finally {
      setIsIdentifying(false);
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500 pb-20">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl font-black text-slate-800 tracking-tight uppercase tracking-widest flex items-center gap-3">
            <Scan className="text-[#005F54]" /> Dog History &amp; Identification
          </h1>
          <p className="text-slate-500 font-medium italic">Search enrolled dogs using a nose or body photo.</p>
        </div>
      </div>

      <section className="max-w-4xl mx-auto bg-white rounded-[2rem] border border-slate-100 p-5 sm:p-8">
        <h2 className="font-black text-slate-800">Identify a dog</h2>
        <p className="mt-1 text-sm text-slate-500">Upload one JPEG or PNG photo (10MB maximum) and choose Nose or Body. This photo is used only for this search.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Identification modality">
            {(['nose', 'body'] as IdentifyModality[]).map(mod => (
              <button
                key={mod}
                type="button"
                onClick={() => setIdentifyModality(mod)}
                className={`min-h-9 rounded-lg px-4 py-1.5 text-xs font-black uppercase tracking-wider transition-all ${
                  identifyModality === mod ? 'bg-[#005F54] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mod === 'nose' ? 'Nose' : 'Body'}
              </button>
            ))}
          </div>
          <label className="inline-flex min-h-11 items-center cursor-pointer rounded-xl bg-[#005F54] px-4 py-2 text-xs font-black uppercase tracking-widest text-white">
            {isIdentifying ? <Loader2 size={16} className="mr-2 animate-spin" /> : <Upload size={16} className="mr-2" />}
            {isIdentifying ? 'Searching...' : 'Choose photo'}
            <input className="hidden" type="file" accept="image/jpeg,image/png" disabled={isIdentifying} onChange={e => { handleIdentify(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        </div>

        {identifyResult?.state === 'match' && identifyResult.case && (
          <div className="mt-4 rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-black text-emerald-800">MATCH ({Math.round((identifyResult.score || 0) * 100)}%)</span>
              <button type="button" className="underline font-bold text-emerald-800" onClick={() => navigate(`/cases/${identifyResult.case.id}/edit`)}>Open case</button>
            </div>
            <p className="font-bold text-slate-800">{identifyResult.case.caseNumber} — {identifyResult.case.title}</p>
            <p className="text-xs text-slate-600">Status: {identifyResult.case.status} • Location: {identifyResult.case.location}</p>
            {identifyResult.case.description && <p className="text-xs text-slate-600">{identifyResult.case.description}</p>}
          </div>
        )}

        {identifyResult?.state === 'low_confidence' && identifyResult.candidates && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-sm font-bold text-amber-900">
              Possible match - verify visually
            </div>
            <div className="space-y-2">
              {identifyResult.candidates.map((cand) => (
                <div key={cand.case.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-800">{cand.case.caseNumber} — {cand.case.title}</p>
                    <p className="text-xs text-slate-500">Score: {Math.round(cand.score * 100)}% • {cand.case.location}</p>
                  </div>
                  <button type="button" className="underline font-bold text-[#005F54]" onClick={() => navigate(`/cases/${cand.case.id}/edit`)}>Open case</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {identifyResult?.state === 'none' && (
          <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm flex flex-wrap items-center justify-between gap-3">
            <span className="font-bold text-slate-700">No matching dog found</span>
            <button type="button" onClick={() => navigate('/cases/new')} className="rounded-xl bg-[#005F54] px-4 py-2 text-xs font-black uppercase tracking-wider text-white">
              Register as new case
            </button>
          </div>
        )}

        {identifyResult?.state === 'unavailable' && <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm font-bold text-amber-800">Identification is temporarily unavailable. Please try again later.</p>}
        {identifyResult?.state === 'error' && <p className="mt-4 rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{identifyResult.message || 'Please choose a JPEG or PNG image smaller than 10MB.'}</p>}
      </section>
    </div>
  );
};

export default HistoryPage;
