import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Icon, IconName } from '../../../shared/components/icon/icon.component';
import { RegistrationService, RegistrationStatus } from '../services/registration.service';

interface StatusConfig {
  icon: IconName;
  iconClass: string;
  boxClass: string;
  headline: string;
  body: string;
}

const CONFIG: Record<string, StatusConfig> = {
  pending: {
    icon: 'clock', iconClass: 'ic-yellow', boxClass: 'box-yellow',
    headline: 'Your registration is under review.',
    body: 'The Accounting Department will review your submission. You will be notified by email once a decision is made.',
  },
  approved: {
    icon: 'circle-check', iconClass: 'ic-green', boxClass: 'box-green',
    headline: 'Your registration has been approved!',
    body: 'Your account is now active. You can log in using the email and password you provided during registration.',
  },
  rejected: {
    icon: 'circle-x', iconClass: 'ic-red', boxClass: 'box-red',
    headline: 'Your registration was not approved.',
    body: 'Please see the reason below. You may submit a new registration after addressing the issue.',
  },
  needs_revision: {
    icon: 'triangle-alert', iconClass: 'ic-orange', boxClass: 'box-orange',
    headline: 'Your registration needs correction.',
    body: 'The Accounting Department has requested some revisions. Please check your email for the revision link.',
  },
};

@Component({
  selector: 'app-registration-status',
  imports: [DatePipe, RouterLink, Icon],
  templateUrl: './registration-status.component.html',
  styleUrls: ['./registration-status.component.scss'],
})
export class RegistrationStatusPage {
  private route = inject(ActivatedRoute);
  private api = inject(RegistrationService);

  year = new Date().getFullYear();
  reg = signal<RegistrationStatus | null>(null);
  notFound = signal(false);
  copied = signal(false);
  resubBusy = signal(false);
  resubError = signal('');
  readonly docs: [string, string][] = [['photo', '2x2 ID photo'], ['white_form', 'Scanned white form'], ['valid_id', 'Valid ID'], ['proof_of_enrollment', 'Proof of enrollment']];
  private picked: Record<string, File> = {};

  pick(key: string, e: Event): void {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) this.picked[key] = f;
  }

  resubmit(token: string): void {
    const data = new FormData();
    for (const [k, f] of Object.entries(this.picked)) data.append(k, f);
    if (!Object.keys(this.picked).length) { this.resubError.set('Choose at least one file to upload.'); return; }
    this.resubBusy.set(true); this.resubError.set('');
    this.api.resubmit(token, data).subscribe({
      next: () => { this.resubBusy.set(false); this.picked = {}; this.api.status(token).subscribe((r) => this.reg.set(r)); },
      error: (e) => {
        this.resubBusy.set(false);
        const d = e?.error?.detail;
        this.resubError.set(typeof d === 'string' ? d : (Array.isArray(d) && d[0]?.msg) || 'Upload failed. Please try again.');
      },
    });
  }

  config = computed(() => CONFIG[this.reg()?.status ?? 'pending'] ?? CONFIG['pending']);
  steps = computed(() => {
    const s = this.reg()?.status;
    return [
      { label: 'Submitted', done: true, active: false },
      { label: 'Under Review', done: ['approved', 'rejected', 'needs_revision'].includes(s ?? ''), active: s === 'pending' },
      { label: 'Decision', done: ['approved', 'rejected'].includes(s ?? ''), active: s === 'needs_revision' },
    ];
  });

  constructor() {
    const token = this.route.snapshot.paramMap.get('token') ?? '';
    this.api.status(token).subscribe({
      next: (r) => this.reg.set(r),
      error: () => this.notFound.set(true),
    });
  }

  async copyToken(token: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(token);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      /* clipboard hindi available */
    }
  }
}