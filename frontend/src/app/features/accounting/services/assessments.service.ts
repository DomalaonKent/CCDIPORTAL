import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../../core/config';

export interface CurriculumSubject { id: number; code: string; name: string; lec_units: number; lab_units: number; is_nstp: boolean }
export interface StudentHit { id: number; student_number: string; name: string; course_id: number | null; course: string; year_level: number | null; balance: number }
export interface AssessmentOptions {
  tuition_per_unit: number; lab_fee_per_subject: number; entrepreneurship_fee: number;
  misc_items: { name: string; amount: number }[]; misc_total: number;
}
export interface Scholarship {
  id: number; code: string; name: string; sponsor: string | null; discount_percent: number; requirements: string | null;
  is_active: boolean; scholars: number;
}
export interface QuoteLine {
  id: number; code: string; name: string; lec_units: number; lab_units: number; total_units: number; is_nstp: boolean;
  tuition: number; discount: number; lab: number; amount: number;
}
export interface Quote {
  raw_tuition: number; lec_tuition: number; nstp_tuition: number; tuition: number; discount: number;
  scholarship: { id: number | null; name: string | null; percent: number };
  lab_fee: number; entrepreneurship_fee: number; misc: number; total: number;
  units: { lec: number; nstp: number; lab: number; total: number; billable: number; lab_subjects: number; subjects: number };
  subjects: QuoteLine[];
  terms: { term_name: string; percentage: number; amount: number }[];
  assessment_id?: number;
}
export interface AssessmentRow {
  id: number; number: string; student_id: number; student_number: string; student: string; course: string; year_level: number;
  school_year: string; semester: number; discount_name: string | null; discount_amount: number; total: number; status: string; created_at: string;
}
export interface AssessmentPage { items: AssessmentRow[]; total: number; page: number; pages: number }

@Injectable({ providedIn: 'root' })
export class AssessmentsService {
  private http = inject(HttpClient);
  private url = `${API_URL}/accounting`;

  me() { return this.http.get<{ can_assess: boolean }>(`${this.url}/me`); }
  scholarships(all = false) { return this.http.get<Scholarship[]>(`${this.url}/scholarships`, { params: { all } }); }
  saveScholarship(body: object, id?: number) {
    return id ? this.http.put(`${this.url}/scholarships/${id}`, body) : this.http.post(`${this.url}/scholarships`, body);
  }
  setScholarshipActive(id: number, is_active: boolean) { return this.http.post(`${this.url}/scholarships/${id}/active`, { is_active }); }
  list(q: string, status: string, page: number) {
    return this.http.get<AssessmentPage>(`${this.url}/assessments`, { params: { q, status, page } });
  }
  options() { return this.http.get<AssessmentOptions>(`${this.url}/assessments/options`); }
  searchStudents(q: string) { return this.http.get<StudentHit[]>(`${this.url}/assessments/student-search`, { params: { q } }); }
  student(id: number) { return this.http.get<{ student: StudentHit }>(`${this.url}/students/${id}`); }
  curriculum(courseId: number, year: number, sem: number) {
    return this.http.get<CurriculumSubject[]>(`${this.url}/assessments/curriculum`, { params: { course_id: courseId, year_level: year, semester: sem } });
  }
  /** save = false -> preview only. The backend is the single source of truth for every computation. */
  assess(studentId: number, body: object) { return this.http.post<Quote>(`${this.url}/students/${studentId}/assessment`, body); }
}