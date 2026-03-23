const STORAGE_KEY = 'myCounselorLocalDb';
const COLLECTIONS = ['medications', 'reports', 'reportRequests', 'patients', 'doctors', 'prescriptions', 'users'];
const listeners = new Map();

let firebaseDb = null;
let firebaseAuth = null;
let firebaseMode = 'local-storage';
let firebaseInitPromise = null;
let storageSyncBound = false;

function createEmptyStore() {
    return Object.fromEntries(COLLECTIONS.map(name => [name, {}]));
}

function readStore() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return createEmptyStore();
        const parsed = JSON.parse(raw);
        const store = createEmptyStore();
        for (const name of COLLECTIONS) {
            store[name] = parsed?.[name] && typeof parsed[name] === 'object' ? parsed[name] : {};
        }
        return store;
    } catch (error) {
        console.warn('Failed to read local data store, resetting it.', error);
        return createEmptyStore();
    }
}

function writeStore(store) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

function makeId() {
    return `doc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function ensureCollection(store, name) {
    if (!store[name] || typeof store[name] !== 'object') {
        store[name] = {};
    }
    return store[name];
}

function collection(_db, name) {
    return { type: 'collection', name };
}

function doc(_db, collectionName, id) {
    return { type: 'doc', collectionName, id };
}

function where(field, op, value) {
    return { type: 'where', field, op, value };
}

function orderBy(field, direction = 'asc') {
    return { type: 'orderBy', field, direction };
}

function query(base, ...constraints) {
    return {
        type: 'query',
        collectionName: base.name,
        constraints: constraints.filter(Boolean)
    };
}

function normalizeSource(source) {
    if (source?.type === 'query') {
        return {
            collectionName: source.collectionName,
            constraints: source.constraints || []
        };
    }

    if (source?.type === 'collection') {
        return {
            collectionName: source.name,
            constraints: []
        };
    }

    throw new Error('Unsupported data source.');
}

function applyConstraints(records, constraints) {
    let result = [...records];

    for (const constraint of constraints) {
        if (constraint.type === 'where') {
            if (constraint.op !== '==') {
                throw new Error(`Unsupported operator: ${constraint.op}`);
            }
            result = result.filter(item => item?.[constraint.field] === constraint.value);
        } else if (constraint.type === 'orderBy') {
            const direction = constraint.direction === 'desc' ? -1 : 1;
            result.sort((a, b) => {
                const left = a?.[constraint.field];
                const right = b?.[constraint.field];
                if (left === right) return 0;
                if (left == null) return -1 * direction;
                if (right == null) return 1 * direction;
                return left > right ? direction : -direction;
            });
        }
    }

    return result;
}

function makeDocSnapshot(id, data) {
    return {
        id,
        exists: () => data != null,
        data: () => (data == null ? undefined : clone(data))
    };
}

function makeQuerySnapshot(records) {
    const docs = records.map(record => makeDocSnapshot(record.id, record));
    return {
        docs,
        empty: docs.length === 0,
        size: docs.length
    };
}

async function initializeFirebaseIfConfigured() {
    if (firebaseDb) return;
    if (firebaseInitPromise) return firebaseInitPromise;

    firebaseInitPromise = (async () => {
        const config = window.__FIREBASE_CONFIG__;
        if (!config) return;

        try {
            const [{ initializeApp }, firestore, authSdk] = await Promise.all([
                import('https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js'),
                import('https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js'),
                import('https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js')
            ]);

            const app = initializeApp(config);
            firebaseDb = firestore.getFirestore(app);
            firebaseAuth = authSdk.getAuth(app);
            firebaseMode = 'firebase';

            db.mode = firebaseMode;
            db.instance = firebaseDb;
            auth.mode = firebaseMode;
            auth.instance = firebaseAuth;
            auth.sdk = authSdk;

            window.db = db;
            window.auth = auth;
            console.info('Firebase initialized successfully.');
        } catch (error) {
            console.error('Firebase initialization failed. Falling back to local storage.', error);
        }
    })();

    return firebaseInitPromise;
}

function bindStorageSync() {
    if (storageSyncBound || typeof window === 'undefined') return;

    window.addEventListener('storage', event => {
        if (event.key === STORAGE_KEY) {
            COLLECTIONS.forEach(notifyCollection);
        }
    });

    storageSyncBound = true;
}

function notifyCollection(collectionName) {
    const targets = listeners.get(collectionName);
    if (!targets || targets.size === 0) return;

    getDocs(collection(db, collectionName)).then(snapshot => {
        targets.forEach(callback => callback(snapshot));
    }).catch(error => {
        console.error(`Failed to notify listeners for ${collectionName}:`, error);
    });
}

async function getDocs(source) {
    await initializeFirebaseIfConfigured();

    if (firebaseMode === 'firebase') {
        const firestore = await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js');
        const normalized = normalizeSource(source);
        let ref = firestore.collection(firebaseDb, normalized.collectionName);

        if (normalized.constraints.length) {
            const clauses = normalized.constraints.map(constraint => {
                if (constraint.type === 'where') {
                    return firestore.where(constraint.field, constraint.op, constraint.value);
                }
                if (constraint.type === 'orderBy') {
                    return firestore.orderBy(constraint.field, constraint.direction);
                }
                throw new Error(`Unsupported constraint type: ${constraint.type}`);
            });
            ref = firestore.query(ref, ...clauses);
        }

        return await firestore.getDocs(ref);
    }

    const store = readStore();
    const normalized = normalizeSource(source);
    const bucket = ensureCollection(store, normalized.collectionName);
    const records = Object.entries(bucket).map(([id, value]) => ({ id, ...clone(value) }));
    const filtered = applyConstraints(records, normalized.constraints);
    return makeQuerySnapshot(filtered);
}

async function getDoc(docRef) {
    await initializeFirebaseIfConfigured();

    if (firebaseMode === 'firebase') {
        const firestore = await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js');
        return await firestore.getDoc(firestore.doc(firebaseDb, docRef.collectionName, docRef.id));
    }

    const store = readStore();
    const bucket = ensureCollection(store, docRef.collectionName);
    const data = bucket[docRef.id];
    return makeDocSnapshot(docRef.id, data ? { id: docRef.id, ...clone(data) } : null);
}

async function addDoc(collectionRef, data) {
    await initializeFirebaseIfConfigured();

    if (firebaseMode === 'firebase') {
        const firestore = await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js');
        return await firestore.addDoc(firestore.collection(firebaseDb, collectionRef.name), data);
    }

    const store = readStore();
    const bucket = ensureCollection(store, collectionRef.name);
    const id = makeId();
    bucket[id] = clone(data);
    writeStore(store);
    notifyCollection(collectionRef.name);
    return { id };
}

async function setDoc(docRef, data, options = {}) {
    await initializeFirebaseIfConfigured();

    if (firebaseMode === 'firebase') {
        const firestore = await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js');
        return await firestore.setDoc(
            firestore.doc(firebaseDb, docRef.collectionName, docRef.id),
            data,
            options
        );
    }

    const store = readStore();
    const bucket = ensureCollection(store, docRef.collectionName);
    const existing = bucket[docRef.id] || {};
    bucket[docRef.id] = options.merge ? { ...existing, ...clone(data) } : clone(data);
    writeStore(store);
    notifyCollection(docRef.collectionName);
}

async function deleteDoc(docRef) {
    await initializeFirebaseIfConfigured();

    if (firebaseMode === 'firebase') {
        const firestore = await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js');
        return await firestore.deleteDoc(firestore.doc(firebaseDb, docRef.collectionName, docRef.id));
    }

    const store = readStore();
    const bucket = ensureCollection(store, docRef.collectionName);
    delete bucket[docRef.id];
    writeStore(store);
    notifyCollection(docRef.collectionName);
}

function onSnapshot(source, callback) {
    const normalized = normalizeSource(source);
    let cleanup = () => {};
    let disposed = false;

    initializeFirebaseIfConfigured().then(async () => {
        if (disposed) return;

        if (firebaseMode === 'firebase') {
            const firestore = await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js');
            let ref = firestore.collection(firebaseDb, normalized.collectionName);

            if (normalized.constraints.length) {
                const clauses = normalized.constraints.map(constraint => {
                    if (constraint.type === 'where') {
                        return firestore.where(constraint.field, constraint.op, constraint.value);
                    }
                    if (constraint.type === 'orderBy') {
                        return firestore.orderBy(constraint.field, constraint.direction);
                    }
                    throw new Error(`Unsupported constraint type: ${constraint.type}`);
                });
                ref = firestore.query(ref, ...clauses);
            }

            cleanup = firestore.onSnapshot(ref, callback, error => {
                console.error(`Failed to subscribe to ${normalized.collectionName}:`, error);
            });
            return;
        }

        bindStorageSync();

        if (!listeners.has(normalized.collectionName)) {
            listeners.set(normalized.collectionName, new Set());
        }

        const wrapped = async () => {
            const snapshot = await getDocs(source);
            callback(snapshot);
        };

        listeners.get(normalized.collectionName).add(wrapped);
        cleanup = () => {
            listeners.get(normalized.collectionName)?.delete(wrapped);
        };

        wrapped();
    }).catch(error => {
        console.error(`Failed to initialize snapshot listener for ${normalized.collectionName}:`, error);
    });

    return () => {
        disposed = true;
        cleanup();
    };
}

const db = { mode: firebaseMode, instance: firebaseDb };
const auth = { mode: firebaseMode, instance: firebaseAuth };

initializeFirebaseIfConfigured();

window.db = db;
window.auth = auth;

export { db, auth, collection, addDoc, getDocs, getDoc, onSnapshot, doc, setDoc, query, orderBy, deleteDoc, where };
