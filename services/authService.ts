
import { 
    signInWithEmailAndPassword, 
    createUserWithEmailAndPassword, 
    signOut, 
    onAuthStateChanged, 
    User as FirebaseUser,
    updateProfile
} from 'firebase/auth';
import { auth } from './firebase';
import { User, LoginRecord } from '../types';

export class RegistrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RegistrationError';
  }
}

// محاكاة لبيانات المستخدم محلياً
const LOCAL_USER_PREFIX = 'qudrat_user_meta_';

const mapUser = (fbUser: FirebaseUser, localMeta?: any): User => ({
    uid: fbUser.uid,
    email: fbUser.email?.replace('+dev_priv', '') || '', 
    username: localMeta?.username || fbUser.displayName || 'User',
    isDeveloper: fbUser.email?.includes('+dev_priv') || localMeta?.isDeveloper || false,
    registrationDate: fbUser.metadata.creationTime,
    loginHistory: []
});

const DEV_EMAIL_KEY = 'qudrat_dev_email';
const DEV_SECURE_PASSWORD = '...dev_secure'; 

const toDevEmail = (email: string): string => {
    const atIndex = email.lastIndexOf('@');
    if (atIndex === -1) return email; 
    return email.substring(0, atIndex) + '+dev_priv' + email.substring(atIndex);
};

export const authService = {
    login: async (email: string, password: string): Promise<User> => {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        const savedMeta = localStorage.getItem(LOCAL_USER_PREFIX + cred.user.uid);
        const meta = savedMeta ? JSON.parse(savedMeta) : {};
        return mapUser(cred.user, meta);
    },

    loginDeveloper: async (inputEmail?: string): Promise<User> => {
        let emailToUse = inputEmail?.trim() || localStorage.getItem(DEV_EMAIL_KEY) || '';
        if (!emailToUse) throw new Error("البريد الإلكتروني للمطور مطلوب.");
        
        const targetEmail = toDevEmail(emailToUse);
        const cred = await signInWithEmailAndPassword(auth, targetEmail, DEV_SECURE_PASSWORD);
        localStorage.setItem(DEV_EMAIL_KEY, emailToUse);
        
        const meta = { isDeveloper: true, username: 'المطور' };
        localStorage.setItem(LOCAL_USER_PREFIX + cred.user.uid, JSON.stringify(meta));
        
        return mapUser(cred.user, meta);
    },

    register: async (username: string, email: string, password: string, confirmPassword: string): Promise<User> => {
        if (password !== confirmPassword) throw new RegistrationError('كلمتا المرور غير متطابقتين.');
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: username });
        
        const meta = { username, isDeveloper: false };
        localStorage.setItem(LOCAL_USER_PREFIX + cred.user.uid, JSON.stringify(meta));
        
        return mapUser(cred.user, meta);
    },
    
    registerDeveloper: async (email: string): Promise<User> => {
        const devEmail = toDevEmail(email);
        const cred = await createUserWithEmailAndPassword(auth, devEmail, DEV_SECURE_PASSWORD);
        const meta = { username: 'المطور', isDeveloper: true };
        localStorage.setItem(LOCAL_USER_PREFIX + cred.user.uid, JSON.stringify(meta));
        localStorage.setItem(DEV_EMAIL_KEY, email);
        return mapUser(cred.user, meta);
    },
    
    // Fix: Updated sendHeartbeat to accept a uid string to resolve "Expected 0 arguments, but got 1" error in App.tsx
    sendHeartbeat: async (_uid: string) => {}, // إيقاف إرسال النبضات لقاعدة البيانات

    logout: async () => {
        await signOut(auth);
    },

    onAuthStateChanged: (callback: (user: User | null) => void) => {
        return onAuthStateChanged(auth, (fbUser) => {
            if (fbUser) {
                const savedMeta = localStorage.getItem(LOCAL_USER_PREFIX + fbUser.uid);
                const meta = savedMeta ? JSON.parse(savedMeta) : {};
                callback(mapUser(fbUser, meta));
            } else {
                callback(null);
            }
        });
    },
    
    getAllUsers: async () => [], // لا يمكن جلب كافة المستخدمين في النظام المحلي
    // Fix: Updated deleteUser to accept a uid string to resolve "Expected 0 arguments, but got 1" error in App.tsx
    deleteUser: async (_uid: string) => {}
};
