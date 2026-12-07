import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Icon, IconName } from '../components/icon';
import { RegistrationService, RegistrationStatus } from '../core/registration.service';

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
  template: `
    <div class="page">
      <div class="card">
        <div class="header">
          <h1>CCDI Account Portal</h1>
          <p>Registration Status Tracker</p>
        </div>

        @if (reg(); as r) {
          <div class="body">
            <div class="status-box" [class]="'status-box ' + config().boxClass">
              <span [class]="'ic ' + config().iconClass"><app-icon [name]="config().icon" [size]="20" /></span>
              <div>
                <p class="headline">{{ config().headline }}</p>
                <p class="bodytext">{{ config().body }}</p>
              </div>
            </div>

            <div>
              <p class="cap">Progress</p>
              <ol class="steps">
                @for (s of steps(); track s.label) {
                  <li>
                    <span class="dot" [class.done]="s.done" [class.active]="!s.done && s.active">
                      @if (s.done) { <app-icon name="circle-check" [size]="14" /> }
                      @else if (s.active) { <app-icon name="clock" [size]="14" /> }
                      @else { <span class="tiny"></span> }
                    </span>
                    <p class="step-label" [class.done]="s.done" [class.active]="!s.done && s.active">{{ s.label }}</p>
                  </li>
                }
              </ol>
            </div>

            @if (r.status === 'rejected' && r.rejection_reason) {
              <div class="note red">
                <p class="note-title">Reason for rejection:</p>
                <p>{{ r.rejection_reason }}</p>
              </div>
            }
            @if (r.status === 'needs_revision' && r.revision_notes) {
              <div class="note orange">
                <p class="note-title">Revision requested:</p>
                <p>{{ r.revision_notes }}</p>
                <p class="note-small">Check your email for a link to update your registration.</p>
              </div>
            }

            <div class="details">
              <p class="cap">Registration Details</p>
              <div class="grid">
                <span class="k">Name</span><span class="val">{{ r.full_name }}</span>
                <span class="k">Email</span><span class="val">{{ r.email }}</span>
                <span class="k">Course</span><span class="val">{{ r.course }}</span>
                <span class="k">Year Level</span><span class="val">{{ r.year_level }}</span>
                <span class="k">Submitted</span><span class="val">{{ r.submitted_at | date: 'MMM d, y, h:mm a' }}</span>
                @if (r.reviewed_at) {
                  <span class="k">Reviewed</span><span class="val">{{ r.reviewed_at | date: 'MMM d, y, h:mm a' }}</span>
                }
              </div>
            </div>

            <div class="token">
              <p class="token-note">Your tracking token — save this to check your status later.</p>
              <div class="token-row">
                <code>{{ r.tracking_token }}</code>
                <button type="button" (click)="copyToken(r.tracking_token)">
                  <app-icon name="copy" [size]="14" /> {{ copied() ? 'Copied!' : 'Copy' }}
                </button>
              </div>
            </div>

            <div class="actions">
              @if (r.status === 'approved') { <a routerLink="/login" class="btn primary">Log in to the Portal</a> }
              @if (r.status === 'rejected') { <a routerLink="/register" class="btn primary">Submit a New Registration</a> }
              <a [href]="'mailto:' + r.email" class="btn outline"><app-icon name="mail" [size]="16" /> Contact Accounting</a>
            </div>
          </div>
        } @else if (notFound()) {
          <div class="body">
            <p class="headline">Registration not found.</p>
            <p class="bodytext">Please check your tracking token and try again.</p>
            <a routerLink="/register" class="btn primary">Go to Registration</a>
          </div>
        } @else {
          <div class="body"><p class="bodytext">Loading…</p></div>
        }
      </div>

      <p class="copy">© {{ year }} Computer Communication Development Institute</p>
    </div>
  `,
  styles: `
    .page { min-height: 100vh; background: #f9fafb; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 1rem; }
    .card { width: 100%; max-width: 32rem; background: #fff; border-radius: .75rem; border: 1px solid #e5e7eb; box-shadow: 0 1px 2px 0 rgb(0 0 0 / .05); overflow: hidden; }
    .header { background: var(--primary); padding: 1.25rem 1.5rem; color: var(--primary-foreground); }
    .header h1 { font-size: 1.125rem; font-weight: 700; }
    .header p { font-size: .875rem; margin-top: .125rem; opacity: .8; }
    .body { padding: 1.5rem; display: flex; flex-direction: column; gap: 1.25rem; }

    .status-box { display: flex; align-items: flex-start; gap: .75rem; padding: 1rem; border-radius: .5rem; border: 1px solid; }
    .box-yellow { background: #fefce8; border-color: #fef08a; }
    .box-green { background: #f0fdf4; border-color: #bbf7d0; }
    .box-red { background: #fef2f2; border-color: #fecaca; }
    .box-orange { background: #fff7ed; border-color: #fed7aa; }
    .ic { margin-top: .125rem; display: inline-flex; }
    .ic-yellow { color: #eab308; } .ic-green { color: #16a34a; } .ic-red { color: #dc2626; } .ic-orange { color: #f97316; }
    .headline { font-size: .875rem; font-weight: 600; color: #111827; }
    .bodytext { font-size: .75rem; color: #4b5563; margin-top: .125rem; }

    .cap { font-size: .75rem; font-weight: 600; color: var(--muted-foreground); text-transform: uppercase; letter-spacing: .05em; margin-bottom: .75rem; }
    .steps { list-style: none; position: relative; margin: 0 0 0 .75rem; padding: 0; border-left: 1px solid #e5e7eb; display: flex; flex-direction: column; gap: 1rem; }
    .steps li { position: relative; margin-left: 1.5rem; }
    .dot { position: absolute; left: -2.25rem; top: -.25rem; display: flex; width: 1.5rem; height: 1.5rem; align-items: center; justify-content: center; border-radius: 9999px; border: 2px solid #d1d5db; background: #fff; color: #9ca3af; }
    .dot.done { background: #22c55e; border-color: #22c55e; color: #fff; }
    .dot.active { background: #facc15; border-color: #facc15; color: #fff; }
    .tiny { width: .5rem; height: .5rem; border-radius: 9999px; background: currentColor; }
    .step-label { font-size: .875rem; font-weight: 500; line-height: 1; color: #9ca3af; }
    .step-label.done { color: #15803d; } .step-label.active { color: #a16207; }

    .note { border-radius: calc(var(--radius) - 2px); padding: .75rem; border: 1px solid; font-size: .875rem; }
    .note.red { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
    .note.orange { background: #fff7ed; border-color: #fed7aa; color: #9a3412; }
    .note-title { font-size: .75rem; font-weight: 600; margin-bottom: .25rem; }
    .note-small { font-size: .75rem; margin-top: .5rem; color: #ea580c; }

    .details { border: 1px solid #f3f4f6; background: #f9fafb; border-radius: calc(var(--radius) - 2px); padding: 1rem; }
    .details .cap { margin-bottom: .5rem; color: #6b7280; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: .25rem; font-size: .875rem; }
    .k { color: var(--muted-foreground); } .val { font-weight: 500; color: #111827; }

    .token { border: 1px dashed #d1d5db; background: #fff; border-radius: calc(var(--radius) - 2px); padding: .75rem; }
    .token-note { font-size: .75rem; color: var(--muted-foreground); margin-bottom: .25rem; }
    .token-row { display: flex; align-items: center; gap: .5rem; }
    code { flex: 1; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: .875rem; font-weight: 700; color: #111827; letter-spacing: .1em; }
    .token-row button { display: flex; align-items: center; gap: .25rem; border: 0; background: none; font: inherit; font-size: .75rem; color: var(--primary); cursor: pointer; }

    .actions { display: flex; flex-direction: column; gap: .5rem; padding-top: .25rem; }
    .btn { display: flex; align-items: center; justify-content: center; gap: .5rem; padding: .625rem 1rem; border-radius: calc(var(--radius) - 2px); font-size: .875rem; text-decoration: none; transition: background .15s; }
    .btn.primary { background: var(--primary); color: var(--primary-foreground); font-weight: 600; }
    .btn.primary:hover { background: hsl(220 90% 20% / .9); }
    .btn.outline { background: #fff; border: 1px solid var(--input); color: #374151; font-weight: 500; }
    .btn.outline:hover { background: #f9fafb; }
    .copy { margin-top: 1rem; font-size: .75rem; color: #9ca3af; }
  `,
})
export class RegistrationStatusPage {
  private route = inject(ActivatedRoute);
  private api = inject(RegistrationService);

  year = new Date().getFullYear();
  reg = signal<RegistrationStatus | null>(null);
  notFound = signal(false);
  copied = signal(false);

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
