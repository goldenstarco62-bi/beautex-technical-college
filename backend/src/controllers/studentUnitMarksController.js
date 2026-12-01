import { query, run, queryOne } from '../config/database.js';
import { parseCoursesField } from '../utils/courseParser.js';
import { getGradeScale, gradeFor } from '../utils/grading.js';
import { computeCourseResult } from '../utils/finalGrade.js';

// ─── Grade Calculation Helpers ──────────────────────────────────────────────
// Boundaries live in system_settings and are resolved by utils/grading.js so
// manual and batch entry grade identically.

// "N/A", a dash, or "not applicable" records a unit without a mark: stored as
// NULL, counted as covered for the final-exam gate, excluded from averages.
const NA_MARK = /^(n\/?a|n\.a\.?|—|–|-|not\s+applicable)$/i;
function parseMarkInput(raw, scale) {
    const s = String(raw ?? '').trim();
    if (!s) return null;
    if (NA_MARK.test(s)) return { invalid: false, marks: null, grade: null };
    const n = parseFloat(s);
    if (!Number.isFinite(n) || n < 0 || n > 100) return { invalid: true };
    return { invalid: false, marks: n, grade: gradeFor(n, scale) };
}

// Helper to get allowed course IDs for a teacher
async function getTeacherAllowedCourseIds(req) {
    const userRole = (req.user?.role || '').toLowerCase();
    if (userRole !== 'teacher') return null; // non-teachers can access everything

    const userEmail = String(req.user?.email || '').toLowerCase().trim();
    const userName = String(req.user?.name || '').toLowerCase().trim();

    // 1. Get faculty record by email
    const faculty = await queryOne('SELECT name, courses FROM faculty WHERE LOWER(email) = LOWER(?)', [userEmail]);
    
    let tutorName = userName;
    let coursesList = [];
    if (faculty) {
        tutorName = String(faculty.name || userName).toLowerCase().trim();
        coursesList = parseCoursesField(faculty.courses).map(c => c.toLowerCase().trim());
    }

    // 2. Query all course IDs that match the instructor name or course name in coursesList
    let allowedCourses = [];
    if (coursesList.length > 0) {
        const placeholders = coursesList.map(() => '?').join(',');
        const courses = await query(
            `SELECT id FROM courses WHERE LOWER(instructor) = LOWER(?) OR LOWER(name) IN (${placeholders})`,
            [tutorName, ...coursesList]
        );
        allowedCourses = courses.map(c => c.id);
    } else {
        const courses = await query(
            `SELECT id FROM courses WHERE LOWER(instructor) = LOWER(?)`,
            [tutorName]
        );
        allowedCourses = courses.map(c => c.id);
    }

    // 3. Also include courses from trainer_unit_assignments
    if (faculty?.id) {
        const assignedTua = await query('SELECT DISTINCT course_id FROM trainer_unit_assignments WHERE faculty_id = ?', [faculty.id]);
        assignedTua.forEach(r => {
            if (r.course_id && !allowedCourses.includes(r.course_id)) {
                allowedCourses.push(r.course_id);
            }
        });
    }

    return allowedCourses;
}

// Unit ids arrive from two id spaces: the unit pickers list global_units ids linked
// through program_units, while marks recorded before the unit-library refactor
// reference legacy course_units ids. Resolve either into a course_units row,
// matching by name first so one unit never splits across both id spaces.
async function resolveCourseUnit(courseId, unitId, unitName) {
    const wantedName = String(unitName || '').trim();
    if (wantedName) {
        const byName = await queryOne(
            'SELECT * FROM course_units WHERE course_id = ? AND LOWER(name) = LOWER(?)',
            [courseId, wantedName]
        );
        if (byName) return byName;
    }

    const globalUnit = await queryOne(
        `SELECT gu.id, gu.unit_name FROM global_units gu
         JOIN program_units pu ON pu.unit_id = gu.id
         WHERE gu.id = ? AND pu.course_id = ?
         LIMIT 1`,
        [unitId, courseId]
    );
    if (globalUnit) {
        const mirror = await queryOne(
            'SELECT * FROM course_units WHERE course_id = ? AND LOWER(name) = LOWER(?)',
            [courseId, globalUnit.unit_name]
        );
        if (mirror) return mirror;
        const created = await run(
            'INSERT INTO course_units (course_id, name, sort_order) VALUES (?, ?, 0)',
            [courseId, globalUnit.unit_name]
        );
        return queryOne('SELECT * FROM course_units WHERE id = ?', [created.lastID]);
    }

    return queryOne('SELECT * FROM course_units WHERE id = ? AND course_id = ?', [unitId, courseId]);
}

// ─── GET /api/student-unit-marks ─────────────────────────────────────────────

/**
 * Returns student unit marks.
 * Filters: ?student_id=... &course_id=...
 * Students can only see their own marks.
 * Teachers can only see marks for courses they teach.
 */
export async function getStudentUnitMarks(req, res) {
    try {
        const userRole   = (req.user?.role || '').toLowerCase();
        const isStudent  = userRole === 'student';

        let { student_id, course_id } = req.query;

        // Enforce student isolation
        if (isStudent) {
            student_id = req.user.student_id || req.user.id;
        }

        const allowedCourses = await getTeacherAllowedCourseIds(req);

        const conditions = [];
        const params     = [];

        if (student_id) { 
            conditions.push('m.student_id = ?'); 
            params.push(student_id); 
        }

        if (allowedCourses !== null) {
            // User is a teacher. Apply course filtration.
            if (allowedCourses.length === 0) {
                return res.json([]); // No courses assigned -> no marks
            }
            if (course_id) {
                if (!allowedCourses.includes(course_id)) {
                    return res.json([]); // Requested course they don't teach -> return empty
                }
                conditions.push('m.course_id = ?');
                params.push(course_id);
            } else {
                const placeholders = allowedCourses.map(() => '?').join(',');
                conditions.push(`m.course_id IN (${placeholders})`);
                params.push(...allowedCourses);
            }
        } else {
            // Admin or Student
            if (course_id) {
                conditions.push('m.course_id = ?');
                params.push(course_id);
            }
        }

        const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

        const marks = await query(
            `SELECT m.*,
                    s.name AS student_name,
                    c.name AS course_name,
                    cu.name AS unit_name_current
             FROM student_unit_marks m
             LEFT JOIN students s  ON s.id = m.student_id
             LEFT JOIN courses c   ON c.id = m.course_id
             LEFT JOIN course_units cu ON cu.id = m.unit_id
             ${where}
             ORDER BY m.course_id, cu.sort_order, cu.id`,
            params
        );

        res.json(marks);
    } catch (error) {
        console.error('getStudentUnitMarks error:', error);
        res.status(500).json({ error: 'Failed to fetch unit marks' });
    }
}

// ─── POST /api/student-unit-marks ────────────────────────────────────────────

/**
 * Upsert a single student unit mark.
 * Body: { student_id, course_id, unit_id, marks, lecturer? }
 * Grade is auto-calculated.
 * Teachers can only record marks for courses they teach and students enrolled in them.
 */
export async function saveStudentUnitMark(req, res) {
    try {
        const { student_id, course_id, unit_id, marks, lecturer, unit_name } = req.body;

        if (!student_id || !course_id || !unit_id || marks === undefined) {
            return res.status(400).json({ error: 'student_id, course_id, unit_id and marks are required' });
        }

        const scale = await getGradeScale();
        const parsed = parseMarkInput(marks, scale);
        if (!parsed) {
            return res.status(400).json({ error: 'marks is required — enter 0-100, or N/A' });
        }
        if (parsed.invalid) {
            return res.status(400).json({ error: 'marks must be a number between 0 and 100, or N/A' });
        }

        // Verify teacher course permission
        const allowedCourses = await getTeacherAllowedCourseIds(req);
        if (allowedCourses !== null) {
            if (!allowedCourses.includes(course_id)) {
                return res.status(403).json({ error: 'You are not authorized to record marks for this course' });
            }

            // Verify student is enrolled in this course
            const student = await queryOne('SELECT course FROM students WHERE id = ?', [student_id]);
            if (!student) {
                return res.status(404).json({ error: 'Student not found' });
            }

            const sCourses = parseCoursesField(student.course).map(c => c.toLowerCase().trim());
            const courseObj = await queryOne('SELECT id, name FROM courses WHERE id = ?', [course_id]);
            const courseNameLower = (courseObj?.name || '').toLowerCase().trim();
            const courseIdLower = String(course_id || '').toLowerCase().trim();
            const isEnrolled = sCourses.includes(courseNameLower) ||
                               sCourses.includes(courseIdLower) ||
                               sCourses.some(sc => sc.includes(courseNameLower) || courseNameLower.includes(sc));
            if (!courseObj || !isEnrolled) {
                return res.status(400).json({ error: 'Student is not enrolled in this course' });
            }
        }

        // Verify unit exists and belongs to course
        const unit = await resolveCourseUnit(course_id, unit_id, unit_name);
        if (!unit) return res.status(404).json({ error: 'Unit not found for this course' });

        const marksValue = parsed.marks;
        const grade = parsed.grade;

        // Resolve lecturer: prefer explicit, else trainer assigned to unit, else course instructor
        let recLecturer = lecturer || null;
        if (!recLecturer) {
            if (req.user?.role === 'teacher' && req.user?.name) {
                recLecturer = req.user.name;
            } else {
                const assignedTrainer = await queryOne(
                    `SELECT f.name FROM trainer_unit_assignments tua
                     JOIN faculty f ON f.id = tua.faculty_id
                     WHERE tua.course_id = ? AND tua.unit_id = ?
                     LIMIT 1`,
                    [course_id, unit_id]
                );
                if (assignedTrainer?.name) {
                    recLecturer = assignedTrainer.name;
                } else {
                    const courseRow = await queryOne('SELECT instructor FROM courses WHERE id = ?', [course_id]);
                    recLecturer = courseRow?.instructor || req.user?.name || req.user?.email || null;
                }
            }
        }

        // Upsert
        const existing = await queryOne(
            'SELECT id FROM student_unit_marks WHERE student_id = ? AND course_id = ? AND unit_id = ?',
            [student_id, course_id, unit.id]
        );

        if (existing) {
            await run(
                `UPDATE student_unit_marks
                    SET marks = ?, grade = ?, unit_name = ?, lecturer = ?,
                        recorded_date = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [marksValue, grade, unit.name, recLecturer, existing.id]
            );
            const updated = await queryOne('SELECT * FROM student_unit_marks WHERE id = ?', [existing.id]);
            return res.json(updated);
        }

        const result = await run(
            `INSERT INTO student_unit_marks
                (student_id, course_id, unit_id, unit_name, marks, grade, lecturer)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [student_id, course_id, unit.id, unit.name, marksValue, grade, recLecturer]
        );
        const created = await queryOne('SELECT * FROM student_unit_marks WHERE id = ?', [result.lastID]);
        res.status(201).json(created);
    } catch (error) {
        console.error('saveStudentUnitMark error:', error);
        res.status(500).json({ error: 'Failed to save unit mark' });
    }
}

// ─── POST /api/student-unit-marks/batch ──────────────────────────────────────

/**
 * Save marks for multiple students for a specific unit.
 * Body: { course_id, unit_id, entries: [{ student_id, marks, lecturer? }] }
 * Teachers can only record marks for courses they teach and students enrolled in them.
 */
export async function batchSaveUnitMarks(req, res) {
    try {
        const { course_id, unit_id, entries, unit_name } = req.body;

        if (!course_id || !unit_id || !Array.isArray(entries) || entries.length === 0) {
            return res.status(400).json({ error: 'course_id, unit_id and entries are required' });
        }

        // Verify teacher course permission
        const allowedCourses = await getTeacherAllowedCourseIds(req);
        if (allowedCourses !== null) {
            if (!allowedCourses.includes(course_id)) {
                return res.status(403).json({ error: 'You are not authorized to record marks for this course' });
            }
        }

        const unit = await resolveCourseUnit(course_id, unit_id, unit_name);
        if (!unit) return res.status(404).json({ error: 'Unit not found for this course' });

        const courseObj = await queryOne('SELECT id, name FROM courses WHERE id = ?', [course_id]);
        if (!courseObj) return res.status(404).json({ error: 'Course not found' });

        // Retrieve enrolled students to validate registry enrollment
        const students = await query('SELECT id, course FROM students');
        const courseNameLower = (courseObj.name || '').toLowerCase().trim();
        const courseIdLower = String(courseObj.id || '').toLowerCase().trim();
        const enrolledStudentIds = new Set(
            students.filter(s => {
                const sCourses = parseCoursesField(s.course).map(c => c.toLowerCase().trim());
                return sCourses.includes(courseNameLower) ||
                       sCourses.includes(courseIdLower) ||
                       sCourses.some(sc => sc.includes(courseNameLower) || courseNameLower.includes(sc));
            }).map(s => String(s.id).trim())
        );
        const registeredStudentIds = new Set(students.map(s => String(s.id).trim()));

        const scale = await getGradeScale();

        // Resolve default lecturer for batch if not passed on individual entries
        let defaultLecturer = null;
        if (req.user?.role === 'teacher' && req.user?.name) {
            defaultLecturer = req.user.name;
        } else {
            const assignedTrainer = await queryOne(
                `SELECT f.name FROM trainer_unit_assignments tua
                 JOIN faculty f ON f.id = tua.faculty_id
                 WHERE tua.course_id = ? AND tua.unit_id = ?
                 LIMIT 1`,
                [course_id, unit_id]
            );
            if (assignedTrainer?.name) {
                defaultLecturer = assignedTrainer.name;
            } else {
                const courseRow = await queryOne('SELECT instructor FROM courses WHERE id = ?', [course_id]);
                defaultLecturer = courseRow?.instructor || req.user?.name || req.user?.email || null;
            }
        }
        
        // Pre-load all existing marks for this course/unit to avoid sequential SELECT queries
        const existingMarks = await query(
            'SELECT id, student_id FROM student_unit_marks WHERE course_id = ? AND unit_id = ?',
            [course_id, unit.id]
        );
        const existingMap = new Map(existingMarks.map(m => [String(m.student_id).trim(), m.id]));

        let saved = 0;

        // Wrap the insertion/update loop in a transaction to prevent connection round-trip delays
        await run('BEGIN');
        try {
            for (const entry of entries) {
                const { student_id, marks, lecturer } = entry;
                if (!student_id || marks === undefined || marks === '') continue;

                const normalizedSid = String(student_id).trim();

                // Validate student enrollment: teachers must match enrolled; admins can enter for any registered student
                if (allowedCourses !== null) {
                    if (!enrolledStudentIds.has(normalizedSid)) continue;
                } else {
                    if (!enrolledStudentIds.has(normalizedSid) && !registeredStudentIds.has(normalizedSid)) continue;
                }

                const parsed = parseMarkInput(marks, scale);
                if (!parsed || parsed.invalid) continue;

                const marksValue = parsed.marks;
                const grade      = parsed.grade;
                const recLecturer = lecturer || defaultLecturer;

                const existingId = existingMap.get(normalizedSid);

                if (existingId) {
                    await run(
                        `UPDATE student_unit_marks
                            SET marks = ?, grade = ?, unit_name = ?, lecturer = ?,
                                recorded_date = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                         WHERE id = ?`,
                        [marksValue, grade, unit.name, recLecturer, existingId]
                    );
                } else {
                    await run(
                        `INSERT INTO student_unit_marks
                            (student_id, course_id, unit_id, unit_name, marks, grade, lecturer)
                         VALUES (?, ?, ?, ?, ?, ?, ?)`,
                        [student_id, course_id, unit.id, unit.name, marksValue, grade, recLecturer]
                    );
                }
                saved++;
            }
            await run('COMMIT');
        } catch (txnErr) {
            await run('ROLLBACK');
            throw txnErr;
        }

        res.status(201).json({ message: `Saved marks for ${saved} students`, count: saved });
    } catch (error) {
        console.error('batchSaveUnitMarks error:', error);
        res.status(500).json({ error: 'Failed to batch save unit marks' });
    }
}

// ─── GET /api/student-unit-marks/final-exams ─────────────────────────────────

/**
 * Returns recorded final exams. Filters: ?student_id=... &course_id=...
 * Students only see their own; teachers only courses they teach.
 */
export async function getFinalExams(req, res) {
    try {
        const userRole = (req.user?.role || '').toLowerCase();
        const isStudent = userRole === 'student';

        let { student_id, course_id } = req.query;
        if (isStudent) student_id = req.user.student_id || req.user.id;

        const conditions = [];
        const params = [];

        if (student_id) { conditions.push('e.student_id = ?'); params.push(student_id); }

        const allowedCourses = await getTeacherAllowedCourseIds(req);
        if (allowedCourses !== null) {
            if (allowedCourses.length === 0) return res.json([]);
            if (course_id) {
                if (!allowedCourses.includes(course_id)) return res.json([]);
                conditions.push('e.course_id = ?');
                params.push(course_id);
            } else {
                conditions.push(`e.course_id IN (${allowedCourses.map(() => '?').join(',')})`);
                params.push(...allowedCourses);
            }
        } else if (course_id) {
            conditions.push('e.course_id = ?');
            params.push(course_id);
        }

        const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
        const rows = await query(
            `SELECT e.*, s.name AS student_name, c.name AS course_name
             FROM course_final_exams e
             LEFT JOIN students s ON s.id = e.student_id
             LEFT JOIN courses c ON c.id = e.course_id
             ${where}
             ORDER BY e.course_id, s.name`,
            params
        );
        res.json(rows);
    } catch (error) {
        console.error('getFinalExams error:', error);
        res.status(500).json({ error: 'Failed to fetch final exams' });
    }
}

// ─── POST /api/student-unit-marks/final-exams ────────────────────────────────

/**
 * Upsert a student's final exam for a course.
 * Body: { student_id, course_id, marks, examiner? }
 * Locked until every course unit has a mark recorded for the student.
 */
export async function saveFinalExam(req, res) {
    try {
        const { student_id, course_id } = req.body;
        const marks = req.body.marks;

        if (!student_id || !course_id || marks === undefined || marks === null || marks === '') {
            return res.status(400).json({ error: 'student_id, course_id and marks are required' });
        }

        const marksNum = parseFloat(marks);
        if (isNaN(marksNum) || marksNum < 0 || marksNum > 100) {
            return res.status(400).json({ error: 'marks must be a number between 0 and 100' });
        }

        const allowedCourses = await getTeacherAllowedCourseIds(req);
        if (allowedCourses !== null) {
            if (!allowedCourses.includes(course_id)) {
                return res.status(403).json({ error: 'You are not authorized to record marks for this course' });
            }
            const student = await queryOne('SELECT course FROM students WHERE id = ?', [student_id]);
            if (!student) return res.status(404).json({ error: 'Student not found' });

            const sCourses = parseCoursesField(student.course).map(c => c.toLowerCase().trim());
            const courseObj = await queryOne('SELECT id, name FROM courses WHERE id = ?', [course_id]);
            const courseNameLower = (courseObj?.name || '').toLowerCase().trim();
            const courseIdLower = String(course_id || '').toLowerCase().trim();
            const isEnrolled = sCourses.includes(courseNameLower) ||
                               sCourses.includes(courseIdLower) ||
                               sCourses.some(sc => sc.includes(courseNameLower) || courseNameLower.includes(sc));
            if (!courseObj || !isEnrolled) {
                return res.status(400).json({ error: 'Student is not enrolled in this course' });
            }
        }

        // Final exam only opens once all of the course's required units are covered
        // (shared/common electives are optional and excluded).
        const result = await computeCourseResult(student_id, course_id);
        if (!result.units_complete) {
            return res.status(409).json({
                error: `Final exam is locked until all required course units are covered (${result.units_marked}/${result.units_total} required units marked).`,
                units_marked: result.units_marked,
                units_total: result.units_total,
                missing_units: result.missing_units,
            });
        }

        const scale = await getGradeScale();
        const grade = gradeFor(marksNum, scale);
        const examiner = req.body.examiner || req.user?.name || null;

        const existing = await queryOne(
            'SELECT id FROM course_final_exams WHERE student_id = ? AND course_id = ?',
            [student_id, course_id]
        );

        if (existing) {
            await run(
                `UPDATE course_final_exams
                 SET marks = ?, grade = ?, examiner = COALESCE(?, examiner),
                     recorded_date = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [marksNum, grade, examiner, existing.id]
            );
            const updated = await queryOne('SELECT * FROM course_final_exams WHERE id = ?', [existing.id]);
            return res.json(updated);
        }

        const created = await run(
            'INSERT INTO course_final_exams (student_id, course_id, marks, grade, examiner) VALUES (?, ?, ?, ?, ?)',
            [student_id, course_id, marksNum, grade, examiner]
        );
        const row = await queryOne('SELECT * FROM course_final_exams WHERE id = ?', [created.lastID]);
        res.status(201).json(row);
    } catch (error) {
        console.error('saveFinalExam error:', error);
        res.status(500).json({ error: 'Failed to save final exam' });
    }
}

// ─── DELETE /api/student-unit-marks/:id ──────────────────────────────────────

export async function deleteStudentUnitMark(req, res) {
    try {
        const { id } = req.params;
        const mark = await queryOne('SELECT * FROM student_unit_marks WHERE id = ?', [id]);
        if (!mark) return res.status(404).json({ error: 'Mark not found' });

        const allowedCourses = await getTeacherAllowedCourseIds(req);
        if (allowedCourses !== null) {
            if (!allowedCourses.includes(mark.course_id)) {
                return res.status(403).json({ error: 'You are not authorized to delete marks for this course' });
            }
        }

        await run('DELETE FROM student_unit_marks WHERE id = ?', [id]);
        res.json({ message: 'Mark deleted' });
    } catch (error) {
        console.error('deleteStudentUnitMark error:', error);
        res.status(500).json({ error: 'Failed to delete mark' });
    }
}
