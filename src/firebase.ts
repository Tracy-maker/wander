import {initializeApp,type FirebaseApp} from 'firebase/app';
import {getAuth,type Auth} from 'firebase/auth';
import {temporaryModeChosen} from './utils/deviceWorkspaceScope';
const config={apiKey:process.env.REACT_APP_FIREBASE_API_KEY,authDomain:process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,projectId:process.env.REACT_APP_FIREBASE_PROJECT_ID,storageBucket:process.env.REACT_APP_FIREBASE_STORAGE_BUCKET,messagingSenderId:process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID,appId:process.env.REACT_APP_FIREBASE_APP_ID};
export const firebaseConfigured=Boolean(config.apiKey&&config.authDomain&&config.projectId&&config.appId);
let app:FirebaseApp|null=null,auth:Auth|null=null;
if(firebaseConfigured&&!temporaryModeChosen())try{app=initializeApp(config);auth=getAuth(app);}catch{/* An unavailable account service must not crash public pages. The identity gate offers an explicit isolated workspace. */}
export {auth};
export default app;
