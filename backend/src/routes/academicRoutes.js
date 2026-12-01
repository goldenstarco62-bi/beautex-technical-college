/**
 * Academic Routes — Attendance, Grades, Sessions, Reports, Materials, Announcements
 */
import express from 'express';
import * as attendanceController from '../controllers/attendanceController.js';
import * as trainerAttendanceController from '../controllers/trainerAttendanceController.js';
import * as gradeController from '../controllers/gradeController.js';
import * as announcementController from '../controllers/announcementController.js';
import notificationController from '../controllers/notificationController.js';
import * as sessionController from '../controllers/sessionController.js';
import * as reportController from '../controllers/reportController.js';
import * as activityReportController from '../controllers/activityReportController.js';
import * as academicController from '../controllers/academicController.js';
import * as materialController from '../controllers/materialController.js';
import * as trainerReportController from '../controllers/trainerReportController.js';
import * as studentDailyReportController from '../controllers/studentDailyReportController.js';
import * as statsController from '../controllers/statsController.js';
import * as interactionController from '../controllers/interactionController.js';
import * as courseUnitController from '../controllers/courseUnitController.js';
import * as studentUnitMarksController from '../controllers/studentUnitMarksController.js';
import * as unitCoverageController from '../controllers/unitCoverageController.js';
import * as catController from '../controllers/catController.js';
import * as catResultsController from '../controllers/catResultsController.js';
import * as academicReportController from '../controllers/academicReportController.js';
import * as trainerUnitController from '../controllers/trainerUnitController.js';
import * as unitOfferingController from '../controllers/unitOfferingController.js';
import * as certificateController from '../controllers/certificateController.js';
import { authenticateToken, authorizeRoles, authorizeCertificateIssue } from '../middleware/auth.js';
import { upload } from '../middleware/upload.js';

const router = express.Router();

// ── Dashboard Stats ───────────────────────────────────────────────────────────
router.get('/stats/dashboard', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), statsController.getDashboardStats);
router.get('/stats/search', authenticateToken, statsController.globalSearch);

// ── Attendance ────────────────────────────────────────────────────────────────
router.get('/attendance/monthly-summary', authenticateToken, attendanceController.getMonthlyAttendanceSummary);
router.get('/attendance/summary', authenticateToken, authorizeRoles('admin', 'superadmin', 'teacher'), attendanceController.getAttendanceSummary);
router.get('/attendance/config', authenticateToken, attendanceController.getAttendanceSettings);
router.get('/attendance/alerts', authenticateToken, attendanceController.getAttendanceAlerts);
router.post('/attendance/alerts/notify', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), attendanceController.notifyAttendanceAlerts);
router.post('/attendance/batch', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), attendanceController.markAttendanceBatch);
router.get('/attendance', authenticateToken, attendanceController.getAllAttendance);
router.post('/attendance', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), attendanceController.markAttendance);
router.put('/attendance/:id', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), attendanceController.updateAttendance);
router.delete('/attendance/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), attendanceController.deleteAttendance);

// ── Trainer Attendance ────────────────────────────────────────────────────────
router.get('/trainer-attendance/roster', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), trainerAttendanceController.getTrainerAttendanceRoster);
router.get('/trainer-attendance/summary', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), trainerAttendanceController.getTrainerAttendanceSummary);
router.post('/trainer-attendance/batch', authenticateToken, authorizeRoles('admin', 'superadmin'), trainerAttendanceController.markTrainerAttendanceBatch);
router.get('/trainer-attendance', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), trainerAttendanceController.getAllTrainerAttendance);
router.post('/trainer-attendance', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), trainerAttendanceController.markTrainerAttendance);
router.put('/trainer-attendance/:id', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), trainerAttendanceController.updateTrainerAttendance);
router.delete('/trainer-attendance/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), trainerAttendanceController.deleteTrainerAttendance);

// ── Grades ────────────────────────────────────────────────────────────────────
router.get('/grades', authenticateToken, gradeController.getAllGrades);
router.get('/grades/batch-students', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), gradeController.getBatchStudents);
router.post('/grades/batch', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), gradeController.createBatchGrades);
router.post('/grades', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), gradeController.createGrade);
router.put('/grades/:id', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), gradeController.updateGrade);
router.delete('/grades/:id', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), gradeController.deleteGrade);

// ── Master Units (admin-managed independent unit library) ─────────────────────
router.get('/units', authenticateToken, courseUnitController.getAllUnits);
router.post('/units', authenticateToken, authorizeRoles('admin', 'superadmin'), courseUnitController.createUnit);
router.put('/units/:unitId', authenticateToken, authorizeRoles('admin', 'superadmin'), courseUnitController.updateUnit);
router.patch('/units/:unitId/status', authenticateToken, authorizeRoles('admin', 'superadmin'), courseUnitController.toggleUnitStatus);
router.delete('/units/:unitId', authenticateToken, authorizeRoles('admin', 'superadmin'), courseUnitController.deleteUnit);
// Course–Unit assignment (many-to-many)
router.get('/units/:unitId/courses', authenticateToken, courseUnitController.getUnitCourses);
router.post('/units/:unitId/courses', authenticateToken, authorizeRoles('admin', 'superadmin'), courseUnitController.assignUnitToCourse);
router.delete('/units/:unitId/courses/:courseId', authenticateToken, authorizeRoles('admin', 'superadmin'), courseUnitController.unassignUnitFromCourse);
router.put('/courses/:courseId/units/assignments', authenticateToken, authorizeRoles('admin', 'superadmin'), courseUnitController.setCourseUnitAssignments);

// ── Trainer Unit Assignments (Trainer X teaches Unit Y in Course Z) ───────────
router.get('/trainer-units/my-units', authenticateToken, authorizeRoles('teacher'), trainerUnitController.getMyUnits);
router.get('/trainer-units', authenticateToken, trainerUnitController.getTrainerUnitAssignments);
router.post('/trainer-units', authenticateToken, authorizeRoles('admin', 'superadmin'), trainerUnitController.assignTrainerUnit);
router.post('/trainer-units/bulk-set', authenticateToken, authorizeRoles('admin', 'superadmin'), trainerUnitController.bulkSetTrainerUnits);
router.delete('/trainer-units/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), trainerUnitController.removeTrainerUnit);

// ── Unit Offerings (one unit taught by one lecturer to one group of students) ──
router.get('/unit-offerings/mine', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), unitOfferingController.getMyOfferings);
router.get('/unit-offerings', authenticateToken, unitOfferingController.getOfferings);
router.post('/unit-offerings', authenticateToken, authorizeRoles('admin', 'superadmin'), unitOfferingController.createOffering);
router.get('/unit-offerings/:id', authenticateToken, unitOfferingController.getOffering);
router.put('/unit-offerings/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), unitOfferingController.updateOffering);
router.delete('/unit-offerings/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), unitOfferingController.deleteOffering);
router.get('/unit-offerings/:id/students', authenticateToken, unitOfferingController.getOfferingStudents);
router.put('/unit-offerings/:id/students', authenticateToken, authorizeRoles('admin', 'superadmin'), unitOfferingController.setOfferingStudents);
router.post('/unit-offerings/:id/students/bulk-add', authenticateToken, authorizeRoles('admin', 'superadmin'), unitOfferingController.addOfferingStudents);
router.delete('/unit-offerings/:id/students/:studentId', authenticateToken, authorizeRoles('admin', 'superadmin'), unitOfferingController.removeOfferingStudent);

// ── Course Units (competency-based grading, per-course) ───────────────────────
router.get('/courses/:courseId/units', authenticateToken, courseUnitController.getCourseUnits);
router.post('/courses/:courseId/units/reorder', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), courseUnitController.reorderCourseUnits);
router.post('/courses/:courseId/units', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), courseUnitController.createCourseUnit);
router.put('/courses/:courseId/units/:unitId', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), courseUnitController.updateCourseUnit);
router.delete('/courses/:courseId/units/:unitId', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), courseUnitController.deleteCourseUnit);

// ── Student Unit Marks (competency-based grading) ─────────────────────────────
router.get('/student-unit-marks', authenticateToken, studentUnitMarksController.getStudentUnitMarks);
router.get('/student-unit-marks/final-exams', authenticateToken, studentUnitMarksController.getFinalExams);
router.post('/student-unit-marks/final-exams', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), studentUnitMarksController.saveFinalExam);
router.post('/student-unit-marks/batch', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), studentUnitMarksController.batchSaveUnitMarks);
router.post('/student-unit-marks', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), studentUnitMarksController.saveStudentUnitMark);
router.delete('/student-unit-marks/:id', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), studentUnitMarksController.deleteStudentUnitMark);

// ── Announcements ─────────────────────────────────────────────────────────────
router.get('/announcements', authenticateToken, announcementController.getAllAnnouncements);
router.post('/announcements', authenticateToken, authorizeRoles('admin', 'superadmin'), announcementController.createAnnouncement);
router.put('/announcements/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), announcementController.updateAnnouncement);
router.delete('/announcements/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), announcementController.deleteAnnouncement);

// ── Notifications ─────────────────────────────────────────────────────────────
router.get('/notifications', authenticateToken, notificationController.getAll);
router.get('/notifications/unread-count', authenticateToken, notificationController.getUnreadCount);
router.put('/notifications/mark-all-read', authenticateToken, notificationController.markAllRead);
router.patch('/notifications/read-all', authenticateToken, notificationController.markAllRead);
router.put('/notifications/:id/read', authenticateToken, notificationController.markRead);

// ── Sessions (Timetable) ──────────────────────────────────────────────────────
router.get('/sessions', authenticateToken, sessionController.getAllSessions);
router.post('/sessions', authenticateToken, authorizeRoles('admin', 'superadmin'), sessionController.createSession);
router.delete('/sessions/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), sessionController.deleteSession);

// ── Academic Master (Departments & Periods) ───────────────────────────────────
router.get('/academic/departments', authenticateToken, academicController.getDepartments);
router.post('/academic/departments', authenticateToken, authorizeRoles('admin', 'superadmin'), academicController.createDepartment);
router.put('/academic/departments/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), academicController.updateDepartment);
router.delete('/academic/departments/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), academicController.deleteDepartment);
router.get('/academic/periods', authenticateToken, academicController.getAcademicPeriods);
router.post('/academic/periods', authenticateToken, authorizeRoles('admin', 'superadmin'), academicController.createAcademicPeriod);
router.put('/academic/periods/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), academicController.updateAcademicPeriod);
router.put('/academic/periods/:id/activate', authenticateToken, authorizeRoles('admin', 'superadmin'), academicController.setActivePeriod);
router.delete('/academic/periods/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), academicController.deleteAcademicPeriod);
router.post('/academic/promote', authenticateToken, authorizeRoles('admin', 'superadmin'), academicController.promoteStudents);
router.get('/academic/grading-scale', authenticateToken, academicController.getGradingScale);
router.get('/academic/report-card', authenticateToken, academicReportController.getReportCard);

// ── Academic Reports ──────────────────────────────────────────────────────────
router.get('/reports', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), reportController.getAllReports);
router.get('/reports/student/:studentId', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), reportController.getStudentReports);
router.post('/reports', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), reportController.createReport);
router.put('/reports/:id', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), reportController.updateReport);
router.delete('/reports/:id', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), reportController.deleteReport);

// ── Activity Reports ──────────────────────────────────────────────────────────
// Daily
router.get('/activity-reports/daily', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.getAllDailyReports);
// FIX: Specific routes must come before parameterized wildcard routes to avoid shadowing
router.get('/activity-reports/daily/id/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.getDailyReportById);
router.get('/activity-reports/daily/:date', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.getDailyReport);
router.post('/activity-reports/daily', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.createDailyReport);
router.put('/activity-reports/daily/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.updateDailyReport);
router.delete('/activity-reports/daily/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.deleteDailyReport);
// Weekly
router.get('/activity-reports/weekly', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.getAllWeeklyReports);
router.get('/activity-reports/weekly/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.getWeeklyReport);
router.post('/activity-reports/weekly', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.createWeeklyReport);
router.put('/activity-reports/weekly/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.updateWeeklyReport);
router.delete('/activity-reports/weekly/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.deleteWeeklyReport);
// Monthly
router.get('/activity-reports/monthly', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.getAllMonthlyReports);
router.get('/activity-reports/monthly/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.getMonthlyReport);
router.post('/activity-reports/monthly', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.createMonthlyReport);
router.put('/activity-reports/monthly/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.updateMonthlyReport);
router.delete('/activity-reports/monthly/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.deleteMonthlyReport);
// Summary & auto-capture
router.get('/activity-reports/summary', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.getReportsSummary);
router.get('/activity-reports/auto-capture', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.getAutoCaptureStats);
router.get('/activity-reports/consolidated', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.getConsolidatedReport);
router.get('/activity-reports/consolidated-dept', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.getDepartmentalConsolidatedReport);
router.get('/activity-reports/academic-summary', authenticateToken, authorizeRoles('admin', 'superadmin'), activityReportController.getAcademicSummary);
// Attendance PDF reports
router.post('/activity-reports/generate-daily-attendance', authenticateToken, authorizeRoles('admin', 'superadmin'), reportController.generateDailyAttendanceReport);
router.get('/activity-reports/attendance-list', authenticateToken, authorizeRoles('admin', 'superadmin'), reportController.listAttendanceReports);
router.get('/activity-reports/attendance-download/:fileName', authenticateToken, authorizeRoles('admin', 'superadmin'), reportController.downloadAttendanceReport);

// ── Trainer Reports ───────────────────────────────────────────────────────────
router.get('/trainer-reports', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), trainerReportController.getAllReports);
router.post('/trainer-reports', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), trainerReportController.createReport);
router.delete('/trainer-reports/:id', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), trainerReportController.deleteReport);

// ── Student Daily Progress Reports ────────────────────────────────────────────
router.get('/student-daily-reports', authenticateToken, studentDailyReportController.getAllDailyReports);
router.post('/student-daily-reports', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), studentDailyReportController.createDailyReport);
router.patch('/student-daily-reports/:id/student-comment', authenticateToken, authorizeRoles('student'), studentDailyReportController.addStudentComment);
router.delete('/student-daily-reports/:id', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), studentDailyReportController.deleteDailyReport);

// ── Study Materials ───────────────────────────────────────────────────────────
router.get('/materials', authenticateToken, materialController.getMaterials);
router.get('/materials/:id/download', authenticateToken, materialController.downloadMaterial);
router.post('/materials', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), upload.single('file'), materialController.uploadMaterial);
router.delete('/materials/:id', authenticateToken, materialController.deleteMaterial);

// ── Interactions (Comments & Reactions) ──────────────────────────────────────
router.get('/interactions', authenticateToken, interactionController.getInteractions);
router.post('/interactions', authenticateToken, interactionController.createInteraction);
router.post('/interactions/:id/react', authenticateToken, interactionController.toggleReaction);
router.delete('/interactions/:id', authenticateToken, interactionController.deleteInteraction);

// ── Unit Coverage Tracking ────────────────────────────────────────────────────
router.get('/unit-coverage/courses/:courseId', authenticateToken, unitCoverageController.getCourseCoverage);
router.post('/unit-coverage/mark', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), unitCoverageController.markUnitCovered);
router.delete('/unit-coverage/logs/:logId', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), unitCoverageController.deleteCoverageLog);
router.get('/unit-coverage/logs', authenticateToken, unitCoverageController.getCoverageLogs);
router.get('/unit-coverage/analytics', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), unitCoverageController.getCoverageAnalytics);
router.get('/unit-coverage/admin', authenticateToken, authorizeRoles('admin', 'superadmin'), unitCoverageController.getAdminOverview);
// FIX: Register previously missing student-progress route (called by UnitCoverage.jsx for students)
router.get('/unit-coverage/student-progress', authenticateToken, authorizeRoles('student'), unitCoverageController.getStudentProgress);
router.post('/unit-coverage/confirmations', authenticateToken, authorizeRoles('student'), unitCoverageController.submitConfirmation);
router.get('/unit-coverage/confirmations', authenticateToken, unitCoverageController.getConfirmations);
// FIX: Register previously missing unit update route (called by UnitCoverage.jsx manage units UI)
router.put('/unit-coverage/units/:unitId', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), unitCoverageController.updateUnit);
router.post('/unit-coverage/courses/:courseId/units/reorder', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), unitCoverageController.reorderCourseUnits);
// ── CAT Periods Management ───────────────────────────────────────────────────
router.get('/cat-periods', authenticateToken, catController.getCatPeriods);
router.post('/cat-periods', authenticateToken, authorizeRoles('admin', 'superadmin'), catController.createCatPeriod);
router.put('/cat-periods/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), catController.updateCatPeriod);
router.delete('/cat-periods/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), catController.deleteCatPeriod);

// ── CAT Results Workflow ─────────────────────────────────────────────────────
router.get('/cat-results/stats', authenticateToken, catResultsController.getResultStats);
router.get('/cat-results/audit-log', authenticateToken, authorizeRoles('admin', 'superadmin'), catResultsController.getResultAuditLog);
router.get('/cat-results', authenticateToken, catResultsController.getResults);
router.post('/cat-results/batch', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), catResultsController.batchCreateResults);
router.post('/cat-results/bulk-submit', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), catResultsController.bulkSubmitResults);
router.post('/cat-results/bulk-approve', authenticateToken, authorizeRoles('admin', 'superadmin'), catResultsController.bulkApproveResults);
router.post('/cat-results/bulk-publish', authenticateToken, authorizeRoles('admin', 'superadmin'), catResultsController.bulkPublishResults);
router.post('/cat-results/:id/submit', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), catResultsController.submitResult);
router.post('/cat-results/:id/approve', authenticateToken, authorizeRoles('admin', 'superadmin'), catResultsController.approveResult);
router.post('/cat-results/:id/publish', authenticateToken, authorizeRoles('admin', 'superadmin'), catResultsController.publishResult);
router.post('/cat-results', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), catResultsController.createResult);
router.put('/cat-results/:id', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), catResultsController.updateResult);
router.delete('/cat-results/:id', authenticateToken, authorizeRoles('teacher', 'admin', 'superadmin'), catResultsController.deleteResult);

// ── Certificates ──────────────────────────────────────────────────────────────
router.get('/certificates/eligible', authenticateToken, authorizeRoles('admin', 'superadmin'), certificateController.getEligibleStudents);
router.get('/certificates', authenticateToken, certificateController.getCertificates);
router.get('/certificates/:id', authenticateToken, certificateController.getCertificate);
router.post('/certificates/issue', authenticateToken, authorizeRoles('admin', 'superadmin'), authorizeCertificateIssue, certificateController.issueCertificate);
router.post('/certificates/:id/revoke', authenticateToken, authorizeRoles('admin', 'superadmin'), authorizeCertificateIssue, certificateController.revokeCertificate);
router.put('/certificates/:id', authenticateToken, authorizeRoles('admin', 'superadmin'), authorizeCertificateIssue, certificateController.updateCertificate);

export default router;
