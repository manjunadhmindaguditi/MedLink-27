
import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { dbService, cabinetService } from '../../services/firebaseService'; 
import { useAuth } from '../../context/AuthContext';
import { useGlobal } from '../../context/GlobalContext'; 
import { MedicineCondition, DonationRoute } from '../../types';
import { 
  AlertCircle, CheckCircle, Loader2, ScanLine, Wallet, X, Check, 
  Siren, Mic, MicOff, Sparkles, Wand2, Camera, UploadCloud, 
  AlertTriangle, FlaskConical, Building2, ShieldCheck, Edit3
} from 'lucide-react'; 
import { GoogleGenAI, Type } from "@google/genai";

const SmartDonationForm = () => {
  const { user } = useAuth();
  const { alert: systemAlert } = useGlobal(); 
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Form State
  const [formData, setFormData] = useState({
    medicine_name: '',
    expiry_date: '',
    batch_number: '',
    condition: 'Sealed' as MedicineCondition,
    notes: ''
  });

  // Verification State
  const [verifiedFields, setVerifiedFields] = useState<Set<string>>(new Set());
  const [isAiProcessing, setIsAiProcessing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [medicineImageFile, setMedicineImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [generatedPickupCode, setGeneratedPickupCode] = useState('');

  // Helper: File to Base64
  const fileToGenerativePart = async (file: File) => {
    return new Promise<{ inlineData: { data: string; mimeType: string } }>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64Data = (reader.result as string).split(',')[1];
        resolve({ inlineData: { data: base64Data, mimeType: file.type } });
      };
      reader.readAsDataURL(file);
    });
  };

  const extractDetails = async (file: File) => {
    setScanning(true);
    setVerifiedFields(new Set()); // Reset on new scan
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    try {
      const imagePart = await fileToGenerativePart(file);
      const prompt = "Extract Medicine Name, Expiry (YYYY-MM-DD), and Batch Number from this image. Return as JSON.";

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: { parts: [imagePart, { text: prompt }] },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              medicineName: { type: Type.STRING, nullable: true },
              expiryDate: { type: Type.STRING, nullable: true },
              batchNumber: { type: Type.STRING, nullable: true },
            },
            required: ["medicineName", "expiryDate", "batchNumber"]
          }
        }
      });

      const result = JSON.parse(response.text);
      setFormData({
        ...formData,
        medicine_name: result.medicineName || '',
        expiry_date: result.expiryDate || '',
        batch_number: result.batchNumber || ''
      });
    } catch (error) {
      console.error("AI Error:", error);
    } finally {
      setScanning(false);
    }
  };

  const toggleVerify = (field: string) => {
    setVerifiedFields(prev => {
      const next = new Set(prev);
      if (next.has(field)) next.delete(field);
      else next.add(field);
      return next;
    });
  };

  const isExpired = () => {
    if (!formData.expiry_date) return false;
    return new Date(formData.expiry_date) < new Date();
  };

  const canSubmit = () => {
    const essentialFields = ['medicine_name', 'expiry_date'];
    const allVerified = essentialFields.every(f => verifiedFields.has(f));
    return allVerified && formData.medicine_name && formData.expiry_date && !isAiProcessing;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit()) return;

    setIsAiProcessing(true);
    const pickupCode = Math.floor(1000 + Math.random() * 9000).toString();
    
    try {
      await dbService.addDonation({
        donor_id: user?.uid || '',
        donor_name: user?.name || 'Anonymous',
        medicine_name: formData.medicine_name,
        expiry_date: formData.expiry_date,
        condition: formData.condition,
        notes: formData.batch_number ? `Batch: ${formData.batch_number}. ${formData.notes}` : formData.notes,
        route: (isExpired() || formData.condition === 'Opened') ? 'bio-lab' : 'ngo',
        status: 'pending_admin_approval',
        potential_reward: (isExpired() || formData.condition === 'Opened') ? 2 : 50,
        pickup_code: pickupCode,
        is_emergency: systemAlert.is_active 
      });
      setGeneratedPickupCode(pickupCode);
      setShowSuccessModal(true);
    } catch (e) {
      alert("Submission error");
    } finally {
      setIsAiProcessing(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 pb-20">
      <div className="mb-8">
        <h1 className="text-3xl font-black text-gray-900 flex items-center gap-3">
           <Wand2 className="text-teal-600" /> Secure Donation Review
        </h1>
        <p className="text-gray-500 font-medium italic">Human-Verified AI Extraction</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* LEFT: Photo Display */}
        <div className="lg:col-span-5">
           <div className={`relative bg-white rounded-3xl border-4 border-dashed overflow-hidden min-h-[400px] flex items-center justify-center transition-all ${scanning ? 'border-teal-500' : 'border-gray-200'}`}>
             {imagePreview ? (
               <div className="relative w-full h-full">
                 <img src={imagePreview} className={`w-full h-full object-cover ${scanning ? 'opacity-40 blur-sm' : ''}`} alt="Med" />
                 {scanning && (
                   <div className="absolute inset-0 flex flex-col items-center justify-center bg-teal-900/10">
                      <Loader2 size={48} className="text-teal-600 animate-spin" />
                      <p className="mt-4 font-black text-teal-900 uppercase">Gemini Extracting...</p>
                   </div>
                 )}
                 <button onClick={() => {setImagePreview(null); setMedicineImageFile(null);}} className="absolute top-4 right-4 bg-white/80 p-2 rounded-full shadow-lg"><X size={20} /></button>
               </div>
             ) : (
               <div className="p-12 text-center cursor-pointer" onClick={() => fileInputRef.current?.click()}>
                 <Camera size={48} className="mx-auto text-teal-600 mb-4" />
                 <p className="font-bold text-gray-900">Take a Photo of Medicine</p>
                 <p className="text-xs text-gray-500 mt-1">Capture Name & Expiry clearly</p>
               </div>
             )}
             <input type="file" ref={fileInputRef} className="hidden" accept="image/*" capture="environment" onChange={(e) => {
               if (e.target.files?.[0]) {
                 setMedicineImageFile(e.target.files[0]);
                 setImagePreview(URL.createObjectURL(e.target.files[0]));
                 extractDetails(e.target.files[0]);
               }
             }} />
           </div>
        </div>

        {/* RIGHT: Form & Handshake */}
        <div className="lg:col-span-7">
           <div className="bg-white rounded-3xl shadow-2xl p-8 border border-gray-100">
             <div className="space-y-6">
                
                {/* Field 1: Name */}
                <div className="relative group">
                   <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-black text-gray-400 uppercase tracking-widest">Medicine Name</label>
                      {formData.medicine_name && (
                        <button 
                          onClick={() => toggleVerify('medicine_name')}
                          className={`flex items-center gap-1 px-3 py-1 rounded-full text-[10px] font-black transition-all ${
                            verifiedFields.has('medicine_name') ? 'bg-teal-600 text-white shadow-md' : 'bg-orange-100 text-orange-600 border border-orange-200 animate-pulse'
                          }`}
                        >
                          {verifiedFields.has('medicine_name') ? <Check size={12} /> : <ShieldCheck size={12} />}
                          {verifiedFields.has('medicine_name') ? 'VERIFIED' : 'CONFIRM AI SUGGESTION'}
                        </button>
                      )}
                   </div>
                   <input 
                      type="text" 
                      className={`w-full p-4 rounded-xl border-2 transition-all font-bold ${verifiedFields.has('medicine_name') ? 'bg-teal-50 border-teal-500 text-teal-900' : 'bg-gray-50 border-gray-200'}`}
                      value={formData.medicine_name}
                      onChange={(e) => {setFormData({...formData, medicine_name: e.target.value}); setVerifiedFields(prev => {const n = new Set(prev); n.delete('medicine_name'); return n;})}}
                      placeholder="Waiting for AI..."
                   />
                </div>

                {/* Field 2: Expiry */}
                <div className="relative group">
                   <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-black text-gray-400 uppercase tracking-widest">Expiry Date</label>
                      {formData.expiry_date && (
                        <button 
                          onClick={() => toggleVerify('expiry_date')}
                          className={`flex items-center gap-1 px-3 py-1 rounded-full text-[10px] font-black transition-all ${
                            verifiedFields.has('expiry_date') ? 'bg-teal-600 text-white shadow-md' : 'bg-orange-100 text-orange-600 border border-orange-200 animate-pulse'
                          }`}
                        >
                          {verifiedFields.has('expiry_date') ? <Check size={12} /> : <ShieldCheck size={12} />}
                          {verifiedFields.has('expiry_date') ? 'VERIFIED' : 'CONFIRM AI SUGGESTION'}
                        </button>
                      )}
                   </div>
                   <input 
                      type="date" 
                      className={`w-full p-4 rounded-xl border-2 transition-all font-bold ${verifiedFields.has('expiry_date') ? 'bg-teal-50 border-teal-500 text-teal-900' : 'bg-gray-50 border-gray-200'}`}
                      value={formData.expiry_date}
                      onChange={(e) => {setFormData({...formData, expiry_date: e.target.value}); setVerifiedFields(prev => {const n = new Set(prev); n.delete('expiry_date'); return n;})}}
                   />
                </div>

                {/* Field 3: Condition */}
                <div className="grid grid-cols-2 gap-4">
                  <button onClick={() => setFormData({...formData, condition: 'Sealed'})} className={`p-4 rounded-xl border-2 font-bold flex items-center justify-center gap-2 ${formData.condition === 'Sealed' ? 'bg-teal-600 border-teal-600 text-white' : 'bg-gray-50 border-gray-100 text-gray-400'}`}>
                    <CheckCircle size={18} /> Sealed
                  </button>
                  <button onClick={() => setFormData({...formData, condition: 'Opened'})} className={`p-4 rounded-xl border-2 font-bold flex items-center justify-center gap-2 ${formData.condition === 'Opened' ? 'bg-rose-500 border-rose-500 text-white' : 'bg-gray-50 border-gray-100 text-gray-400'}`}>
                    <AlertTriangle size={18} /> Opened
                  </button>
                </div>

                <div className="bg-gray-900 rounded-2xl p-6 text-white">
                   <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                         <div className="h-10 w-10 bg-white/20 rounded-full flex items-center justify-center">
                            {verifiedFields.size >= 2 ? <Check className="text-green-400" /> : <Loader2 size={20} className="animate-spin text-teal-300" />}
                         </div>
                         <div>
                            <p className="text-xs font-black uppercase tracking-widest text-teal-300">Trust Handshake</p>
                            <p className="text-sm font-bold">{verifiedFields.size} / 2 Essential Fields Verified</p>
                         </div>
                      </div>
                      <button 
                        type="button"
                        onClick={handleSubmit}
                        disabled={!canSubmit()}
                        className={`px-8 py-3 rounded-xl font-black transition-all ${canSubmit() ? 'bg-teal-500 hover:bg-teal-400 text-white shadow-lg shadow-teal-500/30' : 'bg-gray-700 text-gray-500 cursor-not-allowed'}`}
                      >
                         {isAiProcessing ? <Loader2 className="animate-spin" /> : 'CONFIRM & DONATE'}
                      </button>
                   </div>
                </div>
             </div>
           </div>
        </div>
      </div>

      {/* Success Modal */}
      {showSuccessModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden text-center relative">
            <div className="bg-teal-600 h-24 flex items-center justify-center">
              <div className="bg-white p-3 rounded-full mt-10 shadow-xl"><Check className="h-10 w-10 text-teal-600" /></div>
            </div>
            <div className="p-8 mt-4">
              <h2 className="text-2xl font-black text-gray-900 uppercase">Donation Logged</h2>
              <div className="bg-gray-50 border-2 border-dashed border-gray-300 rounded-2xl p-6 my-6">
                 <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest mb-1">Pickup Code</p>
                 <div className="text-4xl font-mono font-black text-teal-700 tracking-widest">{generatedPickupCode}</div>
              </div>
              <button onClick={() => navigate('/donor-dashboard')} className="w-full bg-gray-900 text-white py-4 rounded-xl font-black uppercase tracking-widest hover:bg-teal-900 transition-all">Back to Dashboard</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SmartDonationForm;
