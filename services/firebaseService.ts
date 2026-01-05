
import { 
  collection, doc, getDoc, getDocs, setDoc, updateDoc, addDoc, 
  query, where, onSnapshot, runTransaction, orderBy, deleteDoc
} from "firebase/firestore";
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut, 
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  sendPasswordResetEmail
} from "firebase/auth";
import { auth, db } from "../firebaseConfig";
import { User, Donation, MedicineRequest, SystemAlert, UserRole, DonationStatus, RequestStatus, CabinetItem } from "../types";

export const authService = {
  login: async (email: string, password: string): Promise<User> => {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    const userData = await dbService.getUser(userCredential.user.uid);
    if (!userData) throw new Error("User profile not found");
    if (userData.is_active === false) throw new Error("Account pending approval from Admin.");
    return userData;
  },

  signup: async (name: string, email: string, phone: string, password: string, role: UserRole, address: string, location?: {lat: number, lng: number}, govtIdFile?: File | null, ngoLicense?: string, vehicleNumber?: string): Promise<User> => {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const uid = userCredential.user.uid;
    const isActive = role === 'donor';

    const userData: User = {
      uid,
      name,
      email,
      phone,
      role,
      wallet_balance: 0,
      address,
      location,
      is_active: isActive,
      has_pending_milestone_reward: false,
      ngo_license_number: ngoLicense,
      vehicle_number: vehicleNumber,
      govt_id_url: govtIdFile ? "pending_upload" : undefined,
      reputation: {
        score: 50,
        level: 'New',
        total_successful: 0,
        total_flags: 0,
        is_fast_track: false
      },
      impact_stats: {
        lives_saved: 0,
        waste_prevented_kg: 0,
        community_rank: 999
      }
    };

    await setDoc(doc(db, "users", uid), userData);
    return userData;
  },

  logout: async () => {
    await signOut(auth);
  },

  updateUser: async (uid: string, data: Partial<User>): Promise<void> => {
    await updateDoc(doc(db, "users", uid), data);
  },

  toggleUserStatus: async (uid: string, isActive: boolean): Promise<void> => {
    await updateDoc(doc(db, "users", uid), { is_active: isActive });
  },

  verifyIdentity: async (email: string, phoneLast4: string): Promise<boolean> => {
    const q = query(collection(db, "users"), where("email", "==", email));
    const querySnapshot = await getDocs(q);
    if (querySnapshot.empty) return false;
    const userData = querySnapshot.docs[0].data() as User;
    return userData.phone?.endsWith(phoneLast4) || false;
  },

  sendPasswordReset: async (email: string): Promise<void> => {
    await sendPasswordResetEmail(auth, email);
  },

  updatePassword: async (newPassword: string, currentPassword: string): Promise<void> => {
    const user = auth.currentUser;
    if (!user || !user.email) throw new Error("No user logged in");
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
  }
};

export const cabinetService = {
  addToCabinet: async (uid: string, data: Partial<CabinetItem>): Promise<void> => {
    const cabinetRef = collection(db, "users", uid, "cabinet");
    await addDoc(cabinetRef, {
      ...data,
      dateAdded: Date.now(),
      status: 'in_stock'
    });
  },

  removeFromCabinet: async (uid: string, itemId: string): Promise<void> => {
    await deleteDoc(doc(db, "users", uid, "cabinet", itemId));
  },

  subscribeCabinet: (uid: string, callback: (items: CabinetItem[]) => void) => {
    const q = query(collection(db, "users", uid, "cabinet"));
    return onSnapshot(q, (snapshot) => {
      const items = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as CabinetItem));
      callback(items);
    });
  },

  updateStatus: async (uid: string, itemId: string, status: 'in_stock' | 'donated' | 'discarded'): Promise<void> => {
    await updateDoc(doc(db, "users", uid, "cabinet", itemId), { status });
  }
};

export const dbService = {
  getUser: async (uid: string): Promise<User | undefined> => {
    const userDoc = await getDoc(doc(db, "users", uid));
    return userDoc.exists() ? (userDoc.data() as User) : undefined;
  },

  addDonation: async (donation: Omit<Donation, 'id' | 'created_at'>): Promise<void> => {
    const donationsRef = collection(db, "donations");
    // Simple risk profiling on add
    let risk = 0;
    if (donation.condition === 'Opened') risk += 10;
    
    await addDoc(donationsRef, {
      ...donation,
      created_at: Date.now(),
      status: 'pending_admin_approval',
      risk_score: risk
    });
  },

  getDonations: async (): Promise<Donation[]> => {
    const q = query(collection(db, "donations"), orderBy("created_at", "desc"));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Donation));
  },

  adminProcessDonation: async (id: string, destinationId: string, destinationName: string, type: 'ngo' | 'admin_stock' | 'bio-lab'): Promise<void> => {
    await updateDoc(doc(db, "donations", id), {
      status: 'pending',
      route: type,
      destination_id: destinationId,
      destination_name: destinationName
    });
  },

  assignDonation: async (id: string, agentId: string, agentName: string): Promise<void> => {
    await updateDoc(doc(db, "donations", id), {
      status: 'assigned',
      delivery_agent_id: agentId,
      tracking: {
        current_lat: 40.7306,
        current_lng: -73.9352,
        eta_mins: 10,
        last_updated: Date.now(),
        driver_name: agentName
      }
    });
  },

  updateDonationStatus: async (id: string, status: DonationStatus): Promise<void> => {
    const updates: any = { status };
    if (status === 'delivered') {
      const donationSnap = await getDoc(doc(db, "donations", id));
      if (donationSnap.exists()) {
        const tracking = donationSnap.data().tracking;
        if (tracking) {
          updates['tracking.eta_mins'] = 0;
        }
      }
    }
    await updateDoc(doc(db, "donations", id), updates);
  },

  verifyPickupCode: async (id: string, code: string, driverName: string): Promise<boolean> => {
    const donationRef = doc(db, "donations", id);
    const donationSnap = await getDoc(donationRef);
    if (!donationSnap.exists()) return false;
    const data = donationSnap.data() as Donation;
    if (data.pickup_code === code) {
      await updateDoc(donationRef, {
        status: 'picked_up',
        tracking: {
          current_lat: 40.7128,
          current_lng: -74.0060,
          eta_mins: 25,
          last_updated: Date.now(),
          driver_name: driverName
        }
      });
      return true;
    }
    return false;
  },

  processVerification: async (id: string, donorId: string, status: 'verified' | 'rejected', baseReward: number): Promise<void> => {
    await runTransaction(db, async (transaction) => {
      const donationRef = doc(db, "donations", id);
      const userRef = doc(db, "users", donorId);
      
      const donationSnap = await transaction.get(donationRef);
      const userSnap = await transaction.get(userRef);
      
      if (!donationSnap.exists() || !userSnap.exists()) throw new Error("Missing documents");
      
      const donationData = donationSnap.data() as Donation;
      const userData = userSnap.data() as User;
      
      let finalReward = (donationData.is_emergency && status === 'verified') ? baseReward * 2 : baseReward;
      
      // Update User Reputation & Stats
      const rep = userData.reputation;
      const stats = userData.impact_stats || { lives_saved: 0, waste_prevented_kg: 0, community_rank: 999 };
      
      if (status === 'verified') {
        rep.score = Math.min(100, rep.score + 5);
        rep.total_successful += 1;
        stats.lives_saved += 1;
        stats.waste_prevented_kg += 0.5; // Mock 0.5kg per donation
      } else {
        rep.score = Math.max(0, rep.score - 15);
        rep.total_flags += 1;
      }

      rep.is_fast_track = rep.score >= 85;
      if (rep.score >= 90) rep.level = 'Gold';
      else if (rep.score >= 70) rep.level = 'Silver';
      else if (rep.score >= 40) rep.level = 'Bronze';
      else rep.level = 'New';

      const newBalance = userData.wallet_balance + finalReward;
      const hasMilestone = Math.floor(newBalance / 1000) > Math.floor(userData.wallet_balance / 1000);

      transaction.update(donationRef, { status });
      transaction.update(userRef, { 
        wallet_balance: newBalance,
        reputation: rep,
        impact_stats: stats,
        has_pending_milestone_reward: hasMilestone || userData.has_pending_milestone_reward
      });
    });
  },

  addRequest: async (request: Omit<MedicineRequest, 'id' | 'created_at' | 'status'>): Promise<void> => {
    await runTransaction(db, async (transaction) => {
      let donorName = '';
      if (request.requester_type === 'donor') {
          const userRef = doc(db, "users", request.donor_id);
          const userSnap = await transaction.get(userRef);
          if (!userSnap.exists()) throw new Error('User not found');
          const userData = userSnap.data() as User;
          if (userData.wallet_balance < request.cost) throw new Error('Insufficient funds');
          transaction.update(userRef, { wallet_balance: userData.wallet_balance - request.cost });
          donorName = userData.name;
      }

      const requestsRef = collection(db, "requests");
      const newRequestRef = doc(requestsRef);
      transaction.set(newRequestRef, {
        ...request,
        donor_name: donorName,
        created_at: Date.now(),
        status: 'pending'
      });
    });
  },

  assignRequest: async (requestId: string, ngoId: string, ngoName: string): Promise<void> => {
    await updateDoc(doc(db, "requests", requestId), {
      status: 'assigned',
      assigned_ngo_id: ngoId,
      assigned_ngo_name: ngoName
    });
  },

  fulfillRequest: async (requestId: string): Promise<void> => {
    await updateDoc(doc(db, "requests", requestId), { status: 'fulfilled' });
  },

  updateRequestStatus: async (requestId: string, status: RequestStatus): Promise<void> => {
    const requestRef = doc(db, "requests", requestId);
    const requestSnap = await getDoc(requestRef);
    if (!requestSnap.exists()) return;
    const request = requestSnap.data() as MedicineRequest;

    if (status === 'rejected' && request.requester_type === 'donor' && request.cost > 0) {
      const userRef = doc(db, "users", request.donor_id);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        await updateDoc(userRef, { wallet_balance: userSnap.data().wallet_balance + request.cost });
      }
    }
    await updateDoc(requestRef, { status });
  },

  resolveMilestoneReward: async (uid: string, choice: 'kit' | 'coins'): Promise<void> => {
    const userRef = doc(db, "users", uid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
       const userData = userSnap.data() as User;
       const updates: any = { has_pending_milestone_reward: false };
       if (choice === 'coins') {
          updates.wallet_balance = userData.wallet_balance + 20;
       }
       await updateDoc(userRef, updates);
    }
  },

  toggleAlert: async (isActive: boolean, message: string = '', medicines: string = ''): Promise<void> => {
    await setDoc(doc(db, "system", "alert"), {
      is_active: isActive,
      message,
      required_medicines: medicines
    });
  }
};
