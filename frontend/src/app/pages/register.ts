import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthLayout } from '../components/auth-layout';
import { Icon } from '../components/icon';
import { parseApiErrors } from '../core/api-errors';
import { RegistrationService } from '../core/registration.service';

const STEP1 = ['last_name', 'first_name', 'birthdate', 'contact_number', 'email', 'gender', 'civil_status', 'middle_name', 'suffix'];
const STEP2 = ['course', 'year_level', 'semester', 'school_year', 'student_type', 'address_barangay', 'address_city', 'address_province'];

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, Icon],
  template: `
    <app-auth-layout title="Student Registration" description="Submit your registration for Accounting Department review" [wide]="true">
      <!-- Progress indicator -->
      <div class="progress">
        <div class="progress-top">
          <span class="muted xs medium">Step {{ currentStep() }} of {{ totalSteps }}</span>
          <span class="xs semibold">{{ stepTitles[currentStep() - 1] }}</span>
        </div>
        <div class="bars">
          @for (s of steps; track s) {
            <div class="bar" [class.on]="s <= currentStep()"></div>
          }
        </div>
      </div>

      @if (underReview()) {
        <div class="notice yellow">
          <strong>Registration already submitted.</strong> Check your tracking token from your submission email.
        </div>
      }

      <form [formGroup]="form" (ngSubmit)="submit()" class="stack" novalidate>
        <!-- STEP 1 -->
        @if (currentStep() === 1) {
          <div class="grid-gap">
            <div class="cols3">
              <div class="field">
                <label class="ui-label" for="last_name">Last Name <span class="req">*</span></label>
                <input id="last_name" class="ui-input" formControlName="last_name" placeholder="Dela Cruz" autocomplete="family-name" />
                @if (err('last_name')) { <p class="field-error">{{ err('last_name') }}</p> }
              </div>
              <div class="field">
                <label class="ui-label" for="first_name">First Name <span class="req">*</span></label>
                <input id="first_name" class="ui-input" formControlName="first_name" placeholder="Juan" autocomplete="given-name" />
                @if (err('first_name')) { <p class="field-error">{{ err('first_name') }}</p> }
              </div>
              <div class="field">
                <label class="ui-label" for="middle_name">Middle Name</label>
                <input id="middle_name" class="ui-input" formControlName="middle_name" placeholder="Pedro" />
                @if (err('middle_name')) { <p class="field-error">{{ err('middle_name') }}</p> }
              </div>
            </div>

            <div class="cols3">
              <div class="field">
                <label class="ui-label" for="suffix">Suffix</label>
                <select id="suffix" class="ui-select" formControlName="suffix">
                  <option value="">None</option>
                  @for (o of suffixes; track o) { <option [value]="o">{{ o }}</option> }
                </select>
                @if (err('suffix')) { <p class="field-error">{{ err('suffix') }}</p> }
              </div>
              <div class="field">
                <label class="ui-label" for="gender">Gender</label>
                <select id="gender" class="ui-select" formControlName="gender">
                  <option value="">Select</option>
                  @for (o of genders; track o) { <option [value]="o">{{ o }}</option> }
                </select>
                @if (err('gender')) { <p class="field-error">{{ err('gender') }}</p> }
              </div>
              <div class="field">
                <label class="ui-label" for="civil_status">Civil Status</label>
                <select id="civil_status" class="ui-select" formControlName="civil_status">
                  <option value="">Select</option>
                  @for (o of civilStatuses; track o) { <option [value]="o">{{ o }}</option> }
                </select>
                @if (err('civil_status')) { <p class="field-error">{{ err('civil_status') }}</p> }
              </div>
            </div>

            <div class="cols2">
              <div class="field">
                <label class="ui-label" for="birthdate">Birthdate <span class="req">*</span></label>
                <input id="birthdate" type="date" class="ui-input" formControlName="birthdate" min="1900-01-01" [max]="today" (input)="clampBirthdayYear($event)" />
                @if (err('birthdate')) { <p class="field-error">{{ err('birthdate') }}</p> }
              </div>
              <div class="field">
                <label class="ui-label" for="contact_number">Contact Number <span class="req">*</span></label>
                <input id="contact_number" class="ui-input" formControlName="contact_number" placeholder="09171234567" />
                @if (err('contact_number')) { <p class="field-error">{{ err('contact_number') }}</p> }
              </div>
            </div>

            <div class="field">
              <label class="ui-label" for="email">Email Address <span class="req">*</span></label>
              <input id="email" type="email" class="ui-input" formControlName="email" placeholder="juan@example.com" autocomplete="email" />
              @if (err('email')) { <p class="field-error">{{ err('email') }}</p> }
            </div>

            <div class="notice blue small">
              <strong>Note:</strong> Your registration will be reviewed by the Accounting Department before your account is activated.
              You will receive an email notification once a decision is made.
            </div>
          </div>
        }

        <!-- STEP 2 -->
        @if (currentStep() === 2) {
          <div class="grid-gap">
            <div class="field">
              <span class="ui-label">Student Type <span class="req">*</span></span>
              <div class="radios">
                @for (opt of studentTypeOptions; track opt.value) {
                  <label class="radio">
                    <input type="radio" formControlName="student_type" [value]="opt.value" />
                    <span>{{ opt.label }}</span>
                  </label>
                }
              </div>
              @if (err('student_type')) { <p class="field-error">{{ err('student_type') }}</p> }
            </div>

            @if (needsExistingId()) {
              <div class="field">
                <label class="ui-label" for="existing_student_id">Existing Student ID</label>
                <input id="existing_student_id" class="ui-input" formControlName="existing_student_id" placeholder="e.g. 2023-0042" />
                <p class="muted xs">Enter your previous student ID if you have one.</p>
                @if (err('existing_student_id')) { <p class="field-error">{{ err('existing_student_id') }}</p> }
              </div>
            }

            <div class="cols2">
              <div class="field">
                <label class="ui-label" for="course">Course <span class="req">*</span></label>
                <select id="course" class="ui-select" formControlName="course">
                  <option value="">Select a course</option>
                  @for (c of courses(); track c) { <option [value]="c">{{ c }}</option> }
                </select>
                @if (err('course')) { <p class="field-error">{{ err('course') }}</p> }
              </div>
              <div class="field">
                <label class="ui-label" for="year_level">Year Level <span class="req">*</span></label>
                <select id="year_level" class="ui-select" formControlName="year_level">
                  <option value="">Select year level</option>
                  @for (o of yearLevels; track o) { <option [value]="o">{{ o }}</option> }
                </select>
                @if (err('year_level')) { <p class="field-error">{{ err('year_level') }}</p> }
              </div>
            </div>

            <div class="cols2">
              <div class="field">
                <label class="ui-label" for="semester">Semester <span class="req">*</span></label>
                <select id="semester" class="ui-select" formControlName="semester">
                  <option value="">Select semester</option>
                  @for (o of semesters; track o) { <option [value]="o">{{ o }}</option> }
                </select>
                @if (err('semester')) { <p class="field-error">{{ err('semester') }}</p> }
              </div>
              <div class="field">
                <label class="ui-label" for="school_year">School Year <span class="req">*</span></label>
                <select id="school_year" class="ui-select" formControlName="school_year">
                  <option value="">Select school year</option>
                  @for (sy of schoolYears(); track sy) { <option [value]="sy">{{ sy }}</option> }
                </select>
                @if (err('school_year')) { <p class="field-error">{{ err('school_year') }}</p> }
              </div>
            </div>

            <fieldset class="fset">
              <legend>Address</legend>
              <div class="grid-gap sm">
                <div class="cols2 tight">
                  <div class="field">
                    <label class="ui-label xs">House No. / Unit</label>
                    <input class="ui-input" formControlName="address_house" placeholder="Unit 4, Lot 12" />
                    @if (err('address_house')) { <p class="field-error">{{ err('address_house') }}</p> }
                  </div>
                  <div class="field">
                    <label class="ui-label xs">Street Name</label>
                    <input class="ui-input" formControlName="address_street" placeholder="Rizal Street" />
                  </div>
                </div>
                <div class="cols3 tight">
                  <div class="field">
                    <label class="ui-label xs">Barangay <span class="req">*</span></label>
                    <input class="ui-input" formControlName="address_barangay" placeholder="Cabid-an" />
                    @if (err('address_barangay')) { <p class="field-error">{{ err('address_barangay') }}</p> }
                  </div>
                  <div class="field">
                    <label class="ui-label xs">City / Municipality <span class="req">*</span></label>
                    <input class="ui-input" formControlName="address_city" placeholder="Sorsogon City" />
                    @if (err('address_city')) { <p class="field-error">{{ err('address_city') }}</p> }
                  </div>
                  <div class="field">
                    <label class="ui-label xs">Province <span class="req">*</span></label>
                    <input class="ui-input" formControlName="address_province" placeholder="Sorsogon" />
                    @if (err('address_province')) { <p class="field-error">{{ err('address_province') }}</p> }
                  </div>
                </div>
                <div class="field zip">
                  <label class="ui-label xs">ZIP Code</label>
                  <input class="ui-input" formControlName="address_zip" placeholder="4700" maxlength="10" />
                </div>
              </div>
            </fieldset>

            <fieldset class="fset">
              <legend>Guardian / Emergency Contact</legend>
              <div class="grid-gap sm">
                <div class="cols2 tight">
                  <div class="field">
                    <label class="ui-label xs">Guardian Name</label>
                    <input class="ui-input" formControlName="guardian_name" placeholder="Full name" />
                    @if (err('guardian_name')) { <p class="field-error">{{ err('guardian_name') }}</p> }
                  </div>
                  <div class="field">
                    <label class="ui-label xs">Guardian Contact No.</label>
                    <input class="ui-input" formControlName="guardian_contact" placeholder="09xxxxxxxxx" />
                    @if (err('guardian_contact')) { <p class="field-error">{{ err('guardian_contact') }}</p> }
                  </div>
                </div>
                <div class="field">
                  <label class="ui-label xs">Emergency Contact (Name / Number)</label>
                  <input class="ui-input" formControlName="emergency_contact" placeholder="e.g. Maria Dela Cruz / 09171234567" />
                  @if (err('emergency_contact')) { <p class="field-error">{{ err('emergency_contact') }}</p> }
                </div>
              </div>
            </fieldset>
          </div>
        }

        <!-- STEP 3 -->
        @if (currentStep() === 3) {
          <div class="grid-gap">
            <fieldset class="fset">
              <legend>Supporting Documents</legend>
              <p class="muted xs docs-note">Accepted formats: JPG, PNG, PDF. Max 5MB each. These help Accounting verify your identity.</p>
              <div class="grid-gap sm">
                <div class="field">
                  <label class="ui-label xs">Valid ID</label>
                  <label class="upload">
                    <app-icon name="upload" [size]="16" />
                    <span class="truncate">{{ validIdName() || 'Click to upload valid ID (optional)' }}</span>
                    <input type="file" class="sr-only" accept=".jpg,.jpeg,.png,.pdf" (change)="pickFile($event, 'valid_id')" />
                  </label>
                  @if (err('valid_id')) { <p class="field-error">{{ err('valid_id') }}</p> }
                </div>
                <div class="field">
                  <label class="ui-label xs">Proof of Enrollment / Registration Form</label>
                  <label class="upload">
                    <app-icon name="upload" [size]="16" />
                    <span class="truncate">{{ proofName() || 'Click to upload proof of enrollment (optional)' }}</span>
                    <input type="file" class="sr-only" accept=".jpg,.jpeg,.png,.pdf" (change)="pickFile($event, 'proof_of_enrollment')" />
                  </label>
                  @if (err('proof_of_enrollment')) { <p class="field-error">{{ err('proof_of_enrollment') }}</p> }
                </div>
              </div>
            </fieldset>

            <div class="field">
              <label class="ui-label" for="password">Password <span class="req">*</span></label>
              <div class="pw">
                <input id="password" class="ui-input pr" [type]="showPassword() ? 'text' : 'password'" formControlName="password" placeholder="Min 8 characters" autocomplete="new-password" />
                <button type="button" class="eye" (click)="showPassword.set(!showPassword())">
                  <app-icon [name]="showPassword() ? 'eye' : 'eye-off'" [size]="16" />
                </button>
              </div>
              @if (err('password')) { <p class="field-error">{{ err('password') }}</p> }
            </div>

            <div class="field">
              <label class="ui-label" for="password_confirmation">Confirm Password <span class="req">*</span></label>
              <div class="pw">
                <input id="password_confirmation" class="ui-input pr" [type]="showConfirm() ? 'text' : 'password'" formControlName="password_confirmation" placeholder="Repeat password" autocomplete="new-password" />
                <button type="button" class="eye" (click)="showConfirm.set(!showConfirm())">
                  <app-icon [name]="showConfirm() ? 'eye' : 'eye-off'" [size]="16" />
                </button>
              </div>
              @if (err('password_confirmation')) { <p class="field-error">{{ err('password_confirmation') }}</p> }
            </div>

            <div class="summary">
              <p class="semibold">Review before submitting:</p>
              <p><span class="medium">Name:</span> {{ v().last_name }}, {{ v().first_name }} {{ v().middle_name }}</p>
              <p><span class="medium">Email:</span> {{ v().email }}</p>
              <p><span class="medium">Course:</span> {{ v().course }} — {{ v().year_level }}</p>
              <p><span class="medium">Semester:</span> {{ v().semester }}, {{ v().school_year }}</p>
              <p><span class="medium">Type:</span> {{ typeLabel() }}</p>
            </div>

            @if (generalError()) { <p class="field-error">{{ generalError() }}</p> }
            @if (err('email') && !underReview()) { <p class="field-error">{{ err('email') }}</p> }
          </div>
        }

        <!-- Navigation -->
        <div class="nav">
          @if (currentStep() > 1) {
            <button type="button" class="ui-btn ui-btn--outline" (click)="prevStep()">
              <app-icon name="chevron-left" [size]="16" /> Back
            </button>
          } @else { <div></div> }

          @if (currentStep() < totalSteps) {
            <button type="button" class="ui-btn ui-btn--primary" [disabled]="!canGoNext()" (click)="nextStep()">
              Next <app-icon name="chevron-right" [size]="16" />
            </button>
          } @else {
            <button type="submit" class="ui-btn ui-btn--primary" [disabled]="processing()">
              @if (processing()) { <app-icon name="loader" [size]="16" /> }
              Submit Registration
            </button>
          }
        </div>

        <div class="login-link">
          Already have an account?
          <a routerLink="/login" class="text-link">Log in</a>
        </div>
      </form>
    </app-auth-layout>
  `,
  styles: `
    .stack { display: flex; flex-direction: column; gap: 1.25rem; }
    .grid-gap { display: grid; gap: 1rem; }
    .grid-gap.sm { gap: .75rem; }
    .cols3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: .75rem; }
    .cols2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: .75rem; }
    .cols3.tight, .cols2.tight { gap: .5rem; }
    .field { display: grid; gap: .375rem; align-content: start; }
    .field.zip { max-width: 140px; }
    .xs { font-size: .75rem; }
    .small { font-size: .75rem; }
    .medium { font-weight: 500; }
    .semibold { font-weight: 600; }
    .muted { color: var(--muted-foreground); }

    .progress { margin-bottom: 1.5rem; }
    .progress-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: .5rem; }
    .bars { display: flex; gap: .375rem; }
    .bar { height: .375rem; flex: 1; border-radius: 9999px; background: var(--muted); transition: background .2s; }
    .bar.on { background: var(--primary); }

    .notice { border-radius: calc(var(--radius) - 2px); padding: .75rem; border: 1px solid; font-size: .875rem; }
    .notice.yellow { margin-bottom: 1rem; padding: 1rem; background: #fefce8; border-color: #fef08a; color: #854d0e; }
    .notice.blue { background: #eff6ff; border-color: #dbeafe; color: #1d4ed8; }

    .radios { display: flex; flex-wrap: wrap; gap: .75rem; padding-top: .25rem; }
    .radio { display: flex; align-items: center; gap: .5rem; cursor: pointer; font-size: .875rem; }
    .radio input { accent-color: #2563eb; }

    .fset { border: 1px solid var(--input); border-radius: calc(var(--radius) - 2px); padding: .75rem; margin: 0; min-width: 0; }
    .fset legend { padding: 0 .25rem; font-size: .75rem; font-weight: 600; color: var(--muted-foreground); }
    .docs-note { margin-bottom: .75rem; }
    .upload {
      display: flex; align-items: center; gap: .75rem; cursor: pointer; padding: .75rem 1rem; font-size: .875rem;
      border: 1px dashed var(--input); border-radius: calc(var(--radius) - 2px); background: hsl(215 20% 95% / .3);
      color: var(--muted-foreground); transition: background .15s;
    }
    .upload:hover { background: hsl(215 20% 95% / .5); }
    .truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); border: 0; }

    .pw { position: relative; }
    .pr { padding-right: 2.5rem; }
    .eye { position: absolute; right: .75rem; top: 50%; transform: translateY(-50%); display: flex; border: 0; background: transparent; color: var(--muted-foreground); cursor: pointer; padding: 0; }
    .eye:hover { color: var(--foreground); }

    .summary { display: grid; gap: .25rem; border: 1px solid var(--muted); background: hsl(215 20% 95% / .3); border-radius: calc(var(--radius) - 2px); padding: .75rem; font-size: .75rem; color: var(--muted-foreground); }
    .summary .semibold { color: var(--foreground); }

    .nav { display: flex; align-items: center; justify-content: space-between; margin-top: .5rem; }
    .login-link { text-align: center; font-size: .875rem; color: var(--muted-foreground); }

    @media (max-width: 640px) { .cols3, .cols2 { grid-template-columns: 1fr; } }
  `,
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
  private files: { valid_id: File | null; proof_of_enrollment: File | null } = { valid_id: null, proof_of_enrollment: null };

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

  pickFile(event: Event, key: 'valid_id' | 'proof_of_enrollment'): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    if (!file) return;
    this.files[key] = file;
    (key === 'valid_id' ? this.validIdName : this.proofName).set(file.name);
  }

  submit(): void {
    this.processing.set(true);
    this.errors.set({});
    this.generalError.set('');

    const data = new FormData();
    for (const [key, value] of Object.entries(this.form.getRawValue())) data.append(key, value);
    if (this.files.valid_id) data.append('valid_id', this.files.valid_id);
    if (this.files.proof_of_enrollment) data.append('proof_of_enrollment', this.files.proof_of_enrollment);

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
