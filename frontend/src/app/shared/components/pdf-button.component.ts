import { HttpClient } from '@angular/common/http';
import { Component, inject, input, signal } from '@angular/core';
import { API_URL } from '../../core/config';

/** <app-pdf path="report?start=..." label="..." /> : isang click, download agad.
 *  [view]="true" : bubuksan sa bagong tab (hal. resibo) para makita at ma-print nang maayos. */
@Component({
  selector: 'app-pdf',
  template: `<button type="button" class="b" [class]="variant()" [disabled]="busy()" (click)="get($event)">
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
    </svg>
    {{ busy() ? 'Preparing…' : label() }}
  </button>`,
  styles: `.b { display: inline-flex; align-items: center; gap: .5rem; min-height: 2.5rem; padding: .5rem 1rem; border: 1px solid #e3e8f1; background: #fff; color: #14213d; border-radius: .625rem; font: inherit; font-size: .9375rem; font-weight: 600; cursor: pointer; white-space: nowrap; } .b:hover { background: #f4f6fb; } .b.primary { background: #08215c; border-color: #08215c; color: #fff; } .b.primary:hover { background: #12307a; } .b.accent { color: #3730c9; border-color: #a5b4fc; } .b:disabled { opacity: .6; } .b:focus-visible { outline: 2px solid #1d3fa0; outline-offset: 2px; }`,
})
export class PdfButton {
  private http = inject(HttpClient);
  path = input.required<string>();
  label = input('Download PDF');
  view = input(false);
  variant = input<'' | 'primary' | 'accent'>('');
  busy = signal(false);

  get(event: Event): void {
    event.stopPropagation();
    this.busy.set(true);
    // buksan ang tab bago ang request para hindi ma-block ng popup blocker
    const tab = this.view() ? window.open('', '_blank') : null;
    this.http.get(`${API_URL}/pdf/${this.path()}`, { responseType: 'blob', observe: 'response' }).subscribe({
      next: (r) => {
        this.busy.set(false);
        const url = URL.createObjectURL(new Blob([r.body!], { type: 'application/pdf' }));
        if (tab) {
          tab.location.href = url;
          setTimeout(() => URL.revokeObjectURL(url), 60_000);
          return;
        }
        const a = document.createElement('a');
        a.href = url;
        a.download = this.path().split('?')[0].replaceAll('/', '_') + '.pdf';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1_000);
      },
      error: async (e) => {
        this.busy.set(false);
        tab?.close();
        let msg = 'The PDF could not be downloaded.';
        try { msg = JSON.parse(await e.error.text()).detail || msg; } catch { /* default */ }
        alert(msg);
      },
    });
  }
}