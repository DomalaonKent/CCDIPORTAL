import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Icon } from '../../../shared/components/icon/icon.component';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { AuthService } from '../../../core/auth.service';
import { PdfButton } from '../../../shared/components/pdf-button.component';
import { ApprovalService, DocKind, RegDetail, VerifyChecks } from '../services/approval.service';

@Component({
  selector: 'app-registration-review',
  imports: [DatePipe, RouterLink, Icon, AppShell, PdfButton],
  templateUrl: './registration-review.component.html',
  styleUrls: ['./registration-review.component.scss'],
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
  photoUrl = signal('');
  checks = signal<VerifyChecks>({ identity_verified: false, photo_matches: false, white_form_verified: false, documents_complete: false });
  remarks = signal('');
  readonly checkList: [keyof VerifyChecks, string][] = [
    ['identity_verified', 'Identity checked against the valid ID'],
    ['photo_matches', '2x2 photo is clear and matches the applicant'],
    ['white_form_verified', 'Scanned white form is complete and signed'],
    ['documents_complete', 'All required documents are complete'],
  ];
  /** Panel: Accounting lang ang nag-a-approve ng account. */
  private auth = inject(AuthService);
  isAccounting = computed(() => this.auth.user()?.role === 'accounting');
  allChecked = computed(() => Object.values(this.checks()).every(Boolean));

  name = (r: RegDetail) => [r.first_name, r.middle_name, r.last_name, r.suffix].filter(Boolean).join(' ');
  address = (r: RegDetail) =>
    [r.address_house, r.address_street, r.address_barangay, r.address_city, r.address_province, r.address_zip].filter(Boolean).join(', ');

  isOpen = computed(() => ['pending', 'needs_revision'].includes(this.reg()?.status ?? ''));

  constructor() {
    this.api.get(this.id).subscribe({
      next: (r) => {
        this.reg.set(r);
        if (r.has_photo) this.api.document(r.id, 'photo').subscribe({ next: (b) => this.photoUrl.set(URL.createObjectURL(b)), error: () => {} });
      },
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
    if (!r) return;
    if (!this.allChecked()) { this.actionError.set('Complete every verification check before approving.'); return; }
    if (!confirm(`Approve the registration for ${this.name(r)}?\n\nThis will create their student account immediately.`)) return;
    this.busy.set(true);
    this.actionError.set('');
    this.api.approve(r.id, this.checks(), this.remarks().trim()).subscribe({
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

  toggleCheck(k: keyof VerifyChecks): void { this.checks.update((c) => ({ ...c, [k]: !c[k] })); }

  revise(r: { id: number }): void {
    const notes = prompt('Ano ang kailangang ayusin ng student? (makikita niya ito)')?.trim();
    if (!notes) return;
    this.api.requestRevision(r.id, notes).subscribe({
      next: () => this.router.navigate(['/registrations']),
      error: (e) => alert(this.message(e)),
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