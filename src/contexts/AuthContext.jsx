import React,{createContext,useContext,useEffect,useState} from 'react';
import {auth,firebaseConfigured} from '../firebase';
import {createUserWithEmailAndPassword,sendPasswordResetEmail,signInWithEmailAndPassword,signOut,updatePassword,verifyBeforeUpdateEmail,onAuthStateChanged} from 'firebase/auth';
const AuthContext=createContext(null);
export const useAuth=()=>useContext(AuthContext);
function requireAuth(){if(!auth)throw Error('Account services are not configured. Travel tools are still available.');return auth;}
function requireUser(){const user=requireAuth().currentUser;if(!user)throw Error('Please sign in first.');return user;}
export function AuthProvider({children}){
 const [currentUser,setCurrentUser]=useState(null),[loading,setLoading]=useState(Boolean(auth));
 useEffect(()=>{if(!auth)return undefined;return onAuthStateChanged(auth,user=>{setCurrentUser(user);setLoading(false);},()=>{setCurrentUser(null);setLoading(false);});},[]);
 const value={currentUser,loading,configured:firebaseConfigured,signup:(email,password)=>createUserWithEmailAndPassword(requireAuth(),email,password),login:(email,password)=>signInWithEmailAndPassword(requireAuth(),email,password),logout:()=>signOut(requireAuth()),resetPassword:email=>sendPasswordResetEmail(requireAuth(),email),changePassword:password=>updatePassword(requireUser(),password),changeEmail:email=>verifyBeforeUpdateEmail(requireUser(),email)};
 return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
