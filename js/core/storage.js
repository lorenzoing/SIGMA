// Separate databases prevent mixing demonstration and future pilot records.
const DB_NAMES={demo:'sigma-demo-v1',pilot:'sigma-pilot-v1'};
export function openDB(mode) {
  return new Promise((resolve,reject)=>{
    if(!Object.hasOwn(DB_NAMES,mode)) return reject(new Error('Modo inválido'));
    if(!globalThis.indexedDB) return reject(new Error('IndexedDB no está disponible.'));
    const req=indexedDB.open(DB_NAMES[mode],1);
    req.onupgradeneeded=()=>{const store=req.result.createObjectStore('attempts',{keyPath:'id'});store.createIndex('studentCode','studentCode');};
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error('Cierra otras pestañas de SIGMA.'));
  });
}
export function saveAttempt(db,attempt) {
  return new Promise((resolve,reject)=>{const tx=db.transaction('attempts','readwrite');tx.objectStore('attempts').add(attempt);tx.oncomplete=()=>resolve(attempt);tx.onabort=()=>reject(tx.error??new Error('No se guardó el intento'));tx.onerror=()=>reject(tx.error);});
}
export function getAttempts(db,studentCode) {
  return new Promise((resolve,reject)=>{const req=db.transaction('attempts','readonly').objectStore('attempts').index('studentCode').getAll(studentCode);req.onsuccess=()=>resolve(req.result.sort((a,b)=>a.startedAt.localeCompare(b.startedAt)));req.onerror=()=>reject(req.error);});
}
