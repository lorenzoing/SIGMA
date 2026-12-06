function databaseName(mode, userId) {
  if (!['demo', 'pilot'].includes(mode)) throw new Error('Modo inválido');
  if (typeof userId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(userId)) {
    throw new Error('Identificador de cuenta inválido');
  }
  return `sigma-${mode}-auth-v1-${userId.toLowerCase()}`;
}

function checkAccount(db, mode, userId) {
  if (db.name !== databaseName(mode, userId)) throw new Error('Base local de otra cuenta');
}

// Separate databases isolate authenticated accounts from legacy attempts and other modes.
export function openDB(mode, userId) {
  return new Promise((resolve,reject)=>{
    const name = databaseName(mode, userId);
    if(!globalThis.indexedDB) return reject(new Error('IndexedDB no está disponible.'));
    const req=indexedDB.open(name,1);
    let blocked=false;
    req.onupgradeneeded=()=>{const store=req.result.createObjectStore('attempts',{keyPath:'id'});store.createIndex('studentCode','studentCode');};
    req.onsuccess=()=>{if(blocked)req.result.close();else resolve(req.result);};
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>{blocked=true;reject(new Error('Cierra otras pestañas de SIGMA.'));};
  });
}
function writeAttempts(db, write) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('attempts', 'readwrite');
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('No se guardaron los intentos'));
    try {
      write(transaction.objectStore('attempts'));
    } catch (error) {
      transaction.abort();
      reject(error);
    }
  });
}

export async function saveAttempt(db, attempt) {
  checkAccount(db, attempt.mode, attempt.studentId);
  const pending = { ...attempt, syncStatus: 'pending' };
  await writeAttempts(db, store => store.add(pending));
  return pending;
}

export function cacheRemoteAttempts(db, attempts) {
  if (!attempts.length) return Promise.resolve();
  for (const attempt of attempts) checkAccount(db, attempt.mode, attempt.studentId);
  return writeAttempts(db, store => {
    for (const attempt of attempts) store.put(attempt);
  });
}

export function markAttemptSyncError(db, id) {
  return writeAttempts(db, store => {
    const request = store.get(id);
    request.onsuccess = () => {
      const attempt = request.result;
      // Another tab may have confirmed the same attempt while this request failed.
      if (attempt && attempt.syncStatus !== 'synced') store.put({ ...attempt, syncStatus: 'error' });
    };
  });
}

export function getAttempts(db, student) {
  return new Promise((resolve, reject) => {
    checkAccount(db, student.mode, student.id);
    const request = db.transaction('attempts', 'readonly').objectStore('attempts')
      .index('studentCode').getAll(student.code);
    request.onsuccess = () => resolve(request.result
      .filter(attempt => attempt.mode === student.mode && (!attempt.studentId || attempt.studentId === student.id))
      .map(attempt => ({ ...attempt, syncStatus: attempt.syncStatus ?? 'pending' }))
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id)));
    request.onerror = () => reject(request.error);
  });
}
