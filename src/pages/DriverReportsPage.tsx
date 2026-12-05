import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Truck, Loader2, ClipboardPlus, Trash2 } from 'lucide-react';
import { FieldReport, User } from '../types';
import { apiFetch } from '../lib/api';

interface DriverReportsPageProps {
  user: User;
}

const DriverReportsPage: React.FC<DriverReportsPageProps> = ({ user }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [reports, setReports] = useState<FieldReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const canDiscard = user.role === 'Admin' || user.role === 'Doctor';

  const loadReports = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/field-reports');
      if (!res.ok) throw new Error('Failed to load driver reports');
      const data = await res.json();
      setReports(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load driver reports');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, []);

  const handleRegisterCase = (report: FieldReport) => {
    navigate('/cases/new', {
      state: {
        fromFieldReport: true,
        fieldReport: report,
      },
    });
  };

  const handleDiscard = async (report: FieldReport) => {
    if (!window.confirm(t('driverReports.confirmDiscard'))) return;
    try {
      const res = await apiFetch(`/api/field-reports/${report.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error || 'Failed to discard report');
        return;
      }
      setReports(prev => prev.filter(item => item.id !== report.id));
      window.dispatchEvent(new Event('pfa-field-reports-updated'));
    } catch {
      setError('Failed to discard report');
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500 pb-20">
      <div>
        <h1 className="text-3xl font-black text-slate-800 uppercase tracking-widest flex items-center gap-3">
          <Truck className="text-[#005F54]" /> {t('driverReports.title')}
        </h1>
        <p className="text-slate-500 font-medium italic mt-1">{t('driverReports.subtitle')}</p>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 size={32} className="animate-spin text-[#005F54]" />
        </div>
      ) : reports.length === 0 ? (
        <div className="bg-white rounded-[2rem] border border-slate-100 p-12 text-center text-slate-500 font-medium">
          {t('driverReports.empty')}
        </div>
      ) : (
        <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm overflow-hidden">
          <table className="w-full text-left responsive-table">
            <thead className="bg-slate-50 border-b border-slate-100">
              <tr className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                <th className="px-6 py-4">Case Number</th>
                <th className="px-6 py-4">Rescue Time</th>
                <th className="px-6 py-4">Rescue Area &amp; Address</th>
                <th className="px-6 py-4">Animal Type</th>
                <th className="px-6 py-4">Reporter</th>
                <th className="px-6 py-4">Submitted By</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {reports.map(report => {
                const animalLabel =
                  report.animalType === 'Other' && report.customAnimalType
                    ? report.customAnimalType
                    : report.animalType;
                return (
                  <tr key={report.id} className="hover:bg-slate-50/70 transition-colors">
                    <td data-label="Case Number" className="px-6 py-4 font-black text-[#005F54]">
                      {report.caseNumber}
                    </td>
                    <td data-label="Rescue Time" className="px-6 py-4 font-medium text-slate-700">
                      {new Date(report.rescuedAt).toLocaleString()}
                    </td>
                    <td data-label="Rescue Area & Address" className="px-6 py-4 text-slate-700">
                      <p className="font-bold text-slate-900">{report.rescueArea}</p>
                      <p className="text-xs text-slate-500">{report.address}</p>
                    </td>
                    <td data-label="Animal Type" className="px-6 py-4 font-bold text-slate-800">
                      {animalLabel}
                    </td>
                    <td data-label="Reporter" className="px-6 py-4 text-slate-700">
                      <p className="font-bold text-slate-900">{report.reporterName}</p>
                      <p className="text-xs text-slate-500">{report.reporterPhone}</p>
                    </td>
                    <td data-label="Submitted By" className="px-6 py-4 font-medium text-slate-600">
                      {report.submittedBy?.fullName || 'Driver'}
                    </td>
                    <td data-label="Actions" className="px-6 py-4 text-right">
                      <div className="inline-flex flex-wrap gap-2 justify-end">
                        <button
                          type="button"
                          onClick={() => handleRegisterCase(report)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#005F54] hover:bg-[#004a42] text-white px-3.5 py-2 text-xs font-black uppercase tracking-wider"
                        >
                          <ClipboardPlus size={14} />
                          {t('driverReports.registerCase')}
                        </button>
                        {canDiscard && (
                          <button
                            type="button"
                            onClick={() => handleDiscard(report)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 px-3.5 py-2 text-xs font-black uppercase tracking-wider"
                          >
                            <Trash2 size={14} />
                            {t('driverReports.discard')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default DriverReportsPage;
