import { db, auth, collection, addDoc, getDocs, getDoc, onSnapshot, doc, setDoc, query, orderBy, deleteDoc, where } from './firebase-service.js';

// Application State
const state = {
    currentRole: 'patient',
    isAuthenticated: false,
    user: null,
    medications: [],
    reports: [],
    reportRequests: [],
    overriddenDoctorHtml: '', // admin can inject full markup
    prescriptions: [],
    patients: [],
    editingPrescriptionId: null,
    currentTab: 'overview',
    doctors: [
        { id: 1, name: 'Dr. Aruna Perera', username: 'aruna_perera' },
        { id: 2, name: 'Dr. Sarah Silva', username: 'sarah_silva' },
        { id: 3, name: 'Dr. Nimal Jayawardena', username: 'nimal_j' },
        { id: 4, name: 'Dr. Priya Gunasekara', username: 'priya_g' }
    ],
    selectedDoctorId: null,
    authView: 'login', // login, register-patient, register-doctor
    aiOpen: false,
    aiMessages: [
        {
            role: 'bot',
            content: "Hi, I'm My Counsellor AI. Ask me about your medicines, prescriptions, reports, follow-up care, and simple health questions. I can explain things in a ChatGPT-style conversation, but I can't replace your doctor or handle emergencies."
        }
    ]
};

function persistSession() {
    try {
        const safeUser = state.user ? { ...state.user } : null;
        if (safeUser && safeUser.password) delete safeUser.password;

        const payload = {
            isAuthenticated: state.isAuthenticated,
            user: safeUser,
            currentRole: state.currentRole,
            selectedDoctorId: state.selectedDoctorId
        };
        localStorage.setItem('myCounselorSession', JSON.stringify(payload));
    } catch (err) {
        console.warn('Unable to persist session:', err);
    }
}

function restoreSession() {
    try {
        const stored = localStorage.getItem('myCounselorSession');
        if (!stored) return;
        const payload = JSON.parse(stored);
        if (payload?.isAuthenticated && payload.user) {
            state.isAuthenticated = true;
            state.user = payload.user;
            state.currentRole = payload.currentRole || state.currentRole;
            state.selectedDoctorId = payload.selectedDoctorId || state.selectedDoctorId;
        }
    } catch (err) {
        console.warn('Unable to restore session:', err);
    }
}

function clearSession() {
    try {
        localStorage.removeItem('myCounselorSession');
    } catch (err) {
        console.warn('Unable to clear session:', err);
    }
    state.isAuthenticated = false;
    state.user = null;
    state.selectedDoctorId = null;
}

// Initial Render
window.addEventListener('DOMContentLoaded', () => {
    // Restore any cached session so refresh keeps the user on the same page
    restoreSession();

    // Expose functions to global scope for HTML onclick handlers
    Object.assign(window, {
        switchAuthView, renderAuth, handleRegister, setRole, switchTab, selectDoctor,
        openAdmin, renderAdminPanel, addDoctorProfile, deleteDoctorProfile, saveDoctorHtml,
        resetDoctorHtml, handleLogin, handleLogout, renderDashboard, markTaken,
        handleReportUpload, previewImage, simulatePrescription, editPrescription,
        savePrescription, viewPatientDetails, startEditPatient, savePatientChanges,
        deletePatient, openEditPatientFromTable, toggleAI, sendMessage, askMedicationPrompt, clearPatientChat, closeModal, closeModalById, togglePatientType, addMedRow,
        deletePatientProfile, startEditPatientAdmin, savePatientEditAdmin, startEditDoctor, saveDoctorEdit,
        openRequestReportModal, handleRequestReport, fulfillReportRequest, handleReportReview, saveReportFeedback, deleteReportPermanently
    });

    if (!state.isAuthenticated) {
        renderAuth();
    } else {
        renderDashboard();
    }

    // Initialize Firebase listeners
    initFirebaseSync();
});

async function initFirebaseSync() {
    const collections = ['medications', 'reports', 'reportRequests', 'patients', 'doctors', 'prescriptions'];
    collections.forEach(colName => {
        onSnapshot(collection(db, colName), (snapshot) => {
            state[colName] = snapshot.docs.map(d => ({
                id: d.id,
                ...d.data()
            }));

            // Re-render based on current view
            if (state.isAuthenticated) {
                if (state.currentTab === 'patients' && typeof renderDashboard === 'function') renderDashboard();
                else if (typeof renderDashboard === 'function') renderDashboard();
            }
        });
    });
}


function switchAuthView(view) {
    state.authView = view;
    renderAuth();
}

function renderAuth() {
    const authCard = document.getElementById('auth-card');
    if (!authCard) return;

    if (state.authView === 'login') {
        authCard.innerHTML = `
            <div class="logo">
                <div style="background: var(--primary); width: 40px; height: 40px; border-radius: 12px; color: white;" class="flex-center heart-pulse">
                    <i class="bi bi-heart-pulse-fill"></i>
                </div>
                <span class="logo-text">My Counselor</span>
            </div>

            <h2 style="font-family: 'Outfit', sans-serif; font-size: 1.75rem; margin-bottom: 0.5rem;">Welcome back!</h2>
            <p style="color: var(--secondary); font-size: 0.875rem; margin-bottom: 2rem;">Select your role and enter your credentials.</p>

            <div class="role-selector">
                <button class="role-btn ${state.currentRole === 'patient' ? 'active' : ''}" onclick="setRole('patient')">Patient</button>
                <button class="role-btn ${state.currentRole === 'doctor' ? 'active' : ''}" onclick="setRole('doctor')">Doctor</button>
                <button class="role-btn ${state.currentRole === 'admin' ? 'active' : ''}" onclick="setRole('admin')">Admin</button>
            </div>

            <form id="loginForm" onsubmit="handleLogin(event)">
                ${state.currentRole !== 'admin' ? `
                    <div class="form-group">
                        <label class="form-label">${state.currentRole.charAt(0).toUpperCase() + state.currentRole.slice(1)} ID</label>
                        <input type="text" class="form-input" placeholder="e.g. ${state.currentRole === 'patient' ? 'PT-001' : 'DOC-001'}" value="${state.prefilledId || ''}" required>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Username or Email</label>
                        <input type="text" class="form-input" placeholder="e.g. john_doe or john@example.com" value="${state.prefilledUser || ''}" required>
                    </div>
                ` : `
                    <div class="form-group">
                        <label class="form-label">Email Address</label>
                        <input type="email" class="form-input" placeholder="admin@methmina.com" required>
                    </div>
                `}

                <div class="form-group">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;">
                        <label class="form-label" style="margin-bottom: 0;">Password</label>
                        <a href="#" style="font-size: 0.75rem; color: var(--primary); text-decoration: none; font-weight: 500;">Forgot?</a>
                    </div>
                    <input type="password" class="form-input" placeholder="••••••••" required>
                </div>

                <button type="submit" class="btn btn-primary" style="width: 100%; margin-top: 1rem; padding: 0.875rem;">
                    Sign In
                </button>
            </form>

            <p style="text-align: center; margin-top: 2rem; font-size: 0.875rem; color: var(--secondary);">
                Don't have an account? <a href="#" onclick="switchAuthView('register-patient')" style="color: var(--primary); text-decoration: none; font-weight: 600;">Sign up</a>
            </p>
        `;
    } else if (state.authView === 'register-patient') {
        authCard.innerHTML = `
            <div class="logo">
                <div style="background: var(--primary); width: 40px; height: 40px; border-radius: 12px; color: white;" class="flex-center heart-pulse">
                    <i class="bi bi-heart-pulse-fill"></i>
                </div>
                <span class="logo-text">My Counselor</span>
            </div>

            <h2 style="font-family: 'Outfit', sans-serif; font-size: 1.75rem; margin-bottom: 0.5rem;">Create Patient Account</h2>
            <p style="color: var(--secondary); font-size: 0.875rem; margin-bottom: 2rem;">Join our health community today.</p>

            <div class="role-selector">
                <button class="role-btn active" onclick="switchAuthView('register-patient')">Patient</button>
                <button class="role-btn" onclick="switchAuthView('register-doctor')">Doctor</button>
            </div>

            <form onsubmit="handleRegister(event, 'patient')">
                <div class="form-group">
                    <label class="form-label">Full Name</label>
                    <input type="text" class="form-input" placeholder="John Doe" id="regName" required>
                </div>
                <div class="form-group">
                    <label class="form-label">Username</label>
                    <input type="text" class="form-input" placeholder="john_doe" id="regUsername" required>
                </div>
                <div class="form-group">
                    <label class="form-label">Email Address</label>
                    <input type="email" class="form-input" placeholder="john@example.com" id="regEmail" required>
                </div>
                <div class="form-group">
                    <label class="form-label">Allergies (if any)</label>
                    <textarea class="form-input" placeholder="e.g. Peanuts, Penicillin..." id="regAllergies" rows="2"></textarea>
                </div>
                <div class="form-group">
                    <label class="form-label">Password</label>
                    <input type="password" class="form-input" placeholder="••••••••" required>
                </div>
                <button type="submit" class="btn btn-primary" style="width: 100%; margin-top: 1rem; padding: 0.875rem;">
                    Create Account
                </button>
            </form>

            <p style="text-align: center; margin-top: 2rem; font-size: 0.875rem; color: var(--secondary);">
                Already have an account? <a href="#" onclick="switchAuthView('login')" style="color: var(--primary); text-decoration: none; font-weight: 600;">Sign In</a>
            </p>
        `;
    } else if (state.authView === 'register-doctor') {
        authCard.innerHTML = `
            <div class="logo">
                <div style="background: var(--primary); width: 40px; height: 40px; border-radius: 12px; color: white;" class="flex-center heart-pulse">
                    <i class="bi bi-heart-pulse-fill"></i>
                </div>
                <span class="logo-text">My Counselor</span>
            </div>

            <h2 style="font-family: 'Outfit', sans-serif; font-size: 1.75rem; margin-bottom: 0.5rem;">Doctor Registration</h2>
            <p style="color: var(--secondary); font-size: 0.875rem; margin-bottom: 2rem;">Seamlessly manage your OPD patients and records.</p>

            <div class="role-selector">
                <button class="role-btn" onclick="switchAuthView('register-patient')">Patient</button>
                <button class="role-btn active" onclick="switchAuthView('register-doctor')">Doctor</button>
            </div>

            <form onsubmit="handleRegister(event, 'doctor')">
                <div class="form-group">
                    <label class="form-label">Full Name</label>
                    <input type="text" class="form-input" placeholder="Dr. Jane Smith" id="doctorRegName" required>
                </div>
                <div class="form-group">
                    <label class="form-label">Medical ID / License</label>
                    <input type="text" class="form-input" placeholder="MED-123456" id="doctorRegLicense" required>
                </div>
                <div class="form-group">
                    <label class="form-label">Email Address</label>
                    <input type="email" class="form-input" placeholder="doctor@example.com" id="doctorRegEmail" required>
                </div>
                <div class="form-group">
                    <label class="form-label">Password</label>
                    <input type="password" class="form-input" placeholder="••••••••" required>
                </div>
                <button type="submit" class="btn btn-primary" style="width: 100%; margin-top: 1rem; padding: 0.875rem;">
                    Register as Doctor
                </button>
            </form>

            <p style="text-align: center; margin-top: 2rem; font-size: 0.875rem; color: var(--secondary);">
                Already have an account? <a href="#" onclick="switchAuthView('login')" style="color: var(--primary); text-decoration: none; font-weight: 600;">Sign In</a>
            </p>
        `;
    }
}

async function findUserCredential(identifier) {
    const raw = (identifier || '').trim();
    if (!raw) return null;

    const normalized = raw.toLowerCase();
    const lookups = [
        getDocs(query(collection(db, 'users'), where('username', '==', raw))),
        getDocs(query(collection(db, 'users'), where('username', '==', normalized)))
    ];

    if (normalized.includes('@')) {
        lookups.push(getDocs(query(collection(db, 'users'), where('email', '==', raw))));
        lookups.push(getDocs(query(collection(db, 'users'), where('email', '==', normalized))));
    }

    const results = await Promise.all(lookups);
    for (const snapshot of results) {
        if (!snapshot.empty) {
            return snapshot.docs[0].data();
        }
    }

    return null;
}

async function handleRegister(event, role) {
    event.preventDefault();
    const btn = event.target.querySelector('button[type="submit"]');

    btn.innerHTML = '<i class="bi bi-arrow-repeat spin"></i> Creating Account...';
    btn.disabled = true;

    try {
        if (role === 'patient') {
            const name = document.getElementById('regName').value.trim();
            const username = document.getElementById('regUsername').value.trim();
            const email = document.getElementById('regEmail').value.trim().toLowerCase();
            const allergies = document.getElementById('regAllergies').value.trim();
            const password = event.target.querySelector('input[type="password"]').value;

            const existingUser = await findUserCredential(username) || await findUserCredential(email);
            if (existingUser) {
                throw new Error('That username or email is already registered.');
            }

            const patientData = {
                name,
                username,
                email,
                allergies: allergies || 'None reported',
                password,
                role: 'patient',
                condition: 'Initial Consultation Pending',
                lastVisit: '-',
                createdAt: new Date().toISOString()
            };

            const docRef = await addDoc(collection(db, 'patients'), patientData);
            var patientIdStr = `PT-${docRef.id.substring(0, 5).toUpperCase()}`;
            var registeredUsername = username;

            // Update patient profile with unique ID
            await setDoc(doc(db, 'patients', docRef.id), { uniqueId: patientIdStr }, { merge: true });

            // Also store a reference in a 'users' collection for login
            await setDoc(doc(db, 'users', username), {
                username,
                email,
                password, // Note: In a real app, never store plain text passwords
                role: 'patient',
                refId: docRef.id,
                uniqueId: patientIdStr
            });

            alert(`Welcome, ${name}! Your account has been created.\n\nYour Unique Patient ID is: ${patientIdStr}\nUsername: ${username}\n\nPlease use these credentials to sign in.`);
        } else {
            const name = document.getElementById('doctorRegName').value.trim();
            const license = document.getElementById('doctorRegLicense').value.trim();
            const email = document.getElementById('doctorRegEmail').value.trim().toLowerCase();
            const username = email.split('@')[0];
            const password = event.target.querySelector('input[type="password"]').value;

            const existingUser = await findUserCredential(username) || await findUserCredential(email);
            if (existingUser) {
                throw new Error('That username or email is already registered.');
            }

            const docRef = await addDoc(collection(db, 'doctors'), {
                name,
                license,
                email,
                username,
                password,
                role: 'doctor',
                createdAt: new Date().toISOString()
            });

            var doctorIdStr = `DOC-${docRef.id.substring(0, 5).toUpperCase()}`;
            var registeredUsername = username;

            // Update doctor profile with unique ID
            await setDoc(doc(db, 'doctors', docRef.id), { uniqueId: doctorIdStr }, { merge: true });

            await setDoc(doc(db, 'users', username), {
                username,
                email,
                password,
                role: 'doctor',
                refId: docRef.id,
                uniqueId: doctorIdStr
            });

            alert(`Doctor account created successfully! Please sign in with username: ${username}`);
        }

        state.authView = 'login';
        state.currentRole = role;

        // Save ID and Username to pre-fill login
        if (role === 'patient') {
            state.prefilledId = patientIdStr;
            state.prefilledUser = registeredUsername;
        } else {
            state.prefilledId = doctorIdStr;
            state.prefilledUser = registeredUsername;
        }

        renderAuth();
    } catch (error) {
        console.error("Error registering:", error);
        alert("Registration failed: " + error.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = role === 'patient' ? 'Create Account' : 'Register as Doctor';
    }
}

function setRole(role) {
    state.currentRole = role;
    state.currentTab = 'overview'; // reset tab when changing role

    if (state.isAuthenticated) {
        persistSession();
    }

    if (!state.isAuthenticated) {
        renderAuth();
    } else {
        renderDashboard();
    }
}

function switchTab(tab) {
    state.currentTab = tab;
    renderDashboard();
}

function selectDoctor(id) {
    state.selectedDoctorId = id;
    persistSession();
    renderDashboard();
}

function openAdmin() {
    // prompt doctor for admin password
    const pw = prompt('Enter admin password to continue:');
    if (pw === 'admin123') {
        renderAdminPanel();
    } else {
        alert('Incorrect password.');
    }
}

function renderAdminPanel() {
    // show textarea prefilled with current doctor dashboard HTML (either override or default)
    const content = state.overriddenDoctorHtml || defaultDoctorGrid();
    document.body.innerHTML = `
        <div style="padding:2rem; max-width:800px;">
            <h1>Administrator Panel</h1>
            <p>This area lets you edit the <strong>Doctor Dashboard</strong> markup directly. Be careful!</p>

            <div style="margin-bottom:1rem;">
                <textarea id="doctorEditor" style="width:100%;height:300px;font-family:monospace;">${content.replace(/`/g, '\`')}</textarea>
            </div>
            <button onclick="saveDoctorHtml()" class="btn btn-primary" style="margin-right:1rem;">Save Changes</button>
            <button onclick="resetDoctorHtml()" class="btn btn-outline" style="margin-right:1rem;">Reset to Default</button>
            
            <hr style="margin: 2rem 0; border: none; border-top: 1px solid #e2e8f0;">
            
            <h2>Manage Doctors</h2>
            <div class="card" style="padding: 1.5rem; margin-bottom: 2rem;">
                <div style="display: grid; grid-template-columns: 1fr 1fr auto; gap: 1rem; align-items: flex-end;">
                    <div>
                        <label class="form-label">Doctor Name</label>
                        <input type="text" id="newDocName" class="form-input" placeholder="Dr. Name">
                    </div>
                    <button onclick="addDoctorProfile()" class="btn btn-primary">Add Doctor</button>
                </div>
                
                <table class="data-table" style="margin-top: 1.5rem;">
                    <thead>
                        <tr>
                            <th>Name</th>
                            <th>Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${state.doctors.map(d => `
                            <tr>
                                <td>${d.name}</td>
                                <td>
                                    <div style="display:flex; gap:0.5rem">
                                        <button class="link" onclick="startEditDoctor('${d.id}')">Edit</button>
                                        <button class="link" style="color:red;" onclick="deleteDoctorProfile('${d.id}')">Delete</button>
                                    </div>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>

            <h2>Manage Patients (System Records)</h2>
            <div class="card" style="padding: 1.5rem; margin-bottom: 2rem;">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Patient Name</th>
                            <th>Username</th>
                            <th>Condition</th>
                            <th>Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${state.patients.map(p => `
                            <tr>
                                <td>${p.name}</td>
                                <td>${p.username}</td>
                                <td>${p.condition}</td>
                                <td>
                                    <div style="display:flex; gap:0.5rem">
                                        <button class="link" onclick="startEditPatientAdmin('${p.id}')">Edit</button>
                                        <button class="link" style="color:red;" onclick="deletePatientProfile('${p.id}')">Delete</button>
                                    </div>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>

            <button onclick="(setRole('doctor'), renderDashboard())" class="btn btn-secondary">Preview as Doctor</button>
            <button onclick="handleLogout()" class="btn btn-outline" style="margin-left:2rem;">Logout</button>
        </div>
    `;
}

async function addDoctorProfile() {
    const name = document.getElementById('newDocName').value.trim();
    if (!name) return alert("Fill all fields");

    try {
        await addDoc(collection(db, 'doctors'), {
            name,
            username: name.toLowerCase().replace(/\s+/g, '_'),
            createdAt: new Date().toISOString()
        });
        alert("Doctor profile created in database!");
        if (state.authView === 'admin-standalone') renderAdminPanel();
    } catch (err) {
        console.error("Error adding doctor:", err);
    }
}

async function deleteDoctorProfile(id) {
    if (confirm("PERMANENTLY delete this doctor from the database? This cannot be undone.")) {
        try {
            await deleteDoc(doc(db, 'doctors', id));
            alert("Doctor permanently removed.");
            if (state.authView === 'admin-standalone') renderAdminPanel();
            else renderDashboard();
        } catch (err) {
            console.error("Error deleting doctor:", err);
        }
    }
}

function startEditDoctor(id) {
    const doctor = state.doctors.find(d => d.id === id);
    const newName = prompt("Edit Doctor Name:", doctor.name);

    if (newName) {
        saveDoctorEdit(id, newName);
    }
}

async function saveDoctorEdit(id, name) {
    try {
        await setDoc(doc(db, 'doctors', id), { name }, { merge: true });
        alert("Doctor profile updated.");
        renderDashboard();
    } catch (err) {
        console.error("Error updating doctor:", err);
    }
}

async function deletePatientProfile(id) {
    if (confirm("PERMANENTLY delete this patient from the database? This will remove all their records. This cannot be undone.")) {
        try {
            await deleteDoc(doc(db, 'patients', id));
            alert("Patient permanently removed.");
            renderDashboard();
        } catch (err) {
            console.error("Error deleting patient:", err);
        }
    }
}

function saveDoctorHtml() {
    const txt = document.getElementById('doctorEditor').value;
    state.overriddenDoctorHtml = txt;
    alert('Doctor dashboard updated. Use "Doctor" role to preview.');
}

function resetDoctorHtml() {
    if (confirm('Reset doctor dashboard to default? This will erase any custom HTML.')) {
        state.overriddenDoctorHtml = '';
        renderAdminPanel();
    }
}

async function handleLogin(event) {
    event.preventDefault();
    const btn = event.target.querySelector('button[type="submit"]');
    const inputs = event.target.querySelectorAll('input');

    let identifier, password;
    if (state.currentRole === 'admin') {
        identifier = inputs[0].value;
        password = inputs[1].value;
    } else {
        // inputs[0] is ID, inputs[1] is Username or Email, inputs[2] is Password
        identifier = inputs[1].value.trim();
        password = inputs[2].value;
    }

    btn.innerHTML = '<i class="bi bi-arrow-repeat spin"></i> Signing In...';
    btn.disabled = true;

    try {
        if (state.currentRole === 'admin') {
            if (identifier === 'admin@methmina.com' && password === 'admin123') {
                state.isAuthenticated = true;
                state.user = { name: 'Administrator', role: 'admin' };
                persistSession();
                renderDashboard();
                return;
            }
        }

        const userData = await findUserCredential(identifier);

        if (userData) {
            if (userData.password === password && userData.role === state.currentRole) {
                state.isAuthenticated = true;
                state.user = { ...userData }; // Initialize user object

                // Fetch real name from the respective collection
                const profileCol = userData.role === 'patient' ? 'patients' : 'doctors';
                const profileSnap = await getDocs(query(collection(db, profileCol), where('username', '==', userData.username)));

                if (!profileSnap.empty) {
                    const profileData = profileSnap.docs[0].data();
                    state.user.name = profileData.name;
                    if (userData.role === 'patient' && profileData.doctorUsername) {
                        state.selectedDoctorId = profileData.doctorUsername;
                    }
                }

                persistSession();
                renderDashboard();
                return;
            }
        }

        alert("Invalid credentials or role. Please try again.");
    } catch (error) {
        console.error("Login error:", error);
        alert("Login failed. Check console.");
    } finally {
        btn.disabled = false;
        btn.innerHTML = 'Sign In';
    }
}

function handleLogout() {
    clearSession();
    location.reload(); // Simple way to reset for demo
}

function renderDashboard() {
    if (!state.isAuthenticated) return;

    const mainContent = document.body;
    mainContent.innerHTML = `
        <div class="dashboard-layout">
            <nav class="sidebar">
                <div class="logo" style="padding: 1.5rem; border-bottom: 1px solid #e2e8f0; margin-bottom: 1rem;">
                    <div style="background: var(--primary); width: 32px; height: 32px; border-radius: 8px; color: white;" class="flex-center heart-pulse">
                        <i class="bi bi-heart-pulse-fill"></i>
                    </div>
                    <span class="logo-text">My Counselor</span>
                </div>
                
                <div class="nav-items">
                    ${getNavItems()}
                </div>
                
                <div style="margin-top: auto; padding: 1.5rem;">
                    <button onclick="handleLogout()" class="btn" style="width: 100%; justify-content: flex-start; color: var(--danger);">
                        <i class="bi bi-box-arrow-left"></i> Logout
                    </button>
                </div>
            </nav>
            
            <main class="content-area">
                <header class="top-bar">
                    <div class="fade-in-up" style="animation-delay: 0.1s;">
                        <h2 style="font-family: 'Outfit', sans-serif;">Hello, ${state.user?.name || (state.currentRole.charAt(0).toUpperCase() + state.currentRole.slice(1))}</h2>
                    </div>
                    <div style="display: flex; gap: 1rem; align-items: center;" class="fade-in-up" style="animation-delay: 0.2s;">
                        <div class="flex-center" style="width: 40px; height: 40px; border-radius: 50%; background: #e2e8f0; cursor: pointer;">
                            <i class="bi bi-bell"></i>
                        </div>
                        <div style="width: 40px; height: 40px; border-radius: 50%; background: var(--primary); color: white;" class="flex-center">
                            <i class="bi bi-person"></i>
                        </div>
                    </div>
                </header>
                
                <section class="dashboard-grid fade-in-up" style="animation-delay: 0.3s;">
                    ${getDashboardGrid(state.currentRole)}
                </section>
            </main>
            ${state.currentRole === 'patient' ? renderPatientMedicationAssistant() : ''}
        </div>
    `;

    // Add dashboard styles
    addDashboardStyles();
}

function getNavItems() {
    const roles = {
        patient: [
            { icon: 'grid', label: 'Overview', tab: 'overview' },
            { icon: 'capsule', label: 'Medications', tab: 'medications' },
            { icon: 'file-earmark-medical', label: 'Reports', tab: 'reports' }
        ],
        doctor: [
            { icon: 'grid', label: 'Overview', tab: 'overview' },
            { icon: 'people', label: 'Patients', tab: 'patients' },
            { icon: 'clipboard-plus', label: 'Visits', tab: 'visits' },
            { icon: 'chat-dots', label: 'Messages', tab: 'messages' },
            { icon: 'shield-lock', label: 'Admin', action: 'openAdmin' }
        ],
        admin: [
            { icon: 'shield-check', label: 'System', tab: 'overview' },
            { icon: 'people', label: 'Users', tab: 'users' }
        ]
    };

    return roles[state.currentRole].map(item => `
        <div class="nav-item ${state.currentTab === item.tab ? 'active' : ''}" 
             onclick="${item.action ? `${item.action}()` : `switchTab('${item.tab}')`}">
            <i class="bi bi-${item.icon}"></i>
            <span>${item.label}</span>
        </div>
    `).join('');
}

function getPatientsGrid() {
    const activePatients = state.patients.filter(p => !p.isDeleted && p.doctorUsername === state.user.username);
    return `
        <div class="col-main" style="grid-column: span 2;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2rem;">
                <div class="section-title" style="margin:0;">My Assigned Patients</div>
                <button class="btn btn-primary" onclick="openLinkPatientModal()">
                    <i class="bi bi-person-plus-fill"></i> Link New Patient
                </button>
            </div>
            <div class="card">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Patient Name</th>
                            <th>Clinical Condition</th>
                            <th>Last Visit Date</th>
                            <th>Patient ID</th>
                            <th>Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${activePatients.map(p => `
                            <tr>
                                <td style="font-weight:600;">
                                    ${p.name}
                                    ${p.allergies && p.allergies !== 'None reported' ? `<i class="bi bi-exclamation-triangle-fill" style="color:var(--danger); margin-left:0.5rem;" title="Allergies: ${p.allergies}"></i>` : ''}
                                </td>
                                <td><span class="tag reviewed">${p.condition}</span></td>
                                <td>${p.lastVisit}</td>
                                <td>#PT-00${p.id}</td>
                                <td>
                                    <div style="display:flex; gap:0.5rem">
                                        <button class="link" onclick="viewPatientDetails('${p.id}')">Manage Profile</button>
                                        <button class="link" onclick="openRequestReportModal('${p.uniqueId || p.username || ('PT-00' + p.id)}')">Request Report</button>
                                        <button class="link" onclick="deletePatient('${p.id}')" style="color:var(--danger)">Archive</button>
                                    </div>
                                </td>
                            </tr>
                        `).join('')}
                        ${activePatients.length === 0 ? '<tr><td colspan="5" style="text-align:center; padding:3rem; color:var(--secondary);">No patients linked to your profile yet. Click "Link New Patient" to start.</td></tr>' : ''}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

function getVisitsGrid() {
    const activePatients = state.patients.filter(p => !p.isDeleted && p.doctorUsername === state.user.username);
    return `
        <div class="col-main" style="grid-column: span 2;">
            <div class="section-title">Patient Visit Frequency</div>
            <div class="card">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Patient Name</th>
                            <th>Frequency Track</th>
                            <th>Total Consultations</th>
                            <th>Last Visit</th>
                            <th>Category</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${activePatients.map(p => {
        const prescriptionCount = state.prescriptions.filter(pr => pr.patientUsername === p.username && pr.doctorUsername === state.user.username).length;
        const totalVisits = 1 + prescriptionCount;
        return `
                                <tr>
                                    <td style="font-weight:600;">
                                        ${p.name}
                                        ${p.allergies && p.allergies !== 'None reported' ? `<i class="bi bi-exclamation-triangle-fill" style="color:var(--danger); margin-left:0.5rem;" title="Allergies: ${p.allergies}"></i>` : ''}
                                    </td>
                                    <td>
                                        <div style="display:flex; align-items:center; gap:0.5rem">
                                            <div style="background:var(--primary); width:${Math.min(totalVisits * 20, 100)}px; height:8px; border-radius:4px; opacity:0.8;"></div>
                                        </div>
                                    </td>
                                    <td style="font-weight:700;">${totalVisits} Times</td>
                                    <td>${p.lastVisit}</td>
                                    <td><span class="tag ${totalVisits > 2 ? 'reviewed' : 'pending-review'}">${totalVisits > 2 ? 'Regular' : 'New'}</span></td>
                                </tr>
                            `;
    }).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

// default markup generator for doctors; admin may override by editing textarea in panel
function buildDoctorReportCollections() {
    const doctorUsername = state.user?.username;
    const linkedPatients = state.patients.filter(p => !p.isDeleted && p.doctorUsername === doctorUsername);
    const linkedPatientUsernames = new Set(linkedPatients.map(p => p.username).filter(Boolean));
    const linkedPatientNames = new Set(linkedPatients.map(p => (p.name || '').toLowerCase()).filter(Boolean));
    const linkedPatientIds = new Set(
        linkedPatients.flatMap(p => [p.uniqueId, p.id ? `PT-00${p.id}` : '', p.id ? `#PT-00${p.id}` : '']).filter(Boolean)
    );

    const combinedReports = state.reports
        .filter(report => {
            const reportDoctorUsername = report.doctorUsername || report.doctor || report.assignedDoctorUsername || report.requestedBy || '';
            const reportPatientName = (report.patientName || report.nameOfPatient || '').toLowerCase();
            const reportPatientId = report.patientId || report.uniquePatientId || '';

            return reportDoctorUsername === doctorUsername
                || (report.patientUsername && linkedPatientUsernames.has(report.patientUsername))
                || (reportPatientName && linkedPatientNames.has(reportPatientName))
                || (reportPatientId && linkedPatientIds.has(reportPatientId));
        })
        .map(report => {
            const normalizedStatus = String(report.status || '').trim().toLowerCase();
            const hasImage = Boolean(report.imageUrl || report.fileUrl || report.photoUrl);
            let workflowStatus = 'Pending Review';

            if (normalizedStatus === 'reviewed') {
                workflowStatus = 'Reviewed';
            } else if (normalizedStatus === 'requested' || (report.type === 'report_request' && !hasImage)) {
                workflowStatus = 'Requested';
            } else if (
                normalizedStatus === 'pending review'
                || normalizedStatus === 'submitted'
                || normalizedStatus === 'uploaded'
                || normalizedStatus === 'pending'
                || hasImage
            ) {
                workflowStatus = 'Pending Review';
            }

            return {
                ...report,
                imageUrl: report.imageUrl || report.fileUrl || report.photoUrl || '',
                patientName: report.patientName || report.nameOfPatient || report.patientUsername || 'Patient',
                workflowStatus
            };
        })
        .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));

    return {
        combinedReports
    };
}

function defaultDoctorGrid() {
    const { combinedReports } = buildDoctorReportCollections();
    const pendingReports = combinedReports.filter(r => r.workflowStatus === 'Pending Review' || r.workflowStatus === 'Requested')
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    const viewedReports = combinedReports.filter(r => r.workflowStatus === 'Reviewed').sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    const activePatients = state.patients.filter(p => !p.isDeleted && p.doctorUsername === state.user.username)
        .sort((a, b) => new Date(b.lastVisit) - new Date(a.lastVisit));
    const doctorPrescriptions = state.prescriptions.filter(pr => pr.doctorUsername === state.user.username);

    return `
            <div class="col-main">
                <div style="margin-bottom: 2rem; display: flex; justify-content: space-between; align-items: flex-start;">
                    <div>
                        <h1 style="font-family: 'Outfit', sans-serif; font-size: 1.5rem; color: var(--dark);">Welcome, ${state.user?.name || 'Doctor'}</h1>
                        <p style="color: var(--secondary); font-size: 0.875rem;">OPD Management Dashboard • ${new Date().toLocaleDateString()}</p>
                    </div>
                    <button class="btn btn-primary btn-sm" onclick="openLinkPatientModal()">
                        <i class="bi bi-person-plus-fill"></i> Add Patient
                    </button>
                </div>
                <div class="stats-row">
                    <div class="card stat-card" style="border-bottom: 3px solid var(--primary);">
                        <span class="label">My Patients</span>
                        <h4 class="value">${activePatients.length}</h4>
                    </div>
                    <div class="card stat-card" style="border-bottom: 3px solid var(--warning);">
                        <span class="label">To be Viewed / Requested</span>
                        <h4 class="value" id="docPendingReports">${pendingReports.length}</h4>
                    </div>
                    <div class="card stat-card" style="border-bottom: 3px solid var(--success);">
                        <span class="label">Reports Viewed</span>
                        <h4 class="value">${viewedReports.length}</h4>
                    </div>
                </div>

                <div class="section-title">My Recent Patients</div>
                <div class="card" style="margin-bottom: 2.5rem;">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Patient Name</th>
                                <th>Condition</th>
                                <th>Last Visit</th>
                                <th>Action</th>
                            </tr>
                        </thead>
                        <tbody id="patientTableBody">
                            ${activePatients.length > 0 ?
            activePatients.slice(0, 5).map(p => `
                                    <tr>
                                        <td>
                                            <div style="font-weight:600; color:var(--dark);">${p.name}</div>
                                            <div style="font-size:0.7rem; color:var(--secondary);">ID: ${p.uniqueId || ('PT-00' + p.id)}</div>
                                            ${p.allergies && p.allergies !== 'None reported' ? `<span style="font-size:0.65rem; color:var(--danger); font-weight:700;"><i class="bi bi-exclamation-triangle-fill"></i> ${p.allergies}</span>` : ''}
                                        </td>
                                        <td><span class="tag reviewed" style="font-size:0.7rem;">${p.condition}</span></td>
                                        <td>${p.lastVisit}</td>
                                        <td>
                                            <div style="display:flex; gap:0.5rem">
                                                <button class="link" onclick="viewPatientDetails('${p.id}')">Profile</button>
                                                <button class="link" onclick="openEditPatientFromTable('${p.id}')">Edit</button>
                                                <button class="link" onclick="openRequestReportModal('${p.uniqueId || p.username || ('PT-00' + p.id)}')">Request</button>
                                                <button class="link" style="color:red;" onclick="deletePatientProfile('${p.id}')">Delete</button>
                                            </div>
                                        </td>
                                    </tr>
                                `).join('') :
            '<tr><td colspan="4" style="text-align:center; padding:3rem; color:var(--secondary);">No patients linked to your profile yet. Click "Add Patient" to start.</td></tr>'
        }
                        </tbody>
                    </table>
                    
                    ${activePatients.length > 5 ? `
                        <div style="padding: 1rem; border-top: 1px solid #f1f5f9; text-align: center;">
                            <button class="link" onclick="switchTab('patients')">View All My Patients (${activePatients.length}) <i class="bi bi-arrow-right"></i></button>
                        </div>
                    ` : ''}
                </div>
            </div>
            
            <div class="col-side">
                <div class="section-title">Quick Actions</div>
                <div style="display:flex; flex-direction:column; gap:1rem; margin-bottom: 2rem;">
                    <button class="btn btn-primary" style="width: 100%;" onclick="simulatePrescription()">
                        <i class="bi bi-plus-lg"></i> New Prescription
                    </button>
                    <button class="btn btn-outline" style="width: 100%;" onclick="openRequestReportModal()">
                        <i class="bi bi-file-earmark-medical"></i> Request Report
                    </button>
                </div>

                <div class="section-title">Pending & Requested <span class="tag pending-review" style="margin-left:0.5rem; font-size:0.6rem;">${pendingReports.length}</span></div>
                <div class="task-list" style="margin-bottom: 2rem;">
                    ${pendingReports.slice(0, 8).map(report => `
                        <div class="card task-item" style="border-left: 4px solid var(--warning); background: #fffcf0; margin-bottom: 0.5rem; padding: 0.75rem;">
                            <div style="flex:1">
                                <div style="font-weight:600; font-size: 0.8rem; color: var(--dark);">${report.name}</div>
                                <div style="font-size: 0.7rem; color: var(--secondary);">${report.patientName} • ${report.date}</div>
                                <div style="font-size: 0.65rem; color: ${report.workflowStatus === 'Requested' ? '#854d0e' : '#b44d12'}; font-weight: 500; margin-top: 0.25rem;">
                                    ${report.workflowStatus === 'Requested' ? '<i class="bi bi-clock"></i> Waiting for Patient' : '<i class="bi bi-exclamation-circle"></i> Ready to Review'}
                                </div>
                            </div>
                            <div style="display:flex; flex-direction:column; gap:0.4rem; align-items:flex-end;">
                                ${report.workflowStatus === 'Pending Review' ? `
                                    <button class="btn btn-primary btn-sm" style="font-size: 0.65rem; padding: 0.25rem 0.6rem;" onclick="handleReportReview('${report.id}', '${state.patients.find(p => p.username === report.patientUsername)?.id}')">Review</button>
                                ` : `
                                    <button class="btn btn-outline btn-sm" style="font-size: 0.65rem; padding: 0.25rem 0.6rem; opacity: 0.6;" disabled>Sent</button>
                                `}
                                <button class="btn btn-sm" style="font-size: 0.65rem; padding: 0.25rem 0.6rem; background:#fee2e2; color:#991b1b; border:none;" onclick="deleteReportPermanently('${report.id}')">Delete</button>
                            </div>
                        </div>
                    `).join('')}
                    ${pendingReports.length === 0 ? '<p style="text-align:center; color:var(--secondary); font-size:0.8rem; padding:1rem;">All caught up!</p>' : ''}
                </div>

                <div class="section-title">Recently Viewed Reports</div>
                <div class="task-list" style="margin-bottom: 2rem;">
                    ${viewedReports.slice(0, 5).map(report => `
                        <div class="card task-item" style="border-left: 4px solid var(--success); background: #f0fdf4; margin-bottom: 0.5rem; padding: 0.75rem;">
                            <div style="flex:1">
                                <div style="font-weight:600; font-size: 0.8rem; color: var(--dark);">${report.name}</div>
                                <div style="font-size: 0.7rem; color: var(--secondary);">${report.patientName} • ${report.date}</div>
                                ${report.doctorFeedback ? `<div style="font-size: 0.65rem; color: #166534; font-style: italic; margin-top:0.25rem;">"${report.doctorFeedback.substring(0, 40)}${report.doctorFeedback.length > 40 ? '...' : ''}"</div>` : ''}
                            </div>
                            <button class="link" onclick="previewImage('${report.imageUrl}', '${report.id}')" style="font-size: 0.75rem;"><i class="bi bi-eye"></i></button>
                        </div>
                    `).join('')}
                    ${viewedReports.length === 0 ? '<p style="text-align:center; color:var(--secondary); font-size:0.8rem; padding:1rem;">No reports reviewed yet.</p>' : ''}
                </div>

                <div class="section-title">Recent Prescriptions</div>
                <div class="task-list">
                    ${doctorPrescriptions.slice(0, 5).map(presc => `
                        <div class="card task-item" style="border-left: 4px solid var(--primary); margin-bottom: 0.5rem; padding: 0.75rem;">
                            <div style="flex:1">
                                <div style="font-weight:600; font-size: 0.8rem;">To: ${presc.patient}</div>
                                <div style="font-size: 0.7rem; color: var(--secondary);">${presc.medications.length} meds • ${presc.date}</div>
                            </div>
                            <button class="link" onclick="editPrescription('${presc.id}')" style="font-size: 0.75rem;"><i class="bi bi-pencil"></i></button>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
}

function getPatientDoctorOptions() {
    const patientUsername = state.user?.username;
    if (!patientUsername) return [];

    const linkedDoctorUsernames = new Set([
        ...state.prescriptions
            .filter(pr => pr.patientUsername === patientUsername)
            .map(pr => pr.doctorUsername),
        ...state.medications
            .filter(m => m.patientUsername === patientUsername)
            .map(m => m.doctorUsername),
        ...state.reports
            .filter(r => r.patientUsername === patientUsername)
            .map(r => r.doctorUsername),
        ...state.patients
            .filter(p => p.username === patientUsername)
            .map(p => p.doctorUsername),
        state.selectedDoctorId
    ].filter(Boolean));

    return state.doctors.filter(d => linkedDoctorUsernames.has(d.username));
}

function getPreferredPatientDoctorId(doctorOptions = getPatientDoctorOptions()) {
    const patientUsername = state.user?.username;
    if (!patientUsername) return null;

    const availableDoctorIds = new Set(doctorOptions.map(d => d.username));

    if (state.selectedDoctorId && availableDoctorIds.has(state.selectedDoctorId)) {
        return state.selectedDoctorId;
    }

    const latestPrescriptionDoctor = state.prescriptions
        .filter(pr => pr.patientUsername === patientUsername && availableDoctorIds.has(pr.doctorUsername))
        .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0))[0]?.doctorUsername;
    if (latestPrescriptionDoctor) return latestPrescriptionDoctor;

    const latestMedicationDoctor = state.medications
        .filter(m => m.patientUsername === patientUsername && availableDoctorIds.has(m.doctorUsername))
        .sort((a, b) => new Date(b.timestamp || b.createdAt || 0) - new Date(a.timestamp || a.createdAt || 0))[0]?.doctorUsername;
    if (latestMedicationDoctor) return latestMedicationDoctor;

    const linkedDoctorFromProfile = state.patients.find(p => p.username === patientUsername && availableDoctorIds.has(p.doctorUsername))?.doctorUsername;
    if (linkedDoctorFromProfile) return linkedDoctorFromProfile;

    return doctorOptions[0]?.username || null;
}

async function resolvePatientReportDoctorId() {
    const patientUsername = state.user?.username;
    if (!patientUsername) return null;

    if (state.selectedDoctorId) return state.selectedDoctorId;

    const latestPrescriptionDoctor = state.prescriptions
        .filter(pr => pr.patientUsername === patientUsername && pr.doctorUsername)
        .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0))[0]?.doctorUsername;
    if (latestPrescriptionDoctor) return latestPrescriptionDoctor;

    const latestMedicationDoctor = state.medications
        .filter(m => m.patientUsername === patientUsername && m.doctorUsername)
        .sort((a, b) => new Date(b.timestamp || b.createdAt || 0) - new Date(a.timestamp || a.createdAt || 0))[0]?.doctorUsername;
    if (latestMedicationDoctor) return latestMedicationDoctor;

    const linkedDoctorFromProfile = state.patients.find(p => p.username === patientUsername && p.doctorUsername)?.doctorUsername;
    if (linkedDoctorFromProfile) return linkedDoctorFromProfile;

    const reportDoctor = state.reports
        .filter(r => r.patientUsername === patientUsername && r.doctorUsername)
        .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0))[0]?.doctorUsername;
    if (reportDoctor) return reportDoctor;

    try {
        const patientSnap = await getDocs(query(collection(db, 'patients'), where('username', '==', patientUsername)));
        if (!patientSnap.empty) {
            const fetchedDoctorUsername = patientSnap.docs[0].data()?.doctorUsername;
            if (fetchedDoctorUsername) return fetchedDoctorUsername;
        }
    } catch (err) {
        console.error("Error resolving patient report doctor from Firestore:", err);
    }

    return null;
}

function getDashboardGrid(role = state.currentRole) {
    if (role === 'doctor' && state.overriddenDoctorHtml) {
        return state.overriddenDoctorHtml;
    }

    if (role === 'patient') {
        const activeTab = state.currentTab;
        const myDoctors = getPatientDoctorOptions();
        const preferredDoctorId = getPreferredPatientDoctorId(myDoctors);
        let selectedDoc = state.doctors.find(d => d.username === preferredDoctorId);

        if (preferredDoctorId && state.selectedDoctorId !== preferredDoctorId) {
            state.selectedDoctorId = preferredDoctorId;
            persistSession();
        }

        if (activeTab === 'medications') {
            const userMeds = state.medications.filter(m =>
                m.patientUsername === state.user?.username &&
                m.doctorUsername === preferredDoctorId
            );
            return `
                <div class="col-main">
                    <div class="section-title">My Medications</div>
                    <div class="medication-list" id="medsList">
                        ${userMeds.length > 0 ? userMeds.map(med => `
                            <div class="card med-item" id="med-${med.id}">
                                <div class="med-info">
                                    <div class="med-icon"><i class="bi bi-capsule"></i></div>
                                    <div>
                                        <h5>${med.name} - ${med.dosage || med.dose}</h5>
                                        <span>
                                            ${med.time ? `${med.time} • ` : ''}${med.frequency || med.freq}
                                            ${med.morning || med.evening || med.night ? ` • [${[med.morning ? 'Morn' : '', med.evening ? 'Eve' : '', med.night ? 'Night' : ''].filter(Boolean).join('/')}]` : ''}
                                            ${med.meal && med.meal !== 'any' ? ` • ${med.meal.charAt(0).toUpperCase() + med.meal.slice(1)} Meals` : ''}
                                        </span>
                                    </div>
                                </div>
                                <button class="btn btn-outline" ${med.status === 'taken' ? 'disabled' : ''} onclick="markTaken('${med.id}')">${med.status === 'taken' ? 'Taken' : 'Mark as Taken'}</button>
                            </div>
                        `).join('') : '<p style="text-align:center; padding:2rem; color:var(--secondary);">No medications assigned yet.</p>'}
                    </div>
                </div>
                <div class="col-side"></div>
            `;
        }

        // default patient overview
        return `
            <div class="col-main" style="grid-column: span 2; margin-bottom: 2rem;">
                <div class="card" style="padding: 1.5rem; background: #f8fafc; border: 1.5px solid var(--primary); display: flex; align-items: center; justify-content: space-between;">
                    <div style="display: flex; align-items: center; gap: 1.5rem;">
                        <div style="width: 60px; height: 60px; border-radius: 50%; background: var(--primary); color: white; display: flex; align-items: center; justify-content: center; font-size: 1.5rem;">
                            <i class="bi bi-person-badge"></i>
                        </div>
                        <div>
                            <p style="margin: 0; font-size: 0.875rem; color: var(--secondary);">Consulting Doctor</p>
                            <h4 style="margin: 0; font-family: 'Outfit';">${selectedDoc?.name || 'Select a Doctor'}</h4>
                        </div>
                    </div>
                    <div>
                        <label class="form-label" style="font-size: 0.75rem;">Switch Doctor View</label>
                        <select class="form-input" style="width: 250px;" onchange="selectDoctor(this.value)">
                            <option value="" ${!preferredDoctorId ? 'selected' : ''}>-- Select a Doctor --</option>
                            ${myDoctors.length > 0
                ? myDoctors.map(d => `<option value="${d.username}" ${d.username === preferredDoctorId ? 'selected' : ''}>${d.name}</option>`).join('')
                : ''
            }
                        </select>
                        <p style="font-size: 0.65rem; color: var(--secondary); margin-top: 0.25rem;">Doctors from your prescriptions, reports, medications, and linked care team appear here.</p>
                    </div>
                </div>
            </div>

            <div class="col-main">
                <div class="card status-banner" style="background: linear-gradient(135deg, var(--primary), var(--primary-hover)); color: white;">
                    <h3>Welcome back!</h3>
                    <p>Consulting with <b>${selectedDoc?.name || 'your care team'}</b> for your health updates.</p>
                </div>
                
                <div class="stats-row">
                    <div class="card stat-card">
                        <span class="label">My Medications</span>
                        <h4 class="value">${state.medications.filter(m => m.patientUsername === state.user?.username && m.doctorUsername === preferredDoctorId).length}</h4>
                    </div>
                    <div class="card stat-card">
                        <span class="label">Consultations</span>
                        <h4 class="value">${state.prescriptions.filter(pr => pr.patientUsername === state.user?.username && pr.doctorUsername === preferredDoctorId).length}</h4>
                    </div>
                    <div class="card stat-card">
                        <span class="label">Medical Reports</span>
                        <h4 class="value">${state.reports.filter(r => r.patientUsername === state.user?.username && r.doctorUsername === preferredDoctorId).length}</h4>
                    </div>
                </div>

                <div class="section-title">Medication Reminders</div>
                <div class="medication-list" id="medsList" style="margin-bottom: 2.5rem;">
                    ${state.medications.filter(m => m.patientUsername === state.user?.username && m.doctorUsername === preferredDoctorId).map(med => `
                        <div class="card med-item" id="med-${med.id}">
                            <div class="med-info">
                                <div class="med-icon"><i class="bi bi-capsule"></i></div>
                                <div>
                                    <h5>${med.name} - ${med.dosage}</h5>
                                    <span>
                                        ${med.time ? `${med.time} • ` : ''}${med.frequency}
                                        ${med.morning || med.evening || med.night ? ` • [${[med.morning ? 'Morn' : '', med.evening ? 'Eve' : '', med.night ? 'Night' : ''].filter(Boolean).join('/')}]` : ''}
                                        ${med.meal && med.meal !== 'any' ? ` • ${med.meal.charAt(0).toUpperCase() + med.meal.slice(1)} Meals` : ''}
                                    </span>
                                </div>
                            </div>
                            <button class="btn btn-outline" onclick="markTaken('${med.id}')">Mark as Taken</button>
                        </div>
                    `).join('')}
                    ${state.medications.filter(m => m.patientUsername === state.user?.username && m.doctorUsername === preferredDoctorId).length === 0 ? '<p style="text-align:center; padding:1.5rem; color:var(--secondary); background:#f8fafc; border-radius:12px;">No active medications from this doctor.</p>' : ''}
                </div>

                <div class="section-title">My Prescriptions</div>
                <div class="prescription-list" style="display: flex; flex-direction: column; gap: 1rem;">
                    ${state.prescriptions.filter(pr => pr.patientUsername === state.user?.username && pr.doctorUsername === preferredDoctorId)
                .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
                .map(pr => `
                        <div class="card" style="padding: 1.25rem; border-left: 4px solid var(--primary); display: flex; justify-content: space-between; align-items: center;">
                            <div>
                                <h5 style="margin:0; font-family:'Outfit'; font-size: 1rem;">Prescription issued on ${pr.date}</h5>
                                <p style="margin:0.25rem 0 0 0; font-size:0.875rem; color:var(--secondary);">Contains ${pr.medications.length} medications and clinical advice.</p>
                            </div>
                            <button class="btn btn-secondary btn-sm" onclick="viewPatientDetails('${state.patients.find(p => p.username === state.user?.username)?.id}')">
                                <i class="bi bi-eye"></i> View Details
                            </button>
                        </div>
                    `).join('')}
                    ${state.prescriptions.filter(pr => pr.patientUsername === state.user?.username && pr.doctorUsername === preferredDoctorId).length === 0 ? '<p style="text-align:center; padding:1.5rem; color:var(--secondary); background:#f8fafc; border-radius:12px;">No official prescriptions found from this doctor.</p>' : ''}
                </div>
            </div>

            <div class="col-side">
                ${state.reports.filter(r => r.patientUsername === state.user?.username && r.doctorUsername === preferredDoctorId && r.status === 'Requested').length > 0 ? `
                <div class="section-title">Requested Reports</div>
                <div style="display: flex; flex-direction: column; gap: 0.75rem; margin-bottom: 2rem;">
                    ${state.reports.filter(r => r.patientUsername === state.user?.username && r.doctorUsername === preferredDoctorId && r.status === 'Requested').map(report => `
                        <div class="card report-item" style="padding: 1rem; border-left: 4px solid var(--warning);">
                            <div style="font-weight: 600; font-size: 0.875rem; margin-bottom: 0.25rem;">${report.name}</div>
                            <div class="date" style="font-size: 0.75rem; color: var(--secondary); margin-bottom: 0.75rem;">Requested on ${report.date}</div>
                            <button class="btn btn-primary btn-sm" style="width: 100%; font-size: 0.75rem; padding: 0.5rem; color: white;" onclick="initiateFulfillRequest('${report.id}')">
                                <i class="bi bi-cloud-arrow-up"></i> Submit
                            </button>
                        </div>
                    `).join('')}
                </div>
                ` : ''}

                <div class="section-title" style="margin-top: 2rem;">Recent Reports</div>
                <div class="report-list" id="reportsList" style="display: flex; flex-direction: column; gap: 0.75rem;">
                    ${state.reports.filter(r => r.patientUsername === state.user?.username && r.doctorUsername === preferredDoctorId && r.status !== 'Requested').map(report => `
                        <div class="card report-item" style="padding: 0.75rem;">
                            <div style="display: flex; gap: 1rem; align-items: center;">
                                <div style="width: 40px; height: 40px; border-radius: 8px; background: #f1f5f9; display: flex; align-items: center; justify-content: center; overflow: hidden;">
                                    ${report.imageUrl ? `<img src="${report.imageUrl}" style="width: 100%; height: 100%; object-fit: cover;">` : `<i class="bi bi-file-earmark-medical" style="color: var(--primary);"></i>`}
                                </div>
                                <div style="flex: 1;">
                                    <div style="display: flex; justify-content: space-between; align-items: center;">
                                        <span style="font-weight: 600; font-size: 0.875rem;">${report.name}</span>
                                        <span class="tag ${report.status.toLowerCase().replace(' ', '-')}">${report.status}</span>
                                    </div>
                                    <div class="date" style="font-size: 0.75rem; color: var(--secondary); margin-bottom: 0.25rem;">${report.date}</div>
                                    ${report.doctorFeedback ? `<div style="font-size: 0.75rem; background: #f0fdf4; border-left: 3px solid #22c55e; padding: 0.5rem; margin-top: 0.5rem; border-radius: 4px;"><strong>Doctor's Notes:</strong> ${report.doctorFeedback}</div>` : ''}
                                </div>
                            </div>
                            ${report.imageUrl ? `
                                <button class="link" style="font-size: 0.7rem; margin-top: 0.5rem; width: 100%; text-align: right;" onclick="previewImage('${report.imageUrl}', '${report.id}')">View Full Image</button>
                            ` : ''}
                        </div>
                    `).sort((a, b) => b.id - a.id).join('')}
                </div>
            </div>
        `;
    } else if (role === 'doctor') {
        if (state.currentTab === 'patients') return getPatientsGrid();
        if (state.currentTab === 'visits') return getVisitsGrid();
        return defaultDoctorGrid();
    } else if (role === 'admin') {
        const content = state.overriddenDoctorHtml || defaultDoctorGrid();
        return `
            <div class="col-main" style="grid-column: span 2;">
                <div class="section-title">System Administration</div>
                <div class="card" style="padding: 2rem; margin-bottom: 2rem;">
                    <h3>Welcome, Administrator</h3>
                    <p style="color: var(--secondary); margin-bottom: 2rem;">Overview of the healthcare management system.</p>
                    
                    <div class="stats-row">
                        <div class="card stat-card" style="background: #f1f5f9;">
                            <span class="label">Total Doctors</span>
                            <h4 class="value">${state.doctors.length}</h4>
                        </div>
                        <div class="card stat-card" style="background: #f1f5f9;">
                            <span class="label">Total Patients</span>
                            <h4 class="value">${state.patients.length}</h4>
                        </div>
                        <div class="card stat-card" style="background: #f1f5f9;">
                            <span class="label">System Status</span>
                            <h4 class="value text-success">Active</h4>
                        </div>
                    </div>

                    <div style="margin-top: 3rem;">
                        <h4>Quick Actions</h4>
                        <div style="display: flex; gap: 1rem; margin-top: 1rem;">
                            <button onclick="openAdmin()" class="btn btn-primary"><i class="bi bi-pencil-square"></i> Edit Dashboard Markup</button>
                            <button onclick="switchTab('overview')" class="btn ${state.currentTab === 'overview' ? 'btn-primary' : 'btn-outline'}"><i class="bi bi-grid"></i> Overview</button>
                            <button onclick="switchTab('patients')" class="btn ${state.currentTab === 'patients' ? 'btn-primary' : 'btn-outline'}"><i class="bi bi-people"></i> Manage Patients</button>
                        </div>
                    </div>
                </div>

                ${state.currentTab === 'patients' ? `
                    <div class="section-title">Patient Management (Permanent Controls)</div>
                    ${getAdminPatientList()}
                ` : `
                    <div class="section-title">Doctor Management</div>
                    ${getAdminDoctorList()}
                `}
            </div>
        `;
    }
}

function getAdminDoctorList() {
    return `
        <div class="card" style="padding: 1.5rem;">
            <div style="display: grid; grid-template-columns: 1fr auto; gap: 1rem; align-items: flex-end; margin-bottom: 2rem;">
                <div>
                    <label class="form-label">Doctor Name</label>
                    <input type="text" id="newDocName" class="form-input" placeholder="Dr. Name">
                </div>
                <button onclick="addDoctorProfile()" class="btn btn-primary">Add Doctor</button>
            </div>
            
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Name</th>
                        <th>Actions</th>
                    </tr>
                </thead>
                <tbody>
                    ${state.doctors.map(d => `
                        <tr>
                            <td style="font-weight:600;">${d.name}</td>
                            <td>
                                <div style="display:flex; gap:0.5rem">
                                    <button class="link" onclick="startEditDoctor('${d.id}')">Edit</button>
                                    <button class="link" style="color:red;" onclick="deleteDoctorProfile('${d.id}')">Delete</button>
                                </div>
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
    `;
}

function getAdminPatientList() {
    return `
        <div class="card" style="padding: 1.5rem;">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Patient Name</th>
                        <th>Condition</th>
                        <th>Username</th>
                        <th>Actions</th>
                    </tr>
                </thead>
                <tbody>
                    ${state.patients.map(p => `
                        <tr>
                            <td style="font-weight:600;">
                                ${p.name} ${p.isDeleted ? '<span style="color:var(--secondary); font-size:0.7rem;">(Archived)</span>' : ''}
                            </td>
                            <td><span class="tag ${p.isDeleted ? 'pending-review' : 'reviewed'}">${p.condition}</span></td>
                            <td>${p.username}</td>
                            <td>
                                <div style="display:flex; gap:0.5rem">
                                    <button class="link" onclick="startEditPatientAdmin('${p.id}')">Edit</button>
                                    <button class="link" style="color:red;" onclick="deletePatientProfile('${p.id}')">Permanent Delete</button>
                                </div>
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
    `;
}

function startEditPatientAdmin(id) {
    const patient = state.patients.find(p => p.id === id);
    const newName = prompt("Edit Patient Name:", patient.name);
    const newCondition = prompt("Edit Condition:", patient.condition);

    if (newName && newCondition) {
        savePatientEditAdmin(id, newName, newCondition);
    }
}

async function savePatientEditAdmin(id, name, condition) {
    try {
        await setDoc(doc(db, 'patients', id), { name, condition }, { merge: true });
        alert("Patient profile updated.");
        renderDashboard();
    } catch (err) {
        console.error("Error updating patient:", err);
    }
}

async function markTaken(id) {
    try {
        const medRef = doc(db, 'medications', id);
        await setDoc(medRef, { status: 'taken', lastUpdate: new Date().toISOString() }, { merge: true });

        const item = document.getElementById(`med-${id}`);
        if (item) {
            item.style.opacity = '0.5';
            const btn = item.querySelector('button');
            if (btn) {
                btn.innerText = 'Taken';
                btn.disabled = true;
            }
            const icon = item.querySelector('.med-icon');
            if (icon) {
                icon.style.background = '#dcfce7';
                icon.style.color = '#166534';
            }
        }
    } catch (err) {
        console.error("Error marking taken:", err);
    }
}

function findLatestRequestedReportForPatientDoctor(patientUsername, doctorUsername) {
    return state.reports
        .filter(report =>
            report.patientUsername === patientUsername &&
            report.doctorUsername === doctorUsername &&
            report.status === 'Requested'
        )
        .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0))[0] || null;
}

async function handleReportUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async function (e) {
        try {
            const targetDoctorId = await resolvePatientReportDoctorId();
            if (!targetDoctorId) {
                alert("Please link or select a doctor before submitting a report.");
                event.target.value = '';
                return;
            }

            const imageUrl = e.target.result;
            const matchedRequest = findLatestRequestedReportForPatientDoctor(state.user.username, targetDoctorId);
            const reportPayload = {
                name: matchedRequest?.name || file.name.split('.')[0] || 'Medical Report',
                patientUsername: state.user.username,
                patientName: state.user.name,
                doctorUsername: targetDoctorId,
                date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                status: 'Pending Review',
                imageUrl: imageUrl,
                timestamp: new Date().toISOString()
            };

            if (matchedRequest) {
                await setDoc(doc(db, 'reports', matchedRequest.id), reportPayload, { merge: true });

                const linkedRequest = state.reportRequests.find(
                    request => request.reportId === matchedRequest.id || request.id === matchedRequest.id
                );
                if (linkedRequest) {
                    await setDoc(doc(db, 'reportRequests', linkedRequest.id), {
                        ...reportPayload,
                        reportId: matchedRequest.id,
                        status: 'Pending Review'
                    }, { merge: true });
                }
            } else {
                await addDoc(collection(db, 'reports'), reportPayload);
            }
            state.selectedDoctorId = targetDoctorId;
            persistSession();

            // AI Feedback
            const aiPanel = document.getElementById('aiPanel');
            if (aiPanel && !state.aiOpen) toggleAI(true);

            const messages = document.getElementById('aiMessages');
            if (messages) {
                messages.innerHTML += `<div class="msg bot">I've received your report image "${reportPayload.name}". I've saved it to your records and alerted your doctor. I'm performing an initial scan...</div>`;
                messages.scrollTop = messages.scrollHeight;
            }
        } catch (err) {
            console.error("Error uploading report:", err);
            alert("Failed to save report to database.");
        }
    };
    reader.readAsDataURL(file);
}

function previewImage(url, reportId = null) {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'imagePreviewModal';
    modal.style.zIndex = '3000';
    modal.onclick = (e) => { if (e.target === modal) modal.remove(); };

    // Check if there is an existing report matching the ID
    let report = null;
    if (reportId) {
        report = state.reports.find(r => r.id === reportId);
    }

    const isDoctor = state.currentRole === 'doctor';

    modal.innerHTML = `
        <div class="modal-card" style="max-width: 90vw; background: white; border-radius: 12px; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.5);">
            <div style="padding: 1rem; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; background: #f8fafc;">
                <h3 style="margin: 0; font-size: 1.1rem; color: var(--dark); font-family: 'Outfit';">Report Image Preview</h3>
                <button onclick="document.getElementById('imagePreviewModal').remove()" style="background: white; border: 1px solid #e2e8f0; width: 32px; height: 32px; border-radius: 50%; cursor: pointer; display: flex; align-items: center; justify-content: center;">
                    <i class="bi bi-x-lg"></i>
                </button>
            </div>
            <div style="padding: 1rem; background: #f1f5f9; text-align: center; max-height: 50vh; overflow-y: auto;">
                <img src="${url}" style="max-width: 100%; object-fit: contain; border-radius: 8px; border: 1px solid #e2e8f0;">
            </div>
            ${isDoctor && reportId ? `
                <div style="padding: 1.5rem; border-top: 1px solid #e2e8f0;">
                    <label class="form-label">Review Notes & Feedback for Patient</label>
                    <textarea class="form-input" id="reportFeedback" rows="3" placeholder="Enter your medical interpretation to share with the patient...">${report?.doctorFeedback || ''}</textarea>
                    <div style="display: flex; gap: 1rem; margin-top: 1rem; justify-content: flex-end;">
                        <button class="btn btn-primary" onclick="saveReportFeedback('${reportId}')">
                            <i class="bi bi-save"></i> Save Feedback & Mark Reviewed
                        </button>
                    </div>
                </div>
            ` : (report?.doctorFeedback ? `
                <div style="padding: 1.5rem; border-top: 1px solid #e2e8f0; background: #f0fdf4;">
                    <div style="font-weight: 600; color: #166534; margin-bottom: 0.5rem; font-size: 0.875rem;"><i class="bi bi-shield-check"></i> Doctor's Feedback</div>
                    <div style="color: #15803d; font-size: 0.875rem;">${report.doctorFeedback}</div>
                </div>
            ` : '')}
        </div>
    `;
    document.body.appendChild(modal);
}

async function saveReportFeedback(reportId) {
    const feedback = document.getElementById('reportFeedback').value.trim();
    if (!feedback) {
        return alert("Please enter feedback before saving.");
    }

    try {
        await setDoc(doc(db, 'reports', reportId), {
            doctorFeedback: feedback,
            status: 'Reviewed',
            viewedByDoctor: true
        }, { merge: true });

        alert("Feedback saved successfully.");
        document.getElementById('imagePreviewModal').remove();
    } catch (err) {
        console.error("Error saving feedback:", err);
        alert("Failed to save feedback.");
    }
}

function simulateUpload() {
    const list = document.getElementById('reportsList');
    const newReport = { id: Date.now(), name: 'New Lab Result', date: 'Today', status: 'Pending Review' };
    state.reports.push(newReport);

    renderDashboard();

    // AI Feedback
    const aiPanel = document.getElementById('aiPanel');
    if (aiPanel && !state.aiOpen) toggleAI(true);

    const messages = document.getElementById('aiMessages');
    if (messages) {
        messages.innerHTML += `<div class="msg bot">I've detected a new report upload. I'm performing a preliminary scan... The image looks clear and I've forwarded it to your doctor.</div>`;
        messages.scrollTop = messages.scrollHeight;
    }
}

function simulatePrescription() {
    state.editingPrescriptionId = null;
    renderPrescriptionModal();
}

function editPrescription(id) {
    state.editingPrescriptionId = id;
    renderPrescriptionModal();
}

function renderPrescriptionModal() {
    const isEdit = state.editingPrescriptionId !== null;
    const presc = isEdit ? state.prescriptions.find(p => p.id === state.editingPrescriptionId) : null;

    // reset medRowCount if creating new
    if (!isEdit) medRowCount = 1;

    const modal = document.createElement('div');
    modal.id = 'prescriptionModal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal-card glass-morphism">
            <div class="modal-header">
                <h3><i class="bi bi-file-earmark-medical-fill"></i> ${isEdit ? 'Edit' : 'New'} Digital Prescription</h3>
                <button onclick="closeModal()" class="close-btn"><i class="bi bi-x-lg"></i></button>
            </div>
            <div class="modal-body">
                <div class="form-group">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;">
                        <label class="form-label" style="margin-bottom: 0;">Patient Name</label>
                        <div style="display: flex; gap: 0.5rem; font-size: 0.75rem;">
                            <button onclick="togglePatientType('select')" id="btnSel" class="btn btn-sm ${!isEdit || state.patients.some(p => p.name === presc.patient) ? 'active' : ''}" style="padding: 0.25rem 0.5rem;">Select</button>
                            <button onclick="togglePatientType('new')" id="btnNew" class="btn btn-sm ${isEdit && !state.patients.some(p => p.name === presc.patient) ? 'active' : ''}" style="padding: 0.25rem 0.5rem;">New</button>
                        </div>
                    </div>
                    <div id="patientSelectContainer" style="display: ${!isEdit || state.patients.some(p => p.name === presc.patient) ? 'block' : 'none'}">
                        <select class="form-input" id="prescPatient" onchange="autoFillPatientInfo(this.value)">
                            <option value="">-- Select Patient --</option>
                            ${state.patients.filter(p => !p.isDeleted || (isEdit && p.name === presc.patient)).map(p => `<option value="${p.name}" ${isEdit && p.name === presc.patient ? 'selected' : ''}>${p.name}</option>`).join('')}
                        </select>
                    </div>
                    <div id="patientInputContainer" style="display: ${isEdit && !state.patients.some(p => p.name === presc.patient) ? 'block' : 'none'};">
                        <input type="text" class="form-input" id="prescPatientNew" placeholder="Enter full name..." value="${isEdit ? presc.patient : ''}">
                    </div>

                    <!-- Dynamic Allergy Alert for Prescription -->
                    <div id="prescAllergyAlert" style="display: none; margin-top: 1rem;"></div>

                    <div class="grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-top: 1rem;">
                        <div class="form-group" style="margin-bottom: 0;">
                            <label class="form-label" style="font-size: 0.75rem;">Patient ID</label>
                            <input type="text" class="form-input" id="prescPatientId" placeholder="e.g. PT-001" value="${isEdit ? (presc.patientId || '') : ''}">
                        </div>
                        <div class="form-group" style="margin-bottom: 0;">
                            <label class="form-label" style="font-size: 0.75rem;">Username</label>
                            <input type="text" class="form-input" id="prescPatientUser" placeholder="e.g. john_doe" value="${isEdit ? (presc.patientUsername || '') : ''}">
                        </div>
                    </div>
                    
                    <div id="newPatientCheckContainer" style="display: ${isEdit && !state.patients.some(p => p.name === presc.patient) ? 'flex' : 'none'}; justify-content: flex-end; margin-top: 1rem;">
                        <button class="btn btn-secondary btn-sm" onclick="checkNewPatientAllergies()"><i class="bi bi-check2"></i> Done</button>
                    </div>

                    <div class="form-group" style="margin-top: 1.25rem; margin-bottom: 0.5rem;">
                        <label class="form-label" style="font-size: 0.875rem;"><i class="bi bi-shield-exclamation text-danger"></i> Patient Allergies / Sensitivities</label>
                        <textarea class="form-input" id="prescAllergies" rows="2" placeholder="Enter any known allergies (e.g. Penicillin, Peanuts)...">${isEdit ? (state.patients.find(p => p.username === presc.patientUsername)?.allergies || '') : ''}</textarea>
                    </div>
                </div>
                
                <div class="medication-builder">
                    <div class="section-title" style="font-size: 1rem; margin-top: 0;">Medications</div>
                    <div id="medListBuilder">
                        ${isEdit ? presc.medications.map((m, idx) => `
                            <div class="med-entry" style="margin-bottom: 1.25rem; padding: 1rem; background: white; border-radius: 8px; border: 1px solid #e2e8f0;">
                                <div class="med-row" style="display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 0.75rem; margin-bottom: 0.75rem;">
                                    <input type="text" class="form-input" placeholder="Medication Name" id="medName-${idx}" value="${m.name}">
                                    <input type="text" class="form-input" placeholder="Dosage" id="medDose-${idx}" value="${m.dose}">
                                    <input type="text" class="form-input" placeholder="Freq" id="medFreq-${idx}" value="${m.freq}">
                                </div>
                                <div class="med-options" style="display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; background: #f8fafc; padding: 0.75rem; border-radius: 6px;">
                                    <div style="display: flex; gap: 0.75rem; color: var(--secondary); font-weight: 500;">
                                        <label style="font-size: 0.75rem; display: flex; align-items: center; gap: 0.35rem; cursor: pointer;">
                                            <input type="checkbox" id="medMorning-${idx}" ${m.morning ? 'checked' : ''} style="accent-color: var(--primary);"> Morning
                                        </label>
                                        <label style="font-size: 0.75rem; display: flex; align-items: center; gap: 0.35rem; cursor: pointer;">
                                            <input type="checkbox" id="medEvening-${idx}" ${m.evening ? 'checked' : ''} style="accent-color: var(--primary);"> Evening
                                        </label>
                                        <label style="font-size: 0.75rem; display: flex; align-items: center; gap: 0.35rem; cursor: pointer;">
                                            <input type="checkbox" id="medNight-${idx}" ${m.night ? 'checked' : ''} style="accent-color: var(--primary);"> Night
                                        </label>
                                    </div>
                                    <div style="height: 15px; border-left: 1px solid #e2e8f0; margin: 0 0.5rem;"></div>
                                    <select class="form-input" id="medMeal-${idx}" style="font-size: 0.75rem; padding: 0.25rem 0.5rem; width: auto; height: auto; border-color: #cbd5e1;">
                                        <option value="any" ${m.meal === 'any' ? 'selected' : ''}>Meal timing indifferent</option>
                                        <option value="before" ${m.meal === 'before' ? 'selected' : ''}>Before Meals</option>
                                        <option value="after" ${m.meal === 'after' ? 'selected' : ''}>After Meals</option>
                                    </select>
                                </div>
                            </div>
                        `).join('') : `
                            <div class="med-entry" style="margin-bottom: 1.25rem; padding: 1rem; background: white; border-radius: 8px; border: 1px solid #e2e8f0;">
                                <div class="med-row" style="display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 0.75rem; margin-bottom: 0.75rem;">
                                    <input type="text" class="form-input" placeholder="Medication Name" id="medName-0">
                                    <input type="text" class="form-input" placeholder="Dosage" id="medDose-0">
                                    <input type="text" class="form-input" placeholder="Freq" id="medFreq-0">
                                </div>
                                <div class="med-options" style="display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; background: #f8fafc; padding: 0.75rem; border-radius: 6px;">
                                    <div style="display: flex; gap: 0.75rem; color: var(--secondary); font-weight: 500;">
                                        <label style="font-size: 0.75rem; display: flex; align-items: center; gap: 0.35rem; cursor: pointer;">
                                            <input type="checkbox" id="medMorning-0" style="accent-color: var(--primary);"> Morning
                                        </label>
                                        <label style="font-size: 0.75rem; display: flex; align-items: center; gap: 0.35rem; cursor: pointer;">
                                            <input type="checkbox" id="medEvening-0" style="accent-color: var(--primary);"> Evening
                                        </label>
                                        <label style="font-size: 0.75rem; display: flex; align-items: center; gap: 0.35rem; cursor: pointer;">
                                            <input type="checkbox" id="medNight-0" style="accent-color: var(--primary);"> Night
                                        </label>
                                    </div>
                                    <div style="height: 15px; border-left: 1px solid #e2e8f0; margin: 0 0.5rem;"></div>
                                    <select class="form-input" id="medMeal-0" style="font-size: 0.75rem; padding: 0.25rem 0.5rem; width: auto; height: auto; border-color: #cbd5e1;">
                                        <option value="any">Meal timing indifferent</option>
                                        <option value="before">Before Meals</option>
                                        <option value="after">After Meals</option>
                                    </select>
                                </div>
                            </div>
                        `}
                    </div>
                    <button class="btn btn-outline" style="width: 100%; margin-top: 1rem;" onclick="addMedRow()">
                        <i class="bi bi-plus-circle"></i> Add Another Medication
                    </button>
                </div>

                <div class="form-group" style="margin-top: 1.5rem;">
                    <label class="form-label">Patient Condition / Diagnosis</label>
                    <input type="text" class="form-input" id="prescCondition" placeholder="e.g. Hypertension, Mild Fever..." value="${isEdit ? (presc.condition || '') : ''}">
                </div>

                <div class="form-group" style="margin-top: 1.5rem;">
                    <label class="form-label">Doctor's Notes / Instructions</label>
                    <textarea class="form-input" id="prescNotes" rows="3" placeholder="Take after meals...">${isEdit ? presc.notes : ''}</textarea>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn btn-outline" onclick="closeModal()">Cancel</button>
                <button class="btn btn-primary" onclick="savePrescription()">
                    <i class="bi bi-check2-circle"></i> ${isEdit ? 'Save Changes' : 'Issue Prescription'}
                </button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    // Update global row counter if editing
    if (isEdit) {
        medRowCount = presc.medications.length;
        // Trigger allergy check/auto-fill if patient is selected
        if (presc.patient) window.autoFillPatientInfo(presc.patient);
    }

    // Set initial patientEntryMode based on visibility
    patientEntryMode = (!isEdit || state.patients.some(p => p.name === presc.patient)) ? 'select' : 'new';
}

let patientEntryMode = 'select'; // select or new

function togglePatientType(mode) {
    patientEntryMode = mode;
    const selectCont = document.getElementById('patientSelectContainer');
    const inputCont = document.getElementById('patientInputContainer');
    const checkCont = document.getElementById('newPatientCheckContainer');
    const btnSel = document.getElementById('btnSel');
    const btnNew = document.getElementById('btnNew');

    if (mode === 'select') {
        selectCont.style.display = 'block';
        inputCont.style.display = 'none';
        if (checkCont) checkCont.style.display = 'none';
        btnSel.classList.add('active');
        btnNew.classList.remove('active');
    } else {
        selectCont.style.display = 'none';
        inputCont.style.display = 'block';
        if (checkCont) checkCont.style.display = 'flex';
        btnSel.classList.remove('active');
        btnNew.classList.add('active');
    }
}

let medRowCount = 1;
function addMedRow() {
    const list = document.getElementById('medListBuilder');
    const entry = document.createElement('div');
    entry.className = 'med-entry';
    entry.style.cssText = 'margin-bottom: 1.25rem; padding: 1rem; background: white; border-radius: 8px; border: 1px solid #e2e8f0;';
    entry.style.animation = 'fadeIn 0.3s ease-out';
    entry.innerHTML = `
        <div class="med-row" style="display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 0.75rem; margin-bottom: 0.75rem;">
            <input type="text" class="form-input" placeholder="Medication Name" id="medName-${medRowCount}">
            <input type="text" class="form-input" placeholder="Dosage" id="medDose-${medRowCount}">
            <input type="text" class="form-input" placeholder="Freq" id="medFreq-${medRowCount}">
        </div>
        <div class="med-options" style="display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; background: #f8fafc; padding: 0.75rem; border-radius: 6px;">
            <div style="display: flex; gap: 0.75rem; color: var(--secondary); font-weight: 500;">
                <label style="font-size: 0.75rem; display: flex; align-items: center; gap: 0.35rem; cursor: pointer;">
                    <input type="checkbox" id="medMorning-${medRowCount}" style="accent-color: var(--primary);"> Morning
                </label>
                <label style="font-size: 0.75rem; display: flex; align-items: center; gap: 0.35rem; cursor: pointer;">
                    <input type="checkbox" id="medEvening-${medRowCount}" style="accent-color: var(--primary);"> Evening
                </label>
                <label style="font-size: 0.75rem; display: flex; align-items: center; gap: 0.35rem; cursor: pointer;">
                    <input type="checkbox" id="medNight-${medRowCount}" style="accent-color: var(--primary);"> Night
                </label>
            </div>
            <div style="height: 15px; border-left: 1px solid #e2e8f0; margin: 0 0.5rem;"></div>
            <select class="form-input" id="medMeal-${medRowCount}" style="font-size: 0.75rem; padding: 0.25rem 0.5rem; width: auto; height: auto; border-color: #cbd5e1;">
                <option value="any">Meal timing indifferent</option>
                <option value="before">Before Meals</option>
                <option value="after">After Meals</option>
            </select>
        </div>
    `;
    list.appendChild(entry);
    medRowCount++;
}

function closeModal() {
    const modal = document.getElementById('prescriptionModal');
    if (modal) modal.remove();
    medRowCount = 1;
}

async function savePrescription() {
    let patient = "";
    if (patientEntryMode === 'select') {
        patient = document.getElementById('prescPatient').value;
    } else {
        patient = document.getElementById('prescPatientNew').value.trim();
    }

    if (!patient) {
        alert("Please enter or select a patient name.");
        return;
    }

    const notes = document.getElementById('prescNotes').value;
    const condition = document.getElementById('prescCondition').value.trim();
    const patientId = document.getElementById('prescPatientId').value.trim();
    const patientUsername = document.getElementById('prescPatientUser').value.trim();

    const medications = [];
    for (let i = 0; i < medRowCount; i++) {
        const nameEl = document.getElementById(`medName-${i}`);
        if (!nameEl) continue;

        const name = nameEl.value.trim();
        const dose = document.getElementById(`medDose-${i}`).value.trim();
        const freq = document.getElementById(`medFreq-${i}`).value.trim();
        const morning = document.getElementById(`medMorning-${i}`).checked;
        const evening = document.getElementById(`medEvening-${i}`).checked;
        const night = document.getElementById(`medNight-${i}`).checked;
        const meal = document.getElementById(`medMeal-${i}`).value;

        if (name) medications.push({ name, dose, freq, morning, evening, night, meal });
    }

    if (medications.length === 0) {
        alert("Please add at least one medication.");
        return;
    }

    const allergies = document.getElementById('prescAllergies').value.trim();

    const isEdit = state.editingPrescriptionId !== null;

    try {
        const prescData = {
            patient,
            patientId,
            patientUsername,
            condition,
            medications,
            notes,
            date: isEdit ? new Date().toLocaleDateString() + " (Edited)" : new Date().toLocaleDateString(),
            timestamp: new Date().toISOString()
        };

        if (isEdit) {
            await setDoc(doc(db, 'prescriptions', state.editingPrescriptionId), { ...prescData, doctorUsername: state.user.username }, { merge: true });
        } else {
            await addDoc(collection(db, 'prescriptions'), { ...prescData, doctorUsername: state.user.username });

            // Also push these medications to the 'medications' collection for the patient to see
            for (const med of medications) {
                await addDoc(collection(db, 'medications'), {
                    ...med,
                    patientName: patient,
                    patientUsername: patientUsername,
                    doctorName: state.user?.name || 'Dr. Perera',
                    doctorUsername: state.user.username,
                    status: 'pending',
                    date: new Date().toLocaleDateString()
                });
            }
        }

        // Update/Create patient in Firestore
        const pQuery = query(collection(db, 'patients'), where('name', '==', patient));
        const pSnapshot = await getDocs(pQuery);

        const patientData = {
            name: patient,
            username: patientUsername,
            condition: condition || 'Consultation Issued',
            allergies: allergies || 'None reported',
            lastVisit: new Date().toLocaleDateString()
        };

        if (!pSnapshot.empty) {
            await setDoc(doc(db, 'patients', pSnapshot.docs[0].id), { ...patientData, doctorUsername: state.user.username }, { merge: true });
        } else {
            await addDoc(collection(db, 'patients'), { ...patientData, doctorUsername: state.user.username, createdAt: new Date().toISOString() });
        }

        alert(isEdit ? `Prescription for ${patient} updated.` : `Prescription successfully issued to ${patient}`);
        closeModal();
        renderDashboard();
    } catch (err) {
        console.error("Error saving prescription:", err);
        alert("Failed to save prescription. Check console.");
    }
}

function viewPatientDetails(id) {
    const patient = state.patients.find(p => p.id === id);
    if (!patient) return;

    // Get all prescriptions for this patient authored by the SELECTED doctor (for patient view) OR AUTHORING doctor (for doctor view)
    const patientPrescriptions = state.prescriptions
        .filter(pr => pr.patientUsername === patient.username && (state.currentRole === 'patient' ? pr.doctorUsername === state.selectedDoctorId : pr.doctorUsername === state.user.username))
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    const latestPresc = patientPrescriptions[0];

    const modal = document.createElement('div');
    modal.id = 'patientDetailsModal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal-card glass-morphism" style="max-width: 600px;">
            <div class="modal-header">
                <h3><i class="bi bi-person-badge-fill"></i> Patient Profile</h3>
                <button onclick="closeModalById('patientDetailsModal'); renderDashboard();" class="close-btn"><i class="bi bi-x-lg"></i></button>
            </div>
            <div class="modal-body" id="patientModalBody">
                <!-- Patient Identity Header -->
                <div style="display: flex; gap: 1.5rem; align-items: center; margin-bottom: 2rem; background: #f8fafc; padding: 1rem; border-radius: 12px; border: 1px solid #e2e8f0;">
                    <div style="width: 64px; height: 64px; border-radius: 16px; background: var(--primary); display: flex; align-items: center; justify-content: center; font-size: 1.75rem; color: white;">
                        <i class="bi bi-person"></i>
                    </div>
                    <div style="flex:1">
                        <h2 style="font-family: 'Outfit'; margin: 0; color: var(--dark);">${patient.name}</h2>
                        <div style="display:flex; gap: 1rem; align-items:center; margin-top: 0.25rem;">
                            <span style="font-size: 0.875rem; color: var(--secondary);">ID: #PT-00${patient.id}</span>
                            <span class="tag reviewed" style="background: rgba(14, 165, 233, 0.1); color: var(--primary); border: none;">${patient.condition}</span>
                        </div>
                    </div>
                    <div style="text-align: right;">
                        <div style="font-size: 0.75rem; color: var(--secondary);">Last Visit</div>
                        <div style="font-weight: 600; color: var(--dark);">${patient.lastVisit}</div>
                    </div>
                </div>

                <!-- Allergy Notification for Doctor -->
                ${patient.allergies && patient.allergies !== 'None reported' ? `
                    <div style="margin-bottom: 1.5rem; padding: 1rem; background: #fff1f2; border: 1px solid #fda4af; border-radius: 12px; display: flex; align-items: center; gap: 1rem; animation: pulse-red 2s infinite;">
                        <div style="width: 40px; height: 40px; border-radius: 50%; background: #e11d48; color: white; display: flex; align-items: center; justify-content: center; font-size: 1.25rem;">
                            <i class="bi bi-exclamation-triangle-fill"></i>
                        </div>
                        <div style="flex: 1;">
                            <div style="font-weight: 700; color: #9f1239; font-size: 0.875rem;">ALLERGY ALERT</div>
                            <div style="color: #be123c; font-size: 0.875rem; font-weight: 600;">${patient.allergies}</div>
                        </div>
                    </div>
                ` : `
                    <div style="margin-bottom: 1.5rem; padding: 1rem; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 12px; display: flex; align-items: center; gap: 1rem;">
                        <div style="width: 40px; height: 40px; border-radius: 50%; background: #22c55e; color: white; display: flex; align-items: center; justify-content: center; font-size: 1.25rem;">
                            <i class="bi bi-check-circle-fill"></i>
                        </div>
                        <div style="flex: 1;">
                            <div style="font-weight: 700; color: #166534; font-size: 0.875rem;">NO ALLERGIES REPORTED</div>
                            <div style="color: #15803d; font-size: 0.75rem;">Patient has not reported any known allergies.</div>
                        </div>
                    </div>
                `}

                <!-- Latest Prescription Section -->
                <div style="margin-bottom: 2rem;">
                    <div class="section-title" style="display: flex; justify-content: space-between; align-items: center; font-size: 1rem;">
                        <span>Full Prescription</span>
                        ${latestPresc ? `<span style="font-size: 0.75rem; font-weight: normal; color: var(--secondary);">${latestPresc.date}</span>` : ''}
                    </div>
                    ${latestPresc ? `
                        <div class="card" style="padding: 1.5rem; background: white; border: 2px solid var(--primary); border-radius: 12px; position: relative; overflow: hidden;">
                            <div style="position: absolute; top: -10px; right: -10px; opacity: 0.05; font-size: 5rem; transform: rotate(-15deg);">
                                <i class="bi bi-file-earmark-medical"></i>
                            </div>
                            <div style="margin-bottom: 1rem; border-bottom: 1px dashed #e2e8f0; padding-bottom: 0.5rem; display: flex; justify-content: space-between;">
                                <div style="font-weight: 700; color: var(--primary); letter-spacing: 0.05em;">Rx</div>
                                <div style="font-size: 0.75rem; font-style: italic;">Official Record</div>
                            </div>
                            <div style="display: flex; flex-direction: column; gap: 0.75rem;">
                                ${latestPresc.medications.map(m => {
        const times = [];
        if (m.morning) times.push('Morn');
        if (m.evening) times.push('Eve');
        if (m.night) times.push('Night');
        const timingStr = times.length > 0 ? ` [${times.join('/')}]` : '';
        const mealStr = m.meal === 'before' ? ' (Before Meals)' : m.meal === 'after' ? ' (After Meals)' : '';
        return `
                                        <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 1rem;">
                                            <div>
                                                <div style="font-weight: 600; color: #1e293b;">${m.name}</div>
                                                <div style="font-size: 0.75rem; color: var(--secondary);">${m.freq}${timingStr}${mealStr}</div>
                                            </div>
                                            <div style="text-align: right; font-weight: 500; font-family: monospace;">${m.dose}</div>
                                        </div>
                                    `;
    }).join('')}
                            </div>
                            ${latestPresc.notes ? `
                                <div style="margin-top: 1.5rem; padding: 0.75rem; background: #f1f5f9; border-radius: 8px; font-size: 0.875rem;">
                                    <div style="font-weight: 600; font-size: 0.75rem; color: var(--secondary); margin-bottom: 0.25rem;">Doctor's Advice:</div>
                                    ${latestPresc.notes}
                                </div>
                            ` : ''}
                            <div style="margin-top: 1.5rem; display: flex; justify-content: flex-end;">
                                <button class="btn btn-sm btn-outline" style="font-size: 0.75rem;" onclick="editPrescription('${latestPresc.id}')">
                                    <i class="bi bi-pencil"></i> Edit Prescription
                                </button>
                            </div>
                        </div>
                    ` : `
                        <div style="text-align: center; padding: 2.5rem; background: #f8fafc; border-radius: 12px; border: 1.5px dashed #e2e8f0;">
                            <i class="bi bi-clipboard2-x" style="font-size: 2rem; color: #cbd5e1; margin-bottom: 1rem; display: block;"></i>
                            <p style="color: var(--secondary); margin-bottom: 1rem;">No prescription records found for this patient.</p>
                            <button class="btn btn-primary btn-sm" onclick="closeModalById('patientDetailsModal'), simulatePrescription()">
                                Create First Prescription
                            </button>
                        </div>
                    `}
                </div>

                <!-- History Summary Accordion -->
                <div>
                    <div class="section-title" style="font-size: 1rem;">Visit History</div>
                    <div style="max-height: 150px; overflow-y: auto; display: flex; flex-direction: column; gap: 0.5rem; padding-right: 0.5rem;">
                        ${patientPrescriptions.length > 1 ?
            patientPrescriptions.slice(1).map(pr => `
                                <div class="card" style="padding: 0.75rem; background: #f8fafc; border: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center;">
                                    <div>
                                        <span style="font-weight: 600; font-size: 0.875rem;">${pr.date}</span>
                                        <span style="font-size: 0.75rem; color: var(--secondary); margin-left: 0.5rem;">${pr.medications.length} Medications</span>
                                    </div>
                                    <button class="link" style="font-size: 0.75rem;" onclick="editPrescription('${pr.id}')">View Details</button>
                                </div>
                            `).join('') : '<p style="text-align: center; color: var(--secondary); padding: 0.5rem; font-size: 0.75rem;">No previous visits recorded.</p>'}
                    </div>
                </div>

                <div style="margin-top: 2rem; display: flex; gap: 1rem;">
                    <button class="btn btn-outline" style="flex:1;" onclick="startEditPatient('${patient.id}')">
                        <i class="bi bi-pencil-square"></i> Edit Profile
                    </button>
                    <button class="btn" style="flex:1; background: #fee2e2; color: #991b1b; border: none;" onclick="deletePatient('${patient.id}')">
                         Delete From System
                    </button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
}

function startEditPatient(id) {
    const patient = state.patients.find(p => p.id === id);
    const body = document.getElementById('patientModalBody');

    body.innerHTML = `
        <div class="form-group">
            <label class="form-label">Patient Name</label>
            <input type="text" class="form-input" id="editPatientName" value="${patient.name}">
        </div>
        <div class="form-group">
            <label class="form-label">Primary Condition</label>
            <input type="text" class="form-input" id="editPatientCondition" value="${patient.condition}">
        </div>
        <div class="form-group">
            <label class="form-label">Allergies</label>
            <textarea class="form-input" id="editPatientAllergies" rows="2">${patient.allergies || ''}</textarea>
        </div>
        <div class="form-group">
            <label class="form-label">Last Visit Date</label>
            <input type="text" class="form-input" id="editPatientVisit" value="${patient.lastVisit}">
        </div>
        <div style="display: flex; gap: 1rem; margin-top: 2rem;">
            <button class="btn btn-outline" style="flex:1" onclick="viewPatientDetails(${id})">Cancel</button>
            <button class="btn btn-primary" style="flex:1" onclick="savePatientChanges(${id})">Save Changes</button>
        </div>
    `;
}

function openEditPatientFromTable(id) {
    viewPatientDetails(id);
    startEditPatient(id);
}

async function savePatientChanges(id) {
    const name = document.getElementById('editPatientName').value.trim();
    const condition = document.getElementById('editPatientCondition').value.trim();
    const allergies = document.getElementById('editPatientAllergies').value.trim();
    const lastVisit = document.getElementById('editPatientVisit').value.trim();

    if (!name || !condition) {
        alert("Please fill in all required fields.");
        return;
    }

    try {
        const patientRef = doc(db, 'patients', id);
        await setDoc(patientRef, { name, condition, allergies: allergies || 'None reported', lastVisit }, { merge: true });
        alert("Patient information updated successfully.");
        closeModalById('patientDetailsModal');
        renderDashboard();
    } catch (err) {
        console.error("Error saving patient changes:", err);
        alert("Failed to save changes.");
    }
}

function closeModalById(id) {
    const el = document.getElementById(id);
    if (el) el.remove();
}

async function deletePatient(id) {
    if (confirm("Are you sure you want to delete this patient from the system? The record will be kept in the database but hidden from active lists.")) {
        try {
            const patientRef = doc(db, 'patients', id);
            await setDoc(patientRef, { isDeleted: true }, { merge: true });

            // Also close the modal if it's open
            closeModalById('patientDetailsModal');

            alert("Patient record moved to database archive.");
            renderDashboard();
        } catch (err) {
            console.error("Error archiving patient:", err);
            alert("Archive failed.");
        }
    }
}

// AI Assistant Toggle
function renderPatientMedicationAssistant() {
    const messages = state.aiMessages.map(message => `
        <div class="msg ${message.role === 'user' ? 'user' : 'bot'}">${formatAssistantMessage(message.content)}</div>
    `).join('');

    return `
        <div class="patient-ai-widget ${state.aiOpen ? 'open' : ''}">
            <button class="patient-ai-launcher" onclick="toggleAI()" aria-label="Open My Counsellor AI">
                <span class="patient-ai-launcher-icon"><i class="bi bi-stars"></i></span>
                <span class="patient-ai-launcher-text">My Counsellor AI</span>
            </button>
            <div id="aiPanel" class="patient-ai-popout">
                <div class="patient-ai-header">
                    <div>
                        <div class="patient-ai-kicker">Patient-only AI</div>
                        <h3>My Counsellor AI</h3>
                    </div>
                    <div style="display:flex; align-items:center; gap:0.5rem;">
                        <div class="patient-ai-icon">
                            <i class="bi bi-chat-square-text"></i>
                        </div>
                        <button class="patient-ai-close" onclick="toggleAI()" aria-label="Close My Counsellor AI">
                            <i class="bi bi-x-lg"></i>
                        </button>
                    </div>
                </div>
                <p class="patient-ai-note">
                    Ask about medicines, prescriptions, reports, reminders, follow-up steps, and simple health guidance in natural language.
                </p>
                <div class="patient-ai-alert">
                    Severe symptoms, chest pain, breathing trouble, pregnancy concerns, overdoses, allergies, or dose changes should still go to your doctor or emergency care.
                </div>
                <div class="ai-messages patient-ai-messages" id="aiMessages">${messages}</div>
                <div class="patient-ai-suggestions">
                    <button class="patient-ai-chip" onclick="askMedicationPrompt('Explain my current medicines in simple words.')">My medicines</button>
                    <button class="patient-ai-chip" onclick="askMedicationPrompt('Summarize my latest prescription.')">Prescription</button>
                    <button class="patient-ai-chip" onclick="askMedicationPrompt('What should I ask my doctor at my next visit?')">Next visit</button>
                    <button class="patient-ai-chip" onclick="clearPatientChat()">New chat</button>
                </div>
                <div class="ai-input patient-ai-input">
                    <input type="text" placeholder="Message My Counsellor AI..." id="aiInput" onkeyup="if(event.key==='Enter') sendMessage()">
                    <button onclick="sendMessage()" title="Send message"><i class="bi bi-send"></i></button>
                </div>
            </div>
        </div>
    `;
}

function toggleAI(forceOpen = null) {
    if (typeof forceOpen === 'boolean') {
        state.aiOpen = forceOpen;
    } else {
        state.aiOpen = !state.aiOpen;
    }

    const widget = document.querySelector('.patient-ai-widget');
    if (widget) {
        widget.classList.toggle('open', state.aiOpen);
    }
}

const AI_CONFIG = window.__MY_COUNSELOR_AI__ || {};
const MEDICATION_TOPIC_KEYWORDS = [
    'medicine', 'medication', 'drug', 'tablet', 'capsule', 'pill', 'dose', 'dosage', 'missed dose',
    'take', 'taken', 'timing', 'before food', 'after food', 'with food', 'empty stomach', 'side effect',
    'side effects', 'dizzy', 'nausea', 'vomit', 'vomiting', 'rash', 'sleepy', 'drowsy', 'interaction',
    'prescription', 'antibiotic', 'painkiller', 'insulin', 'inhaler', 'syrup'
];
const PATIENT_TOPIC_KEYWORDS = [
    'medicine', 'medication', 'drug', 'tablet', 'capsule', 'pill', 'dose', 'dosage', 'side effect',
    'report', 'lab', 'test', 'scan', 'prescription', 'doctor', 'visit', 'appointment', 'follow up',
    'follow-up', 'symptom', 'fever', 'pain', 'headache', 'cough', 'nausea', 'vomit', 'dizzy', 'rash',
    'blood pressure', 'sugar', 'diabetes', 'asthma', 'inhaler', 'antibiotic', 'timing', 'meal', 'food',
    'before food', 'after food', 'with food', 'reminder', 'allergy', 'results'
];
const HIGH_RISK_KEYWORDS = [
    'chest pain', 'can\'t breathe', 'cant breathe', 'shortness of breath', 'seizure', 'fainted',
    'fainting', 'swelling', 'suicidal', 'overdose', 'pregnant', 'pregnancy', 'bleeding badly',
    'severe allergic', 'anaphylaxis'
];

function escapeHtml(value = '') {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatAssistantMessage(message = '') {
    return escapeHtml(message).replace(/\n/g, '<br>');
}

function getCurrentPatientMedications() {
    return state.medications.filter(m => m.patientUsername === state.user?.username);
}

function getCurrentPatientReports() {
    return state.reports.filter(r => r.patientUsername === state.user?.username);
}

function getCurrentPatientPrescriptions() {
    return state.prescriptions.filter(pr => pr.patientUsername === state.user?.username);
}

function isPatientQuestion(userMessage) {
    const normalized = userMessage.toLowerCase();
    const medicationNames = getCurrentPatientMedications()
        .map(med => (med.name || '').toLowerCase())
        .filter(Boolean);
    const reportNames = getCurrentPatientReports()
        .map(report => (report.name || '').toLowerCase())
        .filter(Boolean);

    return PATIENT_TOPIC_KEYWORDS.some(keyword => normalized.includes(keyword))
        || MEDICATION_TOPIC_KEYWORDS.some(keyword => normalized.includes(keyword))
        || medicationNames.some(name => normalized.includes(name))
        || reportNames.some(name => normalized.includes(name))
        || normalized.split(/\s+/).length > 3;
}

function isMedicationQuestion(userMessage) {
    const normalized = userMessage.toLowerCase();
    const medicationNames = getCurrentPatientMedications()
        .map(med => (med.name || '').toLowerCase())
        .filter(Boolean);

    return MEDICATION_TOPIC_KEYWORDS.some(keyword => normalized.includes(keyword))
        || medicationNames.some(name => normalized.includes(name));
}

function isHighRiskMedicationQuestion(userMessage) {
    const normalized = userMessage.toLowerCase();
    return HIGH_RISK_KEYWORDS.some(keyword => normalized.includes(keyword));
}

function buildMedicationContext() {
    return getCurrentPatientMedications().map(med => ({
        name: med.name,
        dosage: med.dosage || med.dose || '',
        frequency: med.frequency || med.freq || '',
        meal: med.meal || '',
        schedule: [med.morning ? 'morning' : '', med.evening ? 'evening' : '', med.night ? 'night' : '']
            .filter(Boolean)
            .join(', ')
    }));
}

function buildPatientContext() {
    return {
        userName: state.user?.name || 'Guest',
        selectedDoctor: state.selectedDoctorId || 'Not selected',
        medications: buildMedicationContext(),
        reports: getCurrentPatientReports().map(report => ({
            name: report.name,
            status: report.status,
            date: report.date,
            doctorFeedback: report.doctorFeedback || ''
        })),
        prescriptions: getCurrentPatientPrescriptions()
            .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0))
            .slice(0, 3)
            .map(pr => ({
                date: pr.date,
                doctorUsername: pr.doctorUsername,
                medicationCount: pr.medications?.length || 0
            }))
    };
}

function buildFallbackMedicationResponse(userMessage) {
    const meds = buildMedicationContext();
    const normalized = userMessage.toLowerCase();

    if (meds.length === 0) {
        return "I can't see any medicines in your profile yet. Once your doctor adds them, I can help with simple questions like timing or missed doses. For now, please follow your prescription label or ask your doctor or pharmacist.";
    }

    const medNames = meds.map(med => med.name).filter(Boolean).join(', ');

    if (normalized.includes('miss')) {
        return `For a missed dose, the safest general rule is to check the prescription label and avoid doubling the next dose unless your doctor specifically told you to. Your medicines on file are: ${medNames}. If you tell me which one you missed, I can give a more focused general explanation.`;
    }

    if (normalized.includes('side effect') || normalized.includes('rash') || normalized.includes('nausea') || normalized.includes('dizzy')) {
        return `Common side effects vary by medicine. Mild nausea, dizziness, or stomach upset can happen with some medicines, but rash, swelling, breathing trouble, or severe vomiting need urgent medical advice. Your medicines on file are: ${medNames}. Ask about one medicine by name and I can give a simple overview.`;
    }

    if (normalized.includes('when') || normalized.includes('time') || normalized.includes('before food') || normalized.includes('after food') || normalized.includes('with food')) {
        const scheduleSummary = meds.map(med => {
            const schedule = med.schedule ? ` at ${med.schedule}` : '';
            const meal = med.meal && med.meal !== 'any' ? `, ${med.meal} food` : '';
            return `${med.name || 'Medicine'} ${med.dosage || ''} ${med.frequency || ''}${schedule}${meal}`.trim();
        }).join('; ');

        return `Based on the medicines listed in your profile, your schedule looks like: ${scheduleSummary}. Please keep following the doctor-written prescription if it differs from this summary.`;
    }

    return `I can help with simple medication questions for the medicines listed in your profile: ${medNames}. Try asking about when to take one, missed doses, or common side effects.`;
}

function buildFallbackPatientResponse(userMessage) {
    const normalized = userMessage.toLowerCase();
    const context = buildPatientContext();

    if (context.medications.length === 0 && context.reports.length === 0 && context.prescriptions.length === 0) {
        return "I can chat with patients like a basic ChatGPT-style helper, but I don't see much health data in your profile yet. You can still ask general health, medication, or follow-up questions, and for personal medical decisions please contact your doctor.";
    }

    if (normalized.includes('prescription')) {
        const latest = context.prescriptions[0];
        if (!latest) {
            return "I can't see a prescription record yet. Once your doctor adds one, I can summarize it in simple language for you.";
        }
        return `Your latest prescription on file is from ${latest.date || 'a recent visit'} and includes ${latest.medicationCount} medicine${latest.medicationCount === 1 ? '' : 's'}. If you want, ask me to explain your medicines one by one in simple terms.`;
    }

    if (normalized.includes('report') || normalized.includes('test') || normalized.includes('lab')) {
        const latestReport = context.reports[0];
        if (!latestReport) {
            return "I can't see any uploaded reports yet. Once a report is in your profile, I can help summarize what the status means and what follow-up questions you might ask your doctor.";
        }
        return `Your latest report on file is "${latestReport.name}" with status "${latestReport.status}". I can help you understand the status or help you prepare questions for your doctor, but I can't diagnose from reports.`;
    }

    if (normalized.includes('doctor') || normalized.includes('visit') || normalized.includes('follow')) {
        return "A good next visit question set is: what has improved, what warning signs to watch for, whether any medicines should continue, and when the next follow-up should happen. If you want, I can tailor those questions to your medicines or reports.";
    }

    return "I can answer patient questions in a more natural chat style now, including medicines, prescriptions, reports, follow-up care, and what to ask your doctor next. For urgent or high-risk issues, please contact a clinician right away.";
}

async function fetchMedicationAssistantResponse(userMessage) {
    if (state.currentRole !== 'patient') {
        return "This assistant is only available to patient accounts.";
    }

    if (isHighRiskMedicationQuestion(userMessage)) {
        return "This sounds urgent or high-risk. Please contact your doctor, pharmacist, or local emergency services right away instead of relying on chat advice.";
    }

    if (!isPatientQuestion(userMessage)) {
        return "I can help with patient questions in a chat style, especially around medicines, prescriptions, reports, and follow-up care. For anything urgent or highly personal, please contact your care team.";
    }

    if (!AI_CONFIG.endpoint) {
        if (isMedicationQuestion(userMessage)) {
            return buildFallbackMedicationResponse(userMessage);
        }
        return buildFallbackPatientResponse(userMessage);
    }

    const systemPrompt = `You are a helpful AI health assistant for a platform called "My Counselor".
You are a patient-facing assistant that should feel conversational and helpful, similar to ChatGPT, while staying medically safe.

Allowed topics:
- what a listed medicine is generally used for
- when to take it
- missed dose basics
- common side effects
- simple food timing guidance
- explaining prescriptions in simple language
- explaining report statuses in simple language
- helping patients prepare questions for their next doctor visit
- simple wellness and follow-up guidance

Do not diagnose, change doses, interpret complex drug interactions, give pregnancy advice, or act like a doctor.
If the issue sounds urgent, severe, allergic, pregnant, overdose-related, or emergency-related, tell the patient to contact their doctor, pharmacist, or emergency services immediately.
Keep answers clear, warm, and natural.
Be concise but not robotic.
Always mention that the chat is educational and does not replace medical advice when giving health-related guidance.

Patient context:
- ${JSON.stringify(buildPatientContext())}`;

    try {
        const response = await fetch(AI_CONFIG.endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(AI_CONFIG.apiKey ? { 'Authorization': `Bearer ${AI_CONFIG.apiKey}` } : {})
            },
            body: JSON.stringify({
                model: AI_CONFIG.model || 'gpt-4o-mini',
                messages: [
                    { role: 'system', content: systemPrompt },
                    ...state.aiMessages.slice(-8).map(message => ({
                        role: message.role === 'bot' ? 'assistant' : 'user',
                        content: message.content
                    })),
                    { role: 'user', content: userMessage }
                ],
                max_tokens: 300
            })
        });

        const data = await response.json();
        if (data.error) {
            console.error('AI Error:', data.error);
            return `The medication assistant is currently unavailable. ${data.error.message || ''}`.trim();
        }

        if (typeof data.reply === 'string') return data.reply;
        if (data.choices?.[0]?.message?.content) return data.choices[0].message.content;

        return "I couldn't read the AI response. Please check the chatbot endpoint configuration.";
    } catch (error) {
        console.error('Error fetching medication assistant response:', error);
        return buildFallbackMedicationResponse(userMessage);
    }
}

function sendMessage() {
    if (state.currentRole !== 'patient') return;

    const input = document.getElementById('aiInput');
    if (!input) return;

    const msg = input.value.trim();
    if (!msg) return;

    const messages = document.getElementById('aiMessages');
    state.aiMessages.push({ role: 'user', content: msg });
    if (messages) {
        messages.innerHTML += `<div class="msg user">${formatAssistantMessage(msg)}</div>`;
    }
    input.value = '';
    if (messages) messages.scrollTop = messages.scrollHeight;

    const typingId = 'typing-' + Date.now();
    const typingDiv = document.createElement('div');
    typingDiv.id = typingId;
    typingDiv.className = 'msg bot typing';
    typingDiv.innerHTML = '<i class="bi bi-three-dots"></i> Reviewing your medication question...';
    if (messages) {
        messages.appendChild(typingDiv);
        messages.scrollTop = messages.scrollHeight;
    }

    fetchMedicationAssistantResponse(msg)
        .then(apiResponse => {
            const typingElement = document.getElementById(typingId);
            if (typingElement) typingElement.remove();

            state.aiMessages.push({ role: 'bot', content: apiResponse });
            if (messages) {
                messages.innerHTML += `<div class="msg bot">${formatAssistantMessage(apiResponse)}</div>`;
                messages.scrollTop = messages.scrollHeight;
            }
        })
        .catch(error => {
            console.error('Patient chat failed:', error);
            const typingElement = document.getElementById(typingId);
            if (typingElement) typingElement.remove();

            const fallback = "I'm sorry, something went wrong while preparing the reply. Please try again. This chat is for patient guidance only and does not replace medical advice.";
            state.aiMessages.push({ role: 'bot', content: fallback });
            if (messages) {
                messages.innerHTML += `<div class="msg bot">${formatAssistantMessage(fallback)}</div>`;
                messages.scrollTop = messages.scrollHeight;
            }
        });
}

function askMedicationPrompt(prompt) {
    const input = document.getElementById('aiInput');
    if (!input) return;
    input.value = prompt;
    input.focus();
}

function clearPatientChat() {
    state.aiMessages = [
        {
            role: 'bot',
            content: "Hi, I'm My Counsellor AI. Ask me about your medicines, prescriptions, reports, follow-up care, and simple health questions. I can explain things in a ChatGPT-style conversation, but I can't replace your doctor or handle emergencies."
        }
    ];
    renderDashboard();
}

function searchExternalAI() {
    alert('External AI search is disabled for this patient medication assistant.');
}

function openLinkPatientModal() {
    const modal = document.createElement('div');
    modal.id = 'linkPatientModal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal-card glass-morphism">
            <div class="modal-header">
                <h3><i class="bi bi-person-plus-fill"></i> Link Patient to My Practice</h3>
                <button onclick="closeModalById('linkPatientModal')" class="close-btn"><i class="bi bi-x-lg"></i></button>
            </div>
            <div class="modal-body">
                <p style="color:var(--secondary); font-size: 0.875rem; margin-bottom: 1.5rem;">Enter the Patient ID or Username to add them to your practice list. Only linked patients can receive prescriptions from you.</p>
                <div class="form-group">
                    <label class="form-label">Patient Identifier (ID or Username)</label>
                    <input type="text" id="linkPatientId" class="form-input" placeholder="e.g. PT-001 or john_doe">
                </div>
                <div style="display: flex; gap: 1rem; margin-top: 2rem;">
                    <button class="btn btn-outline" style="flex:1" onclick="closeModalById('linkPatientModal')">Cancel</button>
                    <button class="btn btn-primary" style="flex:1" onclick="handleLinkPatient()">Link Patient</button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
}

async function handleLinkPatient(directId = null) {
    const identifier = directId || document.getElementById('linkPatientId').value.trim();
    if (!identifier) return alert("Please enter an ID or username");

    try {
        let q = query(collection(db, 'patients'), where('username', '==', identifier));
        let snap = await getDocs(q);

        if (snap.empty) {
            const userQ = query(collection(db, 'users'), where('username', '==', identifier));
            const userSnap = await getDocs(userQ);

            if (userSnap.empty) {
                return alert("Patient not found in system.");
            }

            const userData = userSnap.docs[0].data();
            await addDoc(collection(db, 'patients'), {
                name: userData.name || identifier,
                username: userData.username,
                id: Date.now(),
                condition: 'Newly Assigned',
                lastVisit: 'Pending',
                doctorUsername: state.user.username,
                createdAt: new Date().toISOString()
            });
            alert("Patient profile created and linked to you.");
        } else {
            const patientRef = doc(db, 'patients', snap.docs[0].id);
            await setDoc(patientRef, {
                doctorUsername: state.user.username,
                isDeleted: false
            }, { merge: true });
            alert("Patient successfully linked to your practice.");
        }

        closeModalById('linkPatientModal');
        renderDashboard();
    } catch (err) {
        console.error("Error linking patient:", err);
        alert("Failed to link patient.");
    }
}

function addDashboardStyles() {
    const style = document.createElement('style');
    style.innerHTML = `
        .dashboard-layout {
            display: grid;
            grid-template-columns: 260px 1fr;
            min-height: 100vh;
        }

        .sidebar {
            background: white;
            border-right: 1px solid #e2e8f0;
            display: flex;
            flex-direction: column;
            position: sticky;
            top: 0;
            height: 100vh;
        }

        .nav-items {
            padding: 1rem;
            display: flex;
            flex-direction: column;
            gap: 0.5rem;
        }

        .nav-item {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            padding: 0.75rem 1rem;
            border-radius: var(--radius-md);
            color: var(--secondary);
            font-weight: 500;
            cursor: pointer;
            transition: all 0.2s;
        }

        .nav-item:hover {
            background: #f8fafc;
            color: var(--primary);
        }

        .nav-item.active {
            background: rgba(14, 165, 233, 0.1);
            color: var(--primary);
        }

        .content-area {
            padding: 2rem;
            background: #f8fafc;
        }

        .top-bar {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 2rem;
        }

        .dashboard-grid {
            display: grid;
            grid-template-columns: minmax(0, 1fr) 340px;
            gap: 2rem;
        }

        .stats-row {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 1.5rem;
            margin-bottom: 2rem;
        }

        .stat-card .label { font-size: 0.875rem; color: var(--secondary); }
        .stat-card .value { font-size: 1.5rem; font-family: 'Outfit'; margin-top: 0.25rem; }

        .section-title {
            font-family: 'Outfit';
            font-size: 1.25rem;
            margin-bottom: 1.25rem;
            margin-top: 1rem;
        }

        .medication-list { display: flex; flex-direction: column; gap: 1rem; }
        .med-item { display: flex; justify-content: space-between; align-items: center; }
        .med-info { display: flex; gap: 1rem; align-items: center; }
        .med-icon { width: 44px; height: 44px; border-radius: 12px; background: #f1f5f9; display: flex; align-items: center; justify-content: center; font-size: 1.25rem; color: var(--primary); }
        .med-info h5 { margin: 0; font-family: 'Outfit'; }
        .med-info span { font-size: 0.75rem; color: var(--secondary); }

        .tag { padding: 0.25rem 0.625rem; border-radius: 100px; font-size: 0.75rem; font-weight: 600; }
        .tag.reviewed { background: #dcfce7; color: #166534; }
        .tag.pending-review { background: #fef9c3; color: #854d0e; }

        /* Premium Brand Effects */
        @keyframes heartbeat {
            0% { transform: scale(1); }
            14% { transform: scale(1.1); }
            28% { transform: scale(1); }
            42% { transform: scale(1.1); }
            70% { transform: scale(1); }
        }

        .heart-pulse {
            animation: heartbeat 1.5s infinite;
            display: inline-block;
        }

        @keyframes shine {
            to { background-position: 200% center; }
        }

        @keyframes subtleShake {
            0%, 100% { transform: translateX(0); }
            25% { transform: translateX(-0.5px) rotate(-0.1deg); }
            50% { transform: translateX(0.5px) rotate(0.1deg); }
            75% { transform: translateX(-0.5px) rotate(-0.1deg); }
        }

        .logo-text {
            background: linear-gradient(to right, #0ea5e9, #6366f1, #0ea5e9);
            background-size: 200% auto;
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            animation: shine 3s linear infinite;
            font-weight: 800;
            letter-spacing: -0.02em;
            display: inline-block;
        }

        /* Card Hover Elevation */
        .card {
            transition: transform 0.3s ease, box-shadow 0.3s ease;
        }
        .card:hover {
            transform: translateY(-5px);
            box-shadow: 0 15px 30px -10px rgba(0, 0, 0, 0.1);
        }

        /* Entry Animations */
        .fade-in-up {
            animation: fadeInUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards;
            opacity: 0;
            transform: translateY(20px);
        }

        @keyframes fadeInUp {
            to { opacity: 1; transform: translateY(0); }
        }

        .patient-ai-widget {
            position: fixed;
            right: 1.5rem;
            bottom: 1.5rem;
            z-index: 2500;
            display: flex;
            flex-direction: column;
            align-items: flex-end;
            gap: 0.9rem;
        }
        .patient-ai-launcher {
            border: none;
            border-radius: 999px;
            padding: 0.7rem 1rem 0.7rem 0.8rem;
            background: linear-gradient(135deg, #0ea5e9, #0284c7);
            color: white;
            display: inline-flex;
            align-items: center;
            gap: 0.7rem;
            box-shadow: 0 20px 50px -20px rgba(2, 132, 199, 0.8);
            cursor: pointer;
            transition: transform 0.2s ease, box-shadow 0.2s ease;
        }
        .patient-ai-launcher:hover {
            transform: translateY(-2px) scale(1.01);
            box-shadow: 0 22px 55px -18px rgba(2, 132, 199, 0.95);
        }
        .patient-ai-launcher-icon {
            width: 38px;
            height: 38px;
            border-radius: 50%;
            background: rgba(255, 255, 255, 0.18);
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 1rem;
        }
        .patient-ai-launcher-text {
            font-weight: 700;
            letter-spacing: 0.01em;
        }
        .patient-ai-popout {
            width: min(420px, calc(100vw - 2rem));
            max-height: min(78vh, 720px);
            padding: 1rem;
            display: none;
            flex-direction: column;
            gap: 0.875rem;
            background:
                radial-gradient(circle at top right, rgba(56, 189, 248, 0.16), transparent 34%),
                linear-gradient(180deg, #f8fbff 0%, #ffffff 100%);
            border: 1px solid #dbeafe;
            border-radius: 24px;
            box-shadow: 0 35px 90px -35px rgba(15, 23, 42, 0.65);
        }
        .patient-ai-widget.open .patient-ai-popout {
            display: flex;
            animation: fadeInUp 0.25s ease-out;
        }
        .patient-ai-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 1rem;
        }
        .patient-ai-header h3 {
            margin: 0.15rem 0 0 0;
            font-family: 'Outfit';
            font-size: 1.1rem;
        }
        .patient-ai-kicker {
            font-size: 0.72rem;
            color: var(--primary);
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.08em;
        }
        .patient-ai-icon {
            width: 44px;
            height: 44px;
            border-radius: 12px;
            background: linear-gradient(135deg, var(--primary), #38bdf8);
            color: white;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 1.2rem;
        }
        .patient-ai-close {
            width: 36px;
            height: 36px;
            border: 1px solid #dbeafe;
            border-radius: 12px;
            background: white;
            color: var(--secondary);
            cursor: pointer;
        }
        .patient-ai-note {
            margin: 0;
            font-size: 0.8rem;
            color: var(--secondary);
        }
        .patient-ai-alert {
            padding: 0.75rem;
            border-radius: 12px;
            background: #fff7ed;
            color: #9a3412;
            font-size: 0.76rem;
            border: 1px solid #fdba74;
        }
        .ai-messages { flex: 1; padding: 1rem; overflow-y: auto; display: flex; flex-direction: column; gap: 0.75rem; }
        .patient-ai-messages {
            min-height: 280px;
            max-height: 420px;
            padding: 0.25rem 0.1rem;
            scroll-behavior: smooth;
        }
        .msg {
            padding: 0.8rem 1rem;
            border-radius: 18px;
            font-size: 0.875rem;
            max-width: 92%;
            line-height: 1.55;
            box-shadow: 0 10px 30px -22px rgba(15, 23, 42, 0.6);
        }
        .msg.bot {
            background: #f1f5f9;
            align-self: flex-start;
            border-top-left-radius: 8px;
        }
        .msg.user {
            background: linear-gradient(135deg, var(--primary), #0284c7);
            color: white;
            align-self: flex-end;
            border-top-right-radius: 8px;
        }
        .ai-input { padding: 1rem; display: flex; gap: 0.5rem; border-top: 1px solid #e2e8f0; }
        .ai-input input { flex: 1; border: none; outline: none; background: #f8fafc; padding: 0.5rem 1rem; border-radius: var(--radius-md); }
        .ai-input button { background: none; border: none; color: var(--primary); cursor: pointer; font-size: 1.25rem; }
        .patient-ai-input {
            padding: 0.875rem 0 0 0;
            border-top: 1px solid #e2e8f0;
        }
        .patient-ai-input button {
            width: 42px;
            height: 42px;
            border-radius: 12px;
            background: var(--primary);
            color: white;
            flex-shrink: 0;
        }
        .patient-ai-suggestions {
            display: flex;
            flex-wrap: wrap;
            gap: 0.5rem;
        }
        .patient-ai-chip {
            border: 1px solid #bfdbfe;
            background: #eff6ff;
            color: #1d4ed8;
            border-radius: 999px;
            padding: 0.4rem 0.75rem;
            font-size: 0.72rem;
            cursor: pointer;
            transition: transform 0.2s ease, background 0.2s ease;
        }
        .patient-ai-chip:hover {
            transform: translateY(-1px);
            background: #dbeafe;
        }

        .data-table { width: 100%; border-collapse: collapse; }
        .data-table th { text-align: left; padding: 1rem; border-bottom: 2px solid #f1f5f9; color: var(--secondary); font-size: 0.875rem; }
        .data-table td { padding: 1rem; border-bottom: 1px solid #f1f5f9; }
        button.link { background: none; border: none; color: var(--primary); font-weight: 600; cursor: pointer; }
        
        .task-item { display: flex; gap: 0.75rem; align-items: center; padding: 1rem; margin-bottom: 0.75rem; }
        .text-success { color: var(--success); }
        .text-warning { color: var(--warning); }

        /* Modal Styles */
        .modal-overlay {
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(15, 23, 42, 0.6);
            backdrop-filter: blur(4px);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 2000;
            animation: fadeIn 0.3s ease-out;
        }
        .modal-card {
            width: 90%;
            max-width: 600px;
            background: white;
            border-radius: var(--radius-xl);
            overflow: hidden;
            box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
        }
        .modal-header {
            padding: 1.5rem;
            border-bottom: 1px solid #f1f5f9;
            display: flex;
            justify-content: space-between;
            align-items: center;
            background: #f8fafc;
        }
        .modal-header h3 { font-family: 'Outfit'; margin: 0; color: var(--primary); display: flex; align-items: center; gap: 0.75rem; }
        .close-btn { background: none; border: none; color: var(--secondary); cursor: pointer; font-size: 1.25rem; }
        .modal-body { padding: 1.5rem; max-height: 80vh; overflow-y: auto; }
        .modal-footer { padding: 1.5rem; border-top: 1px solid #f1f5f9; display: flex; justify-content: flex-end; gap: 1rem; }
        .med-row { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 0.75rem; margin-bottom: 1rem; }
        .medication-builder { background: #f8fafc; padding: 1.25rem; border-radius: var(--radius-lg); border: 1px dashed #cbd5e1; }
        textarea.form-input { resize: none; font-family: inherit; }
        .btn-sm { font-size: 0.75rem; padding: 0.2rem 0.6rem; border: 1px solid #e2e8f0; background: white; color: var(--secondary); }
        .btn-primary.btn-sm { background: linear-gradient(135deg, var(--primary), var(--primary-hover)); color: white; border: none; }
        .btn-sm.active { background: var(--primary); color: white; border-color: var(--primary); }

        .typing {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            font-style: italic;
            color: var(--secondary);
            animation: pulse-opacity 1.5s infinite;
        }

        @keyframes pulse-opacity {
            0%, 100% { opacity: 0.6; }
            50% { opacity: 1; }
        }

        @media (max-width: 1100px) {
            .dashboard-grid {
                grid-template-columns: 1fr;
            }

            .col-main,
            .col-side {
                grid-column: span 1 !important;
            }

            .patient-ai-widget {
                right: 1rem;
                bottom: 1rem;
            }

            .patient-ai-launcher-text {
                display: none;
            }

            .patient-ai-launcher {
                padding-right: 0.8rem;
            }

            .patient-ai-popout {
                width: min(100vw - 1.25rem, 420px);
            }
        }
    `;
    document.head.appendChild(style);
}

function openRequestReportModal(prefillId = '') {
    const modal = document.createElement('div');
    modal.id = 'requestReportModal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal-card glass-morphism">
            <div class="modal-header">
                <h3><i class="bi bi-file-earmark-medical-fill"></i> Request Report</h3>
                <button onclick="closeModalById('requestReportModal')" class="close-btn"><i class="bi bi-x-lg"></i></button>
            </div>
            <div class="modal-body">
                <p style="color:var(--secondary); font-size: 0.875rem; margin-bottom: 1.5rem;">Enter the Patient ID to request a report.</p>
                <div class="form-group">
                    <label class="form-label">Patient ID or Username</label>
                    <input type="text" id="reqPatientId" class="form-input" placeholder="e.g. PT-001 or john_doe" value="${typeof prefillId === 'string' ? prefillId : ''}">
                </div>
                <div class="form-group">
                    <label class="form-label">Report Name/Description</label>
                    <input type="text" id="reqReportName" class="form-input" placeholder="e.g. Blood Test Results">
                </div>
                <div style="display: flex; gap: 1rem; margin-top: 2rem;">
                    <button class="btn btn-outline" style="flex:1" onclick="closeModalById('requestReportModal')">Cancel</button>
                    <button class="btn btn-primary" style="flex:1" onclick="handleRequestReport()">Request Report</button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
}

async function handleRequestReport() {
    const patientId = document.getElementById('reqPatientId').value.trim();
    const reportName = document.getElementById('reqReportName').value.trim();

    if (!patientId || !reportName) return alert("Please fill all fields.");

    // Find patient by uniqueId, username or id
    const patient = state.patients.find(p => p.uniqueId === patientId || p.username === patientId || ('PT-00' + p.id) === patientId || ('#PT-00' + p.id) === patientId);

    let matchedPatient = patient;
    if (!matchedPatient) {
        // try fetching from firestore
        let q = query(collection(db, 'patients'), where('uniqueId', '==', patientId));
        let snap = await getDocs(q);
        if (!snap.empty) {
            matchedPatient = snap.docs[0].data();
        } else {
            let q2 = query(collection(db, 'patients'), where('username', '==', patientId));
            let snap2 = await getDocs(q2);
            if (!snap2.empty) {
                matchedPatient = snap2.docs[0].data();
            } else {
                return alert("Patient not found in your assigned patients.");
            }
        }
    }

    try {
        const reportData = {
            name: reportName,
            patientUsername: matchedPatient.username,
            patientName: matchedPatient.name,
            doctorUsername: state.user.username,
            date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
            status: 'Requested',
            imageUrl: null,
            timestamp: new Date().toISOString(),
            type: 'report_request'
        };

        const reportRef = await addDoc(collection(db, 'reports'), reportData);

        // Also store a dedicated request record for tracking
        await setDoc(doc(db, 'reportRequests', reportRef.id), {
            ...reportData,
            reportId: reportRef.id,
            requestedAt: new Date().toISOString(),
            requestedBy: state.user.username
        });

        alert("Report requested successfully!");
        closeModalById('requestReportModal');
        renderDashboard();
    } catch (err) {
        console.error("Error requesting report:", err);
        alert("Failed to request report.");
    }
}

function fulfillReportRequest(reportId) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = function (e) {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async function (ev) {
            try {
                const imageUrl = ev.target.result;
                const reportPayload = {
                    imageUrl: imageUrl,
                    status: 'Pending Review',
                    timestamp: new Date().toISOString()
                };
                await setDoc(doc(db, 'reports', reportId), reportPayload, { merge: true });

                const linkedRequest = state.reportRequests.find(
                    request => request.reportId === reportId || request.id === reportId
                );
                if (linkedRequest) {
                    await setDoc(doc(db, 'reportRequests', linkedRequest.id), {
                        ...reportPayload,
                        reportId
                    }, { merge: true });
                }
                alert("Report uploaded successfully!");
            } catch (err) {
                console.error("Error fulfilling request:", err);
                alert("Upload failed.");
            }
        };
        reader.readAsDataURL(file);
    };
    input.click();
}

async function handleReportReview(reportId, patientId) {
    try {
        const reportRef = doc(db, 'reports', reportId);
        await setDoc(reportRef, { viewedByDoctor: true }, { merge: true });

        // Fetch the latest report data (including image URL) directly from Firestore
        const reportSnap = await getDoc(reportRef);
        const reportData = reportSnap.exists() ? reportSnap.data() : null;

        if (reportData?.imageUrl) {
            previewImage(reportData.imageUrl, reportId);
        } else {
            viewPatientDetails(patientId);
        }
    } catch (err) {
        console.error("Error marking report as viewed:", err);
        const report = state.reports.find(r => r.id === reportId);
        if (report && report.imageUrl) {
            previewImage(report.imageUrl, reportId);
        } else {
            viewPatientDetails(patientId);
        }
    }
}

async function deleteReportPermanently(reportId) {
    if (!confirm("PERMANENTLY delete this report from the database? This cannot be undone.")) {
        return;
    }

    try {
        await deleteDoc(doc(db, 'reports', reportId));

        const linkedRequest = state.reportRequests.find(
            request => request.reportId === reportId || request.id === reportId
        );
        if (linkedRequest) {
            await deleteDoc(doc(db, 'reportRequests', linkedRequest.id));
        }

        alert("Report permanently removed.");
        renderDashboard();
    } catch (err) {
        console.error("Error deleting report:", err);
        alert("Failed to delete report.");
    }
}

function openReportGuidelinesModal(onConfirm) {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'reportGuidelinesModal';
    modal.style.zIndex = '3000';
    modal.onclick = (e) => { if (e.target === modal) modal.remove(); };

    modal.innerHTML = `
        <div class="modal-card" style="max-width: 500px; background: white; border-radius: 12px; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.5);">
            <div style="padding: 1.5rem; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; background: #f8fafc;">
                <h3 style="margin: 0; font-size: 1.25rem; color: var(--dark); font-family: 'Outfit'; display: flex; align-items: center; gap: 0.75rem;">
                    <i class="bi bi-info-circle-fill text-primary" style="font-size: 1.5rem;"></i> Report Upload Guidelines
                </h3>
                <button onclick="document.getElementById('reportGuidelinesModal').remove()" style="background: white; border: 1px solid #e2e8f0; width: 32px; height: 32px; border-radius: 50%; cursor: pointer; display: flex; align-items: center; justify-content: center; color: var(--secondary);">
                    <i class="bi bi-x-lg"></i>
                </button>
            </div>
            <div style="padding: 1.75rem; font-size: 0.875rem; color: var(--secondary); line-height: 1.6;">
                <p style="margin-bottom: 1.5rem; font-weight: 500; color: var(--dark); font-size: 1rem;">Please follow these guidelines to ensure your report is clear and readable for your doctor:</p>
                <div style="display: flex; flex-direction: column; gap: 1rem; margin-bottom: 1.75rem;">
                    <div style="display: flex; gap: 1rem; align-items: flex-start;">
                        <div style="width: 40px; height: 40px; border-radius: 50%; background: #e0f2fe; color: #0284c7; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 1.25rem;">
                            <i class="bi bi-brightness-high"></i>
                        </div>
                        <div>
                            <strong style="color: var(--dark); display: block; margin-bottom: 0.25rem; font-size: 0.95rem;">Good Lighting</strong>
                            Take the photo in a well-lit area. Avoid shadows over the document.
                        </div>
                    </div>
                    <div style="display: flex; gap: 1rem; align-items: flex-start;">
                        <div style="width: 40px; height: 40px; border-radius: 50%; background: #e0f2fe; color: #0284c7; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 1.25rem;">
                            <i class="bi bi-camera"></i>
                        </div>
                        <div>
                            <strong style="color: var(--dark); display: block; margin-bottom: 0.25rem; font-size: 0.95rem;">Clear Focus</strong>
                            Ensure the text is sharp and not blurry. Tap your screen to focus before capturing.
                        </div>
                    </div>
                    <div style="display: flex; gap: 1rem; align-items: flex-start;">
                        <div style="width: 40px; height: 40px; border-radius: 50%; background: #e0f2fe; color: #0284c7; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 1.25rem;">
                            <i class="bi bi-file-earmark"></i>
                        </div>
                        <div>
                            <strong style="color: var(--dark); display: block; margin-bottom: 0.25rem; font-size: 0.95rem;">Full Page</strong>
                            Capture the entire page, including edges. Ensure no text is cut off.
                        </div>
                    </div>
                    <div style="display: flex; gap: 1rem; align-items: flex-start;">
                        <div style="width: 40px; height: 40px; border-radius: 50%; background: #e0f2fe; color: #0284c7; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 1.25rem;">
                            <i class="bi bi-layers"></i>
                        </div>
                        <div>
                            <strong style="color: var(--dark); display: block; margin-bottom: 0.25rem; font-size: 0.95rem;">Flat Surface</strong>
                            Place the document on a flat surface to keep it straight and readable.
                        </div>
                    </div>
                </div>
                <div style="background: #f0fdf4; border: 1px solid #bbf7d0; padding: 1rem; border-radius: 8px; color: #166534; display: flex; gap: 0.75rem; align-items: center;">
                    <i class="bi bi-check-circle-fill" style="font-size: 1.25rem;"></i>
                    <span style="font-weight: 500;">Once you have a clear photo ready, click "Select File" to proceed.</span>
                </div>
            </div>
            <div style="padding: 1.25rem; border-top: 1px solid #e2e8f0; background: #f8fafc; display: flex; justify-content: flex-end; gap: 1rem;">
                <button class="btn btn-outline" onclick="document.getElementById('reportGuidelinesModal').remove()">Cancel</button>
                <button class="btn btn-primary" id="btnProceedReportUpload">Select File <i class="bi bi-arrow-right" style="margin-left: 0.5rem;"></i></button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('btnProceedReportUpload').onclick = () => {
        modal.remove();
        if (typeof onConfirm === 'function') onConfirm();
    };
}

function initiateFulfillRequest(reportId) {
    openReportGuidelinesModal(() => fulfillReportRequest(reportId));
}

// Explicit exposure for standard script
window.setRole = setRole;
window.switchTab = switchTab;
window.selectDoctor = selectDoctor;
window.openAdmin = openAdmin;
window.saveDoctorHtml = saveDoctorHtml;
window.resetDoctorHtml = resetDoctorHtml;
window.handleLogin = handleLogin;
window.handleLogout = handleLogout;
window.renderDashboard = renderDashboard;
window.viewPatientDetails = viewPatientDetails;
window.startEditPatient = startEditPatient;
window.openEditPatientFromTable = openEditPatientFromTable;
window.savePatientChanges = savePatientChanges;
window.closeModalById = closeModalById;
window.toggleAI = toggleAI;
window.sendMessage = sendMessage;
window.askMedicationPrompt = askMedicationPrompt;
window.clearPatientChat = clearPatientChat;
window.simulatePrescription = simulatePrescription;
window.editPrescription = editPrescription;
window.renderPrescriptionModal = renderPrescriptionModal;
window.addMedRow = addMedRow;
window.closeModal = closeModal;
window.togglePatientType = togglePatientType;
window.savePrescription = savePrescription;
window.simulateUpload = simulateUpload;
window.handleReportUpload = handleReportUpload;
window.previewImage = previewImage;
window.deleteReportPermanently = deleteReportPermanently;
window.markTaken = markTaken;
window.addDoctorProfile = addDoctorProfile;
window.deleteDoctorProfile = deleteDoctorProfile;
window.openLinkPatientModal = openLinkPatientModal;
window.handleLinkPatient = handleLinkPatient;
function initiateReportUpload() {
    openReportGuidelinesModal(() => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.onchange = handleReportUpload;
        input.click();
    });
}

window.initiateReportUpload = initiateReportUpload;
window.initiateFulfillRequest = initiateFulfillRequest;
window.searchExternalAI = searchExternalAI;

window.autoFillPatientInfo = function (name) {
    const alertDiv = document.getElementById('prescAllergyAlert');

    if (!name) {
        if (alertDiv) alertDiv.style.display = 'none';
        return;
    }

    const patient = state.patients.find(p => p.name === name);
    if (patient) {
        const idField = document.getElementById('prescPatientId');
        const userField = document.getElementById('prescPatientUser');
        const allergiesField = document.getElementById('prescAllergies');

        if (idField) idField.value = patient.uniqueId || `PT-00${patient.id}`;
        if (userField) userField.value = patient.username || '';
        if (allergiesField) allergiesField.value = patient.allergies && patient.allergies !== 'None reported' ? patient.allergies : '';

        if (alertDiv) {
            if (patient.allergies && patient.allergies !== 'None reported') {
                alertDiv.innerHTML = `
                    <div style="padding: 0.75rem; background: #fff1f2; border: 1px solid #fda4af; border-radius: 8px; display: flex; align-items: center; gap: 0.75rem; animation: pulse-red 2s infinite;">
                        <i class="bi bi-exclamation-triangle-fill" style="color: #e11d48;"></i>
                        <div style="font-size: 0.875rem; font-weight: 600; color: #9f1239;">Patient Allergy: ${patient.allergies}</div>
                    </div>
                `;
                alertDiv.style.display = 'block';
            } else {
                alertDiv.style.display = 'none';
            }
        }
    } else {
        if (alertDiv) alertDiv.style.display = 'none';
    }
};

window.checkNewPatientAllergies = async function () {
    const username = document.getElementById('prescPatientUser').value.trim();
    const patientId = document.getElementById('prescPatientId').value.trim();
    const alertDiv = document.getElementById('prescAllergyAlert');

    if (!username && !patientId) {
        alert("Please enter a username or patient ID first.");
        return;
    }

    let patientRef = null;

    // Check locally in state.patients first
    let p = state.patients.find(p => p.username === username || p.uniqueId === patientId || ('PT-00' + p.id) === patientId || ('#PT-00' + p.id) === patientId);

    if (p) {
        patientRef = p;
    }

    // if not found locally, fetch globally from firebase
    if (!patientRef && window.db) {
        try {
            const { collection, query, where, getDocs } = require('firebase/firestore');

            let q = query(collection(db, 'patients'), where('username', '==', username));
            let snap = await getDocs(q);
            if (!snap.empty) {
                patientRef = snap.docs[0].data();
            } else {
                let userQ = query(collection(db, 'users'), where('username', '==', username));
                let userSnap = await getDocs(userQ);
                if (!userSnap.empty) {
                    patientRef = userSnap.docs[0].data();
                }
            }
        } catch (err) {
            console.error("Error fetching patient globally:", err);
            // Firebase methods might already be global without require, let's try plain if above fails
            try {
                let q = query(collection(db, 'patients'), where('username', '==', username));
                let snap = await getDocs(q);
                if (!snap.empty) {
                    patientRef = snap.docs[0].data();
                }
            } catch (e) { }
        }
    }

    const nameField = document.getElementById('prescPatientNew');
    const allergiesField = document.getElementById('prescAllergies');

    if (patientRef) {
        if (patientRef.name && !nameField.value) {
            nameField.value = patientRef.name;
        }

        const allergies = patientRef.allergies || 'None reported';
        if (allergiesField) allergiesField.value = allergies !== 'None reported' ? allergies : '';

        if (alertDiv && allergies && allergies !== 'None reported') {
            alertDiv.innerHTML = `
                <div style="padding: 0.75rem; background: #fff1f2; border: 1px solid #fda4af; border-radius: 8px; display: flex; align-items: center; gap: 0.75rem; animation: pulse-red 2s infinite;">
                    <i class="bi bi-exclamation-triangle-fill" style="color: #e11d48;"></i>
                    <div style="font-size: 0.875rem; font-weight: 600; color: #9f1239;">Patient Allergy: ${allergies}</div>
                </div>
            `;
            alertDiv.style.display = 'block';
        } else {
            alertDiv.style.display = 'none';
        }

    } else {
        alert("Patient not found in system. You can still proceed by manually filling out the details.");
        if (alertDiv) alertDiv.style.display = 'none';
    }
}
