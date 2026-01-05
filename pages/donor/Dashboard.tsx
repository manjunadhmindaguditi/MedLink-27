
import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useGlobal } from '../../context/GlobalContext';
import { dbService } from '../../services/firebaseService'; 
import { useNavigate } from 'react-router-dom';
import { Wallet, Gift, AlertTriangle, PlusCircle, Clock, CheckCircle, XCircle, Truck, Package, Navigation, ArrowRight, MapPin, Building2, FlaskConical, Siren, Award, Briefcase, Globe, Heart, Zap } from 'lucide-react'; 

const DonorDashboard = () => {
  const { user, refreshUser } = useAuth(); 
  const { alert, donations } = useGlobal();
  const navigate = useNavigate();
  const [bonusLoading, setBonusLoading] = useState(false); 

  if (!user) return null;

  const myDonations = donations
    .filter(d => d.donor_id === user.uid)
    .sort((a, b) => b.created_at - a.created_at);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'pending': return 'text-yellow-600 bg-yellow-50 border-yellow-200';
      case 'assigned': return 'text-blue-600 bg-blue-50 border-blue-200';
      case 'picked_up': return 'text-purple-600 bg-purple-50 border-purple-200';
      case 'delivered': return 'text-indigo-600 bg-indigo-50 border-indigo-200';
      case 'verified': return 'text-green-600 bg-green-50 border-green-200';
      case 'rejected': return 'text-red-600 bg-red-50 border-red-200';
      default: return 'text-gray-600 bg-gray-50 border-gray-200';
    }
  };

  const handleBonusChoice = async (choice: 'kit' | 'coins') => {
      setBonusLoading(true);
      await dbService.resolveMilestoneReward(user.uid, choice);
      await refreshUser();
      setBonusLoading(false);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto relative pb-20">
      {user.has_pending_milestone_reward && (
         <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in zoom-in duration-300">
             <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-center relative border-4 border-yellow-400">
                 <div className="bg-yellow-400 p-6">
                    <div className="bg-white w-20 h-20 rounded-full mx-auto flex items-center justify-center shadow-lg mb-2"><Award className="h-10 w-10 text-yellow-500" /></div>
                    <h2 className="text-2xl font-black text-yellow-900 uppercase tracking-wide">Milestone Reached!</h2>
                 </div>
                 <div className="p-8">
                     <p className="text-gray-600 mb-6">You've hit a 1000-Coin Milestone! Accept a bonus <b>First Aid Kit</b> or take <b>20 Coins</b>.</p>
                     <div className="grid grid-cols-1 gap-4">
                         <button onClick={() => handleBonusChoice('kit')} disabled={bonusLoading} className="bg-teal-600 text-white p-4 rounded-xl font-bold text-lg hover:bg-teal-700 transition flex items-center justify-center group"><Briefcase className="mr-2 group-hover:scale-110 transition" /> Accept Kit</button>
                         <button onClick={() => handleBonusChoice('coins')} disabled={bonusLoading} className="bg-white border-2 border-gray-200 text-gray-600 p-4 rounded-xl font-bold text-lg hover:bg-gray-50 transition flex items-center justify-center"><Wallet className="mr-2 text-yellow-500" /> Take 20 Coins</button>
                     </div>
                 </div>
             </div>
         </div>
      )}

      {alert.is_active && (
        <div className="bg-red-600 text-white p-6 rounded-2xl shadow-xl border-l-8 border-red-800 relative overflow-hidden animate-pulse-slow">
          <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
             <div className="flex items-start">
                <div className="bg-red-800 p-3 rounded-full mr-4"><Siren className="h-8 w-8 animate-pulse" /></div>
                <div>
                  <h3 className="font-bold text-xl uppercase tracking-wider mb-1">Emergency Alert Active</h3>
                  <p className="font-medium text-lg text-red-100">{alert.message}</p>
                </div>
             </div>
             <div className="flex items-center gap-2 bg-white/20 px-4 py-2 rounded-xl border border-white/20">
                <Zap className="text-yellow-300 fill-yellow-300" size={16} />
                <span className="text-xs font-black uppercase tracking-widest">2x Impact Rewards</span>
             </div>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Hello, {user.name}</h1>
          <p className="text-gray-500">Your contributions allow us to save lives.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => navigate('/cabinet')} className="bg-white border-2 border-teal-600 text-teal-600 px-6 py-3 rounded-lg font-semibold shadow hover:bg-teal-50 transition flex items-center">
            <Package className="mr-2" size={18} /> My Cabinet
          </button>
          <button onClick={() => navigate('/donate')} className="bg-teal-600 text-white px-6 py-3 rounded-lg font-semibold shadow-lg hover:bg-teal-700 transition flex items-center">
            <PlusCircle className="mr-2" size={18} /> Donate Now
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Wallet & Level */}
        <div className="lg:col-span-2 space-y-6">
           <div className="bg-gradient-to-br from-teal-500 to-teal-700 rounded-2xl p-6 text-white shadow-xl relative overflow-hidden">
              <div className="relative z-10">
                <div className="flex justify-between items-center mb-1">
                   <h3 className="text-teal-100 font-medium uppercase tracking-widest text-[10px]">Current Wallet</h3>
                   <span className="bg-white/20 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-widest border border-white/30">{user.reputation?.level || 'Bronze'} Member</span>
                </div>
                <div className="text-4xl font-bold mb-6">{user.wallet_balance} Coins</div>
                <div className="w-full bg-teal-900/30 rounded-full h-3">
                    <div className="bg-white h-3 rounded-full transition-all duration-1000 ease-out shadow-sm" style={{ width: `${(user.wallet_balance % 1000) / 10}%` }}></div>
                </div>
                <div className="mt-2 text-[10px] font-black uppercase tracking-widest text-teal-100 flex justify-between">
                   <span>{user.wallet_balance % 1000} XP Earned</span>
                   <span>1000 XP to Milestone</span>
                </div>
              </div>
           </div>

           {/* Impact Grid */}
           <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
                 <div className="h-10 w-10 bg-teal-50 text-teal-600 rounded-full flex items-center justify-center mb-3">
                    <Heart size={18} fill="currentColor" />
                 </div>
                 <p className="text-2xl font-black text-gray-800">{user.impact_stats?.lives_saved || 0}</p>
                 <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mt-1">Lives Saved</p>
              </div>
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
                 <div className="h-10 w-10 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mb-3">
                    <Globe size={18} />
                 </div>
                 <p className="text-2xl font-black text-gray-800">{user.impact_stats?.waste_prevented_kg || 0}kg</p>
                 <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mt-1">Waste Offset</p>
              </div>
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
                 <div className="h-10 w-10 bg-orange-50 text-orange-600 rounded-full flex items-center justify-center mb-3">
                    <Zap size={18} fill="currentColor" />
                 </div>
                 <p className="text-2xl font-black text-gray-800">#{user.impact_stats?.community_rank || 999}</p>
                 <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mt-1">Community Rank</p>
              </div>
           </div>
        </div>

        {/* Smart Cabinet Promo */}
        <div className="bg-white rounded-2xl p-8 shadow-sm border border-gray-100 flex flex-col justify-center items-center text-center relative overflow-hidden group">
            <div className="absolute top-0 left-0 w-full h-1 bg-teal-500 transition-all group-hover:h-2" />
            <div className="bg-orange-100 p-4 rounded-full mb-4 transition-transform group-hover:scale-110"><Package className="text-orange-500 h-8 w-8" /></div>
            <h3 className="text-xl font-bold text-gray-800">Smart Cabinet</h3>
            <p className="text-gray-500 mt-2 text-sm leading-relaxed">Add medicines at home to track expiry and unlock <span className="text-teal-600 font-bold">Fast-Track</span> status.</p>
            <button onClick={() => navigate('/cabinet')} className="mt-6 bg-gray-900 text-white px-6 py-2.5 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-teal-600 transition-all">Manage Assets</button>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-4 border-b border-gray-100 bg-gray-50 flex justify-between items-center">
           <h3 className="font-semibold text-gray-700 flex items-center uppercase tracking-widest text-xs"><Truck size={14} className="mr-2 text-teal-600" /> Dispatch History</h3>
        </div>
        {myDonations.length === 0 ? (
           <div className="p-12 text-center flex flex-col items-center">
             <Package className="h-8 w-8 text-gray-400 mb-3" />
             <p className="text-gray-500">No donations yet.</p>
           </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {myDonations.map((donation) => (
              <div key={donation.id} className="p-4 sm:p-6 hover:bg-gray-50 transition-colors">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div className="flex-1">
                    <h4 className="font-bold text-gray-900 text-lg">{donation.medicine_name}</h4>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border tracking-widest ${getStatusColor(donation.status)}`}>{donation.status.replace('_', ' ')}</span>
                  </div>
                  <div className="flex flex-col items-end min-w-[140px]">
                    {(donation.status === 'picked_up' || donation.status === 'assigned') && (
                       <button onClick={() => navigate(`/track/${donation.id}`)} className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-lg font-bold text-sm shadow-md transition mb-2">Track Agent</button>
                    )}
                    <p className="text-2xl font-mono font-bold text-teal-800 tracking-widest">{donation.pickup_code}</p>
                    <p className="text-[8px] font-black text-gray-400 uppercase tracking-widest">Auth Code</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default DonorDashboard;
