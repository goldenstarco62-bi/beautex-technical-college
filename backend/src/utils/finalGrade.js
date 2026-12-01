import { query } from '../config/database.js';
import { getGradeScale, gradeFor } from './grading.js';

const round1 = (n) => Math.round(n * 10) / 10;
const keyOf = (studentId, courseId) => `${String(studentId).trim()}::${String(courseId).trim()}`;

// Preload everything certificate grading needs in one pass, so scoring a list of
// students costs a handful of queries instead of a handful per student.
export async function loadGradingContext() {
    const [scale, programUnits, legacyUnits, marks, exams, streams] = await Promise.all([
        getGradeScale(),
        // Live curriculum first; legacy course_units is the fallback per course.
        // Common units (is_common) are shared electives — never required here.
        query(`SELECT pu.course_id, gu.unit_name AS name, gu.is_common
               FROM program_units pu
               JOIN global_units gu ON gu.id = pu.unit_id
               WHERE gu.status IS NULL OR gu.status = 'Active'`),
        query(`SELECT course_id, name FROM course_units WHERE status IS NULL OR status = 'Active'`),
        query('SELECT student_id, course_id, unit_name, marks FROM student_unit_marks'),
        query('SELECT student_id, course_id, marks FROM course_final_exams'),
        query(`SELECT ds.diploma_id, ds.course_id, c.name
               FROM diploma_streams ds
               JOIN courses c ON c.id = ds.course_id
               ORDER BY ds.sort_order`),
    ]);

    // Postgres returns a boolean, SQLite an integer — accept either.
    const isCommon = (v) => v === true || v === 1 || v === '1' || v === 'true';

    const unitNameSets = new Map();
    for (const u of legacyUnits || []) {
        const cid = String(u.course_id);
        if (!unitNameSets.has(cid)) unitNameSets.set(cid, new Set());
        unitNameSets.get(cid).add(String(u.name || '').trim().toLowerCase());
    }
    const programCourses = new Set();
    for (const u of programUnits || []) {
        if (isCommon(u.is_common)) continue;
        const cid = String(u.course_id);
        if (!programCourses.has(cid)) {
            programCourses.add(cid);
            unitNameSets.set(cid, new Set());
        }
        unitNameSets.get(cid).add(String(u.name || '').trim().toLowerCase());
    }

    const marksByStudentCourse = new Map();
    for (const m of marks || []) {
        const k = keyOf(m.student_id, m.course_id);
        let entry = marksByStudentCourse.get(k);
        if (!entry) {
            entry = { sum: 0, count: 0, names: new Set() };
            marksByStudentCourse.set(k, entry);
        }
        const n = parseFloat(m.marks);
        if (Number.isFinite(n)) {
            entry.sum += n;
            entry.count += 1;
        }
        entry.names.add(String(m.unit_name || '').trim().toLowerCase());
    }

    const examMarks = new Map();
    for (const e of exams || []) {
        const n = parseFloat(e.marks);
        if (Number.isFinite(n)) examMarks.set(keyOf(e.student_id, e.course_id), n);
    }

    const streamsByDiploma = new Map();
    for (const s of streams || []) {
        const k = String(s.diploma_id);
        if (!streamsByDiploma.has(k)) streamsByDiploma.set(k, []);
        streamsByDiploma.get(k).push({ id: s.course_id, name: s.name });
    }

    return { scale, unitNameSets, marksByStudentCourse, examMarks, streamsByDiploma };
}

// Course transcript average = mean of unit marks. Course result weights that
// transcript and the final exam 50/50; both must exist before the result is final.
export function courseResultFromContext(studentId, courseId, ctx) {
    const names = ctx.unitNameSets.get(String(courseId)) || new Set();
    const marks = ctx.marksByStudentCourse.get(keyOf(studentId, courseId));
    const unitAverage = marks && marks.count ? round1(marks.sum / marks.count) : null;
    const covered = marks ? [...names].filter(n => n && marks.names.has(n)).length : 0;
    const unitsTotal = names.size;
    const unitsMarked = unitsTotal > 0 ? covered : (marks?.count || 0);
    const unitsComplete = unitsTotal > 0 ? covered >= unitsTotal : (marks?.count || 0) > 0;
    const missingUnits = marks ? [...names].filter(n => n && !marks.names.has(n)) : [...names].filter(Boolean);

    const examKey = keyOf(studentId, courseId);
    const finalExamMarks = ctx.examMarks.has(examKey) ? round1(ctx.examMarks.get(examKey)) : null;

    const courseResult = unitAverage !== null && finalExamMarks !== null
        ? round1((unitAverage + finalExamMarks) / 2)
        : null;

    return {
        units_total: unitsTotal,
        units_marked: unitsMarked,
        units_complete: unitsComplete,
        missing_units: missingUnits,
        unit_average: unitAverage,
        final_exam_marks: finalExamMarks,
        course_result: courseResult,
        course_grade: courseResult !== null ? gradeFor(courseResult, ctx.scale) : null,
    };
}

// A diploma is examined as its streams (e.g. Cosmetology → Beauty Therapy +
// Hairdressing); the programme grade is the mean of the stream results. A course
// without streams is graded on itself.
export function programmeResultFromContext(studentId, course, ctx) {
    const streams = String(course?.programme_type || '') === 'Diploma'
        ? (ctx.streamsByDiploma.get(String(course.id)) || [])
        : [];
    const targets = streams.length ? streams : [{ id: course.id, name: course.name }];
    const results = targets.map(t => ({
        course_id: t.id,
        course_name: t.name,
        ...courseResultFromContext(studentId, t.id, ctx),
    }));
    const allComplete = results.length > 0 && results.every(r => r.course_result !== null);
    const programmeAverage = allComplete
        ? round1(results.reduce((a, r) => a + r.course_result, 0) / results.length)
        : null;
    return {
        streams: results,
        programme_average: programmeAverage,
        programme_grade: programmeAverage !== null ? gradeFor(programmeAverage, ctx.scale) : null,
    };
}

// Convenience for single-student flows (e.g. recording a final exam).
export async function computeCourseResult(studentId, courseId) {
    const ctx = await loadGradingContext();
    return courseResultFromContext(studentId, courseId, ctx);
}
