import React,{createContext,useContext,useEffect,useState} from 'react';
import type { ReactNode } from 'react';
import type { User, UserCredential } from 'firebase/auth';
import {auth,firebaseConfigured} from '../firebase';
import {createUserWithEmailAndPassword,sendPasswordResetEmail,signInWithEmailAndPassword,signOut,updatePassword,verifyBeforeUpdateEmail,onAuthStateChanged} from 'firebase/auth';
type Account = {
 currentUser: User | null;
 loading: boolean;
 configured: boolean;
 signup: (email: string, password: string) => Promise<UserCredential>;
 login: (email: string, password: string) => Promise<UserCredential>;
 logout: () => Promise<void>;
 resetPassword: (email: string) => Promise<void>;
 changePassword: (password: string) => Promise<void>;
 changeEmail: (email: string) => Promise<void>;
};
const AuthContext=createContext<Account | null>(null);
export const useAuth=()=>useContext(AuthContext)!;
function requireAuth(){if(!auth)throw Error('Account services are not configured. Travel tools are still available.');return auth;}
function requireUser(){const user=requireAuth().currentUser;if(!user)throw Error('Please sign in first.');return user;}
export function AuthProvider({children}: {children: ReactNode}){
 const [currentUser,setCurrentUser]=useState<User | null>(null),[loading,setLoading]=useState(Boolean(auth));
 useEffect(()=>{if(!auth)return undefined;return onAuthStateChanged(auth,user=>{setCurrentUser(user);setLoading(false);},()=>{setCurrentUser(null);setLoading(false);});},[]);
 const value: Account={currentUser,loading,configured:firebaseConfigured,signup:(email,password)=>createUserWithEmailAndPassword(requireAuth(),email,password),login:(email,password)=>signInWithEmailAndPassword(requireAuth(),email,password),logout:()=>signOut(requireAuth()),resetPassword:email=>sendPasswordResetEmail(requireAuth(),email),changePassword:password=>updatePassword(requireUser(),password),changeEmail:email=>verifyBeforeUpdateEmail(requireUser(),email)};
 return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
