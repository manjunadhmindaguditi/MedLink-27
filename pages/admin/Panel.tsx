
import React, { useState, useEffect } from 'react';
import { useGlobal } from '../../context/GlobalContext';
import { dbService, authService } from '../../services/firebaseService';
import { db } from '../../firebaseConfig';
import { collection, onSnapshot, query } from 'firebase/firestore';
import { User, MedicineRequest, Donation } from '../../types';
import { 
  ShieldAlert, Users, Activity, 
  CheckCircle, XCircle, Search, AlertTriangle, 
  Package, Share2, HeartHandshake, ArrowRight, Pill,
  FileText, Siren, Eye, UserCheck, Image as ImageIcon,
  Sparkles, Loader2, Info, MapPin, Target, Zap, Globe, Trash2
} from 'lucide-react';
import { GoogleGenAI, Type } from "@google/genai";

const AdminPanel = () => {
  const { alert: systemAlert, donations, requests, refreshData } = useGlobal();
  const [users, setUsers] = useState<User[]>([]);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'routing' | 'users' | 'inventory' | 'requests'>('dashboard');
  const [inventoryFilter, setInventoryFilter] = useState<'all' | 'valid' | 'expired'>('all');
  const [userSearch, setUserSearch] = useState('');

  // AI Routing State
  const [isAiSuggesting, setIsAiSuggesting] = useState<string | null>(null);
  const [aiSuggestions, setAiSuggestions] = useState<Record<string, { id: string, reason: string, impactScore: number }>>({});

  // UI State
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [emergencyForm, setEmergencyForm] = useState({ message: '', medicines: '' });
  const [viewProofUser, setViewProofUser] = useState<User | null>(null);
  const [selectedRequest, setSelectedRequest] = useState<MedicineRequest | null>(null);
  const [selectedNgo, setSelectedNgo] = useState('');
  const [routingDonation, setRoutingDonation] = useState<Donation | null>(null);
  const [routeDestination, setRouteDestination] = useState('');

  useEffect(() => {
    const q = query(collection(db, "users"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const allUsers = snapshot.docs.map(doc => doc.data() as User);
      setUsers(allUsers);
    });
    return () => unsubscribe();
  }, []);

  const handleToggleClick = async () => {
    if (systemAlert.is_active) {
        await dbService.toggleAlert(false);
        await refreshData();
    } else {
        setEmergencyForm({ message: '', medicines: '' });
        setShowEmergencyModal(true);
    }
  };

  const submitEmergency = async (e: React.FormEvent) => {
    e.preventDefault();
    await dbService.toggleAlert(true, emergencyForm.message, emergencyForm.medicines);
    await refreshData();
    setShowEmergencyModal(false);
  };

  const handleUserStatusChange = async (uid: string, currentStatus: boolean | undefined) => {
    await authService.toggleUserStatus(uid, !currentStatus);
    if (viewProofUser && viewProofUser.uid === uid) setViewProofUser(null);
  };

  const handleRoutingSubmit = async () => {
    if (!routingDonation || !routeDestination) return;
    if (routeDestination === 'admin_stock') {
        await dbService.adminProcessDonation(routingDonation.id, 'admin', 'Central Warehouse', 'admin_stock');
    } else if (routeDestination === 'bio-lab') {
        await dbService.adminProcessDonation(routingDonation.id, 'bio-lab', 'City Bio-Lab', 'bio-lab');
    } else {
        const ngo = users.find(u => u.uid === routeDestination);
        if (ngo) await dbService.adminProcessDonation(routingDonation.id, ngo.uid, ngo.name, 'ngo');
    }
    await refreshData();
    setRoutingDonation(null);
    setRouteDestination('');
  };

  const handleAssignRequest = async (requestId: string) => {
    if (!selectedNgo) return;
    const ngo = ngoList.find(n => n.uid === selectedNgo);
    if (ngo) {
      await dbService.assignRequest(requestId, ngo.uid, ngo.name);
      await refreshData();
      setSelectedRequest(null);
      setSelectedNgo('');
    }
  };

  const handleAiSuggestRoute = async (donation: Donation) => {
    setIsAiSuggesting(donation.id);
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    try {
      const donorUser = users.find(u => u.uid === donation.donor_id);
      const activeNgoRequests = requests.filter(r => r.status === 'pending');
      const registeredNgos = users.filter(u => u.role === 'ngo' && u.is_active);
      
      const prompt = `
        Donation: ${donation.medicine_name} (${donation.condition})
        Expiry: ${donation.expiry_date}
        Donor Location: ${JSON.stringify(donorUser?.location || "Unknown")}
        
        System Alert Active: ${systemAlert.is_active}
        Needed Medicines for Alert: ${systemAlert.required_medicines || "None"}
        
        Active NGO Requests: ${JSON.stringify(activeNgoRequests.map(r => ({ ngoId: r.donor_id, ngoName: r.donor_name, med: r.medicine_name, qty: r.quantity })))}
        Potential NGO Destinations: ${JSON.stringify(registeredNgos.map(n => ({ id: n.uid, name: n.name, location: n.location })))}
        
        Task: Recommend the best destination. 
        1. If expired/opened -> "bio-lab".
        2. Prioritize NGOs that specifically requested this medicine.
        3. Prioritize NGOs closer to the donor.
        4. If it matches a System Alert, assign a high impactScore (90+).
        
        Return JSON with suggestedNgoId, reason (concise), and impactScore (0-100).
      `;

      const response = await ai.models.generateContent({
        model: 'gemini-3-pro-preview',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestedNgoId: { type: Type.STRING },
              reason: { type: Type.STRING },
              impactScore: { type: Type.NUMBER }
            },
            required: ["suggestedNgoId", "reason", "impactScore"]
          }
        }
      });

      const result = JSON.parse(response.text);
      setAiSuggestions(prev => ({
        ...prev,
        [donation.id]: { 
          id: result.suggestedNgoId, 
          reason: result.reason, 
          impactScore: result.impactScore 
        }
      }));
      
      if (routingDonation?.id === donation.id) setRouteDestination(result.suggestedNgoId);

    } catch (error) {
      console.error("Routing AI Error:", error);
    } finally {
      setIsAiSuggesting(null);
    }
  };

  const incomingDonations = donations.filter(d => d.status === 'pending_admin_approval');
  const ngoList = users.filter(u => u.role === 'ngo' && u.is_active);
  const pendingRequests = requests.filter(r => r.status === 'pending' && r.requester_type === 'donor');
  const pendingUsers = users.filter(u => !u.is_active && u.role !== 'admin');
  
  const getInventoryData = () => {
    const today = new Date();
    return donations.filter(d => {
      if (d.status === 'pending_admin_approval') return false; 
      const expiry = new Date(d.expiry_date);
      const isExpired = expiry < today;
      if (inventoryFilter === 'valid') return !isExpired && d.condition === 'Sealed';
      if (inventoryFilter === 'expired') return isExpired || d.condition === 'Opened';
      return true;
    });
  };

  const filteredInventory = getInventoryData();
  const filteredUsers = users.filter(u => 
    u.name.toLowerCase().includes(userSearch.toLowerCase()) || 
    u.email.toLowerCase().includes(userSearch.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-20">
      
      {/* Header Area */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
           <h1 className="text-3xl font-black text-gray-900 tracking-tight">Command Center</h1>
           <p className="text-gray-500 font-medium italic">Intelligent routing and verification protocols.</p>
        </div>
        
        <div className={`flex items-center p-3 rounded-2xl border-2 transition-all cursor-pointer ${
          systemAlert.is_active ? 'bg-rose-50 border-rose-500 shadow-xl shadow-rose-100' : 'bg-white border-gray-200'
        }`} onClick={handleToggleClick}>
           <div className={`p-2 rounded-full mr-3 ${systemAlert.is_active ? 'bg-rose-500 text-white animate-pulse' : 'bg-gray-100 text-gray-400'}`}>
              <ShieldAlert size={20} />
           </div>
           <div className="mr-4">
              <p className={`text-sm font-black leading-tight ${systemAlert.is_active ? 'text-rose-700' : 'text-gray-700'}`}>Emergency Broadcast</p>
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">{systemAlert.is_active ? 'STATUS: ACTIVE' : 'STATUS: NORMAL'}</p>
           </div>
           <div className={`w-11 h-6 rounded-full relative transition-colors ${systemAlert.is_active ? 'bg-rose-600' : 'bg-gray-200'}`}>
              <div className={`absolute top-[2px] left-[2px] bg-white border border-gray-300 rounded-full h-5 w-5 transition-transform ${systemAlert.is_active ? 'translate-x-full border-white shadow-sm' : ''}`}></div>
           </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex space-x-1 bg-white p-1.5 rounded-2xl border border-gray-200 shadow-sm w-full md:w-fit overflow-x-auto">
        <TabButton active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} icon={Activity} label="Overview" />
        <TabButton active={activeTab === 'routing'} onClick={() => setActiveTab('routing')} icon={Target} label="Intelligent Routing" count={incomingDonations.length} />
        <TabButton active={activeTab === 'users'} onClick={() => setActiveTab('users')} icon={Users} label="Community" count={pendingUsers.length} color="orange" />
        <TabButton active={activeTab === 'inventory'} onClick={() => setActiveTab('inventory')} icon={Package} label="Registry" />
        <TabButton active={activeTab === 'requests'} onClick={() => setActiveTab('requests')} icon={HeartHandshake} label="Need Index" />
      </div>

      {/* --- TAB 1: OVERVIEW --- */}
      {activeTab === 'dashboard' && <Overview donations={donations} incoming={incomingDonations} requests={pendingRequests} alert={systemAlert} />}

      {/* --- TAB 2: ROUTING --- */}
      {activeTab === 'routing' && (
        <div className="bg-white rounded-3xl shadow-xl border border-gray-100 overflow-hidden animate-in fade-in slide-in-from-bottom-4">
             <div className="p-8 border-b border-gray-100 bg-gradient-to-r from-teal-50 to-white flex items-center justify-between">
               <div>
                  <h3 className="font-black text-teal-900 text-xl flex items-center gap-3">
                    <Target className="text-teal-600" /> Triage Queue
                  </h3>
                  <p className="text-sm text-teal-700 font-medium mt-1">Analyzing proximity and impact factors for incoming assets.</p>
               </div>
               <div className="hidden md:flex items-center gap-6 text-xs font-bold text-gray-400">
                  <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-emerald-500"></div> High Impact Match</div>
                  <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-orange-500"></div> Proximity Match</div>
               </div>
             </div>

             <div className="overflow-x-auto">
               <table className="w-full text-left">
                 <thead className="bg-gray-50 border-b border-gray-200">
                   <tr>
                     <th className="px-8 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Medical Asset</th>
                     <th className="px-8 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-center">Impact Score</th>
                     <th className="px-8 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">AI Matching Rationale</th>
                     <th className="px-8 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right">Route Action</th>
                   </tr>
                 </thead>
                 <tbody className="divide-y divide-gray-100">
                    {incomingDonations.length === 0 ? (
                       <tr><td colSpan={4} className="p-20 text-center text-gray-400 font-medium italic">The triage queue is currently empty.</td></tr>
                    ) : (
                      incomingDonations.map(d => {
                        const suggestion = aiSuggestions[d.id];
                        return (
                          <tr key={d.id} className="hover:bg-teal-50/20 transition-colors">
                            <td className="px-8 py-6">
                               <div className="font-black text-gray-900 text-lg flex items-center gap-2">
                                  {d.medicine_name}
                                  {suggestion && suggestion.impactScore >= 90 && (
                                     <span className="bg-emerald-100 text-emerald-700 text-[8px] px-1.5 py-0.5 rounded-md flex items-center gap-1">
                                        <Zap size={8} /> TOP MATCH
                                     </span>
                                  )}
                               </div>
                               <div className="text-xs text-gray-500 font-bold flex items-center gap-2 mt-1">
                                  <MapPin size={12} className="text-teal-600" /> {d.donor_name}
                               </div>
                            </td>
                            <td className="px-8 py-6">
                               {suggestion ? (
                                  <div className="flex flex-col items-center gap-2 animate-in fade-in zoom-in duration-500">
                                     <div className="text-lg font-black text-teal-900">{suggestion.impactScore}%</div>
                                     <div className="w-24 bg-gray-100 rounded-full h-1.5 overflow-hidden">
                                        <div 
                                          className={`h-full transition-all duration-1000 ${suggestion.impactScore >= 80 ? 'bg-emerald-500' : 'bg-teal-500'}`} 
                                          style={{ width: `${suggestion.impactScore}%` }}
                                        ></div>
                                     </div>
                                  </div>
                               ) : (
                                  <div className="text-gray-300 text-xs text-center font-bold">Pending Analysis</div>
                               )}
                            </td>
                            <td className="px-8 py-6">
                               {suggestion ? (
                                  <div className="max-w-xs animate-in slide-in-from-left-2">
                                     <div className="flex items-center gap-2 text-teal-600 mb-1">
                                        <Sparkles size={14} className="fill-teal-600 animate-pulse" />
                                        <span className="text-[10px] font-black uppercase tracking-widest">Gemini Impact Analysis</span>
                                     </div>
                                     <p className="text-xs text-gray-600 leading-relaxed font-medium">"{suggestion.reason}"</p>
                                  </div>
                               ) : (
                                  <button 
                                    onClick={() => handleAiSuggestRoute(d)}
                                    disabled={isAiSuggesting === d.id}
                                    className="flex items-center gap-2 text-teal-600 hover:text-teal-800 font-black text-[10px] uppercase tracking-widest transition-all group"
                                  >
                                    {isAiSuggesting === d.id ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} className="group-hover:rotate-12 transition" />}
                                    Analyze Smart Route
                                  </button>
                                )}
                            </td>
                            <td className="px-8 py-6 text-right">
                               {routingDonation?.id === d.id ? (
                                  <div className="flex items-center justify-end space-x-2 animate-in slide-in-from-right-2">
                                    <select 
                                      className="text-xs font-bold border-2 border-teal-100 rounded-xl p-3 outline-none w-48 bg-white focus:border-teal-500 transition-all shadow-sm"
                                      value={routeDestination}
                                      onChange={(e) => setRouteDestination(e.target.value)}
                                    >
                                      <option value="">Select Endpoint...</option>
                                      <optgroup label="System Flow">
                                          <option value="admin_stock">Warehouse Inventory</option>
                                          <option value="bio-lab">Safety Bio-Lab (Disposal)</option>
                                      </optgroup>
                                      <optgroup label="Impact Partners (NGOs)">
                                          {ngoList.map(ngo => (
                                            <option key={ngo.uid} value={ngo.uid}>
                                               {ngo.name} {suggestion?.id === ngo.uid ? '⭐ (AI MATCH)' : ''}
                                            </option>
                                          ))}
                                      </optgroup>
                                    </select>
                                    <button onClick={handleRoutingSubmit} disabled={!routeDestination} className="bg-teal-600 text-white p-3 rounded-xl hover:bg-teal-700 disabled:opacity-50 transition shadow-lg shadow-teal-600/20"><CheckCircle size={20} /></button>
                                    <button onClick={() => setRoutingDonation(null)} className="bg-gray-100 text-gray-500 p-3 rounded-xl hover:bg-gray-200 transition"><XCircle size={20} /></button>
                                  </div>
                               ) : (
                                  <button onClick={() => {
                                    setRoutingDonation(d);
                                    if (aiSuggestions[d.id]) setRouteDestination(aiSuggestions[d.id].id);
                                  }} className="bg-gray-900 text-white px-6 py-2 rounded-xl text-xs font-black hover:bg-teal-600 transition-all shadow-xl shadow-gray-900/20 uppercase tracking-widest">Assign Flow</button>
                               )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                 </tbody>
               </table>
             </div>
        </div>
      )}

      {activeTab === 'users' && <UserList filteredUsers={filteredUsers} setViewProofUser={setViewProofUser} handleUserStatusChange={handleUserStatusChange} userSearch={userSearch} setUserSearch={setUserSearch} />}
      {activeTab === 'inventory' && <Inventory inventoryFilter={inventoryFilter} setInventoryFilter={setInventoryFilter} filteredInventory={filteredInventory} />}
      {activeTab === 'requests' && <RequestHub pendingRequests={pendingRequests} selectedRequest={selectedRequest} setSelectedRequest={setSelectedRequest} selectedNgo={selectedNgo} setSelectedNgo={setSelectedNgo} ngoList={ngoList} handleAssignRequest={handleAssignRequest} />}

      {/* Modals with consistent high-end styling */}
      {showEmergencyModal && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden border-2 border-rose-500 scale-100">
            <div className="bg-rose-600 p-8 text-white flex items-center space-x-4">
              <Siren size={40} className="animate-pulse" />
              <div>
                <h2 className="text-2xl font-black uppercase tracking-tight">Emergency Protocol</h2>
                <p className="text-rose-100 text-sm font-medium italic">Broadcast urgent needs to the entire network.</p>
              </div>
            </div>
            <form onSubmit={submitEmergency} className="p-8 space-y-6">
              <div>
                <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">Crisis Rationale</label>
                <input type="text" required placeholder="e.g. Winter Storm - Medical Support Zone A" className="w-full p-4 border-2 border-gray-100 rounded-2xl focus:border-rose-500 outline-none font-bold transition-all" value={emergencyForm.message} onChange={e => setEmergencyForm({...emergencyForm, message: e.target.value})} />
              </div>
              <div>
                <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">Priority Assets Required</label>
                <textarea required rows={3} placeholder="Insulin, Bandages, Portable Oxygen..." className="w-full p-4 border-2 border-gray-100 rounded-2xl focus:border-rose-500 outline-none font-bold transition-all" value={emergencyForm.medicines} onChange={e => setEmergencyForm({...emergencyForm, medicines: e.target.value})} />
              </div>
              <div className="flex space-x-4">
                <button type="button" onClick={() => setShowEmergencyModal(false)} className="flex-1 py-4 text-gray-400 font-black hover:bg-gray-50 rounded-2xl transition">Cancel</button>
                <button type="submit" className="flex-1 bg-rose-600 text-white py-4 rounded-2xl font-black hover:bg-rose-700 transition shadow-xl shadow-rose-600/30">Activate Broadcast</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {viewProofUser && <VerificationModal user={viewProofUser} onClose={() => setViewProofUser(null)} onApprove={() => handleUserStatusChange(viewProofUser.uid, false)} />}
    </div>
  );
};

// --- Sub-Components ---

const TabButton = ({ active, onClick, icon: Icon, label, count, color = 'gray' }: any) => {
  const activeStyles = color === 'orange' ? 'bg-orange-600 text-white' : 'bg-gray-900 text-white';
  return (
    <button onClick={onClick} className={`px-5 py-2.5 rounded-xl text-xs font-black flex items-center whitespace-nowrap transition-all ${active ? activeStyles : 'text-gray-400 hover:bg-gray-100'}`}>
      <Icon size={16} className="mr-2" /> {label}
      {count !== undefined && <span className={`ml-2 px-1.5 py-0.5 rounded-full text-[10px] ${active ? 'bg-white/20' : 'bg-gray-200 text-gray-500'}`}>{count}</span>}
    </button>
  );
};

const Overview = ({ donations, incoming, requests, alert }: any) => {
  const verifiedCount = donations.filter((d: any) => d.status === 'verified').length;
  const wasteKg = verifiedCount * 0.5;
  
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <MetricCard label="Triage Queue" value={incoming.length} sub="Pending Route" color="teal" icon={Target} />
        <MetricCard label="System Registry" value={donations.length} sub="Total Assets" color="blue" icon={Package} />
        <MetricCard label="Sustainability" value={`${wasteKg.toFixed(1)}kg`} sub="Waste Prevented" color="emerald" icon={Globe} />
        <MetricCard label="Need Index" value={requests.length} sub="Open Requests" color="orange" icon={HeartHandshake} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Fulfillment Gap Analysis */}
        <div className="lg:col-span-2 bg-white rounded-3xl p-8 border border-gray-100 shadow-sm">
           <div className="flex items-center justify-between mb-8">
              <h3 className="font-black text-gray-800 text-xl flex items-center gap-3">
                 <Activity className="text-teal-600" /> Fulfillment Velocity
              </h3>
              <div className="bg-gray-50 px-3 py-1.5 rounded-xl text-[10px] font-black text-gray-400 uppercase tracking-widest">Live 24h</div>
           </div>
           
           <div className="space-y-8">
              <div className="relative">
                 <div className="flex justify-between items-end mb-2">
                    <span className="text-xs font-bold text-gray-600">Verification Rate</span>
                    <span className="text-sm font-black text-teal-600">84%</span>
                 </div>
                 <div className="h-2 bg-gray-50 rounded-full overflow-hidden">
                    <div className="h-full bg-teal-500 rounded-full w-[84%]" />
                 </div>
              </div>
              <div className="relative">
                 <div className="flex justify-between items-end mb-2">
                    <span className="text-xs font-bold text-gray-600">Delivery ETA Compliance</span>
                    <span className="text-sm font-black text-blue-600">91%</span>
                 </div>
                 <div className="h-2 bg-gray-50 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-500 rounded-full w-[91%]" />
                 </div>
              </div>
           </div>
        </div>

        {/* Disaster Status Card */}
        <div className={`rounded-3xl p-8 shadow-sm flex flex-col justify-between ${alert.is_active ? 'bg-rose-600 text-white' : 'bg-gray-900 text-white'}`}>
           <div>
              <div className="flex justify-between items-center mb-6">
                 <h3 className="font-black text-lg uppercase tracking-tight">System Status</h3>
                 {alert.is_active ? <Siren className="animate-pulse" /> : <ShieldAlert className="text-gray-500" />}
              </div>
              <p className="text-sm font-medium leading-relaxed mb-6 opacity-80">
                 {alert.is_active ? alert.message : 'The network is operating under normal protocols. No disaster alerts detected.'}
              </p>
           </div>
           {alert.is_active && (
              <div className="bg-white/10 p-4 rounded-2xl border border-white/20">
                 <p className="text-[10px] font-black uppercase tracking-widest mb-2 text-rose-200">Critical Needs</p>
                 <p className="text-sm font-bold truncate">{alert.required_medicines}</p>
              </div>
           )}
        </div>
      </div>
    </div>
  );
};

const MetricCard = ({ label, value, sub, color, icon: Icon }: any) => (
  <div className="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm relative overflow-hidden group">
     <div className={`absolute top-0 right-0 w-24 h-24 bg-${color}-50 rounded-full -mr-8 -mt-8 transition-transform group-hover:scale-125`} />
     <div className="flex items-start justify-between relative z-10">
        <div>
           <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{label}</p>
           <h3 className="text-3xl font-black text-gray-900 mt-2">{value}</h3>
           <p className="text-xs text-gray-500 font-bold mt-1">{sub}</p>
        </div>
        <div className={`p-3 rounded-2xl bg-${color}-50 text-${color}-600`}>
           <Icon size={20} />
        </div>
     </div>
  </div>
);

const UserList = ({ filteredUsers, setViewProofUser, handleUserStatusChange, userSearch, setUserSearch }: any) => (
  <div className="bg-white rounded-3xl shadow-xl border border-gray-100 overflow-hidden animate-in fade-in slide-in-from-bottom-2">
     <div className="p-8 border-b border-gray-100 flex flex-col md:flex-row justify-between items-center gap-4 bg-gray-50/50">
        <h3 className="font-black text-gray-800 text-xl">System Participants</h3>
        <div className="relative w-full md:w-80">
           <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
           <input type="text" className="w-full pl-12 pr-6 py-4 rounded-2xl border-2 border-gray-100 focus:border-gray-900 focus:bg-white bg-white transition-all outline-none font-bold shadow-sm" placeholder="Search by name or email..." value={userSearch} onChange={(e) => setUserSearch(e.target.value)} />
        </div>
     </div>
     <div className="overflow-x-auto">
       <table className="w-full text-left">
         <thead className="bg-gray-50/50 border-b border-gray-100">
           <tr>
             <th className="px-8 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Entity Profile</th>
             <th className="px-8 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Reputation</th>
             <th className="px-8 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Validation</th>
             <th className="px-8 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right">Action</th>
           </tr>
         </thead>
         <tbody className="divide-y divide-gray-100">
            {filteredUsers.map((u: any) => (
              <tr key={u.uid} className={`hover:bg-gray-50 transition-colors ${!u.is_active && u.role !== 'admin' ? 'bg-orange-50/20' : ''}`}>
                <td className="px-8 py-6">
                   <div className="font-black text-gray-900 flex items-center gap-2">
                      {u.name}
                      {u.reputation?.is_fast_track && <Zap size={12} className="text-yellow-500 fill-yellow-500" />}
                   </div>
                   <div className="text-xs text-gray-500 font-medium">{u.email}</div>
                </td>
                <td className="px-8 py-6">
                   <div className="flex items-center gap-2">
                      <div className="text-xs font-black text-gray-700">{u.reputation?.score}%</div>
                      <div className="w-16 h-1 bg-gray-100 rounded-full">
                         <div className="h-full bg-teal-500 rounded-full" style={{ width: `${u.reputation?.score}%` }} />
                      </div>
                   </div>
                </td>
                <td className="px-8 py-6">
                   <button onClick={() => setViewProofUser(u)} className="flex items-center gap-2 text-blue-600 font-black text-[10px] uppercase tracking-widest bg-blue-50 px-3 py-1.5 rounded-xl border border-blue-100 hover:bg-blue-100 transition-colors">
                      <Eye size={14} /> View Details
                   </button>
                </td>
                <td className="px-8 py-6 text-right">
                   {u.role !== 'admin' && (
                     <button onClick={() => handleUserStatusChange(u.uid, u.is_active)} className={`px-6 py-2 rounded-xl text-xs font-black border transition ${u.is_active ? 'border-rose-200 text-rose-600 hover:bg-rose-50' : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-lg shadow-emerald-600/20'}`}>
                       {u.is_active ? 'Restrict' : 'Authorize'}
                     </button>
                   )}
                </td>
              </tr>
            ))}
         </tbody>
       </table>
     </div>
  </div>
);

const Inventory = ({ inventoryFilter, setInventoryFilter, filteredInventory }: any) => (
  <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2">
     <div className="flex bg-white p-1.5 rounded-2xl border border-gray-200 w-fit shadow-sm">
        <button onClick={() => setInventoryFilter('all')} className={`px-4 py-2 rounded-xl text-xs font-black uppercase ${inventoryFilter === 'all' ? 'bg-gray-900 text-white shadow-lg' : 'text-gray-400 hover:bg-gray-100'}`}>Full Archive</button>
        <button onClick={() => setInventoryFilter('valid')} className={`px-4 py-2 rounded-xl text-xs font-black uppercase ${inventoryFilter === 'valid' ? 'bg-teal-600 text-white shadow-lg' : 'text-gray-400 hover:bg-gray-100'}`}>Sealed Assets</button>
        <button onClick={() => setInventoryFilter('expired')} className={`px-4 py-2 rounded-xl text-xs font-black uppercase ${inventoryFilter === 'expired' ? 'bg-rose-600 text-white shadow-lg' : 'text-gray-400 hover:bg-gray-100'}`}>Disposal Queue</button>
     </div>
     <div className="bg-white rounded-3xl shadow-xl border border-gray-100 overflow-hidden">
       <table className="w-full text-left">
         <thead className="bg-gray-50 border-b border-gray-100">
           <tr>
             <th className="px-8 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Medical Asset</th>
             <th className="px-8 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Supply Chain Flow</th>
             <th className="px-8 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">System Status</th>
             <th className="px-8 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Logged On</th>
           </tr>
         </thead>
         <tbody className="divide-y divide-gray-100">
            {filteredInventory.map((d: any) => (
              <tr key={d.id} className="hover:bg-gray-50 transition-colors">
                 <td className="px-8 py-6">
                    <div className="font-black text-gray-900">{d.medicine_name}</div>
                    <div className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">{d.id.substring(0,12)}</div>
                 </td>
                 <td className="px-8 py-6">
                    <div className="flex items-center gap-2">
                       <span className="text-xs text-gray-500 font-bold">{d.donor_name}</span>
                       <ArrowRight size={12} className="text-teal-300" />
                       <span className="text-xs text-gray-900 font-black">{d.destination_name}</span>
                    </div>
                 </td>
                 <td className="px-8 py-6">
                    <span className={`px-2 py-1 rounded-full text-[10px] font-black uppercase ${d.status === 'verified' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-rose-50 text-rose-700 border border-rose-100'}`}>{d.status}</span>
                 </td>
                 <td className="px-8 py-6 text-xs text-gray-400 font-bold uppercase tracking-tighter">{new Date(d.created_at).toLocaleDateString()}</td>
              </tr>
            ))}
         </tbody>
       </table>
     </div>
  </div>
);

const RequestHub = ({ pendingRequests, selectedRequest, setSelectedRequest, selectedNgo, setSelectedNgo, ngoList, handleAssignRequest }: any) => (
  <div className="bg-white rounded-3xl shadow-xl border border-gray-100 overflow-hidden animate-in fade-in slide-in-from-bottom-2">
      <div className="p-8 border-b border-gray-100 bg-gray-50/50">
         <h3 className="font-black text-gray-800 text-xl flex items-center gap-3">
           <HeartHandshake className="text-teal-600" /> Community Need Index
         </h3>
         <p className="text-sm text-gray-500 font-medium italic">Fulfilling donor requests via regional NGO hubs.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="bg-gray-50/50 border-b border-gray-100">
            <tr>
              <th className="px-8 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Requested Medical Asset</th>
              <th className="px-8 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Individual Applicant</th>
              <th className="px-8 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right">Hub Fulfillment</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
             {pendingRequests.length === 0 ? (
                <tr><td colSpan={3} className="p-20 text-center text-gray-400 italic">No community requests are currently outstanding.</td></tr>
             ) : (
               pendingRequests.map((r: any) => (
                 <tr key={r.id} className="hover:bg-gray-50 transition-colors">
                   <td className="px-8 py-6">
                      <div className="font-black text-gray-900 text-lg">{r.medicine_name}</div>
                      <div className="text-xs text-gray-500 font-medium">Quantity requested: {r.quantity} units</div>
                   </td>
                   <td className="px-8 py-6">
                      <div className="font-bold text-gray-700">{r.donor_name || 'Anonymous Applicant'}</div>
                      <div className="text-[10px] text-gray-400 font-black uppercase tracking-widest mt-1">Application ID: {r.id.substring(0,8)}</div>
                   </td>
                   <td className="px-8 py-6 text-right">
                     {selectedRequest?.id === r.id ? (
                       <div className="flex items-center justify-end space-x-2 animate-in slide-in-from-right-2">
                         <select className="text-xs font-bold border-2 border-teal-100 rounded-xl p-3 bg-white w-48 shadow-sm" value={selectedNgo} onChange={(e) => setSelectedNgo(e.target.value)}>
                           <option value="">Select Fulfillment Hub...</option>
                           {ngoList.map((ngo: any) => <option key={ngo.uid} value={ngo.uid}>{ngo.name}</option>)}
                         </select>
                         <button onClick={() => handleAssignRequest(r.id)} disabled={!selectedNgo} className="bg-emerald-600 text-white p-3 rounded-xl hover:bg-emerald-700 transition shadow-lg shadow-emerald-600/20"><CheckCircle size={18} /></button>
                         <button onClick={() => setSelectedRequest(null)} className="bg-gray-100 text-gray-500 p-3 rounded-xl hover:bg-gray-200 transition"><XCircle size={18} /></button>
                       </div>
                     ) : (
                       <button onClick={() => setSelectedRequest(r)} className="text-teal-600 hover:text-teal-800 font-black text-[10px] uppercase tracking-widest flex items-center justify-end ml-auto group transition-all">
                         Assign Distribution Hub <ArrowRight size={14} className="ml-2 group-hover:translate-x-1 transition-transform" />
                       </button>
                     )}
                   </td>
                 </tr>
               ))
             )}
          </tbody>
        </table>
      </div>
   </div>
);

const VerificationModal = ({ user, onClose, onApprove }: any) => (
  <div className="fixed inset-0 bg-black/80 z-[60] flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-200">
     <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="bg-gray-900 p-6 text-white flex justify-between items-center">
           <h3 className="font-black flex items-center gap-2 uppercase tracking-widest text-xs text-gray-400">
              <FileText size={18} className="text-teal-500" /> Identity Credentials Verification
           </h3>
           <button onClick={onClose} className="hover:bg-gray-700 p-1.5 rounded-xl transition-colors"><XCircle /></button>
        </div>
        <div className="flex-1 p-8 overflow-y-auto bg-gray-50">
           <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 mb-6">
              <h4 className="font-black text-gray-900 text-xl mb-1">{user.name}</h4>
              <p className="text-xs font-black text-teal-600 uppercase tracking-widest italic">{user.role} Application</p>
              <div className="grid grid-cols-2 gap-6 mt-6">
                 <div><span className="block text-[10px] font-black text-gray-400 uppercase mb-1">Email Address</span><span className="text-sm font-bold text-gray-800">{user.email}</span></div>
                 <div><span className="block text-[10px] font-black text-gray-400 uppercase mb-1">Direct Contact</span><span className="text-sm font-bold text-gray-800">{user.phone || 'N/A'}</span></div>
                 <div className="col-span-2"><span className="block text-[10px] font-black text-gray-400 uppercase mb-1">Registered Address</span><span className="text-sm font-bold text-gray-800 leading-relaxed">{user.address}</span></div>
                 {user.ngo_license_number && <div className="col-span-2"><span className="block text-[10px] font-black text-blue-600 uppercase mb-1">NGO Authority License</span><span className="text-sm font-black font-mono bg-blue-50 px-3 py-1.5 rounded-lg border border-blue-100 text-blue-900">{user.ngo_license_number}</span></div>}
              </div>
           </div>
           <div className="border-4 border-dashed border-gray-200 rounded-3xl bg-white min-h-[400px] flex flex-col items-center justify-center relative overflow-hidden">
              {user.govt_id_url && user.govt_id_url !== 'pending_upload' ? (
                <img src={user.govt_id_url} className="w-full h-full object-contain" alt="Identity Proof" />
              ) : (
                <div className="text-center p-8">
                  <FileText size={64} className="text-gray-200 mx-auto mb-4" />
                  <p className="text-gray-400 font-black uppercase tracking-widest text-xs">Credentials Pending Sync</p>
                  <p className="text-[10px] text-gray-400 mt-2 italic">Manual database lookup required.</p>
                </div>
              )}
           </div>
        </div>
        <div className="p-6 bg-white border-t border-gray-100 flex gap-4">
           <button onClick={onClose} className="flex-1 py-4 text-gray-400 font-black hover:bg-gray-50 rounded-2xl transition uppercase tracking-widest text-xs">Exit Review</button>
           {!user.is_active && <button onClick={onApprove} className="flex-1 py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-2xl shadow-xl shadow-emerald-600/20 flex items-center justify-center gap-2 transition-all uppercase tracking-widest text-xs"><CheckCircle size={20} /> Authorize Platform Access</button>}
        </div>
     </div>
  </div>
);

export default AdminPanel;
