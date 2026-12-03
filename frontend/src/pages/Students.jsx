import { useEffect, useState, useRef } from 'react';
import { studentsAPI, usersAPI, coursesAPI } from '../services/api';
import { Plus, Search, Edit, Trash2, X, Printer, FileBarChart, Eye, Key, Mail, Phone, MapPin, BookOpen, User, Calendar, Shield, Download, Clock, CreditCard, FileText, RefreshCw, AlertTriangle } from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { useNavigate } from 'react-router-dom';
import IDCard from '../components/shared/IDCard';
import StudentPassport from '../components/shared/StudentPassport';
import { useAuth } from '../context/AuthContext';
import { calculateRemainingTime } from '../utils/dateUtils';
import { compressImage } from '../utils/imageCompressor';

export default function Students() {
    const navigate = useNavigate();
    const { user: currentUser } = useAuth();
    const [students, setStudents] = useState([]);
    const [allStudents, setAllStudents] = useState([]); // FIX: master list for filtering
    const [searchQuery, setSearchQuery] = useState('');
    const searchInputRef = useRef(null);
    const searchWrapperRef = useRef(null);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [suggestionIndex, setSuggestionIndex] = useState(-1);
    const [studentsError, setStudentsError] = useState('');
    const [studentsLoading, setStudentsLoading] = useState(false);
    const [showModal, setShowModal] = useState(false);
    const [showProfileModal, setShowProfileModal] = useState(null);
    const [editingStudent, setEditingStudent] = useState(null);
    const [resetLoading, setResetLoading] = useState(false);
    const [currentPage, setCurrentPage] = useState(1);
    const [selectedIds, setSelectedIds] = useState([]);
    const [bulkLoading, setBulkLoading] = useState(false);
    const userRole = (currentUser?.role ? String(currentUser.role) : '').toLowerCase().trim();
    const PAGE_SIZE = userRole === 'teacher' ? 10 : 20;

    const [saving, setSaving] = useState(false);
    const [formData, setFormData] = useState({
        id: '',
        name: '',
        email: '',
        course: [],
        registration_type: '',
        programme_id: '',
        additional_programme_ids: [],
        intake: 'May Intake',
        contact: '',
        photo: '',
        dob: '',
        address: '',
        guardian_name: '',
        guardian_contact: '',
        blood_group: 'A+',
        status: 'Active',
        department: '',
        level: 'Module 1',
        completion_date: '',
        enrolled_date: new Date().toISOString().split('T')[0]
    });
    const [printingStudent, setPrintingStudent] = useState(null);
    const [printingPassport, setPrintingPassport] = useState(null);
    const [docLoading, setDocLoading] = useState({ id: false, passport: false });
    const [availableCourses, setAvailableCourses] = useState([]);
    const [profileStudentData, setProfileStudentData] = useState(null); // live copy of profile modal student

    useEffect(() => {
        fetchStudents();
        fetchAvailableCourses();
    }, []);

    const fetchAvailableCourses = async () => {
        try {
            const { data } = await coursesAPI.getAll();
            setAvailableCourses(data || []);
        } catch (error) {
            console.error('Error fetching courses:', error);
        }
    };

    const fetchStudents = async () => {
        try {
            setStudentsLoading(true);
            setStudentsError('');
            const { data } = await studentsAPI.getAll();
            setStudents(data);
            setAllStudents(data); // FIX: keep master copy for filtering
        } catch (error) {
            console.error('Error fetching students:', error);
            setStudentsError('Failed to load student records. Please refresh the page.');
        } finally {
            setStudentsLoading(false);
        }
    };

    // Real-time local search with 200ms debounce
    useEffect(() => {
        const timer = setTimeout(() => {
            if (!searchQuery.trim()) {
                setStudents(allStudents);
            } else {
                const q = searchQuery.toLowerCase();
                setStudents(allStudents.filter(s =>
                    s.name?.toLowerCase().includes(q) ||
                    s.id?.toString().toLowerCase().includes(q) ||
                    s.email?.toLowerCase().includes(q) ||
                    (Array.isArray(s.course) ? s.course.join(' ') : s.course || '').toLowerCase().includes(q) ||
                    s.contact?.toLowerCase().includes(q) ||
                    s.department?.toLowerCase().includes(q)
                ));
            }
            setCurrentPage(1);
            setSuggestionIndex(-1);
        }, 200);
        return () => clearTimeout(timer);
    }, [searchQuery, allStudents]);

    // Ctrl+K shortcut to focus search
    useEffect(() => {
        const handleKeyDown = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
                e.preventDefault();
                searchInputRef.current?.focus();
                setShowSuggestions(true);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    // Close dropdown when clicking outside
    useEffect(() => {
        const handleClickOutside = (e) => {
            if (searchWrapperRef.current && !searchWrapperRef.current.contains(e.target)) {
                setShowSuggestions(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Suggestions: top 8 matches while typing
    const suggestions = searchQuery.trim().length > 0
        ? allStudents.filter(s => {
            const q = searchQuery.toLowerCase();
            return (
                s.name?.toLowerCase().includes(q) ||
                s.id?.toString().toLowerCase().includes(q) ||
                s.email?.toLowerCase().includes(q)
            );
          }).slice(0, 8)
        : [];

    const handleSuggestionKeyDown = (e) => {
        if (!showSuggestions || suggestions.length === 0) return;
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSuggestionIndex(i => Math.min(i + 1, suggestions.length - 1));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSuggestionIndex(i => Math.max(i - 1, 0));
        } else if (e.key === 'Enter' && suggestionIndex >= 0) {
            e.preventDefault();
            const selected = suggestions[suggestionIndex];
            setSearchQuery(selected.name);
            setShowSuggestions(false);
            setSuggestionIndex(-1);
        } else if (e.key === 'Escape') {
            setSearchQuery('');
            setShowSuggestions(false);
        }
    };

    const handleSearch = async () => {
        if (!searchQuery.trim()) {
            fetchStudents();
            return;
        }
        try {
            const { data } = await studentsAPI.search(searchQuery);
            setStudents(data);
        } catch (error) {
            console.error('Error searching students:', error);
        }
    };

    const validateForm = () => {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!formData.id) return 'Admission Number is required';
        if (!formData.name) return 'Full Name is required';
        if (!emailRegex.test(formData.email)) return 'Invalid email format';
        if (diplomas.length || shortCourses.length) {
            if (!formData.registration_type) return 'Please choose Diploma or Short Course';
            if (!formData.programme_id) return 'Please select a programme';
        }
        if (!formData.course || (Array.isArray(formData.course) && formData.course.length === 0)) return 'Please select at least one specialization course';
        if (formData.gpa < 0 || formData.gpa > 4) return 'GPA must be between 0.0 and 4.0';
        return null;
    };

    const generateNextId = () => {
        const year = new Date().getFullYear();
        const yearPrefix = `/${year}/`;
        
        // Find existing IDs for the current year
        const yearIds = allStudents
            .map(s => s.id?.toString() || '')
            .filter(id => id.includes(yearPrefix));
        
        let maxNum = 0;
        yearIds.forEach(id => {
            const parts = id.split('/');
            const num = parseInt(parts[parts.length - 1]);
            if (!isNaN(num) && num > maxNum) maxNum = num;
        });
        
        return `${yearPrefix}${(maxNum + 1).toString().padStart(3, '0')}`;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (saving) return;

        const validationError = validateForm();
        if (validationError) {
            alert(validationError);
            return;
        }

        setSaving(true);
        try {
            if (editingStudent) {
                const res = await studentsAPI.update(editingStudent.id, formData);
                const updatedList = allStudents.map(s => s.id === editingStudent.id ? { ...s, ...formData } : s);
                setAllStudents(updatedList);
                setStudents(updatedList);
                if (res.data?.password_reset_sent) {
                    alert(`✅ Student details updated!\n\nSince the email address was updated to:\n📧 ${formData.email}\n\nA password reset email with new temporary credentials has been sent to the new email address.`);
                }
            } else {
                await studentsAPI.create(formData);
                const newStudent = { ...formData, course: Array.isArray(formData.course) ? formData.course : [formData.course] };
                const updatedList = [newStudent, ...allStudents];
                setAllStudents(updatedList);
                setStudents(updatedList);
                setCurrentPage(1);
            }
            setShowModal(false);
            setEditingStudent(null);
            resetForm();
            setTimeout(() => fetchStudents(), 800);
        } catch (error) {
            console.error('Error saving student:', error);
            const msg = error.response?.data?.error || error.message;
            const isDuplicate = msg.includes('duplicate key') || msg.includes('23505') || msg.includes('SQLITE_CONSTRAINT');
            alert(isDuplicate ? 'A student with this ID or Email already exists.' : `Failed to save student record: ${msg}`);
        } finally {
            setSaving(false);
        }
    };

    const handleEdit = (student) => {
        setEditingStudent(student);
        const mainId = student.programme_id != null ? String(student.programme_id) : '';
        // Dates should arrive as YYYY-MM-DD; fall back to local calendar
        // components for any full timestamp so the day never shifts.
        const toDateInput = (v) => {
            if (!v) return '';
            const s = String(v);
            if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
            const d = new Date(s);
            if (isNaN(d.getTime())) return '';
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return `${d.getFullYear()}-${m}-${day}`;
        };
        setFormData({
            ...student,
            course: Array.isArray(student.course) ? student.course : [student.course].filter(Boolean),
            programme_id: mainId,
            additional_programme_ids: (student.programme_ids || []).map(String).filter(id => id && id !== mainId),
            dob: toDateInput(student.dob),
            enrolled_date: toDateInput(student.enrolled_date),
            completion_date: toDateInput(student.completion_date)
        });
        setShowModal(true);
    };

    const handleDelete = async (id) => {
        if (confirm('Are you sure you want to delete this student?')) {
            try {
                await studentsAPI.delete(id);
                fetchStudents();
            } catch (error) {
                console.error('Error deleting student:', error);
            }
        }
    };

    const handleBulkUpdate = async (status) => {
        if (selectedIds.length === 0) return;
        if (!confirm(`Are you sure you want to set ${selectedIds.length} students to ${status}?`)) return;

        setBulkLoading(true);
        try {
            await studentsAPI.bulkUpdateStatus(selectedIds, status);
            // Optimistically update local state
            const updatedAll = allStudents.map(s => selectedIds.includes(s.id) ? { ...s, status } : s);
            setAllStudents(updatedAll);
            setStudents(updatedAll.filter(s => {
                const currentStatusFilter = document.querySelector('select')?.value || 'All Status';
                return currentStatusFilter === 'All Status' || s.status === currentStatusFilter;
            }));
            setSelectedIds([]);
        } catch (error) {
            console.error('Bulk update failed:', error);
            alert('Failed to perform bulk update.');
        } finally {
            setBulkLoading(false);
        }
    };

    const toggleSelectAll = () => {
        const pageItems = students.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map(s => s.id);
        const allSelected = pageItems.every(id => selectedIds.includes(id));
        
        if (allSelected) {
            setSelectedIds(prev => prev.filter(id => !pageItems.includes(id)));
        } else {
            setSelectedIds(prev => [...new Set([...prev, ...pageItems])]);
        }
    };

    const toggleSelect = (id) => {
        setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
    };


    const resetForm = () => {
        setFormData({
            id: '',
            name: '',
            email: '',
            course: [],
            registration_type: '',
            programme_id: '',
            additional_programme_ids: [],
            intake: 'May Intake',
            contact: '',
            photo: '',
            dob: '',
            address: '',
            guardian_name: '',
            guardian_contact: '',
            blood_group: 'A+',
            status: 'Active',
            department: '',
            level: 'Module 1',
            completion_date: '',
            enrolled_date: new Date().toISOString().split('T')[0]
        });
    };

    const handlePhotoUpload = async (e) => {
        const file = e.target.files[0];
        if (file) {
            try {
                const compressedPhoto = await compressImage(file, 600, 0.75);
                setFormData(prev => ({ ...prev, photo: compressedPhoto }));
            } catch (err) {
                console.error('Error compressing photo:', err);
                alert('Failed to process uploaded photo. Please try a different image.');
            }
        }
    };

    const handlePrintID = (student) => {
        setPrintingStudent(student);
        setTimeout(() => {
            window.print();
            setPrintingStudent(null);
        }, 500);
    };

    const handlePrintPassport = (student) => {
        setPrintingPassport(student);
        setTimeout(() => {
            window.print();
            setPrintingPassport(null);
        }, 500);
    };

    // Shared helper to log document generation via API and update local state
    const logDoc = async (student, docType, action) => {
        try {
            await studentsAPI.logDocumentGeneration(student.id, docType, action);
            const statusField = docType === 'id' ? 'id_status' : 'passport_status';
            const updateStatus = (list) =>
                list.map(s => s.id === student.id ? { ...s, [statusField]: 'Generated' } : s);
            setAllStudents(prev => updateStatus(prev));
            setStudents(prev => updateStatus(prev));
            if (profileStudentData?.id === student.id) {
                setProfileStudentData(prev => ({ ...prev, [statusField]: 'Generated' }));
            }
        } catch (err) {
            console.error('Failed to log document generation', err);
        }
    };

    const handleDownloadID = async (student) => {
        setPrintingStudent(student);
        // Wait for render and images to load
        setTimeout(async () => {
            const front = document.getElementById(`id-card-front-${student.id}`);
            const back = document.getElementById(`id-card-back-${student.id}`);

            if (front && back) {
                try {
                    const canvasFront = await html2canvas(front, {
                        scale: 4,
                        useCORS: true,
                        backgroundColor: '#ffffff'
                    });
                    const canvasBack = await html2canvas(back, {
                        scale: 4,
                        useCORS: true,
                        backgroundColor: '#ffffff'
                    });

                    const pdf = new jsPDF({
                        orientation: 'portrait',
                        unit: 'mm',
                        format: 'a4'
                    });

                    const imgFront = canvasFront.toDataURL('image/png');
                    const imgBack = canvasBack.toDataURL('image/png');

                    // Modern PDF Layout
                    pdf.setTextColor(128, 0, 0); // Maroon
                    pdf.setFontSize(18);
                    pdf.text("BEAUTEX TECHNICAL TRAINING COLLEGE", 105, 20, { align: 'center' });

                    pdf.setTextColor(100, 100, 100);
                    pdf.setFontSize(10);
                    pdf.text("OFFICIAL STUDENT IDENTIFICATION CARD", 105, 28, { align: 'center' });

                    // Add Front Side (Centered)
                    pdf.addImage(imgFront, 'PNG', (210 - 85.6) / 2, 40, 85.6, 53.98);

                    // Divider
                    pdf.setDrawColor(128, 0, 0);
                    pdf.setLineWidth(0.2);
                    pdf.line(20, 105, 190, 105);
                    pdf.setTextColor(150, 150, 150);
                    pdf.setFontSize(8);
                    pdf.text("OFFICIAL CARD REVERSE SIDE", 105, 112, { align: 'center' });

                    // Add Back Side (Centered)
                    pdf.addImage(imgBack, 'PNG', (210 - 85.6) / 2, 125, 85.6, 53.98);

                    // Verification Footer
                    pdf.setFontSize(8);
                    pdf.setTextColor(150, 150, 150);
                    const date = new Date().toLocaleDateString();
                    pdf.text(`Generated on ${date} | System Verified ID`, 105, 280, { align: 'center' });

                    pdf.save(`ID_Card_${student.id}_${student.name.replace(/\s+/g, '_')}.pdf`);
                    await logDoc(student, 'id', student.id_status === 'Generated' ? 'regenerate' : 'generate');
                } catch (err) {
                    console.error("PDF generation failed:", err);
                    alert("Failed to generate PDF. Please ensure all resources are loaded.");
                }
            }
            setPrintingStudent(null);
        }, 1200);
    };

    const handleDownloadPassport = async (student) => {
        setPrintingPassport(student);
        setTimeout(async () => {
            const passportEl = document.getElementById(`passport-${student.id}`);
            if (passportEl) {
                try {
                    const canvas = await html2canvas(passportEl, { scale: 3, useCORS: true, backgroundColor: '#ffffff' });
                    const img = canvas.toDataURL('image/png');
                    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

                    pdf.setTextColor(128, 0, 0);
                    pdf.setFontSize(11);
                    pdf.text('BEAUTEX TECHNICAL TRAINING COLLEGE', 148.5, 12, { align: 'center' });
                    pdf.setTextColor(130, 130, 130);
                    pdf.setFontSize(7);
                    pdf.text('OFFICIAL STUDENT PASSPORT', 148.5, 18, { align: 'center' });

                    const pdfW = 297;
                    const pdfH = 210;
                    const usableW = pdfW - 20;
                    const ratio = canvas.height / canvas.width;
                    const imgH = Math.min(usableW * ratio, pdfH - 30);

                    pdf.addImage(img, 'PNG', 10, 22, usableW, imgH);

                    pdf.setFontSize(6);
                    pdf.setTextColor(180, 180, 180);
                    pdf.text(`Generated: ${new Date().toLocaleDateString()} | Verified Document`, 148.5, pdfH - 5, { align: 'center' });

                    pdf.save(`Passport_${student.id}_${student.name.replace(/\s+/g, '_')}.pdf`);
                    await logDoc(student, 'passport', student.passport_status === 'Generated' ? 'regenerate' : 'generate');
                } catch (err) {
                    console.error('Passport PDF failed:', err);
                    alert('Failed to generate passport PDF.');
                }
            }
            setPrintingPassport(null);
        }, 1200);
    };

    const handleResetPassword = async (student) => {
        if (!window.confirm(`Reset password for ${student.name}?\n\nA new temporary password will be generated and sent to:\n📧 ${student.email}\n\nThe student will be required to change it on next login.`)) return;

        setResetLoading(true);
        try {
            await usersAPI.resetByEmail(student.email);
            alert(`✅ Password reset successful!\n\nA temporary password has been sent to:\n📧 ${student.email}\n\nThe student must change it on next login.`);
        } catch (error) {
            const msg = error.response?.data?.error || 'Failed to reset password. Please try again.';
            alert(msg);
        } finally {
            setResetLoading(false);
        }
    };

    const courses = availableCourses.map(c => c.name);

    // Programme catalogue (from courses enriched with programme_type/streams)
    const diplomas = availableCourses.filter(c => c.programme_type === 'Diploma');
    const shortCourses = availableCourses.filter(c => c.programme_type !== 'Diploma');

    // Mirror the backend derivation so the form can preview / validate the
    // resulting course list: Diploma -> [name, ...stream names]; Short -> [name].
    const coursesForProgramme = (type, programmeId) => {
        const c = availableCourses.find(x => String(x.id) === String(programmeId));
        if (!c) return [];
        if (type === 'Diploma') {
            const names = [c.name];
            for (const s of (c.streams || [])) if (s.name && !names.includes(s.name)) names.push(s.name);
            return names;
        }
        return [c.name];
    };

    // Aggregated students.course preview across the main + additional programmes.
    const buildCourseList = (mainId, addIds) => {
        const names = [];
        for (const id of [mainId, ...(addIds || [])]) {
            if (!id) continue;
            const c = availableCourses.find(x => String(x.id) === String(id));
            if (!c) continue;
            for (const n of coursesForProgramme(c.programme_type === 'Diploma' ? 'Diploma' : 'Short Course', id)) {
                if (!names.includes(n)) names.push(n);
            }
        }
        return names;
    };

    const applyProgramme = (registration_type, programme_id) => {
        setFormData(prev => {
            const additional = (prev.additional_programme_ids || []).filter(a => String(a) !== String(programme_id));
            return {
                ...prev,
                registration_type,
                programme_id,
                additional_programme_ids: additional,
                course: programme_id ? buildCourseList(programme_id, additional) : []
            };
        });
    };

    const toggleAdditionalProgramme = (id) => {
        setFormData(prev => {
            const sid = String(id);
            if (sid === String(prev.programme_id)) return prev;
            const has = (prev.additional_programme_ids || []).map(String).includes(sid);
            const additional = has
                ? (prev.additional_programme_ids || []).filter(a => String(a) !== sid)
                : [...(prev.additional_programme_ids || []), sid];
            return {
                ...prev,
                additional_programme_ids: additional,
                course: prev.programme_id ? buildCourseList(prev.programme_id, additional) : []
            };
        });
    };
    const departments = [...new Set([
        ...availableCourses.map(c => c.department),
        'Cosmetology', 'Beauty Therapy', 'Hairdressing', 'Catering', 'Information Technology', 'Fashion & Design', 'Production Unit'
    ])].filter(Boolean).sort();

    const intakes = ['January Intake', 'May Intake', 'September Intake', 'Short Course'];

    const isAdmin = currentUser?.role === 'superadmin' || currentUser?.role === 'admin';
    const canResetPassword = isAdmin;

    const getStatusColor = (status) => {
        if (status === 'Active') return 'text-green-600 bg-green-50 border-green-200';
        if (status === 'Graduated') return 'text-blue-600 bg-blue-50 border-blue-200';
        return 'text-gray-500 bg-gray-50 border-gray-200';
    };

    return (
        <div className="space-y-6">
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700">
                {/* Header Section */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-3 sm:gap-4 mb-4 sm:mb-6">
                    <div>
                        <h1 className="text-2xl font-black text-gray-800 uppercase tracking-tighter">Students</h1>
                        <p className="text-sm text-gray-400 font-medium">Manage and view all student information</p>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-3 w-full sm:w-auto">
                        {isAdmin && (
                            <>
                                <button
                                    onClick={() => {
                                        const rows = [['Admission Number', 'Name', 'Email', 'Course', 'GPA', 'Status', 'Contact']];
                                        students.forEach(s => rows.push([
                                            s.id, s.name, s.email,
                                            Array.isArray(s.course) ? s.course.join(' | ') : s.course,
                                            s.gpa, s.status, s.contact || ''
                                        ]));
                                        const csv = rows.map(r => r.map(v => `"${String(v || '').replace(/"/g, '""')}"`).join(',')).join('\n');
                                        const blob = new Blob([csv], { type: 'text/csv' });
                                        const url = URL.createObjectURL(blob);
                                        const a = document.createElement('a');
                                        a.href = url; a.download = 'students.csv'; a.click();
                                        URL.revokeObjectURL(url);
                                    }}
                                    className="flex-1 sm:flex-none justify-center bg-gold text-maroon px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl flex items-center gap-1.5 sm:gap-2 hover:bg-gold-dark transition-all font-bold text-[9px] sm:text-[10px] uppercase tracking-widest shadow-sm"
                                >
                                    <Download className="w-4 h-4" /> Export
                                </button>
                                <button
                                    onClick={() => { resetForm(); setShowModal(true); }}
                                    className="flex-1 sm:flex-none justify-center bg-maroon text-white px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl flex items-center gap-1.5 sm:gap-2 hover:bg-maroon-dark transition-all font-bold text-[9px] sm:text-[10px] uppercase tracking-widest shadow-sm"
                                >
                                    <Plus className="w-4 h-4" /> Add Student
                                </button>
                            </>
                        )}
                    </div>
                </div>

                {/* Statistics Row — 2 cols + full-width third on phones */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-6">
                    {[
                        { label: 'Total Students', value: students.length, color: 'text-gray-800' },
                        { label: 'Active', value: students.filter(s => s.status === 'Active').length, color: 'text-gray-800' },
                        {
                            label: 'Avg GPA',
                            value: (() => {
                                const withGpa = students.filter(s => s.gpa > 0);
                                if (withGpa.length === 0) return '—';
                                return (withGpa.reduce((sum, s) => sum + parseFloat(s.gpa || 0), 0) / withGpa.length).toFixed(2);
                            })(),
                            color: 'text-gray-800'
                        },
                    ].map((stat, i) => (
                        <div key={i} className={`bg-white p-3 sm:p-6 rounded-xl sm:rounded-2xl border border-gray-100 shadow-sm transition-transform hover:-translate-y-1 ${i === 2 ? 'col-span-2 sm:col-span-1' : ''}`}>
                            <p className="text-[8px] sm:text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1 sm:mb-2 leading-tight">{stat.label}</p>
                            <p className={`text-xl sm:text-2xl font-black ${stat.color}`}>{stat.value}</p>
                        </div>
                    ))}
                </div>

                {/* Integrated Search */}
                <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
                    <div ref={searchWrapperRef} className="flex-1 relative">
                        <Search className={`absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 transition-colors z-10 ${searchQuery ? 'text-maroon' : 'text-gray-300'}`} />
                        <input
                            ref={searchInputRef}
                            type="text"
                            value={searchQuery}
                            onChange={(e) => { setSearchQuery(e.target.value); setShowSuggestions(true); }}
                            onFocus={() => setShowSuggestions(true)}
                            onKeyDown={handleSuggestionKeyDown}
                            placeholder="Search by name, Admission No., email, course, department..."
                            className="w-full pl-12 pr-10 py-3 bg-gray-50/50 border border-gray-100 rounded-xl text-sm font-medium text-gray-700 placeholder-gray-300 outline-none focus:border-maroon/20 focus:ring-4 focus:ring-maroon/5 transition-all"
                        />
                        {searchQuery ? (
                            <button
                                onClick={() => { setSearchQuery(''); setShowSuggestions(false); searchInputRef.current?.focus(); }}
                                title="Clear search (Esc)"
                                className="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-gray-400 hover:text-gray-700 rounded-full hover:bg-gray-200 transition-all z-10"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        ) : (
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[9px] font-bold text-gray-300 bg-gray-100 px-1.5 py-0.5 rounded hidden md:inline">Ctrl+K</span>
                        )}

                        {/* Autocomplete Dropdown */}
                        {showSuggestions && suggestions.length > 0 && (
                            <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-gray-100 rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                                <div className="px-4 py-2 border-b border-gray-50 flex items-center justify-between">
                                    <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Suggestions</span>
                                    <span className="text-[9px] font-bold text-gray-300">{suggestions.length} match{suggestions.length !== 1 ? 'es' : ''}</span>
                                </div>
                                {suggestions.map((s, idx) => (
                                    <button
                                        key={s.id}
                                        onMouseDown={(e) => {
                                            e.preventDefault();
                                            setSearchQuery(s.name);
                                            setShowSuggestions(false);
                                            setSuggestionIndex(-1);
                                        }}
                                        className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors border-b border-gray-50 last:border-0 ${
                                            idx === suggestionIndex ? 'bg-maroon/5' : 'hover:bg-gray-50'
                                        }`}
                                    >
                                        {/* Avatar */}
                                        <div className="w-9 h-9 rounded-xl bg-maroon/10 border border-maroon/10 flex items-center justify-center overflow-hidden shrink-0">
                                            {s.photo
                                                ? <img src={s.photo} alt={s.name} className="w-full h-full object-cover" />
                                                : <span className="text-[11px] font-black text-maroon/50">{s.name?.[0]?.toUpperCase()}</span>
                                            }
                                        </div>
                                        {/* Info */}
                                        <div className="flex-1 min-w-0">
                                            <p className="text-xs font-black text-gray-800 truncate">
                                                {/* Highlight the matched part */}
                                                {s.name.split(new RegExp(`(${searchQuery})`, 'gi')).map((part, i) =>
                                                    part.toLowerCase() === searchQuery.toLowerCase()
                                                        ? <span key={i} className="text-maroon bg-gold/20 rounded px-0.5">{part}</span>
                                                        : <span key={i}>{part}</span>
                                                )}
                                            </p>
                                            <p className="text-[9px] text-gray-400 font-mono mt-0.5 truncate">
                                                {s.id} · {Array.isArray(s.course) ? s.course[0] : s.course}
                                            </p>
                                        </div>
                                        {/* Status */}
                                        <span className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 ${
                                            s.status === 'Active' ? 'bg-emerald-50 text-emerald-600' :
                                            s.status === 'Graduated' ? 'bg-blue-50 text-blue-600' :
                                            'bg-gray-100 text-gray-400'
                                        }`}>{s.status || 'Active'}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                    <select
                        onChange={(e) => {
                            const status = e.target.value;
                            if (status === 'All Status') {
                                setStudents(allStudents);
                            } else {
                                setStudents(allStudents.filter(s => s.status === status));
                            }
                            setCurrentPage(1); // Reset to first page on filter change
                        }}
                        className="bg-gray-50/50 border border-gray-100 rounded-xl px-4 py-3 text-sm font-bold text-gray-700 outline-none"
                    >
                        <option>All Status</option>
                        <option>Active</option>
                        <option>Inactive</option>
                        <option>Graduated</option>
                    </select>
                </div>

                {/* Live search result count */}
                {searchQuery && (
                    <div className="flex items-center gap-2 px-1 animate-in fade-in duration-200">
                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Found:</span>
                        <span className="bg-maroon text-gold text-[10px] font-black px-3 py-1 rounded-full">{students.length}</span>
                        <span className="text-[10px] text-gray-400 font-bold">
                            student{students.length !== 1 ? 's' : ''} matching <span className="text-maroon font-black">"{searchQuery}"</span>
                        </span>
                    </div>
                )}

                {/* Table wrapper for horizontal scroll with right-edge affordance */}
                <div className="bg-white border border-gray-100 rounded-2xl shadow-xl overflow-hidden scroll-table-wrapper">
                    <div className="overflow-x-auto">
                    <table className="w-full text-left min-w-[560px] md:min-w-[1000px]">
                        <thead>
                            <tr className="bg-gray-50/50 border-b border-gray-100">
                                <th className="px-6 py-5 w-10">
                                    <input 
                                        type="checkbox" 
                                        className="w-4 h-4 rounded border-gray-300 text-maroon focus:ring-maroon cursor-pointer"
                                        checked={students.length > 0 && students.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).every(s => selectedIds.includes(s.id))}
                                        onChange={toggleSelectAll}
                                    />
                                </th>
                                {[
                                    { label: 'Admission Number', hide: true },
                                    { label: 'Name' },
                                    { label: 'Course', hide: true },
                                    { label: 'Intake', hide: true },
                                    { label: 'Enrolled Date', hide: true },
                                    { label: 'Remaining', hide: true },
                                    { label: 'Status' },
                                    { label: 'Contact', hide: true },
                                    { label: 'Actions' },
                                ].map(({ label, hide }) => (
                                    <th key={label} className={`px-6 py-5 text-[11px] font-black text-gray-400 uppercase tracking-widest ${hide ? 'hidden md:table-cell' : ''}`}>{label}</th>
                                ))}
                            </tr>
                        </thead>

                        <tbody className="divide-y divide-gray-50">
                            {students.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map((student) => (
                                <tr key={student.id} className={`transition-colors group ${selectedIds.includes(student.id) ? 'bg-maroon/[0.02] hover:bg-maroon/[0.04]' : 'hover:bg-gray-50/30'}`}>
                                    <td className="px-6 py-5">
                                        <input 
                                            type="checkbox" 
                                            className="w-4 h-4 rounded border-gray-300 text-maroon focus:ring-maroon cursor-pointer"
                                            checked={selectedIds.includes(student.id)}
                                            onChange={() => toggleSelect(student.id)}
                                        />
                                    </td>

                                    <td className="hidden md:table-cell px-6 py-5">
                                                                                <span className="text-xs font-bold text-gray-500">
                                            {student.id}
                                        </span>

                                    </td>
                                    <td className="px-6 py-5">
                                        <div className="flex items-center gap-3">
                                            <button
                                                onClick={() => { setProfileStudentData(student); setShowProfileModal(student); }}
                                                className="w-10 h-10 rounded-full bg-parchment-200 border border-maroon/10 overflow-hidden flex items-center justify-center hover:ring-2 hover:ring-maroon/30 transition-all"
                                                title="View Full Profile"
                                            >
                                                {student.photo ? (
                                                    <img src={student.photo} alt={student.name} className="w-full h-full object-cover" />
                                                ) : (
                                                    <span className="text-[10px] font-black text-maroon/40">{student.name?.[0]}</span>
                                                )}
                                            </button>
                                            <div className="flex flex-col">
                                                <button
                                                    onClick={() => { setProfileStudentData(student); setShowProfileModal(student); }}
                                                    className="text-sm font-bold text-gray-800 hover:text-maroon transition-colors text-left"
                                                >
                                                    {student.name}
                                                </button>
                                                <span className="text-[10px] text-gray-400 font-medium">{student.email}</span>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="hidden md:table-cell px-6 py-5 text-xs font-bold text-gray-600">
                                        {Array.isArray(student.course) ? student.course.join(', ') : student.course}
                                    </td>
                                    <td className="hidden md:table-cell px-6 py-5 text-xs font-bold text-gray-400">{student.intake || student.semester || 'N/A'}</td>
                                    <td className="hidden md:table-cell px-6 py-5 text-[10px] font-black text-gray-500 uppercase">
                                        {student.enrolled_date ? new Date(student.enrolled_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'N/A'}
                                    </td>
                                    <td className="hidden md:table-cell px-6 py-5">
                                        <div className="flex flex-col">
                                            <span className={`text-[10px] font-black uppercase ${calculateRemainingTime(student.completion_date).isExpired ? 'text-red-500' : 'text-emerald-600'}`}>
                                                {calculateRemainingTime(student.completion_date).formatted}
                                            </span>
                                            <span className="text-[8px] text-gray-400 uppercase tracking-tighter mt-0.5">
                                                {student.completion_date ? `Ends: ${new Date(student.completion_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}` : 'No End Date'}
                                            </span>
                                        </div>
                                    </td>
                                    <td className="px-6 py-5">
                                        <span className={`flex items-center gap-1.5 text-[10px] font-black uppercase ${student.status === 'Active' ? 'text-green-500' : 'text-gray-400'}`}>
                                            {student.status || 'Active'}
                                        </span>
                                    </td>
                                    <td className="hidden md:table-cell px-6 py-5 text-xs font-bold text-gray-400">
                                        {student.contact || 'No contact'}
                                    </td>
                                    <td className="px-6 py-5">
                                        <div className="flex flex-wrap gap-1.5 sm:gap-2">
                                            <button onClick={() => { setProfileStudentData(student); setShowProfileModal(student); }} className="p-2 text-primary/20 hover:text-maroon transition-colors border border-gray-100 rounded-lg" title="View Profile"><Eye className="w-3.5 h-3.5" /></button>
                                            <button onClick={() => navigate(`/reports?studentId=${student.id}`)} className="p-2 text-primary/20 hover:text-maroon transition-colors border border-gray-100 rounded-lg" title="View Academic Reports"><FileBarChart className="w-3.5 h-3.5" /></button>
                                            {isAdmin && (
                                                <>
                                                    <button onClick={() => handlePrintID(student)} className="p-2 text-primary/20 hover:text-primary transition-colors border border-gray-100 rounded-lg" title="Print ID Card"><Printer className="w-3.5 h-3.5" /></button>
                                                    <button onClick={() => handleDownloadID(student)} className="p-2 text-primary/20 hover:text-primary transition-colors border border-gray-100 rounded-lg" title="Download ID Card"><Download className="w-3.5 h-3.5" /></button>
                                                    <button onClick={() => handleEdit(student)} className="p-2 text-primary/20 hover:text-primary transition-colors border border-gray-100 rounded-lg" title="Edit Student Registry"><Edit className="w-3.5 h-3.5" /></button>
                                                    <button onClick={() => handleDelete(student.id)} className="p-2 text-primary/10 hover:text-red-600 transition-colors border border-gray-100 rounded-lg" title="Archive Student Record"><Trash2 className="w-3.5 h-3.5" /></button>
                                                </>
                                            )}
                                            {canResetPassword && (
                                                <button onClick={() => handleResetPassword(student)} className="p-2 text-primary/20 hover:text-amber-600 transition-colors border border-gray-100 rounded-lg" title="Reset Password"><Key className="w-3.5 h-3.5" /></button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    </div>{/* /overflow-x-auto */}
                </div>{/* /scroll-table-wrapper */}

                {/* Pagination Controls */}
                {students.length > PAGE_SIZE && (
                    <div className="flex flex-col sm:flex-row items-center justify-between bg-white border border-gray-100 rounded-2xl px-4 sm:px-6 py-3 sm:py-4 shadow-sm gap-2">
                        <p className="text-[10px] sm:text-[11px] font-black text-gray-400 uppercase tracking-widest">
                            Showing {Math.min((currentPage - 1) * PAGE_SIZE + 1, students.length)}–{Math.min(currentPage * PAGE_SIZE, students.length)} of {students.length}
                        </p>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                                disabled={currentPage === 1}
                                className="px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl bg-gray-50 border border-gray-100 text-[9px] sm:text-[10px] font-black text-gray-500 uppercase tracking-widest hover:bg-maroon hover:text-white hover:border-maroon disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                            >
                                ← Prev
                            </button>
                            <div className="pagination-pages flex items-center gap-1">
                                {Array.from({ length: Math.ceil(students.length / PAGE_SIZE) }, (_, i) => i + 1).map(page => (
                                    <button
                                        key={page}
                                        onClick={() => setCurrentPage(page)}
                                        className={`w-9 h-9 rounded-xl text-[10px] font-black transition-all ${
                                            currentPage === page
                                                ? 'bg-maroon text-white shadow-lg shadow-maroon/20'
                                                : 'bg-gray-50 text-gray-400 hover:bg-gray-100 border border-gray-100'
                                        }`}
                                    >
                                        {page}
                                    </button>
                                ))}
                            </div>
                            <button
                                onClick={() => setCurrentPage(p => Math.min(Math.ceil(students.length / PAGE_SIZE), p + 1))}
                                disabled={currentPage === Math.ceil(students.length / PAGE_SIZE)}
                                className="px-5 py-2.5 rounded-xl bg-gray-50 border border-gray-100 text-[10px] font-black text-gray-500 uppercase tracking-widest hover:bg-maroon hover:text-white hover:border-maroon disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                            >
                                Next →
                            </button>
                        </div>
                    </div>
                )}

                {/* Bulk Action Bar */}
                {selectedIds.length > 0 && isAdmin && (
                    <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[150] animate-in slide-in-from-bottom-10 duration-500">
                        <div className="bg-gray-900 text-white px-6 py-4 rounded-[2rem] shadow-2xl border border-white/10 flex items-center gap-6 ring-1 ring-white/5">
                            <div className="flex flex-col">
                                <span className="text-[10px] font-black text-gold uppercase tracking-widest">Bulk Actions</span>
                                <span className="text-[11px] font-bold text-white/60">{selectedIds.length} selected students</span>
                            </div>
                            <div className="h-8 w-[1px] bg-white/10 mx-2" />
                            <div className="flex items-center gap-2">
                                <button 
                                    disabled={bulkLoading}
                                    onClick={() => handleBulkUpdate('Active')}
                                    className="px-4 py-2 bg-white/5 hover:bg-green-500 hover:text-white rounded-xl text-[9px] font-black uppercase tracking-widest transition-all border border-white/5 disabled:opacity-30"
                                >
                                    Active
                                </button>
                                <button 
                                    disabled={bulkLoading}
                                    onClick={() => handleBulkUpdate('Graduated')}
                                    className="px-4 py-2 bg-white/5 hover:bg-blue-500 hover:text-white rounded-xl text-[9px] font-black uppercase tracking-widest transition-all border border-white/5 disabled:opacity-30"
                                >
                                    Graduated
                                </button>
                                <button 
                                    disabled={bulkLoading}
                                    onClick={() => handleBulkUpdate('Inactive')}
                                    className="px-4 py-2 bg-white/5 hover:bg-gray-500 hover:text-white rounded-xl text-[9px] font-black uppercase tracking-widest transition-all border border-white/5 disabled:opacity-30"
                                >
                                    Inactive
                                </button>
                                <div className="h-8 w-[1px] bg-white/10 mx-2" />
                                <button 
                                    onClick={() => setSelectedIds([])}
                                    className="p-2 text-white/40 hover:text-white transition-colors"
                                    title="Cancel selection"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>


            {/* Student Profile Modal */}
            {showProfileModal && (() => {
                const student = profileStudentData || showProfileModal;
                const hasPhoto = !!student.photo;

                // Status badge helper
                const docStatusBadge = (status) => {
                    if (status === 'Generated') return 'bg-green-50 text-green-700 border-green-200';
                    if (status === 'Update Required') return 'bg-amber-50 text-amber-700 border-amber-200';
                    return 'bg-gray-50 text-gray-500 border-gray-200';
                };

                return (
                <div className="fixed inset-0 bg-maroon/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-[200]">
                    <div className="bg-white rounded-2xl sm:rounded-3xl max-w-2xl w-full border border-maroon/10 shadow-2xl relative overflow-hidden max-h-[95vh] flex flex-col">
                        {/* Header Band */}
                        <div className="bg-maroon px-5 sm:px-8 pt-6 sm:pt-8 pb-12 sm:pb-16 relative overflow-hidden shrink-0">
                            <div className="absolute top-0 right-0 w-48 h-48 bg-gold/10 rounded-full -mr-24 -mt-24"></div>
                            <div className="absolute bottom-0 left-0 w-32 h-32 bg-white/5 rounded-full -ml-16 -mb-16"></div>
                            <button onClick={() => { setShowProfileModal(null); setProfileStudentData(null); }} className="absolute top-4 right-4 p-2 bg-white/10 hover:bg-white/20 rounded-full transition-colors z-10">
                                <X className="w-5 h-5 text-white" />
                            </button>
                            <div className="relative z-10 flex items-end gap-5">
                                <div className="w-20 h-20 rounded-2xl bg-white/10 border-2 border-gold/40 flex items-center justify-center text-gold text-2xl font-black overflow-hidden shadow-2xl shrink-0">
                                    {student.photo
                                        ? <img src={student.photo} alt={student.name} className="w-full h-full object-cover" />
                                        : <span>{student.name?.[0]?.toUpperCase()}</span>
                                    }
                                </div>
                                <div className="pb-1">
                                    <h2 className="text-xl font-black text-white tracking-tight">{student.name}</h2>
                                    <p className="text-gold text-[10px] font-black uppercase tracking-widest mt-1">
                                        {student.id} · {Array.isArray(student.course) ? student.course.join(', ') : student.course}
                                    </p>
                                    <span className={`inline-block mt-2 px-3 py-1 text-[9px] font-black uppercase tracking-widest rounded-lg border ${student.status === 'Active' ? 'bg-green-500/20 text-green-200 border-green-400/30' : 'bg-white/10 text-white border-white/20'}`}>
                                        {student.status || 'Active'}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Scrollable Details */}
                        <div className="px-4 sm:px-8 py-5 sm:py-6 -mt-6 relative z-10 overflow-y-auto custom-scrollbar">
                            <div className="bg-white rounded-2xl border border-maroon/8 shadow-lg p-4 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5 mb-5">
                                {[
                                    { icon: Mail, label: 'Email Address', value: student.email },
                                    { icon: Phone, label: 'Contact Number', value: student.contact || 'Not listed' },
                                    { icon: BookOpen, label: 'Course / Programme', value: Array.isArray(student.course) ? student.course.join(', ') : student.course },
                                    { icon: Calendar, label: 'Intake / Semester', value: student.intake || student.semester || 'N/A' },
                                    { icon: User, label: 'Date of Birth', value: student.dob ? new Date(student.dob).toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' }) : 'N/A' },
                                    { icon: Shield, label: 'Cumulative GPA', value: student.gpa ?? 'N/A' },
                                    { icon: MapPin, label: 'Address', value: student.address || 'Not provided' },
                                    { icon: Calendar, label: 'Enrollment Date', value: student.enrolled_date ? new Date(student.enrolled_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' }) : 'N/A' },
                                    { icon: Calendar, label: 'Completion Date', value: student.completion_date ? new Date(student.completion_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' }) : 'N/A' },
                                    {
                                        icon: Clock,
                                        label: 'Time to Completion',
                                        value: calculateRemainingTime(student.completion_date).formatted,
                                        isSpecial: true
                                    },
                                ].map(({ icon: Icon, label, value, isSpecial }) => (
                                    <div key={label} className={`flex items-start gap-3 ${isSpecial ? 'bg-gold/5 p-2 rounded-xl border border-gold/10' : ''}`}>
                                        <div className="w-8 h-8 rounded-lg bg-maroon/5 flex items-center justify-center shrink-0 mt-0.5">
                                            <Icon className="w-3.5 h-3.5 text-maroon/40" />
                                        </div>
                                        <div>
                                            <p className="text-[9px] font-black text-maroon/30 uppercase tracking-widest">{label}</p>
                                            <p className="text-sm font-bold text-maroon mt-0.5">{value}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* ── STUDENT DOCUMENTS SECTION ── */}
                            {isAdmin && (
                                <div className="bg-white rounded-2xl border border-maroon/10 shadow-lg mb-5 overflow-hidden">
                                    <div className="bg-maroon px-5 py-3 flex items-center gap-2">
                                        <CreditCard className="w-4 h-4 text-gold" />
                                        <h3 className="text-[10px] font-black text-gold uppercase tracking-widest">Student Documents</h3>
                                    </div>

                                    {/* Missing photo warning */}
                                    {!hasPhoto && (
                                        <div className="mx-4 mt-4 flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl p-3">
                                            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                                            <div>
                                                <p className="text-[10px] font-black text-amber-700 uppercase tracking-widest">Photo Required</p>
                                                <p className="text-[10px] text-amber-600 mt-0.5">No photo on file. Please edit the student profile and upload a passport-size photo before printing documents.</p>
                                            </div>
                                        </div>
                                    )}

                                    <div className="p-4 space-y-3">
                                        {/* School ID Row */}
                                        <div className="flex items-center justify-between p-3 bg-gray-50 rounded-xl border border-gray-100">
                                            <div className="flex items-center gap-3">
                                                <div className="w-9 h-9 rounded-lg bg-maroon/10 flex items-center justify-center">
                                                    <CreditCard className="w-4 h-4 text-maroon" />
                                                </div>
                                                <div>
                                                    <p className="text-xs font-black text-gray-800">School ID Card</p>
                                                    <span className={`inline-block mt-0.5 px-2 py-0.5 text-[8px] font-black uppercase rounded border ${docStatusBadge(student.id_status)}`}>
                                                        {student.id_status || 'Not Generated'}
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <button
                                                    title="Print ID Card"
                                                    onClick={() => handlePrintID(student)}
                                                    className="p-2 rounded-lg border border-gray-200 bg-white text-gray-500 hover:text-maroon hover:border-maroon/30 transition-all"
                                                >
                                                    <Printer className="w-3.5 h-3.5" />
                                                </button>
                                                <button
                                                    title={student.id_status === 'Generated' ? 'Re-download ID PDF' : 'Generate & Download ID PDF'}
                                                    onClick={() => handleDownloadID(student)}
                                                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-maroon text-gold text-[9px] font-black uppercase tracking-widest hover:bg-maroon/90 transition-all"
                                                >
                                                    {student.id_status === 'Generated'
                                                        ? <><RefreshCw className="w-3 h-3" /> Regenerate</>
                                                        : <><Download className="w-3 h-3" /> Generate PDF</>
                                                    }
                                                </button>
                                            </div>
                                        </div>

                                        {/* Passport Row */}
                                        <div className="flex items-center justify-between p-3 bg-gray-50 rounded-xl border border-gray-100">
                                            <div className="flex items-center gap-3">
                                                <div className="w-9 h-9 rounded-lg bg-blue-50 flex items-center justify-center">
                                                    <FileText className="w-4 h-4 text-blue-600" />
                                                </div>
                                                <div>
                                                    <p className="text-xs font-black text-gray-800">Student Passport</p>
                                                    <span className={`inline-block mt-0.5 px-2 py-0.5 text-[8px] font-black uppercase rounded border ${docStatusBadge(student.passport_status)}`}>
                                                        {student.passport_status || 'Not Generated'}
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <button
                                                    title="Print Student Passport"
                                                    onClick={() => handlePrintPassport(student)}
                                                    className="p-2 rounded-lg border border-gray-200 bg-white text-gray-500 hover:text-blue-600 hover:border-blue-300 transition-all"
                                                >
                                                    <Printer className="w-3.5 h-3.5" />
                                                </button>
                                                <button
                                                    title={student.passport_status === 'Generated' ? 'Re-download Passport PDF' : 'Generate & Download Passport PDF'}
                                                    onClick={() => handleDownloadPassport(student)}
                                                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 text-white text-[9px] font-black uppercase tracking-widest hover:bg-blue-700 transition-all"
                                                >
                                                    {student.passport_status === 'Generated'
                                                        ? <><RefreshCw className="w-3 h-3" /> Regenerate</>
                                                        : <><Download className="w-3 h-3" /> Generate PDF</>
                                                    }
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Attendance Summary */}
                            <div className="bg-maroon/3 rounded-2xl p-5 border border-maroon/8 mb-5">
                                <div className="flex justify-between items-center mb-3">
                                    <p className="text-[9px] font-black text-maroon/30 uppercase tracking-widest">Monthly Attendance Ledger</p>
                                    <button
                                        onClick={() => {
                                            setShowProfileModal(null);
                                            setProfileStudentData(null);
                                            navigate(`/monthly-attendance?student_id=${student.id}`);
                                        }}
                                        className="text-[9px] font-black text-maroon hover:underline uppercase tracking-widest"
                                    >
                                        View Full Ledger
                                    </button>
                                </div>
                                <div className="flex items-center justify-between p-3 bg-white rounded-xl border border-gray-100">
                                    <div>
                                        <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Real-time Tracker</p>
                                        <p className="text-xs font-bold text-gray-700 mt-0.5">Track student present, absent, & late arrivals</p>
                                    </div>
                                    <div className="text-right">
                                        <span className="text-[8px] font-black uppercase text-gold bg-maroon px-2 py-1 rounded-lg">Connected</span>
                                    </div>
                                </div>
                            </div>

                            {/* Guardian Info */}
                            {(student.guardian_name || student.guardian_contact) && (
                                <div className="bg-maroon/3 rounded-2xl p-5 border border-maroon/8 mb-5">
                                    <p className="text-[9px] font-black text-maroon/30 uppercase tracking-widest mb-3">Guardian Information</p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div>
                                            <p className="text-[9px] text-maroon/30 uppercase tracking-widest font-bold">Name</p>
                                            <p className="text-sm font-bold text-maroon mt-0.5">{student.guardian_name || 'N/A'}</p>
                                        </div>
                                        <div>
                                            <p className="text-[9px] text-maroon/30 uppercase tracking-widest font-bold">Contact</p>
                                            <p className="text-sm font-bold text-maroon mt-0.5">{student.guardian_contact || 'N/A'}</p>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Actions */}
                            <div className="flex gap-3">
                                {isAdmin && (
                                    <button
                                        onClick={() => { setShowProfileModal(null); setProfileStudentData(null); handleEdit(student); }}
                                        className="flex-1 py-3 bg-maroon text-gold rounded-xl font-black text-xs uppercase tracking-widest hover:bg-maroon/90 transition-all flex items-center justify-center gap-2"
                                    >
                                        <Edit className="w-4 h-4" /> Edit Profile
                                    </button>
                                )}
                                {canResetPassword && (
                                    <button
                                        onClick={() => handleResetPassword(student)}
                                        disabled={resetLoading}
                                        className="flex-1 py-3 bg-amber-50 text-amber-700 border border-amber-200 rounded-xl font-black text-xs uppercase tracking-widest hover:bg-amber-100 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                                    >
                                        <Key className="w-4 h-4" />
                                        {resetLoading ? 'Sending...' : 'Reset Password'}
                                    </button>
                                )}
                                <button
                                    onClick={() => { setShowProfileModal(null); setProfileStudentData(null); navigate(`/reports?studentId=${student.id}`); }}
                                    className="py-3 px-4 bg-gray-50 text-gray-600 border border-gray-200 rounded-xl font-black text-xs uppercase tracking-widest hover:bg-gray-100 transition-all flex items-center justify-center gap-2"
                                >
                                    <FileBarChart className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
                );
            })()}
            {showModal && (
                <div className="fixed inset-0 bg-maroon-950/60 backdrop-blur-xl flex items-center justify-center p-3 sm:p-4 z-[100]">
                    <div className="bg-white rounded-2xl sm:rounded-[2.5rem] p-5 sm:p-10 max-w-2xl w-full shadow-3xl border border-maroon/10 overflow-hidden relative max-h-[95vh] flex flex-col">
                        {/* Elegant background texture */}
                        <div className="absolute top-0 right-0 w-64 h-64 bg-maroon/5 rounded-full -mr-32 -mt-32 blur-3xl"></div>
                        <div className="absolute bottom-0 left-0 w-48 h-48 bg-gold/5 rounded-full -ml-24 -mb-24 blur-3xl"></div>

                        <div className="relative flex justify-between items-center mb-5 shrink-0">
                            <div>
                                <h2 className="text-xl sm:text-2xl font-black text-maroon uppercase tracking-tight">
                                    {editingStudent ? 'Update Registry' : 'New Enrollment'}
                                </h2>
                                <p className="text-xs text-maroon/40 font-bold mt-1 uppercase tracking-widest">Beautex Student Information</p>
                            </div>
                            <button onClick={() => setShowModal(false)} className="p-2 hover:bg-parchment-100 rounded-full transition-colors">
                                <X className="w-6 h-6 text-maroon/20" />
                            </button>
                        </div>
                        <form onSubmit={handleSubmit} className="space-y-6 overflow-y-auto pr-1 custom-scrollbar flex-1">
                            {/* Section 1: Personal & Photo */}
                            <div className="space-y-6">
                                <div className="flex items-center gap-6">
                                    <div className="relative group">
                                        <div className="w-24 h-24 rounded-2xl bg-parchment-200 border-2 border-dashed border-maroon/20 flex items-center justify-center overflow-hidden">
                                            {formData.photo ? (
                                                <img src={formData.photo} alt="Preview" className="w-full h-full object-cover" />
                                            ) : (
                                                <Plus className="w-6 h-6 text-maroon/20" />
                                            )}
                                        </div>
                                        <input
                                            type="file"
                                            onChange={handlePhotoUpload}
                                            className="absolute inset-0 opacity-0 cursor-pointer"
                                            accept="image/*"
                                        />
                                        <div className="absolute -bottom-2 -right-2 bg-maroon text-gold p-1.5 rounded-lg shadow-lg opacity-0 group-hover:opacity-100 transition-opacity">
                                            <Edit className="w-3 h-3" />
                                        </div>
                                    </div>
                                    <div className="flex-1 space-y-4">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div className="space-y-1">
                                                <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Admission Number</label>
                                                <input
                                                    type="text"
                                                    value={formData.id}
                                                    onChange={(e) => setFormData({ ...formData, id: e.target.value })}
                                                    className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold placeholder-maroon/20 outline-none focus:ring-2 focus:ring-maroon/10"
                                                    placeholder="BT/2024/001"
                                                    required
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Full Name</label>
                                                <input
                                                    type="text"
                                                    value={formData.name}
                                                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                                    className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold placeholder-maroon/20 outline-none focus:ring-2 focus:ring-maroon/10"
                                                    placeholder="Sarah Johnson"
                                                    required
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Date of Birth</label>
                                    <input
                                        type="date"
                                        value={formData.dob}
                                        onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                                        className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold outline-none focus:ring-2 focus:ring-maroon/10"
                                    />
                                </div>
                            </div>

                            {/* Section 2: Contact & Academic */}
                            <div className="space-y-6 pt-6 border-t border-maroon/5">
                                <h3 className="text-[10px] font-black text-gold uppercase tracking-widest">Academic & Contact</h3>
                                <div className="space-y-4">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Email</label>
                                            <input
                                                type="email"
                                                value={formData.email}
                                                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                                className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold outline-none focus:ring-2 focus:ring-maroon/10"
                                                required
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Contact</label>
                                            <input
                                                type="text"
                                                value={formData.contact}
                                                onChange={(e) => setFormData({ ...formData, contact: e.target.value })}
                                                className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold outline-none focus:ring-2 focus:ring-maroon/10"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Address</label>
                                        <textarea
                                            value={formData.address}
                                            onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                                            className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold outline-none focus:ring-2 focus:ring-maroon/10 min-h-[80px]"
                                        />
                                    </div>
                                    <div className="space-y-4">
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Registration Type</label>
                                            <div className="grid grid-cols-2 gap-2 p-1.5 bg-gray-50 rounded-2xl border border-gray-100">
                                                {['Diploma', 'Short Course'].map(rt => {
                                                    const active = formData.registration_type === rt;
                                                    return (
                                                        <button
                                                            key={rt}
                                                            type="button"
                                                            onClick={() => applyProgramme(rt, '')}
                                                            className={`py-3 rounded-xl text-[11px] font-black uppercase tracking-wide transition-all border ${active
                                                                ? 'bg-maroon text-gold border-maroon shadow-sm'
                                                                : 'bg-white text-gray-500 border-gray-100 hover:border-maroon/30'}`}
                                                        >
                                                            {rt}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                        {formData.registration_type && (
                                            <div className="space-y-1">
                                                <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">
                                                    {formData.registration_type === 'Diploma' ? 'Diploma Programme' : 'Short Course'}
                                                </label>
                                                <select
                                                    value={formData.programme_id}
                                                    onChange={(e) => applyProgramme(formData.registration_type, e.target.value)}
                                                    className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold outline-none focus:ring-2 focus:ring-maroon/10"
                                                >
                                                    <option value="">Select {formData.registration_type === 'Diploma' ? 'a diploma' : 'a short course'}…</option>
                                                    {(formData.registration_type === 'Diploma' ? diplomas : shortCourses).map(c => (
                                                        <option key={c.id} value={c.id}>
                                                            {c.name}{c.parent_name ? ` — ${c.parent_name}` : ''}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        )}
                                        {formData.programme_id && (
                                            <div className="space-y-1">
                                                <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Additional Programmes (optional)</label>
                                                <div className="max-h-36 overflow-y-auto border border-gray-100 rounded-2xl bg-gray-50 p-2 space-y-0.5">
                                                    {availableCourses.filter(c => String(c.id) !== String(formData.programme_id)).map(c => {
                                                        const checked = (formData.additional_programme_ids || []).map(String).includes(String(c.id));
                                                        return (
                                                            <label key={c.id} className={`flex items-center gap-2 px-3 py-2 rounded-xl cursor-pointer transition-colors ${checked ? 'bg-white border border-maroon/20' : 'hover:bg-white'}`}>
                                                                <input type="checkbox" checked={checked} onChange={() => toggleAdditionalProgramme(c.id)} className="accent-maroon" />
                                                                <span className={`text-[11px] font-bold ${checked ? 'text-maroon' : 'text-gray-500'}`}>{c.name}{c.parent_name ? ` — ${c.parent_name}` : ''}</span>
                                                                <span className="text-[9px] font-black uppercase text-maroon/30 ml-auto">{c.programme_type === 'Diploma' ? 'Diploma' : 'Short Course'}</span>
                                                            </label>
                                                        );
                                                    })}
                                                </div>
                                                <p className="text-[9px] font-bold text-black/40 ml-1">A student can hold several qualifications — each enrolled programme earns its own certificate on completion.</p>
                                            </div>
                                        )}
                                        {formData.course?.length > 0 && (
                                            <div className="space-y-1">
                                                <label className="text-[10px] font-black text-gold/70 uppercase tracking-widest ml-1">Registered Course(s)</label>
                                                <div className="flex flex-wrap gap-2 p-3 bg-maroon/5 rounded-2xl border border-maroon/10">
                                                    {formData.course.map((c, i) => (
                                                        <span key={c} className={`px-3 py-1 rounded-lg text-[10px] font-bold ${i === 0 ? 'bg-maroon text-gold' : 'bg-white text-maroon border border-maroon/20'}`}>
                                                            {i === 0 ? 'Main · ' : ''}{c}
                                                        </span>
                                                    ))}
                                                </div>
                                                {formData.registration_type === 'Diploma' && formData.programme_id && (
                                                    <p className="text-[9px] font-bold text-black/40 ml-1">Streams are captured automatically from the diploma.</p>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Current Intake</label>
                                        <select
                                            value={formData.intake}
                                            onChange={(e) => setFormData({ ...formData, intake: e.target.value })}
                                            className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold outline-none focus:ring-2 focus:ring-maroon/10"
                                        >
                                            {['January Intake', 'February Intake', 'March Intake', 'April Intake', 'May Intake', 'June Intake', 'July Intake', 'August Intake', 'September Intake', 'October Intake', 'November Intake', 'December Intake'].map(intake => (
                                                <option key={intake} value={intake}>{intake}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Cumulative GPA</label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            max="4.0"
                                            value={formData.gpa}
                                            onChange={(e) => setFormData({ ...formData, gpa: parseFloat(e.target.value) })}
                                            className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold outline-none focus:ring-2 focus:ring-maroon/10"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Enrollment Status</label>
                                        <select
                                            value={formData.status}
                                            onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                                            className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold outline-none focus:ring-2 focus:ring-maroon/10"
                                        >
                                            <option value="Active">Active</option>
                                            <option value="Inactive">Inactive</option>
                                            <option value="Graduated">Graduated</option>
                                        </select>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Department</label>
                                        <select
                                            value={formData.department}
                                            onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                                            className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold outline-none focus:ring-2 focus:ring-maroon/10"
                                        >
                                            <option value="">Select Department</option>
                                            {departments.map(dept => (
                                                <option key={dept} value={dept}>{dept}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Academic Level</label>
                                        <select
                                            value={formData.level}
                                            onChange={(e) => setFormData({ ...formData, level: e.target.value })}
                                            className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold outline-none focus:ring-2 focus:ring-maroon/10"
                                        >
                                            <option value="Module 1">Module 1</option>
                                            <option value="Module 2">Module 2</option>
                                            <option value="Module 3">Module 3</option>
                                            <option value="Short Course">Short Course</option>
                                            <option value="Certificate">Certificate</option>
                                            <option value="Diploma">Diploma</option>
                                        </select>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Enrollment Date</label>
                                        <input
                                            type="date"
                                            value={formData.enrolled_date}
                                            onChange={(e) => setFormData({ ...formData, enrolled_date: e.target.value })}
                                            className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold outline-none focus:ring-2 focus:ring-maroon/10"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Completion Date</label>
                                        <input
                                            type="date"
                                            value={formData.completion_date}
                                            onChange={(e) => setFormData({ ...formData, completion_date: e.target.value })}
                                            className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold outline-none focus:ring-2 focus:ring-maroon/10"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Section 3: Guardian */}
                            <div className="space-y-6 pt-6 border-t border-maroon/5">
                                <h3 className="text-[10px] font-black text-gold uppercase tracking-widest">Guardian Info</h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Name</label>
                                        <input
                                            type="text"
                                            value={formData.guardian_name}
                                            onChange={(e) => setFormData({ ...formData, guardian_name: e.target.value })}
                                            className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold outline-none focus:ring-2 focus:ring-maroon/10"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-black text-maroon/40 uppercase tracking-widest ml-1">Contact</label>
                                        <input
                                            type="text"
                                            value={formData.guardian_contact}
                                            onChange={(e) => setFormData({ ...formData, guardian_contact: e.target.value })}
                                            className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-maroon font-bold outline-none focus:ring-2 focus:ring-maroon/10"
                                        />
                                    </div>
                                </div>
                            </div>

                            <button 
                                type="submit" 
                                disabled={saving}
                                className={`w-full ${saving ? 'bg-gray-400 cursor-not-allowed' : 'bg-maroon hover:bg-elite-maroon'} text-gold py-6 rounded-[1.5rem] font-black text-sm uppercase tracking-[0.2em] shadow-xl transition-all mt-4 border border-gold/20 shrink-0 flex items-center justify-center gap-3`}
                            >
                                {saving ? (
                                    <>
                                        <div className="w-5 h-5 border-2 border-gold/30 border-t-gold rounded-full animate-spin" />
                                        Processing...
                                    </>
                                ) : (
                                    editingStudent ? 'Synchronize Registry' : 'Finalize Enrollment'
                                )}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Capturable and Printable Containers */}
            <div className={`fixed z-[9999] ${printingStudent ? 'block' : 'hidden'} 
                left-[-9999px] top-0 bg-white
                print:left-0 print:right-0 print:top-0 print:bottom-0 print:bg-white`}>
                {printingStudent && <IDCard data={printingStudent} role="student" />}
            </div>
            <div className={`fixed z-[9999] ${printingPassport ? 'block' : 'hidden'} 
                left-[-9999px] top-0 bg-white
                print:left-0 print:right-0 print:top-0 print:bottom-0 print:bg-white`}>
                {printingPassport && <StudentPassport data={printingPassport} role="student" />}
            </div>
        </div>
    );
}
