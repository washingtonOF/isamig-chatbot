import {initializeApp,cert} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
let db;
export function firestore(){
 if(db)return db;
 const raw=process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
 if(!raw)return null;
 const account=JSON.parse(raw);
 if(!account.project_id||!account.client_email||!account.private_key)throw new Error('Firebase configuration invalid');
 if(process.env.FIREBASE_PROJECT_ID!==account.project_id)throw new Error('Firebase project mismatch');
 db=getFirestore(initializeApp({credential:cert(account),projectId:account.project_id},'isamig-chatbot'));
 return db;
}
export async function checkFirestore(){
 const store=firestore();
 if(!store)return {configured:false,reachable:false};
 await store.collection('settings').doc('agent').get();
 return {configured:true,reachable:true};
}
