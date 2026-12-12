export function learningSessionStorage(student) {
    return accountRecordStorage(`sigma-autonomy-v1-${student.mode}-${student.id}`, 'sessions');
}

export function accountRecordStorage(databaseName, storeName) {
    let connection;
    function open() {
        connection ??= new Promise((resolve, reject) => {
            const request = globalThis.indexedDB.open(databaseName, 1);
            request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'id' });
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const db = request.result;
                db.onversionchange = () => { db.close(); connection = undefined; };
                resolve(db);
            };
        }).catch(error => { connection = undefined; throw error; });
        return connection;
    }
    async function list() {
        const db = await open();
        return new Promise((resolve, reject) => {
            const request = db.transaction(storeName).objectStore(storeName).getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }
    async function change(id, mutate) {
        const db = await open();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(storeName, 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.get(id);
            let result, failure;
            transaction.oncomplete = () => resolve(result);
            transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Sesión local no guardada.'));
            request.onsuccess = () => {
                try {
                    result = mutate(request.result);
                    store.put(result);
                } catch (error) {
                    failure = error;
                    transaction.abort();
                }
            };
        });
    }
    return { list, change, close: () => { void connection?.then(db => db.close(), () => {}); } };
}
