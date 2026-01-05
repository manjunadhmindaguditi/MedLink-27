
import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { cabinetService } from '../../services/firebaseService';
import { CabinetItem } from '../../types';
// Added Loader2 to lucide-react imports
import { Plus, Trash2, Pill, AlertTriangle, CheckCircle, Package, Clock, X, HeartHandshake, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const MyCabinet = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<CabinetItem[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const [formData, setFormData] = useState({
    medicineName: '',
    expiryDate: '',
    quantity: 1
  });

  useEffect(() => {
    if (user) {
      const unsubscribe = cabinetService.subscribeCabinet(user.uid, (data) => {
        setItems(data.filter(item => item.status === 'in_stock'));
      });
      return () => unsubscribe();
    }
  }, [user]);

  const getDaysRemaining = (expiryStr: string) => {
    const expiry = new Date(expiryStr);
    const today = new Date();
    const diffTime = expiry.getTime() - today.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  };

  const getStatusInfo = (days: number) => {
    if (days <= 0) return { label: 'Expired', color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200', icon: <X size={16} /> };
    if (days <= 30) return { label: 'Expiring Soon', color: 'text-yellow-600', bg: 'bg-yellow-50', border: 'border-yellow-200', icon: <AlertTriangle size={16} /> };
    return { label: 'Safe', color: 'text-green-600', bg: 'bg-green-50', border: 'border-green-200', icon: <CheckCircle size={16} /> };
  };

  const handleAddMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setLoading(true);
    try {
      await cabinetService.addToCabinet(user.uid, formData);
      setIsModalOpen(false);
      setFormData({ medicineName: '', expiryDate: '', quantity: 1 });
    } catch (err) {
      alert("Failed to add medicine");
    } finally {
      setLoading(false);
    }
  };

  const handleDiscard = async (itemId: string) => {
    if (window.confirm("Discard this medicine? It will be removed from your cabinet.")) {
      if (!user) return;
      await cabinetService.removeFromCabinet(user.uid, itemId);
    }
  };

  const handleDonate = (item: CabinetItem) => {
    // Navigate to donate form with pre-filled state
    navigate('/donate', { 
      state: { 
        medicine_name: item.medicineName, 
        expiry_date: item.expiryDate,
        cabinet_item_id: item.id
      } 
    });
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 flex items-center">
            <Package className="mr-3 text-teal-600" /> My Smart Cabinet
          </h1>
          <p className="text-gray-500 mt-1">Track your medicines and donate them before they expire.</p>
        </div>
        <button 
          onClick={() => setIsModalOpen(true)}
          className="bg-teal-600 text-white px-6 py-3 rounded-xl font-bold hover:bg-teal-700 transition shadow-lg flex items-center"
        >
          <Plus className="mr-2" size={20} /> Add New Medicine
        </button>
      </div>

      {items.length === 0 ? (
        <div className="bg-white rounded-2xl border-2 border-dashed border-gray-200 p-20 text-center">
           <div className="bg-gray-50 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6">
              <Pill className="text-gray-400 h-10 w-10" />
           </div>
           <h3 className="text-xl font-bold text-gray-800">Your cabinet is empty</h3>
           <p className="text-gray-500 mt-2 max-w-sm mx-auto">Add medicines you have at home to get alerts when they are nearing expiry.</p>
           <button 
             onClick={() => setIsModalOpen(true)}
             className="mt-6 text-teal-600 font-bold hover:underline"
           >
              Add your first medicine
           </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {items.map((item) => {
            const daysLeft = getDaysRemaining(item.expiryDate);
            const status = getStatusInfo(daysLeft);

            return (
              <div key={item.id} className={`bg-white rounded-2xl border-2 ${status.border} shadow-sm overflow-hidden flex flex-col hover:shadow-md transition-shadow`}>
                 <div className="p-6 flex-1">
                    <div className="flex justify-between items-start mb-4">
                       <div className={`p-3 rounded-xl ${status.bg} ${status.color}`}>
                          <Pill size={24} />
                       </div>
                       <span className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1 ${status.bg} ${status.color}`}>
                          {status.icon} {status.label}
                       </span>
                    </div>

                    <h3 className="text-xl font-bold text-gray-900 mb-1">{item.medicineName}</h3>
                    <p className="text-sm text-gray-500 mb-4">Quantity: {item.quantity} units</p>

                    <div className="space-y-2">
                       <div className="flex items-center text-sm text-gray-600">
                          <Clock size={14} className="mr-2" />
                          Expires: {new Date(item.expiryDate).toLocaleDateString()}
                       </div>
                       <div className="text-xs font-semibold">
                          {daysLeft > 0 ? (
                            <span className={status.color}>{daysLeft} days remaining</span>
                          ) : (
                            <span className="text-red-600 uppercase">Expired {Math.abs(daysLeft)} days ago</span>
                          )}
                       </div>
                    </div>
                 </div>

                 <div className="bg-gray-50 p-4 border-t border-gray-100 flex gap-3">
                    {daysLeft > 0 ? (
                      <button 
                        onClick={() => handleDonate(item)}
                        className={`flex-1 py-2 rounded-lg font-bold text-sm transition flex items-center justify-center gap-2 ${
                          daysLeft <= 30 ? 'bg-teal-600 text-white hover:bg-teal-700' : 'bg-white border border-gray-200 text-teal-600 hover:bg-teal-50'
                        }`}
                      >
                         <HeartHandshake size={14} /> Donate Now
                      </button>
                    ) : (
                      <button 
                        onClick={() => handleDiscard(item.id)}
                        className="flex-1 py-2 bg-red-50 text-red-600 rounded-lg font-bold text-sm hover:bg-red-100 transition flex items-center justify-center gap-2"
                      >
                         <Trash2 size={14} /> Discard Item
                      </button>
                    )}
                    <button 
                      onClick={() => handleDiscard(item.id)}
                      className="p-2 text-gray-400 hover:text-red-600 transition"
                      title="Remove"
                    >
                       <Trash2 size={18} />
                    </button>
                 </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Medicine Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-200">
           <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden border border-gray-100">
              <div className="bg-teal-600 p-6 text-white flex justify-between items-center">
                 <h2 className="text-xl font-bold flex items-center">
                    <Plus className="mr-2" /> Add to Cabinet
                 </h2>
                 <button onClick={() => setIsModalOpen(false)} className="hover:bg-teal-700 p-1 rounded-lg">
                    <X />
                 </button>
              </div>

              <form onSubmit={handleAddMedicine} className="p-8 space-y-5">
                 <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1 uppercase tracking-wider">Medicine Name</label>
                    <input 
                      type="text" 
                      required 
                      className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-teal-500 outline-none"
                      placeholder="e.g. Paracetamol"
                      value={formData.medicineName}
                      onChange={e => setFormData({...formData, medicineName: e.target.value})}
                    />
                 </div>

                 <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-bold text-gray-700 mb-1 uppercase tracking-wider">Expiry Date</label>
                        <input 
                          type="date" 
                          required 
                          className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-teal-500 outline-none"
                          value={formData.expiryDate}
                          onChange={e => setFormData({...formData, expiryDate: e.target.value})}
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-bold text-gray-700 mb-1 uppercase tracking-wider">Quantity</label>
                        <input 
                          type="number" 
                          min="1"
                          required 
                          className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-teal-500 outline-none"
                          value={formData.quantity}
                          onChange={e => setFormData({...formData, quantity: parseInt(e.target.value)})}
                        />
                    </div>
                 </div>

                 <button 
                   type="submit" 
                   disabled={loading}
                   className="w-full bg-teal-600 text-white py-4 rounded-xl font-bold text-lg hover:bg-teal-700 transition shadow-lg flex justify-center items-center"
                 >
                    {loading ? <Loader2 className="animate-spin" /> : 'Add to Cabinet'}
                 </button>
              </form>
           </div>
        </div>
      )}
    </div>
  );
};

export default MyCabinet;
