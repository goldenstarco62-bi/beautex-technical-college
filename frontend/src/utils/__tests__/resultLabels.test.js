import { describe, it, expect } from 'vitest';
import { resultUnitLabel, overallExamLabel } from '../resultLabels';

describe('resultUnitLabel', () => {
    it('labels a real unit row with its unit name', () => {
        expect(resultUnitLabel({ unit_id: 7, unit_display_name: 'Hair Styling' })).toBe('Hair Styling');
    });

    it('names a unit-less row after the course it was recorded under', () => {
        expect(resultUnitLabel({ unit_id: null, course_name: 'Hairdressing', student_main_course: 'Cosmetology' }))
            .toBe('Hairdressing');
        expect(resultUnitLabel({ unit_id: null, course_name: 'Beauty Therapy', student_main_course: 'Cosmetology' }))
            .toBe('Beauty Therapy');
    });

    it('names the Cosmetology diploma overall after both streams', () => {
        expect(overallExamLabel({ course_name: 'Cosmetology' })).toBe('Beauty Therapy and Hairdressing');
    });

    it('falls back to the student main course, then Programme', () => {
        expect(overallExamLabel({ student_main_course: 'Cosmetology' })).toBe('Beauty Therapy and Hairdressing');
        expect(overallExamLabel({})).toBe('Programme');
    });
});
