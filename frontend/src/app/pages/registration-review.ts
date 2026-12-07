import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Icon } from '../components/icon';
import { AppShell } from '../components/app-shell';
import { ApprovalService, DocKind, RegDetail } from '../core/approval.service';

@Component({
  selector: 'app-registration-review',
  imports: [DatePipe, RouterLink, Icon, AppShell],
  template: `
    <app-shell>
    <main>
      <a routerLink="/registrations" class="back"><app-icon name="chevron-left" [size]="16" /> Back to list</a>

      @if (reg(); as r) {
        <div class="head">
          <div>
            <h1>{{ name(r) }}</h1>
            <p class="muted">Token: <code>{{ r.tracking_token }}</code> · Submitted {{ r.submitted_at | date: 'MMM d, y, h:mm a' }}</p>
          </div>
          <div class="actions">
            <span [class]="'badge ' + r.status">{{ r.status_label }}</span>
            @if (isOpen()) {
              <button type="button" class="btn reject" [disabled]="busy()" (click)="showReject.set(true)">
                <app-icon name="circle-x" [size]="16" /> Reject
              </button>
              <button type="button" class="btn approve" [disabled]="busy()" (click)="approve()">
                @if (busy()) { <app-icon name="loader" [size]="16" /> } @else { <app-icon name="circle-check" [size]="16" /> }
                Approve
              </button>
            }
          </div>
        </div>

        @if (actionError()) { <div class="note red" role="alert">{{ actionError() }}</div> }
        @if (r.rejection_reason) {
          <div class="note red"><strong>Rejection reason:</strong> {{ r.rejection_reason }}@if (r.reviewer_name) { — by {{ r.reviewer_name }} }</div>
        }

        <div class="grid">
          <section class="card">
            <h2>Personal Information</h2>
            <dl>
              <dt>Full name</dt><dd>{{ name(r) }}</dd>
              <dt>Gender</dt><dd>{{ r.gender ?? '—' }}</dd>
              <dt>Birthdate</dt><dd>{{ r.birthdate | date: 'MMMM d, y' }}</dd>
              <dt>Civil status</dt><dd>{{ r.civil_status ?? '—' }}</dd>
              <dt>Contact no.</dt><dd>{{ r.contact_number }}</dd>
              <dt>Email</dt><dd class="break">{{ r.email }}</dd>
              <dt>Address</dt><dd>{{ address(r) || '—' }}</dd>
            </dl>
          </section>

          <section class="card">
            <h2>Academic Information</h2>
            <dl>
              <dt>Course</dt><dd>{{ r.course }}</dd>
              <dt>Year level</dt><dd>{{ r.year_level }}</dd>
              <dt>Semester</dt><dd>{{ r.semester }}</dd>
              <dt>School year</dt><dd>{{ r.school_year }}</dd>
              <dt>Student type</dt><dd class="cap">{{ r.student_type }}</dd>
              <dt>Existing student ID</dt><dd>{{ r.existing_student_id ?? '—' }}</dd>
            </dl>
          </section>

          <section class="card">
            <h2>Guardian &amp; Emergency</h2>
            <dl>
              <dt>Guardian</dt><dd>{{ r.guardian_name ?? '—' }}</dd>
              <dt>Guardian contact</dt><dd>{{ r.guardian_contact ?? '—' }}</dd>
              <dt>Emergency contact</dt><dd>{{ r.emergency_contact ?? '—' }}</dd>
            </dl>
          </section>

          <section class="card">
            <h2>Documents</h2>
            <div class="docs">
              <button type="button" class="doc" [disabled]="!r.has_valid_id" (click)="openDoc('valid_id')">
                <app-icon name="upload" [size]="16" /> {{ r.has_valid_id ? 'View valid ID' : 'No valid ID uploaded' }}
              </button>
              <button type="button" class="doc" [disabled]="!r.has_proof_of_enrollment" (click)="openDoc('proof_of_enrollment')">
                <app-icon name="upload" [size]="16" /> {{ r.has_proof_of_enrollment ? 'View proof of enrollment' : 'No proof uploaded' }}
              </button>
            </div>
            @if (docError()) { <p class="err">{{ docError() }}</p> }
          </section>
        </div>
      } @else if (error()) {
        <p class="empty err">{{ error() }}</p>
      } @else {
        <p class="empty">Loading…</p>
      }
    </main>
    </app-shell>

    @if (showReject()) {
      <div class="overlay" (click)="closeReject()">
        <div class="modal" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
          <h2>Reject registration</h2>
          <p class="muted">The applicant will see this reason on their status page.</p>
          <textarea class="ui-input area" rows="4" placeholder="Reason (at least 5 characters)" [value]="reason()" (input)="reason.set($any($event.target).value)"></textarea>
          @if (rejectError()) { <p class="err">{{ rejectError() }}</p> }
          <div class="modal-actions">
            <button type="button" class="btn plain" (click)="closeReject()">Cancel</button>
            <button type="button" class="btn reject solid" [disabled]="busy()" (click)="reject()">Reject</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    main { max-width: 56rem; margin: 0 auto; display: flex; flex-direction: column; gap: 1rem; }
    .back { display: inline-flex; align-items: center; gap: .25rem; font-size: .875rem; color: var(--muted-foreground); text-decoration: none; width: fit-content; }
    .back:hover { color: var(--foreground); }
    .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
    h1 { font-size: 1.25rem; font-weight: 700; }
    .muted { font-size: .875rem; color: var(--muted-foreground); margin-top: .25rem; }
    code { font-family: ui-monospace, Menlo, Consolas, monospace; font-weight: 700; }
    .actions { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
    .badge { border-radius: 9999px; padding: .25rem .75rem; font-size: .8125rem; font-weight: 600; }
    .badge.pending { background: #fef9c3; color: #854d0e; } .badge.approved { background: #dcfce7; color: #166534; }
    .badge.rejected { background: #fee2e2; color: #991b1b; } .badge.needs_revision { background: #ffedd5; color: #9a3412; }
    .btn { display: inline-flex; align-items: center; gap: .375rem; border-radius: .5rem; padding: .4rem .875rem; font: inherit; font-size: .875rem; font-weight: 600; cursor: pointer; border: 1px solid transparent; }
    .btn:disabled { opacity: .5; cursor: default; }
    .btn.approve { background: #16a34a; color: #fff; } .btn.approve:hover:not(:disabled) { background: #15803d; }
    .btn.reject { background: #fef2f2; border-color: #fca5a5; color: #b91c1c; } .btn.reject:hover:not(:disabled) { background: #fee2e2; }
    .btn.reject.solid { background: #dc2626; border-color: #dc2626; color: #fff; }
    .btn.plain { background: #fff; border-color: var(--border); color: #374151; }
    .note { border-radius: .5rem; border: 1px solid; padding: .75rem 1rem; font-size: .875rem; }
    .note.red { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
    .note.yellow { background: #fefce8; border-color: #fef08a; color: #854d0e; }
    .note ul { margin: .5rem 0 0 1.25rem; padding: 0; font-size: .8125rem; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
    @media (max-width: 720px) { .grid { grid-template-columns: 1fr; } }
    .card { background: #fff; border: 1px solid var(--border); border-radius: .75rem; padding: 1rem 1.25rem; }
    h2 { font-size: .875rem; font-weight: 600; color: #374151; margin-bottom: .75rem; }
    dl { display: grid; grid-template-columns: 9rem 1fr; gap: .5rem .75rem; font-size: .875rem; margin: 0; }
    dt { color: var(--muted-foreground); } dd { margin: 0; font-weight: 500; } .break { word-break: break-all; } .cap { text-transform: capitalize; }
    .docs { display: flex; flex-direction: column; gap: .5rem; }
    .doc { display: inline-flex; align-items: center; gap: .5rem; border: 1px solid var(--border); background: #f9fafb; border-radius: .5rem; padding: .5rem .75rem; font: inherit; font-size: .875rem; cursor: pointer; text-align: left; }
    .doc:hover:not(:disabled) { background: #eef2ff; } .doc:disabled { color: #9ca3af; cursor: default; }
    .err { color: #dc2626; font-size: .875rem; margin-top: .5rem; }
    .empty { padding: 2.5rem 1rem; text-align: center; color: var(--muted-foreground); }
    .overlay { position: fixed; inset: 0; background: rgb(0 0 0 / .45); display: flex; align-items: center; justify-content: center; padding: 1rem; z-index: 50; }
    .modal { width: 100%; max-width: 28rem; background: #fff; border-radius: .75rem; padding: 1.25rem; display: flex; flex-direction: column; gap: .75rem; }
    .modal h2 { font-size: 1rem; margin: 0; }
    .area { height: auto; padding: .5rem .75rem; resize: vertical; }
    .modal-actions { display: flex; justify-content: flex-end; gap: .5rem; }
  `,
})
export class RegistrationReview {
  private api = inject(ApprovalService);
  private router = inject(Router);
  private id = Number(inject(ActivatedRoute).snapshot.paramMap.get('id'));

  reg = signal<RegDetail | null>(null);
  error = signal('');
  busy = signal(false);
  actionError = signal('');
  docError = signal('');
  showReject = signal(false);
  reason = signal('');
  rejectError = signal('');

  name = (r: RegDetail) => [r.first_name, r.middle_name, r.last_name, r.suffix].filter(Boolean).join(' ');
  address = (r: RegDetail) =>
    [r.address_house, r.address_street, r.address_barangay, r.address_city, r.address_province, r.address_zip].filter(Boolean).join(', ');

  isOpen = computed(() => ['pending', 'needs_revision'].includes(this.reg()?.status ?? ''));

  constructor() {
    this.api.get(this.id).subscribe({
      next: (r) => this.reg.set(r),
      error: (e: HttpErrorResponse) => this.error.set(e.status === 404 ? 'Registration not found.' : 'Could not load this registration.'),
    });
  }

  private message(err: HttpErrorResponse): string {
    const d = err.error?.detail;
    if (typeof d === 'string') return d;
    if (Array.isArray(d) && d[0]?.msg) return String(d[0].msg);
    return 'Something went wrong. Please try again.';
  }

  approve(): void {
    const r = this.reg();
    if (!r || !confirm(`Approve the registration for ${this.name(r)}?\n\nThis will create their student account immediately.`)) return;
    this.busy.set(true);
    this.actionError.set('');
    this.api.approve(r.id).subscribe({
      next: (res) =>
        this.router.navigate(['/registrations'], {
          state: { flash: `Approved. Student number ${res.student_number} created for ${this.name(r)}.` },
        }),
      error: (e: HttpErrorResponse) => {
        this.busy.set(false);
        this.actionError.set(this.message(e));
      },
    });
  }

  closeReject(): void {
    this.showReject.set(false);
    this.rejectError.set('');
  }

  reject(): void {
    const r = this.reg();
    const reason = this.reason().trim();
    if (!r) return;
    if (reason.length < 5) return void this.rejectError.set('Please provide a reason (at least 5 characters).');
    this.busy.set(true);
    this.api.reject(r.id, reason).subscribe({
      next: () => this.router.navigate(['/registrations'], { state: { flash: `Registration of ${this.name(r)} was rejected.` } }),
      error: (e: HttpErrorResponse) => {
        this.busy.set(false);
        this.rejectError.set(this.message(e));
      },
    });
  }

  openDoc(kind: DocKind): void {
    this.docError.set('');
    this.api.document(this.id, kind).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      error: () => this.docError.set('Could not open the file.'),
    });
  }
}