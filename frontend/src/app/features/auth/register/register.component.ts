import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthLayout } from '../../../shared/components/auth-layout/auth-layout.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { parseApiErrors } from '../../../core/api-errors';
import { RegistrationService } from '../services/registration.service';

const STEP1 = ['last_name', 'first_name', 'birthdate', 'contact_number', 'email', 'gender', 'civil_status', 'middle_name', 'suffix'];
const STEP2 = ['course', 'year_level', 'semester', 'school_year', 'student_type', 'address_barangay', 'address_city', 'address_province'];

type DocKey = 'valid_id' | 'proof_of_enrollment' | 'photo' | 'white_form';

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, Icon],
  templateUrl: './register.component.html',
  styleUrls: ['./register.component.scss'],
})
export class Register {
  private fb = inject(FormBuilder);
  private api = inject(RegistrationService);
  private router = inject(Router);

  readonly totalSteps = 3;
  readonly steps = [1, 2, 3];
  readonly stepTitles = ['Personal Information', 'Academic Information', 'Documents & Account'];
  readonly suffixes = ['Jr.', 'Sr.', 'II', 'III', 'IV'];
  readonly genders = ['Male', 'Female', 'Other', 'Prefer not to say'];
  readonly civilStatuses = ['Single', 'Married', 'Widowed', 'Separated'];
  readonly yearLevels = ['1st Year', '2nd Year', '3rd Year', '4th Year'];
  readonly semesters = ['1st Semester', '2nd Semester', 'Summer'];
  readonly studentTypeOptions = [
    { value: 'new', label: 'New Student' },
    { value: 'old', label: 'Old Student' },
    { value: 'transferee', label: 'Transferee' },
    { value: 'returnee', label: 'Returnee' },
    { value: 'irregular', label: 'Irregular' },
  ];
  readonly today = new Date().toISOString().split('T')[0];

  currentStep = signal(1);
  courses = signal<string[]>([]);
  schoolYears = signal<string[]>([]);
  showPassword = signal(false);
  showConfirm = signal(false);
  processing = signal(false);
  errors = signal<Record<string, string>>({});
  generalError = signal('');
  validIdName = signal('');
  proofName = signal('');
  photoName = signal('');
  whiteFormName = signal('');
  photoPreview = signal('');
  private files: Record<DocKey, File | null> = { valid_id: null, proof_of_enrollment: null, photo: null, white_form: null };

  form = this.fb.nonNullable.group({
    last_name: '', first_name: '', middle_name: '', suffix: '', gender: '', birthdate: '',
    civil_status: '', contact_number: '', email: '',
    address_house: '', address_street: '', address_barangay: '', address_city: 'Sorsogon City',
    address_province: 'Sorsogon', address_zip: '',
    existing_student_id: '', course: '', year_level: '', semester: '', school_year: '', student_type: 'new',
    guardian_name: '', guardian_contact: '', emergency_contact: '',
    password: '', password_confirmation: '',
  });

  // Signal ng laman ng form (para mag-update ang "Next" button at summary)
  v = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  canGoNext = computed(() => {
    const f = this.v();
    if (this.currentStep() === 1) return !!(f.last_name && f.first_name && f.birthdate && f.contact_number && f.email);
    if (this.currentStep() === 2) {
      return !!(f.course && f.year_level && f.semester && f.school_year && f.student_type &&
        f.address_barangay && f.address_city && f.address_province);
    }
    return true;
  });

  needsExistingId = computed(() => ['old', 'returnee', 'transferee'].includes(this.v().student_type ?? ''));
  typeLabel = computed(() => this.studentTypeOptions.find((o) => o.value === this.v().student_type)?.label ?? '');
  underReview = computed(() => !!this.errors()['email']?.includes('under review'));

  constructor() {
    this.api.options().subscribe({
      next: (o) => {
        this.courses.set(o.courses);
        this.schoolYears.set(o.schoolYears);
      },
      error: () => this.generalError.set('Cannot reach the server. Is the backend running?'),
    });
  }

  err(name: string): string {
    return this.errors()[name] ?? '';
  }

  nextStep(): void {
    if (this.currentStep() < this.totalSteps) this.currentStep.update((s) => s + 1);
  }
  prevStep(): void {
    if (this.currentStep() > 1) this.currentStep.update((s) => s - 1);
  }

  clampBirthdayYear(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.value) return;
    const parts = input.value.split('-');
    if (parts[0] && parts[0].length > 4) {
      parts[0] = parts[0].slice(0, 4);
      const clamped = parts.join('-');
      input.value = clamped;
      this.form.controls.birthdate.setValue(clamped);
    }
  }

  pickFile(event: Event, key: DocKey): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    if (!file) return;
    this.files[key] = file;
    ({ valid_id: this.validIdName, proof_of_enrollment: this.proofName, photo: this.photoName, white_form: this.whiteFormName })[key].set(file.name);
    if (key === 'photo') {
      if (this.photoPreview()) URL.revokeObjectURL(this.photoPreview());
      this.photoPreview.set(URL.createObjectURL(file));
    }
  }

  submit(): void {
    this.processing.set(true);
    this.errors.set({});
    this.generalError.set('');

    const data = new FormData();
    for (const [key, value] of Object.entries(this.form.getRawValue())) data.append(key, value);
    if (this.files.valid_id) data.append('valid_id', this.files.valid_id);
    if (this.files.proof_of_enrollment) data.append('proof_of_enrollment', this.files.proof_of_enrollment);
    if (this.files.photo) data.append('photo', this.files.photo);
    if (this.files.white_form) data.append('white_form', this.files.white_form);

    this.api.submit(data).subscribe({
      next: (res) => this.router.navigate(['/registration/status', res.tracking_token]),
      error: (err: HttpErrorResponse) => {
        this.processing.set(false);
        const e = parseApiErrors(err);
        this.errors.set(e.fields);
        this.generalError.set(e.general);
        // Kapag may error sa naunang step, bumalik doon (kapareho ng lumang system)
        if (STEP1.some((f) => e.fields[f])) this.currentStep.set(1);
        else if (STEP2.some((f) => e.fields[f])) this.currentStep.set(2);
      },
    });
  }
}