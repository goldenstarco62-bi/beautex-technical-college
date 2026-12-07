import { query, queryOne, run, withTransaction } from '../config/database.js';
import logger from '../utils/logger.js';
import { loadGradingContext, programmeResultFromContext } from '../utils/finalGrade.js';
import { gradeFor } from '../utils/grading.js';

const isPostgres = () => !!process.env.DATABASE_URL?.trim();
const TEMPLATE_VERSION = 'bttc-cert-2026-10-15-01';

// Validate an uploaded image data URI. Empty input is allowed (clears the override).
function parseImageDataUri(raw, label) {
    const value = String(raw || '').trim();
    if (!value) return { value: null };
    const match = /^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,([A-Za-z0-9+/=\s]+)$/.exec(value);
    if (!match) return { error: `${label} must be an image file.` };
    const bytes = Math.floor(match[2].replace(/\s+/g, '').length * 3 / 4);
    if (bytes > 2 * 1024 * 1024) return { error: `${label} must be under 2 MB.` };
    return { value };
}

// Parse the students.course JSON name array (main course first).
function parseCourseArray(raw) {
    if (Array.isArray(raw)) return raw.filter(Boolean);
    if (typeof raw === 'string') {
        const t = raw.trim();
        if (t.startsWith('[')) { try { return JSON.parse(t).filter(Boolean); } catch { /* fall through */ } }
        return t ? [t] : [];
    }
    return [];
}

// Build the qualification title shown on the certificate.
function qualificationTitle(courseName, category) {
    const name = String(courseName || '').trim();
    if (!name) return '';
    if (category === 'Diploma' && !/^diploma/i.test(name)) return `Diploma in ${name}`;
    return name;
}

const CATEGORY_CODE = { Diploma: 'DIP', Certificate: 'CERT', 'Short Course': 'SC' };

// Award grades allowed on a certificate (empty = grade not stated).
const AWARD_GRADES = ['Distinction', 'Credit', 'Pass', 'Fail'];

// Normalise a DATE value (JS Date, ISO string, or empty) to a YYYY-MM-DD string.
function toDateStr(v) {
    if (!v) return null;
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
    const s = String(v).trim();
    if (!s) return null;
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

// Concurrency-safe per-category, per-year sequence.
async function nextSequence(category, year) {
    if (isPostgres()) {
        const row = await queryOne(
            `INSERT INTO certificate_sequences (category, year, last_number)
             VALUES (?, ?, 1)
             ON CONFLICT (category, year) DO UPDATE SET last_number = certificate_sequences.last_number + 1
             RETURNING last_number`,
            [category, year]
        );
        return row.last_number;
    }
    await run(
        `INSERT INTO certificate_sequences (category, year, last_number)
         VALUES (?, ?, 1)
         ON CONFLICT (category, year) DO UPDATE SET last_number = last_number + 1`,
        [category, year]
    );
    const row = await queryOne(
        `SELECT last_number FROM certificate_sequences WHERE category = ? AND year = ?`,
        [category, year]
    );
    return row.last_number;
}

// Derive the certificate number's trailing part from the admission/registration number.
// Admission numbers look like "BC/SC/HD/26/80" — the last "/"-segment is the registration
// number. We take it, strip any non-digits and zero-pad to 3 (80 -> 080, 075 -> 075).
// Falls back to a per-category sequence when the admission has no usable digits.
function certTailFromAdmission(admission) {
    const s = String(admission || '').trim();
    if (!s) return null;
    const last = s.includes('/') ? s.split('/').pop() : (s.match(/\d+$/) || [''])[0];
    const digits = String(last || '').replace(/[^0-9]/g, '');
    if (!digits) return null;
    return digits.padStart(3, '0');
}

// Load the course catalogue once and build lookup maps.
async function loadCourseMaps() {
    const courses = await query('SELECT id, name, programme_type, parent_id FROM courses');
    const byId = new Map();
    const byName = new Map();
    for (const c of courses) {
        byId.set(String(c.id), c);
        byName.set(String(c.name).toLowerCase().trim(), c);
    }
    return { byId, byName };
}

// Resolve a student's programme course record + certificate category.
function resolveProgramme(student, maps) {
    let course = student.programme_id ? maps.byId.get(String(student.programme_id)) : null;
    if (!course) {
        const names = parseCourseArray(student.course);
        for (const n of names) {
            course = maps.byName.get(String(n).toLowerCase().trim());
            if (course) break;
        }
    }
    if (!course) return null;
    const category = course.programme_type === 'Diploma' ? 'Diploma' : 'Short Course';
    return { course, category };
}

// Every programme a student is enrolled in (multi-course registration).
async function enrolledProgrammeIds(studentId) {
    const rows = await query('SELECT programme_id FROM student_programmes WHERE student_id = ?', [studentId]);
    return rows.map(r => String(r.programme_id));
}

function categoryOf(course) {
    return course.programme_type === 'Diploma' ? 'Diploma' : 'Short Course';
}

// Resolve the course records a student's students.course name array points at
// (legacy rows without junction data).
function coursesFromNames(rawCourse, maps) {
    const courses = [];
    const seen = new Set();
    for (const name of parseCourseArray(rawCourse)) {
        const c = maps.byName.get(String(name).toLowerCase().trim());
        if (c && !seen.has(String(c.id))) { seen.add(String(c.id)); courses.push(c); }
    }
    return courses;
}

// All programmes a student is enrolled in: the junction table first, the course
// name array as a fallback.
async function programmesForStudent(student, maps) {
    const ids = await enrolledProgrammeIds(student.id);
    const courses = ids.map(id => maps.byId.get(id)).filter(Boolean);
    return courses.length ? courses : coursesFromNames(student.course, maps);
}

// A short course belongs on a diploma's certificate only when it is attached to
// a programme (parent_id). Standalone shorts — Computer Packages, Cyber
// Security, Website Development, Baking and Pastry — belong to no diploma and
// are certified separately.
function isAttached(course) {
    return course?.parent_id != null && String(course.parent_id).trim() !== '';
}

const byCourseName = (a, b) => String(a.name).localeCompare(String(b.name));

// The certificates a student needs: the diploma group lists the diploma(s)
// first, then their attached shorts (each A→Z); standalone shorts form their
// own Short Course certificate. The diploma sets the category — and therefore
// the heading and number.
function programmeGroups(courses) {
    const diplomas = courses.filter(c => categoryOf(c) === 'Diploma').sort(byCourseName);
    const attached = courses.filter(c => categoryOf(c) !== 'Diploma' && isAttached(c)).sort(byCourseName);
    const standalone = courses.filter(c => categoryOf(c) !== 'Diploma' && !isAttached(c)).sort(byCourseName);
    const groups = [];
    if (diplomas.length || attached.length) {
        groups.push({
            group: [...diplomas, ...attached],
            category: diplomas.length ? 'Diploma' : 'Short Course',
        });
    }
    if (standalone.length) groups.push({ group: standalone, category: 'Short Course' });
    return groups;
}

const programmeNames = (group) => group.map(c => qualificationTitle(c.name, categoryOf(c)));

// The award grade follows the highest qualification on the certificate: the
// diploma's result when one is listed, otherwise the mean across short courses.
// Unset until every course it covers has a complete result.
function groupResult(studentId, group, category, gradingCtx) {
    const graded = group.filter(c => categoryOf(c) === category);
    const results = graded.map(c => programmeResultFromContext(studentId, c, gradingCtx));
    if (results.length === 1) return results[0];
    if (!results.every(r => r.programme_average != null)) {
        return { programme_average: null, programme_grade: null };
    }
    const average = Math.round((results.reduce((sum, r) => sum + r.programme_average, 0) / results.length) * 10) / 10;
    return { programme_average: average, programme_grade: gradeFor(average, gradingCtx.scale) };
}

// Courses the issued certificate actually lists (its snapshot title).
function certifiedCourseNames(record) {
    return String(record?.course_name || '')
        .split(' · ')
        .map(n => n.trim().toLowerCase())
        .filter(Boolean);
}

// Which of the student's issued certificates represents this group: same
// category with full title coverage, else the best title overlap (legacy rows
// saved before programmes were grouped). A certificate is never used twice.
function matchCertificate(list, category, titles, used) {
    const candidates = list.filter(c => !used.has(String(c.id)));
    const sameCategory = candidates.filter(c => c.category === category);
    const exact = sameCategory.find(c => {
        const covered = new Set(certifiedCourseNames(c));
        return titles.length > 0 && titles.every(t => covered.has(t));
    });
    if (exact) return exact;
    let best = null, bestHits = 0;
    for (const c of [...sameCategory, ...candidates.filter(c => c.category !== category)]) {
        const covered = new Set(certifiedCourseNames(c));
        const hits = titles.filter(t => covered.has(t)).length;
        if (hits > bestHits) { bestHits = hits; best = c; }
    }
    return bestHits > 0 ? best : null;
}

// GET /certificates/eligible — graduated students with their programme + issue state.
export async function getEligibleStudents(req, res) {
    try {
        const maps = await loadCourseMaps();
        const students = await query(
            `SELECT id, name, email, course, programme_id, status, contact, photo,
                    enrolled_date, completion_date
             FROM students
             WHERE status = 'Graduated' OR (completion_date IS NOT NULL AND CAST(completion_date AS TEXT) <> '')
             ORDER BY name`
        );
        const issued = await query(
            `SELECT id, student_id, programme_id, category, certificate_number, grade, course_name
             FROM certificates WHERE status = 'Issued'`
        );
        const issuedByStudent = new Map();
        for (const c of issued) {
            const sid = String(c.student_id);
            if (!issuedByStudent.has(sid)) issuedByStudent.set(sid, []);
            issuedByStudent.get(sid).push(c);
        }

        // Junction rows drive eligibility; one certificate per group of programmes.
        const links = await query('SELECT student_id, programme_id FROM student_programmes');
        const enrolledByStudent = new Map();
        for (const l of links) {
            const course = maps.byId.get(String(l.programme_id));
            if (!course) continue;
            const sid = String(l.student_id);
            if (!enrolledByStudent.has(sid)) enrolledByStudent.set(sid, []);
            enrolledByStudent.get(sid).push(course);
        }

        const result = [];
        const gradingCtx = await loadGradingContext();
        for (const s of students) {
            let courses = enrolledByStudent.get(String(s.id)) || [];
            if (courses.length === 0) courses = coursesFromNames(s.course, maps);
            if (courses.length === 0) continue;

            const groups = programmeGroups(courses);
            const issuedList = issuedByStudent.get(String(s.id)) || [];
            const usedCerts = new Set();
            for (const { group, category } of groups) {
                const names = programmeNames(group);
                const titles = names.map(n => n.toLowerCase());
                let existing = matchCertificate(issuedList, category, titles, usedCerts);
                // Legacy mislabelled certificate (title does not parse) on a
                // single-certificate student: keep showing it as issued.
                if (!existing && groups.length === 1) {
                    existing = issuedList.find(c => c.category === category) || issuedList[0] || null;
                }
                if (existing) usedCerts.add(String(existing.id));

                const covered = new Set(certifiedCourseNames(existing));
                const pending = existing
                    ? group
                        .filter(c => !covered.has(qualificationTitle(c.name, categoryOf(c)).toLowerCase()))
                        .map(c => c.name)
                    : [];

                // Grade from Units Covered: transcript average + final exam (diplomas
                // use the mean of their stream results; a diploma on the certificate
                // takes precedence over the short courses beside it).
                const computed = groupResult(s.id, group, category, gradingCtx);
                result.push({
                    student_id: s.id,
                    admission_number: s.id,
                    student_name: s.name,
                    email: s.email,
                    photo: s.photo,
                    enrolled_date: s.enrolled_date,
                    completion_date: s.completion_date,
                    programme_id: group[0].id,
                    programme_ids: group.map(c => c.id),
                    category,
                    course_name: names.join(' · '),
                    course_names: names,
                    already_issued: !!existing,
                    certificate_number: existing ? existing.certificate_number : null,
                    grade: existing ? existing.grade : null,
                    // Set when the issued certificate lists only some of the courses,
                    // e.g. the student added a short course after it was issued.
                    issued_course_name: existing ? existing.course_name : null,
                    pending_courses: pending,
                    computed_grade: computed.programme_grade,
                    computed_average: computed.programme_average
                });
            }
        }
        res.json(result);
    } catch (error) {
        logger.error({ err: error }, 'getEligibleStudents error');
        res.status(500).json({ error: 'Failed to fetch eligible students' });
    }
}

// POST /certificates/issue — validate graduation, allocate a number, store a snapshot.
export async function issueCertificate(req, res) {
    try {
        const { student_id, award_date } = req.body;
        if (!student_id) return res.status(400).json({ error: 'student_id is required.' });

        const student = await queryOne(
            `SELECT id, name, email, course, programme_id, status, photo, enrolled_date, completion_date
             FROM students WHERE id = ?`,
            [student_id]
        );
        if (!student) return res.status(404).json({ error: 'Student not found.' });

        const graduated = String(student.status || '').toLowerCase() === 'graduated'
            || (student.completion_date && String(student.completion_date).trim() !== '');
        if (!graduated) {
            return res.status(400).json({ error: 'Only graduated students (or students with a completion date) can be issued a certificate.' });
        }

        const maps = await loadCourseMaps();
        const requestedPid = req.body.programme_id != null ? String(req.body.programme_id).trim() : null;
        const enrolled = await programmesForStudent(student, maps);
        const enrolledIds = enrolled.map(c => String(c.id));
        let requested = null;
        if (requestedPid) {
            requested = maps.byId.get(requestedPid) || null;
            if (!requested) return res.status(400).json({ error: `Programme "${requestedPid}" was not found.` });
            if (enrolledIds.length && !enrolledIds.includes(requestedPid)) {
                return res.status(400).json({ error: 'This student is not enrolled in the selected programme.' });
            }
        } else if (enrolled.length === 0) {
            // Legacy fallback for students without junction rows.
            const resolved = resolveProgramme(student, maps);
            requested = resolved?.course || null;
        }
        const coursesForCert = enrolled.length ? enrolled : (requested ? [requested] : []);
        if (coursesForCert.length === 0) {
            return res.status(400).json({ error: 'Could not resolve a programme for this student. Set their course/programme first.' });
        }

        // The requested programme selects its group (diploma + attached shorts, or
        // the standalone shorts); the group's highest qualification sets the
        // category, heading and number.
        const groups = programmeGroups(coursesForCert);
        const target = (requestedPid && groups.find(g => g.group.some(c => String(c.id) === requestedPid))) || groups[0];
        const { group, category } = target;
        const courseName = programmeNames(group).join(' · ');
        const titles = programmeNames(group).map(n => n.toLowerCase());
        const primaryId = group[0].id;

        // One active certificate per group: revoke it to refresh what it lists.
        // A separate group (e.g. Computer Packages) may still be issued.
        const activeCerts = await query(
            `SELECT certificate_number, course_name FROM certificates WHERE student_id = ? AND status = 'Issued' ORDER BY certificate_number`,
            [student.id]
        );
        const clashing = groups.length === 1 ? activeCerts : activeCerts.filter(ac => {
            const covered = new Set(certifiedCourseNames(ac));
            return titles.some(t => covered.has(t));
        });
        if (clashing.length) {
            return res.status(409).json({
                error: `A certificate for these courses is already issued (${clashing.map(c => c.certificate_number).join(', ')}). Revoke it first to refresh the listed courses.`
            });
        }

        const completionDate = toDateStr(student.completion_date);
        const finalAwardDate = toDateStr(award_date) || completionDate || new Date().toISOString().slice(0, 10);
        const year = parseInt(finalAwardDate.slice(0, 4), 10) || new Date().getFullYear();
        const issuedBy = req.user?.email || req.user?.id || null;
        const issuedByName = req.user?.name || null;

        // Pre-fill the award grade from Units Covered (transcript + final exam).
        // Admins can still correct it afterwards through updateCertificate.
        const gradingCtx = await loadGradingContext();
        const computed = groupResult(student.id, group, category, gradingCtx);
        const awardGrade = computed.programme_grade;

        const record = await withTransaction(async () => {
            const nowIso = new Date().toISOString();

            // Re-issue after a revoke: reactivate the prior Revoked row for this
            // group so its certificate number stays stable (avoids a UNIQUE clash
            // with the derived number). Best title overlap wins, so a revoked
            // certificate for another group is left alone.
            const revoked = await query(
                `SELECT id, course_name FROM certificates WHERE student_id = ? AND status = 'Revoked' ORDER BY revoked_at DESC`,
                [student.id]
            );
            let prior = null, priorHits = 0;
            for (const r of revoked) {
                const covered = new Set(certifiedCourseNames(r));
                const hits = titles.filter(t => covered.has(t)).length;
                if (hits > priorHits) { priorHits = hits; prior = r; }
            }
            if (prior) {
                await run(
                    `UPDATE certificates
                        SET status = 'Issued', programme_id = ?, student_name = ?, course_name = ?, category = ?,
                            completion_date = ?, award_date = ?, grade = ?, template_version = ?,
                            issued_by = ?, issued_by_name = ?, revoked_at = NULL, revoke_reason = NULL, updated_at = ?
                      WHERE id = ?`,
                    [primaryId, student.name, courseName, category, completionDate, finalAwardDate, awardGrade, TEMPLATE_VERSION,
                     issuedBy, issuedByName, nowIso, prior.id]
                );
                return await queryOne('SELECT * FROM certificates WHERE id = ?', [prior.id]);
            }

            // Fresh issuance: derive the number from the admission; fall back to the per-category
            // sequence if the derived number is already taken (e.g. a revoked row of another student).
            const tail = certTailFromAdmission(student.id);
            let number = tail ? `BTTC-${CATEGORY_CODE[category]}-${year}-${tail}` : null;
            if (!number || await queryOne('SELECT 1 AS x FROM certificates WHERE certificate_number = ?', [number])) {
                number = `BTTC-${CATEGORY_CODE[category]}-${year}-${String(await nextSequence(category, year)).padStart(3, '0')}`;
            }
            const insertResult = await run(
                `INSERT INTO certificates
                    (certificate_number, student_id, programme_id, category, student_name, course_name,
                     admission_number, completion_date, award_date, grade, status, template_version, issued_by, issued_by_name)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Issued', ?, ?, ?)`,
                [number, student.id, primaryId, category, student.name, courseName,
                 student.id, completionDate, finalAwardDate, awardGrade, TEMPLATE_VERSION, issuedBy, issuedByName]
            );
            const id = insertResult.lastID || insertResult.lastInsertRowid;
            return await queryOne('SELECT * FROM certificates WHERE id = ?', [id]);
        });

        res.status(201).json(record);
    } catch (error) {
        const dup = error.code === 'SQLITE_CONSTRAINT' || error.code === '23505' || (error.message || '').includes('unique constraint');
        if (dup) return res.status(409).json({ error: 'This certificate was already issued (a concurrent request won the race).' });
        logger.error({ err: error }, 'issueCertificate error');
        res.status(500).json({ error: 'Failed to issue certificate.' });
    }
}

// POST /certificates/:id/revoke — admin/superadmin voids an issued certificate.
// The student becomes re-eligible (getEligibleStudents only counts status='Issued'), and the
// partial unique index uq_certificates_active lets a fresh issuance proceed.
export async function revokeCertificate(req, res) {
    try {
        const { id } = req.params;
        const reason = String(req.body?.reason || '').trim();
        if (!reason) return res.status(400).json({ error: 'A revoke reason is required.' });

        const cert = await queryOne('SELECT * FROM certificates WHERE id = ?', [id]);
        if (!cert) return res.status(404).json({ error: 'Certificate not found.' });
        if (cert.status !== 'Issued') return res.status(409).json({ error: 'Only an issued certificate can be revoked.' });

        const nowIso = new Date().toISOString();
        await run(
            `UPDATE certificates SET status = 'Revoked', revoke_reason = ?, revoked_at = ?, updated_at = ? WHERE id = ?`,
            [reason, nowIso, nowIso, cert.id]
        );
        const updated = await queryOne('SELECT * FROM certificates WHERE id = ?', [cert.id]);
        logger.info({ cert: cert.certificate_number, by: req.user?.email, reason }, 'certificate revoked');
        res.json(updated);
    } catch (error) {
        logger.error({ err: error }, 'revokeCertificate error');
        res.status(500).json({ error: 'Failed to revoke certificate.' });
    }
}

// PUT /certificates/:id — admin correction of an issued certificate.
// Editable: certificate_number, award_date, grade (Distinction/Credit/Pass/Fail or empty),
// hod_name (override of the course→HOD mapping),
// hod_signature (image data URI for that certificate), passport_photo (image data URI that
// replaces the student's photo on this certificate only), student_name, course_name.
// The rendered design is untouched; only the stored variable fields change (these are
// snapshot columns; student/course records are not modified).
export async function updateCertificate(req, res) {
    try {
        const { id } = req.params;
        const cert = await queryOne('SELECT * FROM certificates WHERE id = ?', [id]);
        if (!cert) return res.status(404).json({ error: 'Certificate not found.' });
        if (cert.status !== 'Issued') return res.status(409).json({ error: 'Only an issued certificate can be edited.' });

        const updates = [];
        const params = [];
        if (req.body?.certificate_number !== undefined) {
            const number = String(req.body.certificate_number).trim();
            if (!number) return res.status(400).json({ error: 'Certificate number cannot be empty.' });
            const clash = await queryOne('SELECT 1 AS x FROM certificates WHERE certificate_number = ? AND id <> ?', [number, cert.id]);
            if (clash) return res.status(409).json({ error: `Certificate number "${number}" is already in use.` });
            updates.push('certificate_number = ?'); params.push(number);
        }
        if (req.body?.award_date !== undefined) {
            const date = toDateStr(req.body.award_date);
            if (!date) return res.status(400).json({ error: 'Invalid award date.' });
            updates.push('award_date = ?'); params.push(date);
        }
        if (req.body?.grade !== undefined) {
            const grade = String(req.body.grade || '').trim();
            if (grade && !AWARD_GRADES.includes(grade)) {
                return res.status(400).json({ error: `Grade must be one of: ${AWARD_GRADES.join(', ')} (or blank).` });
            }
            updates.push('grade = ?'); params.push(grade || null);
        }
        if (req.body?.hod_name !== undefined) {
            const hod = String(req.body.hod_name).trim();
            updates.push('hod_name = ?'); params.push(hod || null);
        }
        if (req.body?.hod_signature !== undefined) {
            const parsed = parseImageDataUri(req.body.hod_signature, 'HOD signature');
            if (parsed.error) return res.status(400).json({ error: parsed.error });
            updates.push('hod_signature = ?'); params.push(parsed.value);
        }
        if (req.body?.passport_photo !== undefined) {
            const parsed = parseImageDataUri(req.body.passport_photo, 'Passport photo');
            if (parsed.error) return res.status(400).json({ error: parsed.error });
            updates.push('passport_photo = ?'); params.push(parsed.value);
        }
        if (req.body?.student_name !== undefined) {
            const name = String(req.body.student_name).trim();
            if (!name) return res.status(400).json({ error: 'Student name cannot be empty.' });
            updates.push('student_name = ?'); params.push(name);
        }
        if (req.body?.course_name !== undefined) {
            const course = String(req.body.course_name).trim();
            if (!course) return res.status(400).json({ error: 'Course name cannot be empty.' });
            updates.push('course_name = ?'); params.push(course);
        }
        if (!updates.length) return res.status(400).json({ error: 'Nothing to update.' });

        updates.push('updated_at = ?'); params.push(new Date().toISOString());
        await run(`UPDATE certificates SET ${updates.join(', ')} WHERE id = ?`, [...params, cert.id]);
        const updated = await queryOne('SELECT * FROM certificates WHERE id = ?', [cert.id]);
        logger.info({ cert: updated.certificate_number, by: req.user?.email, fields: updates }, 'certificate edited');
        res.json(updated);
    } catch (error) {
        logger.error({ err: error }, 'updateCertificate error');
        res.status(500).json({ error: 'Failed to update certificate.' });
    }
}

// GET /certificates — issued register.
export async function getCertificates(req, res) {
    try {
        const { search, category, year, status, student_id } = req.query;
        let sql = `
            SELECT c.*, s.course AS student_course_raw, s.photo AS student_photo
            FROM certificates c
            LEFT JOIN students s ON s.id = c.student_id
            WHERE 1=1
        `;
        const params = [];
        if (status) { sql += ' AND c.status = ?'; params.push(status); } else { sql += ` AND c.status = 'Issued'`; }
        if (category) { sql += ' AND c.category = ?'; params.push(category); }
        if (year) {
            const y = parseInt(String(year), 10);
            if (!Number.isNaN(y)) {
                sql += ' AND c.award_date >= ? AND c.award_date < ?';
                params.push(`${y}-01-01`, `${y + 1}-01-01`);
            }
        }
        if (student_id) { sql += ' AND c.student_id = ?'; params.push(student_id); }
        if (search) {
            sql += ' AND (LOWER(c.student_name) LIKE ? OR LOWER(c.admission_number) LIKE ? OR LOWER(c.certificate_number) LIKE ?)';
            const like = `%${String(search).toLowerCase()}%`;
            params.push(like, like, like);
        }
        if (req.user?.role === 'student') {
            const email = String(req.user?.email || '').toLowerCase().trim();
            const me = await queryOne('SELECT id FROM students WHERE LOWER(email) = LOWER(?)', [email]);
            sql += ' AND c.student_id = ?'; params.push(me?.id || req.user?.id);
        }
        sql += ' ORDER BY c.created_at DESC';
        const rows = await query(sql, params);
        res.json(rows.map(r => ({ ...r, student_photo: r.student_photo || null })));
    } catch (error) {
        logger.error({ err: error }, 'getCertificates error');
        res.status(500).json({ error: 'Failed to fetch certificates' });
    }
}

// GET /certificates/:id — single record (for view/print/download).
export async function getCertificate(req, res) {
    try {
        const row = await queryOne(
            `SELECT c.*, s.photo AS student_photo FROM certificates c
             LEFT JOIN students s ON s.id = c.student_id WHERE c.id = ?`,
            [req.params.id]
        );
        if (!row) return res.status(404).json({ error: 'Certificate not found.' });
        if (req.user?.role === 'student') {
            const email = String(req.user?.email || '').toLowerCase().trim();
            const me = await queryOne('SELECT id FROM students WHERE LOWER(email) = LOWER(?)', [email]);
            if (String(me?.id) !== String(row.student_id)) return res.status(403).json({ error: 'Not authorized to view this certificate.' });
        }
        res.json(row);
    } catch (error) {
        logger.error({ err: error }, 'getCertificate error');
        res.status(500).json({ error: 'Failed to fetch certificate' });
    }
}
