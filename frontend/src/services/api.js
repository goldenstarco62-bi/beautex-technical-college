import axios from 'axios';

// Remove trailing slash to prevent double-slash in URLs
const rawUrl = import.meta.env.VITE_API_URL || 'https://beautex-technical-college-tkp1.vercel.app/api';
const API_BASE_URL = rawUrl.replace(/\/+$/, '') + '/';

const api = axios.create({
    baseURL: API_BASE_URL,
    headers: {
        'Content-Type': 'application/json',
    },
});

// Public portal client: no staff token injection and no global 401 logout, so
// an applicant's lookup error can never clear a staff session.
const publicHttp = axios.create({
    baseURL: API_BASE_URL,
    headers: {
        'Content-Type': 'application/json',
    },
});

// Add token to every outgoing request
api.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

// ─── Global 401 / session-expired interceptor ─────────────────────────────
// If the backend returns 401 (token expired or invalid) on ANY request, clear
// auth storage immediately and signal AuthContext to log the user out.
// This runs even when the frontend inactivity timer hasn't fired yet (e.g.
// after a page refresh with a stale token).
api.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response?.status === 401) {
            const requestUrl = error.config?.url || '';

            // Never trigger session:expired for auth utility endpoints:
            // • auth/login  — login failures are handled by the login form itself
            // • auth/logout — calling logout() after token is gone would cause a
            //                 recursive loop: 401 → session:expired → logout() →
            //                 authAPI.logout() → 401 → session:expired → ...
            // • auth/ping   — heartbeat should fail silently if token expired
            const isBypassEndpoint =
                requestUrl.includes('auth/login') ||
                requestUrl.includes('auth/logout') ||
                requestUrl.includes('auth/ping');

            if (!isBypassEndpoint) {
                // Clear storage immediately so subsequent requests don't retry
                localStorage.removeItem('token');
                localStorage.removeItem('user');

                // Dispatch a synthetic event so AuthContext (which owns the
                // React state) can react and redirect to /login cleanly.
                window.dispatchEvent(new CustomEvent('session:expired'));
            }
        }
        return Promise.reject(error);
    }
);

// ─── Unit field normalizer ─────────────────────────────────────────────────
// The new global_units table uses unit_name/unit_code column names.
// All existing frontend pages use .name and .code.
// This interceptor transparently maps the new column names → old names so
// every existing component continues to work without modification.
function normalizeUnit(obj) {
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        if ('unit_name' in obj && !('name' in obj)) obj.name = obj.unit_name;
        if ('unit_code' in obj && !('code' in obj)) obj.code = obj.unit_code;
    }
    return obj;
}
function deepNormalizeUnits(data) {
    if (Array.isArray(data)) return data.map(deepNormalizeUnits);
    if (data && typeof data === 'object') {
        normalizeUnit(data);
        Object.values(data).forEach(v => { if (typeof v === 'object') deepNormalizeUnits(v); });
    }
    return data;
}

api.interceptors.response.use((response) => {
    const url = response.config?.url || '';
    // Apply normalization to unit-related endpoints
    if (url.includes('unit') || url.includes('course')) {
        response.data = deepNormalizeUnits(response.data);
    }
    return response;
}, null);


// Auth
export const authAPI = {
    login: (email, password) => api.post('auth/login', { email, password }),
    register: (email, password, role) => api.post('auth/register', { email, password, role }),
    forgotPassword: (data) => api.post('auth/forgot-password', data),
    resetPassword: (data) => api.post('auth/reset-password', data),
    changePassword: (data) => api.post('auth/change-password', data),
    getMe: () => api.get('auth/me'),
    // Lightweight heartbeat — just triggers the auth middleware which updates last_seen_at
    ping: () => api.get('auth/ping'),
    // Explicit logout — used for audit trail; fire-and-forget from the frontend
    logout: () => api.post('auth/logout').catch(() => {}),
};

// Profile
export const profileAPI = {
    get: () => api.get('profile'),
    update: (data) => api.put('profile', data),
};

// Students
export const studentsAPI = {
    getAll: (params) => api.get('students', { params }),
    getById: (id) => api.get(`students/${encodeURIComponent(id)}`),
    create: (data) => api.post('students', data),
    update: (id, data) => api.put(`students/${encodeURIComponent(id)}`, data),
    delete: (id) => api.delete(`students/${encodeURIComponent(id)}`),
    search: (query) => api.get(`students/search?q=${query}`),
    bulkUpdateStatus: (ids, status) => api.put('students/bulk-status', { ids, status }),
    logDocumentGeneration: (id, docType, action) =>
        api.post(`students/${encodeURIComponent(id)}/document-log`, { docType, action }),
};

// Admissions
export const applicantAPI = {
    list: (params) => api.get('applicants', { params }),
    stats: () => api.get('applicants/stats'),
    get: (id) => api.get(`applicants/${encodeURIComponent(id)}`),
    create: (data) => api.post('applicants', data),
    update: (id, data) => api.put(`applicants/${encodeURIComponent(id)}`, data),
    updateStatus: (id, status, notes) => api.patch(`applicants/${encodeURIComponent(id)}/status`, { status, notes }),
    remove: (id) => api.delete(`applicants/${encodeURIComponent(id)}`),
    listDocuments: (id) => api.get(`applicants/${encodeURIComponent(id)}/documents`),
    uploadDocument: (id, formData) => api.post(
        `applicants/${encodeURIComponent(id)}/documents`,
        formData,
        // The instance sets a JSON Content-Type by default. It must be removed in
        // transformRequest (headers: {'Content-Type': undefined} is re-merged to
        // application/json by axios) so the browser adds the multipart boundary.
        { transformRequest: [(data, headers) => {
            if (headers) {
                delete headers['Content-Type'];
                delete headers['content-type'];
            }
            return data;
        }] }
    ),
    downloadDocument: (id, docId) => api.get(
        `applicants/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}/download`,
        { responseType: 'blob' }
    ),
    verifyDocument: (id, docId, verified) => api.patch(
        `applicants/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}`, { verified }
    ),
    deleteDocument: (id, docId) => api.delete(
        `applicants/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}`
    ),
};

// Public admissions portal (no authentication)
export const publicAPI = {
    admissionsInfo: () => publicHttp.get('public/admissions'),
    submitApplication: (data) => publicHttp.post('public/admissions', data),
    trackApplication: (data) => publicHttp.post('public/admissions/track', data),
    // NOTE: Content-Type must be dropped in transformRequest, not via headers: {'Content-Type': undefined},
    // otherwise axios.mergeConfig resurrects the instance default (application/json) and the browser never
    // sets the multipart boundary, so multer sees no file.
    uploadDocument: (token, formData) => publicHttp.post('public/admissions/documents', formData, {
        headers: { Authorization: `Bearer ${token}` },
        transformRequest: [(data, headers) => {
            if (headers) {
                delete headers['Content-Type'];
                delete headers['content-type'];
            }
            return data;
        }],
    }),
    deleteDocument: (token, docId) => publicHttp.delete(
        `public/admissions/documents/${encodeURIComponent(docId)}`,
        { headers: { Authorization: `Bearer ${token}` } }
    ),
};


// Courses
export const coursesAPI = {
    getAll: (params) => api.get('courses', { params }),
    getById: (id) => api.get(`courses/${encodeURIComponent(id)}`),
    create: (data) => api.post('courses', data),
    update: (id, data) => api.put(`courses/${encodeURIComponent(id)}`, data),
    delete: (id) => api.delete(`courses/${encodeURIComponent(id)}`),
};

// Certificates
export const certificatesAPI = {
    getEligible: () => api.get('certificates/eligible'),
    getAll: (params) => api.get('certificates', { params }),
    getById: (id) => api.get(`certificates/${encodeURIComponent(id)}`),
    issue: (data) => api.post('certificates/issue', data),
    revoke: (id, data) => api.post(`certificates/${encodeURIComponent(id)}/revoke`, data),
    update: (id, data) => api.put(`certificates/${encodeURIComponent(id)}`, data),
};

// Faculty
export const facultyAPI = {
    getAll: (params) => api.get('faculty', { params }),
    getById: (id) => api.get(`faculty/${encodeURIComponent(id)}`),
    create: (data) => api.post('faculty', data),
    update: (id, data) => api.put(`faculty/${encodeURIComponent(id)}`, data),
    delete: (id) => api.delete(`faculty/${encodeURIComponent(id)}`),
};

// Attendance
export const attendanceAPI = {
    // FIX: Added studentId param so students can fetch only their own records server-side
    getAll: (course, date, studentId) => api.get('attendance', { params: { course, date, student_id: studentId } }),
    mark: (data) => api.post('attendance', data),
    markBatch: (data) => api.post('attendance/batch', data),
    update: (id, data) => api.put(`attendance/${encodeURIComponent(id)}`, data),
    delete: (id) => api.delete(`attendance/${encodeURIComponent(id)}`),
    getSummary: (params) => api.get('attendance/summary', { params }),
    getMonthlySummary: (params) => api.get('attendance/monthly-summary', { params }),
    getConfig: () => api.get('attendance/config'),
    getAlerts: (params) => api.get('attendance/alerts', { params }),
    notifyAlerts: (data) => api.post('attendance/alerts/notify', data),
};

// Trainer (staff) attendance
export const trainerAttendanceAPI = {
    getAll: (params) => api.get('trainer-attendance', { params }),
    getRoster: (params) => api.get('trainer-attendance/roster', { params }),
    getSummary: (params) => api.get('trainer-attendance/summary', { params }),
    mark: (data) => api.post('trainer-attendance', data),
    markBatch: (data) => api.post('trainer-attendance/batch', data),
    update: (id, data) => api.put(`trainer-attendance/${encodeURIComponent(id)}`, data),
    remove: (id) => api.delete(`trainer-attendance/${encodeURIComponent(id)}`),
};


// Grades
export const gradesAPI = {
    getAll: (course) => api.get('grades', { params: { course } }),
    getBatchStudents: (course) => api.get('grades/batch-students', { params: { course } }),
    createBatch: (data) => api.post('grades/batch', data),
    create: (data) => api.post('grades', data),
    update: (id, data) => api.put(`grades/${encodeURIComponent(id)}`, data),
    delete: (id) => api.delete(`grades/${encodeURIComponent(id)}`),
};

// Announcements
export const announcementsAPI = {
    getAll: (paramsOrCategory, priority) => {
        if (typeof paramsOrCategory === 'object' && paramsOrCategory !== null) {
            return api.get('announcements', { params: paramsOrCategory });
        }
        return api.get('announcements', { params: { category: paramsOrCategory, priority } });
    },
    create: (data) => api.post('announcements', data),
    update: (id, data) => api.put(`announcements/${encodeURIComponent(id)}`, data),
    delete: (id) => api.delete(`announcements/${encodeURIComponent(id)}`),
};

// Notifications
export const notificationsAPI = {
    getAll: () => api.get('notifications'),
    getUnreadCount: () => api.get('notifications/unread-count'),
    markRead: (id) => api.put(`notifications/${encodeURIComponent(id)}/read`),
    markAllRead: () => api.put('notifications/mark-all-read'),
};

// Dashboard & Stats
export const dashboardAPI = {
    getStats: () => api.get('stats/dashboard'),
    search: (q) => api.get(`stats/search?q=${encodeURIComponent(q)}`),
};

// Student Dashboard (consolidated — replaces 9 individual round-trips)
export const studentDashboardAPI = {
    getAll: () => api.get('student-dashboard'),
};


// Sessions (Schedule)

export const sessionsAPI = {
    getAll: (params) => api.get('sessions', { params }),
    create: (data) => api.post('sessions', data),
    delete: (id) => api.delete(`sessions/${encodeURIComponent(id)}`),
};

// Users (Superadmin Only)
export const usersAPI = {
    getAll: () => api.get('users'),
    updateRole: (id, role) => api.put(`users/${encodeURIComponent(id)}/role`, { role }),
    updateStatus: (id, status) => api.put(`users/${encodeURIComponent(id)}/status`, { status }),
    resetPassword: (id) => api.put(`users/${encodeURIComponent(id)}/password`),
    resetByEmail: (email) => api.post('users/reset-by-email', { email }),
    delete: (id) => api.delete(`users/${encodeURIComponent(id)}`),
    updateFinancePermission: (id, can_edit_finance) => api.put(`users/${encodeURIComponent(id)}/finance-permission`, { can_edit_finance }),
    updateStudentPermission: (id, can_edit_students) => api.put(`users/${encodeURIComponent(id)}/student-permission`, { can_edit_students }),
    updateCertificatePermission: (id, can_issue_certificates) => api.put(`users/${encodeURIComponent(id)}/certificate-permission`, { can_issue_certificates }),
    getAuditLogs: (params) => api.get('audit-logs', { params }),
};

// Academic Reports
export const reportsAPI = {
    getAll: (params) => api.get('reports', { params }),
    getStudentReports: (studentId) => api.get(`reports/student/${encodeURIComponent(studentId)}`),
    create: (data) => api.post('reports', data),
    update: (id, data) => api.put(`reports/${encodeURIComponent(id)}`, data),
    delete: (id) => api.delete(`reports/${encodeURIComponent(id)}`),
};

// Activity Reports (College-wide)
export const activityReportsAPI = {
    getDailyReports: (params) => api.get('activity-reports/daily', { params }),
    getDailyReport: (date) => api.get(`activity-reports/daily/${date}`),
    createDailyReport: (data) => api.post('activity-reports/daily', data),
    updateDailyReport: (id, data) => api.put(`activity-reports/daily/${id}`, data),
    deleteDailyReport: (id) => api.delete(`activity-reports/daily/${id}`),
    getWeeklyReports: (params) => api.get('activity-reports/weekly', { params }),
    getWeeklyReport: (id) => api.get(`activity-reports/weekly/${id}`),
    createWeeklyReport: (data) => api.post('activity-reports/weekly', data),
    updateWeeklyReport: (id, data) => api.put(`activity-reports/weekly/${id}`, data),
    deleteWeeklyReport: (id) => api.delete(`activity-reports/weekly/${id}`),
    getMonthlyReports: (params) => api.get('activity-reports/monthly', { params }),
    getMonthlyReport: (id) => api.get(`activity-reports/monthly/${id}`),
    createMonthlyReport: (data) => api.post('activity-reports/monthly', data),
    updateMonthlyReport: (id, data) => api.put(`activity-reports/monthly/${id}`, data),
    deleteMonthlyReport: (id) => api.delete(`activity-reports/monthly/${id}`),
    getSummary: () => api.get('activity-reports/summary'),
    getById: (id, type) => {
        if (type === 'daily') return api.get(`activity-reports/daily/id/${id}`);
        return api.get(`activity-reports/${type}/${id}`);
    },
    getAutoCapture: (params) => api.get('activity-reports/auto-capture', { params }),
    getConsolidated: (params) => api.get('activity-reports/consolidated', { params }),
    getConsolidatedDept: (params) => api.get('activity-reports/consolidated-dept', { params }),
    getAcademicSummary: (params) => api.get('activity-reports/academic-summary', { params }),
    generateDailyAttendanceReport: (date) => api.post('activity-reports/generate-daily-attendance', { date }),
    listAttendanceReports: () => api.get('activity-reports/attendance-list'),
    downloadAttendanceReport: (fileName) => api.get(`activity-reports/attendance-download/${encodeURIComponent(fileName)}`, { responseType: 'blob' })
        .then(res => {
            const url = URL.createObjectURL(res.data);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            a.click();
            URL.revokeObjectURL(url);
        }),
};



// Finance
export const financeAPI = {
    getFeeStructures: () => api.get('finance/fees'),
    updateFeeStructure: (id, data) => api.put(`finance/fees/${encodeURIComponent(id)}`, data),
    deleteFeeStructure: (id) => api.delete(`finance/fees/${encodeURIComponent(id)}`),
    getStudentFees: (studentId) => api.get(`finance/student-fees/${encodeURIComponent(studentId)}`),
    getAllStudentFees: () => api.get('finance/student-fees'),
    updateStudentFee: (id, data) => api.put(`finance/student-fees/${encodeURIComponent(id)}`, data),
    getPayments: (paramsOrStudentId) => {
        if (typeof paramsOrStudentId === 'object' && paramsOrStudentId !== null) {
            return api.get('finance/payments', { params: paramsOrStudentId });
        }
        return api.get('finance/payments', { params: paramsOrStudentId ? { studentId: paramsOrStudentId } : {} });
    },
    recordPayment: (data) => api.post('finance/payments', data),
    updatePayment: (id, data) => api.put(`finance/payments/${encodeURIComponent(id)}`, data),
    deletePayment: (id) => api.delete(`finance/payments/${encodeURIComponent(id)}`),
    getAnalytics: () => api.get('finance/analytics'),
    syncLedger: () => api.post('finance/sync'),
    createFeeStructure: (data) => api.post('finance/fees', data),

    // Monthly Fee Tracking
    getMonthlyTracking: (params) => api.get('finance/monthly-tracking', { params }),
    getMonthlyStatus: (params) => api.get('finance/monthly-tracking/status', { params }),
    getStudentMonthlyTracking: (studentId) => api.get(`finance/monthly-tracking/${encodeURIComponent(studentId)}`),
    recordMonthlyPayment: (data) => api.post('finance/monthly-tracking/record', data),
    initMonthlyRecords: (data) => api.post('finance/monthly-tracking/init', data),
    getMonthlyAlerts: () => api.get('finance/monthly-alerts'),
    getMonthlyReport: (params) => api.get('finance/monthly-report', { params }),
    exportMonthlyReport: (params, fileName) => api.get('finance/monthly-export', { params, responseType: 'blob' })
        .then(res => {
            const url = URL.createObjectURL(res.data);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            a.click();
            URL.revokeObjectURL(url);
        }),
};

// Materials
export const materialsAPI = {
    getAll: (courseId) => api.get('materials', { params: courseId ? { courseId } : {} }),
    upload: (data) => {
        // data = { course_id, title, description, file (File object) OR file_url (string) }
        if (data.file instanceof File) {
            const formData = new FormData();
            formData.append('course_id', data.course_id);
            formData.append('title', data.title);
            if (data.description) formData.append('description', data.description);
            formData.append('file', data.file);
            return api.post('materials', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
        }
        // URL-based fallback — send as regular JSON
        return api.post('materials', data);
    },
    delete: (id) => api.delete(`materials/${encodeURIComponent(id)}`),
    // FIX: Downloads via the streaming endpoint instead of a raw base64 data URI.
    // This ensures proper filename and Content-Type headers are sent by the server.
    download: (id, fileName) => api.get(`materials/${encodeURIComponent(id)}/download`, { responseType: 'blob' })
        .then(res => {
            const url = URL.createObjectURL(res.data);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName || 'download';
            a.click();
            URL.revokeObjectURL(url);
        }),
    // Returns the full download URL (optionally with auth token as query param for <a> hrefs)
    getDownloadUrl: (id) => `${API_BASE_URL}materials/${encodeURIComponent(id)}/download`,
};

// Academic Master
export const academicAPI = {
    getDepartments: () => api.get('academic/departments'),
    createDepartment: (data) => api.post('academic/departments', data),
    updateDepartment: (id, data) => api.put(`academic/departments/${id}`, data),
    deleteDepartment: (id) => api.delete(`academic/departments/${id}`),
    getPeriods: () => api.get('academic/periods'),
    createPeriod: (data) => api.post('academic/periods', data),
    updatePeriod: (id, data) => api.put(`academic/periods/${id}`, data),
    activatePeriod: (id) => api.put(`academic/periods/${id}/activate`),
    deletePeriod: (id) => api.delete(`academic/periods/${id}`),
    promoteStudents: (data) => api.post('academic/promote', data),
    getGradingScale: () => api.get('academic/grading-scale'),
    getReportCard: (params) => api.get('academic/report-card', { params }),
};

// Settings
export const settingsAPI = {
    get: () => api.get('settings'),
    update: (data) => api.put('settings', data),
    uploadFile: (formData) => api.post('settings/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
    uploadSettingFile: (formData) => api.post('settings/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
    exportBackup: () => api.get('settings/backup/export', { responseType: 'blob' }),
    integrationStatus: (params = {}) => api.get('settings/integrations/status', { params }),
    dashboardStats: () => api.get('settings/dashboard-stats'),
    restoreBackup: (formData) => api.post('settings/backup/restore', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
    }),
};

// Interactions
export const interactionAPI = {
    get: (type, id) => api.get('interactions', { params: { entity_type: type, entity_id: id } }),
    create: (data) => api.post('interactions', data),
    react: (id, emoji) => api.post(`interactions/${id}/react`, { emoji }),
    delete: (id) => api.delete(`interactions/${id}`),
};

// Trainer Reports
export const trainerReportsAPI = {
    getAll: () => api.get('trainer-reports'),
    create: (data) => api.post('trainer-reports', data),
    delete: (id) => api.delete(`trainer-reports/${id}`),
};

// Student Daily Progress Reports
export const studentDailyReportsAPI = {
    getAll: (params) => api.get('student-daily-reports', { params }),
    create: (data) => api.post('student-daily-reports', data),
    addStudentComment: (id, data) => api.patch(`student-daily-reports/${id}/student-comment`, data),
    delete: (id) => api.delete(`student-daily-reports/${id}`),
};

// Inventory Management
export const inventoryAPI = {
    getDashboard: () => api.get('inventory/dashboard'),
    getStockSummary: () => api.get('inventory/stock-summary'),
    // Multi-item Requisitions Workflow
    getRequisitions: (params) => api.get('inventory/requisitions', { params }),
    getRequisition: (id) => api.get(`inventory/requisitions/${id}`),
    createRequisition: (data) => api.post('inventory/requisitions', data),
    submitRequisition: (id) => api.post(`inventory/requisitions/${id}/submit`),
    approveRequisition: (id, data) => api.post(`inventory/requisitions/${id}/approve`, data),
    rejectRequisition: (id, data) => api.post(`inventory/requisitions/${id}/reject`, data),
    requestModification: (id, data) => api.post(`inventory/requisitions/${id}/request-modification`, data),
    resubmitRequisition: (id, data) => api.post(`inventory/requisitions/${id}/resubmit`, data),
    issueItems: (id, data) => api.post(`inventory/requisitions/${id}/issue`, data),
    confirmCollection: (id) => api.post(`inventory/requisitions/${id}/confirm-collection`),
    cancelRequisition: (id) => api.post(`inventory/requisitions/${id}/cancel`),
    // Categories
    getCategories: () => api.get('inventory/categories'),
    createCategory: (data) => api.post('inventory/categories', data),
    updateCategory: (id, data) => api.put(`inventory/categories/${id}`, data),
    deleteCategory: (id) => api.delete(`inventory/categories/${id}`),
    // Locations
    getLocations: () => api.get('inventory/locations'),
    createLocation: (data) => api.post('inventory/locations', data),
    deleteLocation: (id) => api.delete(`inventory/locations/${id}`),
    // Items
    getItems: (params) => api.get('inventory/items', { params }),
    getItem: (id) => api.get(`inventory/items/${id}`),
    createItem: (data) => api.post('inventory/items', data),
    updateItem: (id, data) => api.put(`inventory/items/${id}`, data),
    deleteItem: (id) => api.delete(`inventory/items/${id}`),
    // Suppliers
    getSuppliers: () => api.get('inventory/suppliers'),
    createSupplier: (data) => api.post('inventory/suppliers', data),
    updateSupplier: (id, data) => api.put(`inventory/suppliers/${id}`, data),
    deleteSupplier: (id) => api.delete(`inventory/suppliers/${id}`),
    // Stock In/Out
    getStockIn: () => api.get('inventory/stock-in'),
    createStockIn: (data) => api.post('inventory/stock-in', data),
    getStockOut: () => api.get('inventory/stock-out'),
    createStockOut: (data) => api.post('inventory/stock-out', data),
    // Department Requests
    getRequests: (params) => api.get('inventory/requests', { params }),
    createRequest: (data) => api.post('inventory/requests', data),
    updateRequest: (id, data) => api.put(`inventory/requests/${id}`, data),
    deleteRequest: (id) => api.delete(`inventory/requests/${id}`),
    // Purchase Requests
    getPurchases: () => api.get('inventory/purchases'),
    createPurchase: (data) => api.post('inventory/purchases', data),
    updatePurchase: (id, data) => api.put(`inventory/purchases/${id}`, data),
    deletePurchase: (id) => api.delete(`inventory/purchases/${id}`),
    // Procurement Wishlist
    getWishlist: (params) => api.get('inventory/wishlist', { params }),
    createWishlist: (data) => api.post('inventory/wishlist', data),
    updateWishlist: (id, data) => api.put(`inventory/wishlist/${id}`, data),
    deleteWishlist: (id) => api.delete(`inventory/wishlist/${id}`),
    // Assets
    getAssets: () => api.get('inventory/assets'),
    createAsset: (data) => api.post('inventory/assets', data),
    updateAsset: (id, data) => api.put(`inventory/assets/${id}`, data),
    deleteAsset: (id) => api.delete(`inventory/assets/${id}`),
    // Damage Logs
    getDamageLogs: () => api.get('inventory/damage-logs'),
    createDamageLog: (data) => api.post('inventory/damage-logs', data),
    // Reports
    getReport: (type) => api.get(`inventory/reports/${type}`),
};

// ── Course Units API (per-course, legacy) ─────────────────────────────────────
export const courseUnitsAPI = {
    getUnits: (courseId) => api.get(`courses/${courseId}/units`),
    createUnit: (courseId, data) => api.post(`courses/${courseId}/units`, data),
    updateUnit: (courseId, unitId, data) => api.put(`courses/${courseId}/units/${unitId}`, data),
    deleteUnit: (courseId, unitId) => api.delete(`courses/${courseId}/units/${unitId}`),
    reorderUnits: (courseId, order) => api.post(`courses/${courseId}/units/reorder`, { order }),
};

// ── Master Units API (independent unit library, admin-managed) ────────────────
export const masterUnitsAPI = {
    // Core CRUD
    getAll: (params) => api.get('units', { params }),
    create: (data) => api.post('units', data),
    update: (unitId, data) => api.put(`units/${unitId}`, data),
    updateStatus: (unitId, status) => api.patch(`units/${unitId}/status`, { status }),
    delete: (unitId) => api.delete(`units/${unitId}`),
    // Course assignments
    getUnitCourses: (unitId) => api.get(`units/${unitId}/courses`),
    assignToCourse: (unitId, course_id) => api.post(`units/${unitId}/courses`, { course_id }),
    removeFromCourse: (unitId, courseId) => api.delete(`units/${unitId}/courses/${courseId}`),
    setCourseAssignments: (courseId, unit_ids) => api.put(`courses/${courseId}/units/assignments`, { unit_ids }),
};

// ── Student Unit Marks API ────────────────────────────────────────────────────
export const studentUnitMarksAPI = {
    getMarks: (params) => api.get('student-unit-marks', { params }),
    saveMark: (data) => api.post('student-unit-marks', data),
    batchSave: (data) => api.post('student-unit-marks/batch', data),
    deleteMark: (id) => api.delete(`student-unit-marks/${id}`),
    getFinalExams: (params) => api.get('student-unit-marks/final-exams', { params }),
    saveFinalExam: (data) => api.post('student-unit-marks/final-exams', data),
};

// ── Unit Coverage Tracking API ────────────────────────────────────────────────
export const unitCoverageAPI = {
    getCourseCoverage: (courseId, params) => api.get(`unit-coverage/courses/${encodeURIComponent(courseId)}`, { params }),
    markCovered: (data) => api.post('unit-coverage/mark', data),
    deleteLog: (logId) => api.delete(`unit-coverage/logs/${logId}`),
    getLogs: (params) => api.get('unit-coverage/logs', { params }),
    getAnalytics: (params) => api.get('unit-coverage/analytics', { params }),
    getAdminOverview: (params) => api.get('unit-coverage/admin', { params }),
    submitConfirmation: (data) => api.post('unit-coverage/confirmations', data),
    getConfirmations: (params) => api.get('unit-coverage/confirmations', { params }),
    getStudentProgress: () => api.get('unit-coverage/student-progress'),
    updateUnit: (unitId, data) => api.put(`unit-coverage/units/${encodeURIComponent(unitId)}`, data),
    reorderUnits: (courseId, order) => api.post(`unit-coverage/courses/${encodeURIComponent(courseId)}/units/reorder`, { order }),
};

// ── CAT Periods API ───────────────────────────────────────────────────────────
export const catPeriodsAPI = {
    getAll: (params) => api.get('cat-periods', { params }),
    create: (data) => api.post('cat-periods', data),
    update: (id, data) => api.put(`cat-periods/${encodeURIComponent(id)}`, data),
    delete: (id) => api.delete(`cat-periods/${encodeURIComponent(id)}`),
};

// ── CAT Results Workflow API ──────────────────────────────────────────────────
export const catResultsAPI = {
    getResults: (params) => api.get('cat-results', { params }),
    createResult: (data) => api.post('cat-results', data),
    batchCreate: (data) => api.post('cat-results/batch', data),
    updateResult: (id, data) => api.put(`cat-results/${encodeURIComponent(id)}`, data),
    deleteResult: (id) => api.delete(`cat-results/${encodeURIComponent(id)}`),
    submitResult: (id) => api.post(`cat-results/${encodeURIComponent(id)}/submit`),
    approveResult: (id) => api.post(`cat-results/${encodeURIComponent(id)}/approve`),
    publishResult: (id) => api.post(`cat-results/${encodeURIComponent(id)}/publish`),
    bulkSubmit: (data) => api.post('cat-results/bulk-submit', data),
    bulkApprove: (data) => api.post('cat-results/bulk-approve', data),
    bulkPublish: (data) => api.post('cat-results/bulk-publish', data),
    getStats: (params) => api.get('cat-results/stats', { params }),
    getAuditLogs: (params) => api.get('cat-results/audit-log', { params }),
};

// ── Trainer Unit Assignments API ─────────────────────────────────────────────
export const trainerUnitsAPI = {
    getAssignments: (params) => api.get('trainer-units', { params }),
    getMyUnits: () => api.get('trainer-units/my-units'),
    createAssignment: (data) => api.post('trainer-units', data),
    bulkSetAssignments: (data) => api.post('trainer-units/bulk-set', data),
    deleteAssignment: (id) => api.delete(`trainer-units/${id}`),
};

// ── Unit Offerings API (one unit taught by one lecturer to one group) ─────────
export const unitOfferingsAPI = {
    getAll: (params) => api.get('unit-offerings', { params }),
    getMine: () => api.get('unit-offerings/mine'),
    getById: (id) => api.get(`unit-offerings/${encodeURIComponent(id)}`),
    create: (data) => api.post('unit-offerings', data),
    update: (id, data) => api.put(`unit-offerings/${encodeURIComponent(id)}`, data),
    delete: (id) => api.delete(`unit-offerings/${encodeURIComponent(id)}`),
    getStudents: (id) => api.get(`unit-offerings/${encodeURIComponent(id)}/students`),
    setStudents: (id, studentIds) => api.put(`unit-offerings/${encodeURIComponent(id)}/students`, { student_ids: studentIds }),
    addStudents: (id, studentIds) => api.post(`unit-offerings/${encodeURIComponent(id)}/students/bulk-add`, { student_ids: studentIds }),
    removeStudent: (id, studentId) => api.delete(`unit-offerings/${encodeURIComponent(id)}/students/${encodeURIComponent(studentId)}`),
};

export default api;
