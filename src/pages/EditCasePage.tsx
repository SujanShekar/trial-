
import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import {
  ChevronLeft,
  Camera,
  MapPin,
  Phone,
  User,
  Info,
  Save,
  PawPrint,
  ChevronDown,
  AlertCircle,
  Clock,
  X,
  Loader2
} from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Case, CaseStatus } from '../types';
import { uploadFile, base64ToFile } from '../lib/storage';

const clearPlaceholder = (val?: string) => {
  const trimmed = (val || '').trim();
  return trimmed === 'N/A' ? '' : trimmed;
};

const parseCaseDescription = (raw?: string) => {
  const text = raw || '';
  const lines = text.split(/\r?\n/);
  let age = '';
  let gender = '';
  let compName = '';
  let compPhone = '';
  let compAddress = '';
  const bodyLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^Age:\s*/i.test(trimmed)) {
      age = clearPlaceholder(trimmed.replace(/^Age:\s*/i, ''));
    } else if (/^Gender:\s*/i.test(trimmed)) {
      gender = clearPlaceholder(trimmed.replace(/^Gender:\s*/i, ''));
    } else if (/^Rescue Date\/Time:\s*/i.test(trimmed)) {
      continue;
    } else if (/^Reporter:\s*/i.test(trimmed)) {
      const rest = trimmed.replace(/^Reporter:\s*/i, '');
      const match = rest.match(/^(.*?)\s*\((\d+)\)\s*$/);
      if (match) {
        compName = clearPlaceholder(match[1]);
        compPhone = clearPlaceholder(match[2]);
      } else {
        compName = clearPlaceholder(rest);
      }
    } else if (/^Reporter Address:\s*/i.test(trimmed)) {
      compAddress = clearPlaceholder(trimmed.replace(/^Reporter Address:\s*/i, ''));
    } else {
      bodyLines.push(line);
    }
  }

  const notes = clearPlaceholder(bodyLines.join('\n').trim());
  return { age, gender, compName, compPhone, compAddress, notes };
};

const EditCasePage: React.FC = () => {
  const { caseId } = useParams();
  const navigate = useNavigate();
  const { updateCase, isLoading: isGlobalLoading } = useAppContext();
  const [loading, setLoading] = useState(true);
  const [targetCase, setTargetCase] = useState<Case | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const noseVideoInputRef = useRef<HTMLInputElement>(null);
  const bodyVideoInputRef = useRef<HTMLInputElement>(null);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [noseVideo, setNoseVideo] = useState<File | null>(null);
  const [bodyVideo, setBodyVideo] = useState<File | null>(null);
  const [isProcessingVideos, setIsProcessingVideos] = useState(false);
  const [videoErrors, setVideoErrors] = useState<{ general?: string; nose?: string; body?: string }>({});
  const [caseNumberError, setCaseNumberError] = useState('');

  const [formData, setFormData] = useState({
    caseNumber: '',
    dateTime: '',
    location: '',
    compName: '',
    compPhone: '',
    compAddress: '',
    animalType: 'Dog',
    customAnimalType: '',
    age: 'Unknown',
    gender: 'Male',
    description: '',
    status: CaseStatus.UNDER_TREATMENT
  });

  useEffect(() => {
    const fetchCase = async () => {
      setLoading(true);
      try {
        const res = await apiFetch(`/api/cases/${caseId}`);
        const foundCase = await res.json();

        if (foundCase && !foundCase.error) {
          setTargetCase(foundCase);
          const titleParts = foundCase.title.split(' - ');
          const caseNumber = foundCase.caseNumber || titleParts[1] || '';
          const animalTypeRaw = titleParts[0]?.split(' ')[0] || 'Dog';
          const parsed = parseCaseDescription(foundCase.description);
          const isFieldReported = foundCase.intakeStage === 'field_reported';

          setFormData({
            caseNumber: caseNumber,
            dateTime: foundCase.createdAt || '',
            location: clearPlaceholder(foundCase.location),
            compName: parsed.compName || clearPlaceholder(foundCase.reporter?.name),
            compPhone: parsed.compPhone || clearPlaceholder(foundCase.reporter?.phone),
            compAddress: parsed.compAddress || clearPlaceholder(foundCase.reporter?.address),
            animalType: ['Dog', 'Cat', 'Cow'].includes(animalTypeRaw) ? animalTypeRaw : 'Other',
            customAnimalType: ['Dog', 'Cat', 'Cow'].includes(animalTypeRaw) ? '' : animalTypeRaw,
            age: parsed.age || (isFieldReported ? '' : 'Unknown'),
            gender: parsed.gender || (isFieldReported ? '' : 'Male'),
            description: parsed.notes,
            status: foundCase.status as CaseStatus
          });
          setSelectedImage(foundCase.imageUrl || null);
        } else {
          alert("Case not found.");
          navigate('/cases');
        }
      } catch (error) {
        console.error('Fetch case failed', error);
        navigate('/cases');
      } finally {
        setLoading(false);
      }
    };

    if (caseId) fetchCase();
  }, [caseId, navigate]);

  const handleUpdate = async () => {
    if (!formData.caseNumber.trim()) {
      alert("Please enter a Case Number.");
      return;
    }

    if (formData.compPhone && formData.compPhone.length !== 10 && formData.compPhone !== '') {
      alert("Reporter phone number must be exactly 10 digits.");
      return;
    }

    const finalAnimalType = formData.animalType === 'Other' ? (formData.customAnimalType || 'Other') : formData.animalType;

    if (targetCase) {
      let finalImageUrl = selectedImage || undefined;

      // Simulation Upload Logic (only if it's a new base64 image)
      if (selectedImage && selectedImage.startsWith('data:')) {
        try {
          const file = base64ToFile(selectedImage, `${formData.caseNumber}-${Date.now()}.jpg`);
          const uploadedUrl = await uploadFile(file);
          if (uploadedUrl) {
            finalImageUrl = uploadedUrl;
          }
        } catch (error) {
          console.error('Simulation upload failed:', error);
        }
      }

      const composedDescription =
        targetCase.intakeStage === 'field_reported' || formData.compName || formData.compPhone
          ? [
              `Age: ${formData.age || 'Unknown'}`,
              `Gender: ${formData.gender || 'Unknown'}`,
              '',
              formData.description.trim(),
              '',
              `Reporter: ${formData.compName.trim()} (${formData.compPhone.trim()})`,
              `Reporter Address: ${formData.compAddress.trim()}`,
            ].join('\n')
          : formData.description;

      const updatedCase: Case = {
        ...targetCase,
        caseNumber: formData.caseNumber.trim(),
        title: `${finalAnimalType} Rescue - ${formData.caseNumber}`,
        location: formData.location,
        description: composedDescription,
        status: formData.status,
        imageUrl: finalImageUrl,
      };

      const isDog = formData.animalType === 'Dog';
      const hasVideos = isDog && Boolean(noseVideo || bodyVideo);
      setVideoErrors({});
      if (hasVideos) setIsProcessingVideos(true);

      let submitError: { status: number; error: string; errors?: { nose?: string; body?: string } } | null = null;
      let savedCase: Case | null = null;
      try {
        savedCase = hasVideos
          ? await updateCase(updatedCase, {
            noseVideo,
            bodyVideo,
            animalType: finalAnimalType,
            onError: (err) => { submitError = err; },
          })
          : await updateCase(updatedCase);
      } finally {
        setIsProcessingVideos(false);
      }

      if (!savedCase) {
        if (submitError?.status === 422 || submitError?.status === 400) {
          setVideoErrors({
            general: submitError.error,
            nose: submitError.errors?.nose,
            body: submitError.errors?.body,
          });
        } else if (submitError?.status === 409 && submitError.error.toLowerCase().includes('vector')) {
          setVideoErrors({ general: submitError.error });
        } else {
          setCaseNumberError('Case number already exists. Please choose a different number.');
        }
        return;
      }
      alert(`Case ${formData.caseNumber} has been updated.`);
      navigate('/cases', { state: { openCaseId: caseId } });
    }
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setSelectedImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  if (isGlobalLoading || loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#005F54]"></div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-8 duration-500 pb-20">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="p-2.5 bg-white hover:bg-slate-50 rounded-xl border border-slate-200 transition-all text-slate-500 shadow-sm">
          <ChevronLeft size={24} />
        </button>
        <div>
          <h1 className="text-3xl font-black text-slate-800 tracking-tight">Edit Case Registry</h1>
          <p className="text-slate-500 font-medium">Modifying official intake records for {formData.caseNumber}.</p>
        </div>
      </div>

      <div className="bg-white p-8 md:p-12 rounded-[2.5rem] shadow-xl shadow-slate-200/50 border border-slate-100">
        {targetCase?.intakeStage === 'field_reported' && (
          <div role="status" className="mb-8 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-bold text-amber-900">
            Awaiting clinical details — this case was reported from the field by a Driver. Complete the missing animal and clinical details below and save to mark intake complete.
          </div>
        )}

        {/* Section 1: Rescue Information */}
        <div className="space-y-8">
          <div className="flex items-center gap-3 pb-2 border-b border-slate-100">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <MapPin size={20} />
            </div>
            <h2 className="text-lg font-black text-slate-800 uppercase tracking-widest">Rescue Details</h2>
          </div>

          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="caseNumber" className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Case Number *</label>
                <input
                  id="caseNumber"
                  required
                  placeholder="Enter Case ID..."
                  className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-amber-500/5 focus:border-amber-500 focus:outline-none transition-all text-sm font-bold text-black"
                  value={formData.caseNumber}
                  onChange={e => { setFormData({ ...formData, caseNumber: e.target.value }); setCaseNumberError(''); }}
                />
                {caseNumberError && <p className="mt-2 text-xs font-bold text-rose-600">{caseNumberError}</p>}
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Current Status</label>
                <div className="relative">
                  <select
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-amber-500/5 focus:border-amber-500 focus:outline-none transition-all text-sm font-bold text-black appearance-none"
                    value={formData.status}
                    onChange={e => setFormData({ ...formData, status: e.target.value as CaseStatus })}
                  >
                    {Object.values(CaseStatus).map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <ChevronDown size={16} className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Rescue Location</label>
              <textarea
                rows={3}
                placeholder="Enter detailed rescue location..."
                className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-amber-500/5 focus:border-amber-500 focus:outline-none transition-all text-sm font-bold text-black"
                value={formData.location}
                onChange={e => setFormData({ ...formData, location: e.target.value })}
              />
            </div>
          </div>
        </div>

        <div className="my-12 h-px bg-slate-100"></div>

        {/* Section 2: Complainant Details */}
        <div className="space-y-8">
          <div className="flex items-center gap-3 pb-2 border-b border-slate-100">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <User size={20} />
            </div>
            <h2 className="text-lg font-black text-slate-800 uppercase tracking-widest">Reporter Details</h2>
          </div>

          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Reporter Name</label>
                <input
                  type="text"
                  className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-amber-500/5 focus:border-amber-500 focus:outline-none transition-all text-sm font-bold text-black"
                  value={formData.compName}
                  onChange={e => setFormData({ ...formData, compName: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="compPhone" className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Phone Number</label>
                <input
                  id="compPhone"
                  type="tel"
                  minLength={10}
                  maxLength={10}
                  className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-amber-500/5 focus:border-amber-500 focus:outline-none transition-all text-sm font-bold text-black"
                  value={formData.compPhone}
                  onChange={e => setFormData({ ...formData, compPhone: e.target.value.replace(/\D/g, '') })}
                  placeholder="10-digit Number"
                />
              </div>
            </div>
            {formData.animalType === 'Dog' && (() => {
              const reuploadAllowed = Boolean(targetCase?.reuploadAllowed);
              const noseDisabled = Boolean(targetCase?.hasNoseVector) && !reuploadAllowed;
              const bodyDisabled = Boolean(targetCase?.hasBodyVector) && !reuploadAllowed;
              return (
                <div className="space-y-4">
                  {reuploadAllowed && (
                    <div role="status" className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs font-bold text-amber-900">
                      Video quality was low. Please upload clearer videos.
                    </div>
                  )}
                  {videoErrors.general && (
                    <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-700">
                      {videoErrors.general}
                    </div>
                  )}
                  {(targetCase?.hasNoseVector || targetCase?.hasBodyVector) && (
                    <div className="flex flex-wrap gap-2">
                      {targetCase?.hasNoseVector && (
                        <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-[10px] font-black uppercase text-emerald-700">
                          Nose enrolled
                        </span>
                      )}
                      {targetCase?.hasBodyVector && (
                        <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-[10px] font-black uppercase text-emerald-700">
                          Body enrolled
                        </span>
                      )}
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className={`rounded-2xl border p-4 ${noseDisabled ? 'bg-slate-100 opacity-70' : 'bg-slate-50'}`}>
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Nose video</label>
                        {targetCase?.hasNoseVector && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black uppercase text-emerald-800">Enrolled</span>
                        )}
                      </div>
                      <input
                        ref={noseVideoInputRef}
                        className="mt-2 block w-full text-sm disabled:cursor-not-allowed"
                        type="file"
                        accept="video/*"
                        disabled={noseDisabled}
                        onChange={e => { setNoseVideo(e.target.files?.[0] || null); setVideoErrors(prev => ({ ...prev, nose: undefined, general: undefined })); }}
                      />
                      <p className="mt-1 text-xs text-slate-400">
                        {noseDisabled ? 'Nose vectors already stored.' : 'Close-up of the snout.'}
                      </p>
                      {videoErrors.nose && <p className="mt-1 text-xs font-bold text-rose-600">{videoErrors.nose}</p>}
                    </div>

                    <div className={`rounded-2xl border p-4 ${bodyDisabled ? 'bg-slate-100 opacity-70' : 'bg-slate-50'}`}>
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Body video</label>
                        {targetCase?.hasBodyVector && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black uppercase text-emerald-800">Enrolled</span>
                        )}
                      </div>
                      <input
                        ref={bodyVideoInputRef}
                        className="mt-2 block w-full text-sm disabled:cursor-not-allowed"
                        type="file"
                        accept="video/*"
                        disabled={bodyDisabled}
                        onChange={e => { setBodyVideo(e.target.files?.[0] || null); setVideoErrors(prev => ({ ...prev, body: undefined, general: undefined })); }}
                      />
                      <p className="mt-1 text-xs text-slate-400">
                        {bodyDisabled ? 'Body vectors already stored.' : 'Full body in frame.'}
                      </p>
                      {videoErrors.body && <p className="mt-1 text-xs font-bold text-rose-600">{videoErrors.body}</p>}
                    </div>
                  </div>
                </div>
              );
            })()}
            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Address Detail</label>
              <textarea
                rows={2}
                className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-amber-500/5 focus:border-amber-500 focus:outline-none transition-all text-sm font-bold text-black"
                value={formData.compAddress}
                onChange={e => setFormData({ ...formData, compAddress: e.target.value })}
              />
            </div>
          </div>
        </div>

        <div className="my-12 h-px bg-slate-100"></div>

        {/* Section 3: Animal Details */}
        <div className="space-y-8">
          <div className="flex items-center gap-3 pb-2 border-b border-slate-100">
            <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
              <PawPrint size={20} />
            </div>
            <h2 className="text-lg font-black text-slate-800 uppercase tracking-widest">Animal Details</h2>
          </div>

          <div className="space-y-6">
            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Animal Category</label>
              <div className="relative">
                <select
                  className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-amber-500/5 focus:border-amber-500 focus:outline-none transition-all text-sm font-bold text-black appearance-none"
                  value={formData.animalType}
                  onChange={e => {
                    const nextType = e.target.value;
                    setFormData({ ...formData, animalType: nextType });
                    if (nextType !== 'Dog') {
                      setNoseVideo(null);
                      setBodyVideo(null);
                      setVideoErrors({});
                      if (noseVideoInputRef.current) noseVideoInputRef.current.value = '';
                      if (bodyVideoInputRef.current) bodyVideoInputRef.current.value = '';
                    }
                  }}
                >
                  {['Dog', 'Cat', 'Cow', 'Other'].map(type => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </select>
                <ChevronDown size={16} className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              </div>
            </div>

            {formData.animalType === 'Other' && (
              <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Specify Species</label>
                <input
                  type="text"
                  placeholder="Enter specific animal type..."
                  className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-amber-500/5 focus:border-amber-500 focus:outline-none transition-all text-sm font-bold text-black"
                  value={formData.customAnimalType}
                  onChange={e => setFormData({ ...formData, customAnimalType: e.target.value })}
                />
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Estimated Age</label>
                <div className="relative">
                  <select
                    aria-label="Estimated Age"
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-amber-500/5 focus:border-amber-500 focus:outline-none transition-all text-sm font-bold text-black appearance-none"
                    value={formData.age}
                    onChange={e => setFormData({ ...formData, age: e.target.value })}
                  >
                    <option value="">Select age...</option>
                    <option>Kitten/Puppy</option>
                    <option>Young</option>
                    <option>Adult</option>
                    <option>Senior</option>
                    <option>Unknown</option>
                  </select>
                  <Info size={16} className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-300 pointer-events-none" />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Gender</label>
                <div className="flex gap-2">
                  {['Male', 'Female'].map(g => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setFormData({ ...formData, gender: g })}
                      className={`flex-1 py-4 bg-slate-50 rounded-2xl border-2 font-black text-[10px] uppercase tracking-wider transition-all ${formData.gender === g ? 'border-amber-600 text-amber-700 bg-amber-50' : 'border-slate-100 text-slate-400 hover:border-slate-200'}`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="edit-description" className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Description / Look</label>
              <textarea
                id="edit-description"
                rows={4}
                placeholder="Markings, scars, color, or clinical assessment notes..."
                className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-amber-500/5 focus:border-amber-500 focus:outline-none transition-all text-sm font-bold text-black"
                value={formData.description}
                onChange={e => setFormData({ ...formData, description: e.target.value })}
              />
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Identification Photo</label>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                ref={fileInputRef}
                onChange={handleImageChange}
              />
              <div
                onClick={() => fileInputRef.current?.click()}
                className={`flex items-center gap-4 p-5 rounded-[2rem] border-2 border-dashed transition-all group cursor-pointer ${selectedImage ? 'bg-amber-50 border-amber-600' : 'bg-slate-50 border-slate-200 hover:border-amber-600/50'}`}
              >
                <div className={`w-14 h-14 rounded-2xl flex items-center justify-center border transition-all shadow-sm overflow-hidden ${selectedImage ? 'bg-white border-amber-600/20' : 'bg-white border-slate-200 text-slate-300 group-hover:text-amber-600 group-hover:scale-110'}`}>
                  {selectedImage ? (
                    <img src={selectedImage} alt="Selected" className="w-full h-full object-cover" />
                  ) : (
                    <Camera size={24} />
                  )}
                </div>
                <div className="text-sm flex-1">
                  <p className={`font-black uppercase text-xs tracking-widest ${selectedImage ? 'text-amber-700' : 'text-slate-700'}`}>
                    {selectedImage ? 'Photo Captured' : 'Identification Photo'}
                  </p>
                  <p className="text-slate-400 text-xs font-medium mt-1">
                    {selectedImage ? 'Click to change the identification photo.' : 'Capture or upload photo.'}
                  </p>
                </div>
                {selectedImage && (
                  <button
                    onClick={(e) => { e.stopPropagation(); setSelectedImage(null); }}
                    className="p-2 bg-rose-50 text-rose-500 rounded-xl hover:bg-rose-100 transition-colors"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Update Action */}
        <div className="mt-16 pt-8 border-t border-slate-100">
          <button
            onClick={handleUpdate}
            disabled={isProcessingVideos}
            className="w-full bg-amber-600 hover:bg-amber-700 disabled:opacity-60 disabled:cursor-not-allowed text-white py-6 rounded-[2rem] font-black text-sm uppercase tracking-[0.25em] shadow-2xl shadow-amber-900/20 transition-all active:scale-[0.98] flex items-center justify-center gap-3"
          >
            {isProcessingVideos ? <Loader2 size={20} className="animate-spin" /> : <Save size={20} />}
            {isProcessingVideos ? 'Processing videos...' : 'Update Registry Record'}
          </button>
        </div>

      </div>
    </div>
  );
};

export default EditCasePage;
