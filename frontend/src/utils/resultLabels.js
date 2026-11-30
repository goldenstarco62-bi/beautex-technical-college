// A CAT result row is either a real unit (unit_id) or a unit-less programme-level
// entry. The latter is the overall exam, named after the course it was recorded
// under — never the student's main registration, which is "Cosmetology" for every
// diploma student regardless of stream. Cosmetology is examined as both streams.
const COSMETOLOGY_EXAM = 'Beauty Therapy and Hairdressing';

export function overallExamLabel(row) {
    const course = String(row?.course_name || row?.student_main_course || '').trim();
    if (!course) return 'Programme';
    return course.toLowerCase() === 'cosmetology' ? COSMETOLOGY_EXAM : course;
}

export function resultUnitLabel(row) {
    if (!row) return '—';
    return row.unit_id
        ? (row.unit_display_name || row.unit_name || '—')
        : overallExamLabel(row);
}
