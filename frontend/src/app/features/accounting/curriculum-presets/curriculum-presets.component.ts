import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';

interface Course { id: number; code: string; name: string }
interface Preset {
  id: number; course_id: number; year_level: number; semester: number; is_active: boolean;
  lec_units: number; nstp_units: number; lab_subjects: number; subject_count: number;
}

const YEAR = ['', '1st year', '2nd year', '3rd year', '4th year'];
const SEM = ['', '1st semester', '2nd semester', 'Summer'];

@Component({
  selector: 'app-curriculum-presets',
  imports: [AppShell, Icon, RouterLink],
  templateUrl: './curriculum-presets.component.html',
  styleUrl: './curriculum-presets.component.scss',
})
export class CurriculumPresets {
  private http = inject(HttpClient);
  private base = `${API_URL}/accounting`;
  readonly years = [1, 2, 3, 4];
  readonly sems = [1, 2, 3];
  readonly yr = (n: number) => YEAR[n] ?? '';
  readonly sem = (n: number) => SEM[n] ?? '';

  canEdit = signal(false);
  courses = signal<Course[]>([]);
  presets = signal<Preset[] | null>(null);
  error = signal('');
  pick = signal(0); // 0 = all courses
  removeId = signal<number | null>(null);
  toast = signal<{ msg: string; ok: boolean } | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;

  shown = computed(() => this.courses().filter((c) => !this.pick() || c.id === this.pick()));

  constructor() {
    this.http.get<{ can_assess: boolean }>(`${this.base}/me`).subscribe({ next: (r) => this.canEdit.set(r.can_assess), error: () => undefined });
    this.http.get<Course[]>(`${this.base}/courses`).subscribe({ next: (c) => this.courses.set(c), error: (e) => this.error.set(parseApiErrors(e).general) });
    this.load();
  }

  load(): void {
    this.http.get<Preset[]>(`${this.base}/presets`).subscribe({
      next: (r) => { this.presets.set(r); this.error.set(''); },
      error: (e) => this.error.set(parseApiErrors(e).general),
    });
  }

  cell(courseId: number, year: number, sem: number): Preset | undefined {
    return this.presets()?.find((p) => p.course_id === courseId && p.year_level === year && p.semester === sem);
  }

  create(courseId: number, year: number, sem: number): void {
    this.http.post(`${this.base}/presets`, { course_id: courseId, year_level: year, semester: sem }).subscribe({
      next: () => { this.load(); this.say('Preset created.', true); },
      error: (e) => this.say(parseApiErrors(e).general, false),
    });
  }
  setActive(p: Preset, active: boolean): void {
    this.http.post(`${this.base}/presets/${p.id}/active`, { active }).subscribe({
      next: () => { this.load(); this.say(active ? 'Preset turned on.' : 'Preset turned off.', true); },
      error: (e) => this.say(parseApiErrors(e).general, false),
    });
  }
  remove(p: Preset): void {
    this.http.delete(`${this.base}/presets/${p.id}`).subscribe({
      next: () => { this.removeId.set(null); this.load(); this.say('Preset removed. The subjects were kept.', true); },
      error: (e) => this.say(parseApiErrors(e).general, false),
    });
  }

  private say(msg: string, ok: boolean): void {
    this.toast.set({ msg, ok }); clearTimeout(this.timer); this.timer = setTimeout(() => this.toast.set(null), 3500);
  }
}