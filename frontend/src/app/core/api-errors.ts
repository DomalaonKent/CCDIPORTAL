import { HttpErrorResponse } from '@angular/common/http';

export interface ApiErrors {
  fields: Record<string, string>;
  general: string;
}

function friendly(msg: string): string {
  if (/field required|at least 1 character/i.test(msg)) return 'This field is required.';
  if (/valid date|valid datetime/i.test(msg)) return 'Please enter a valid date.';
  if (/should match pattern/i.test(msg)) return 'Invalid format.';
  if (/^Input should be '/i.test(msg)) return 'Please select a valid option.';
  if (/at least 8 characters/i.test(msg)) return 'The password must be at least 8 characters.';
  if (/at most \d+ characters/i.test(msg)) return 'This value is too long.';
  return msg;
}

/** Ginagawang { field: message } ang error ng FastAPI (422 list o string detail). */
export function parseApiErrors(err: HttpErrorResponse): ApiErrors {
  const out: ApiErrors = { fields: {}, general: '' };
  const detail = err.error?.detail;

  if (Array.isArray(detail)) {
    for (const d of detail) {
      const loc: (string | number)[] = d.loc ?? [];
      const field = String(loc[loc.length - 1] ?? '');
      const msg = friendly(String(d.msg ?? 'Invalid value.'));
      if (field && field !== 'body') out.fields[field] ??= msg;
      else out.general ||= msg;
    }
  } else if (typeof detail === 'string') {
    out.general = detail;
  } else if (err.status === 0) {
    out.general = 'Cannot reach the server. Is the backend running?';
  } else {
    out.general = 'Something went wrong. Please try again.';
  }
  return out;
}
