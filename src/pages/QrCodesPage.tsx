import React, { useEffect, useMemo, useState } from 'react';
import { QrCode, Download, Printer, Search, Loader2, RefreshCw } from 'lucide-react';
import { Case } from '../types';
import { apiFetch } from '../lib/api';
import { downloadQrStrip, printQrStrip } from '../lib/qr';

const QrCodesPage: React.FC = () => {
  const [cases, setCases] = useState<Case[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiFetch('/api/cases/export')
      .then(async res => {
        if (!res.ok) throw new Error('Failed to load cases');
        return res.json();
      })
      .then(data => {
        if (active && Array.isArray(data)) setCases(data);
      })
      .catch(err => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load cases');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return cases;
    return cases.filter(
      c =>
        c.caseNumber?.toLowerCase().includes(q) ||
        c.title?.toLowerCase().includes(q)
    );
  }, [cases, search]);

  const handleGenerateQr = async (caseItem: Case) => {
    setGeneratingId(caseItem.id);
    setError('');
    try {
      const res = await apiFetch(`/api/cases/${caseItem.id}/qr`, { method: 'POST' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to generate QR');
      }
      const updated = (await res.json()) as Case;
      setCases(prev => prev.map(item => (item.id === updated.id ? updated : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate QR');
    } finally {
      setGeneratingId(null);
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500 pb-20">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-slate-800 uppercase tracking-widest flex items-center gap-3">
            <QrCode className="text-[#005F54]" /> Case QR Codes
          </h1>
          <p className="text-slate-500 font-medium italic">
            View, download, or print 2cm × 28cm QR strips for all registered cases.
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by case number or title..."
            className="w-full pl-11 pr-4 py-3 bg-white border border-slate-200 rounded-2xl text-sm font-semibold text-slate-800 focus:outline-none focus:border-[#005F54]"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 size={32} className="animate-spin text-[#005F54]" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-[2rem] border border-slate-100 p-12 text-center text-slate-500 font-medium">
          No cases found.
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map(caseItem => (
            <div
              key={caseItem.id}
              className="bg-white rounded-[2rem] border border-slate-100 shadow-sm p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-black text-slate-900">
                    {caseItem.caseNumber} — {caseItem.title}
                  </h2>
                  <p className="text-xs text-slate-500 font-medium">
                    Case ID: {caseItem.id}
                  </p>
                </div>

                {caseItem.qrCodeDataUrl ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => downloadQrStrip(caseItem.qrCodeDataUrl!, caseItem.caseNumber)}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#005F54] hover:bg-[#004a42] text-white px-4 py-2 text-xs font-black uppercase tracking-wider transition-all"
                    >
                      <Download size={14} /> Download
                    </button>
                    <button
                      type="button"
                      onClick={() => printQrStrip(caseItem.qrCodeDataUrl!, caseItem.caseNumber)}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 px-4 py-2 text-xs font-black uppercase tracking-wider transition-all"
                    >
                      <Printer size={14} /> Print
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={generatingId === caseItem.id}
                    onClick={() => handleGenerateQr(caseItem)}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white px-4 py-2 text-xs font-black uppercase tracking-wider transition-all"
                  >
                    {generatingId === caseItem.id ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <RefreshCw size={14} />
                    )}
                    {generatingId === caseItem.id ? 'Generating...' : 'Generate QR'}
                  </button>
                )}
              </div>

              {caseItem.qrCodeDataUrl && (
                <div className="overflow-x-auto bg-slate-50 p-3 rounded-2xl border border-slate-200">
                  <img
                    src={caseItem.qrCodeDataUrl}
                    alt={`QR strip for ${caseItem.caseNumber}`}
                    className="min-w-[560px] w-full h-auto object-contain"
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default QrCodesPage;
