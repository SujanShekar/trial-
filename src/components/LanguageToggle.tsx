import React from 'react';
import { useTranslation } from 'react-i18next';
import { setAppLanguage } from '../i18n';

interface LanguageToggleProps {
  className?: string;
}

const LanguageToggle: React.FC<LanguageToggleProps> = ({ className = '' }) => {
  const { i18n, t } = useTranslation();
  const current = i18n.language === 'kn' ? 'kn' : 'en';

  return (
    <div
      role="group"
      aria-label={t('common.language')}
      className={`inline-flex items-center rounded-xl border border-slate-200 bg-slate-100 p-1 ${className}`}
    >
      <button
        type="button"
        aria-pressed={current === 'en'}
        onClick={() => setAppLanguage('en')}
        className={`min-h-9 rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
          current === 'en'
            ? 'bg-[#005F54] text-white shadow-sm'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        English
      </button>
      <button
        type="button"
        aria-pressed={current === 'kn'}
        onClick={() => setAppLanguage('kn')}
        className={`min-h-9 rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
          current === 'kn'
            ? 'bg-[#005F54] text-white shadow-sm'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        ಕನ್ನಡ
      </button>
    </div>
  );
};

export default LanguageToggle;
