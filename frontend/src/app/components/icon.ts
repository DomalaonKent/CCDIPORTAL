import { Component, input } from '@angular/core';

export type IconName =
  | 'shield' | 'briefcase' | 'graduation-cap' | 'arrow-left' | 'eye' | 'eye-off' | 'loader'
  | 'chevron-left' | 'chevron-right' | 'chevron-right-sm' | 'upload'
  | 'circle-check' | 'clock' | 'copy' | 'mail' | 'circle-x' | 'triangle-alert';

/** Lucide icons (kapareho ng ginamit sa lumang system), naka-inline para walang dagdag na package. */
@Component({
  selector: 'app-icon',
  template: `
    <svg
      [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
      aria-hidden="true" [class.spin]="name() === 'loader'"
    >
      @switch (name()) {
        @case ('shield') { <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/> }
        @case ('briefcase') { <path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/> }
        @case ('graduation-cap') { <path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/> }
        @case ('arrow-left') { <path d="m12 19-7-7 7-7"/><path d="M19 12H5"/> }
        @case ('eye') { <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/> }
        @case ('eye-off') { <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/> }
        @case ('loader') { <path d="M21 12a9 9 0 1 1-6.219-8.56"/> }
        @case ('chevron-left') { <path d="m15 18-6-6 6-6"/> }
        @case ('chevron-right') { <path d="m9 18 6-6-6-6"/> }
        @case ('chevron-right-sm') { <path d="M9 5l7 7-7 7"/> }
        @case ('upload') { <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/> }
        @case ('circle-check') { <circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/> }
        @case ('clock') { <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/> }
        @case ('copy') { <rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/> }
        @case ('mail') { <path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7"/><rect x="2" y="4" width="20" height="16" rx="2"/> }
        @case ('circle-x') { <circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/> }
        @case ('triangle-alert') { <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/> }
      }
    </svg>
  `,
  styles: `:host { display: inline-flex; flex-shrink: 0; } svg { display: block; }`,
})
export class Icon {
  name = input.required<IconName>();
  size = input(16);
}
