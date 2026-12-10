import { Component, ElementRef, OnDestroy, computed, effect, inject, input, model, output, signal, viewChild } from '@angular/core';
import { Icon } from '../icon/icon.component';

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_SIDE = 2000;

/** Binabawasan ang laki ng malalaking litrato (JPEG, max 2000px) para pumasa sa 5MB limit. */
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= MAX_BYTES) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

/**
 * Proof of payment: Upload (file) o Take photo (camera).
 * - Desktop: live camera sa loob ng dialog (getUserMedia). Mobile: kung hindi available, bubukas ang camera app.
 * - [(file)] ang napiling file; may preview kapag showPreview.
 * - `picked` ay nag-e-emit agad kapag may napili (para sa compact/row mode).
 */
@Component({
  selector: 'app-proof-picker',
  imports: [Icon],
  templateUrl: './proof-picker.component.html',
  styleUrl: './proof-picker.component.scss',
})
export class ProofPicker implements OnDestroy {
  file = model<File | null>(null);
  showPreview = input(true);
  compact = input(false);
  busy = input(false);
  picked = output<File>();
  failed = output<string>();

  error = signal('');
  cameraOpen = signal(false);
  cameraLoading = signal(false);
  cameraMsg = signal('');
  previewUrl = signal<string | null>(null);
  isPdf = computed(() => this.file()?.type === 'application/pdf');

  private fileInput = viewChild.required<ElementRef<HTMLInputElement>>('fileInput');
  private snapInput = viewChild.required<ElementRef<HTMLInputElement>>('snapInput');
  private video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private stream: MediaStream | null = null;

  constructor() {
    effect((onCleanup) => {
      const f = this.file();
      if (!f || f.type === 'application/pdf') { this.previewUrl.set(null); return; }
      const url = URL.createObjectURL(f);
      this.previewUrl.set(url);
      onCleanup(() => URL.revokeObjectURL(url));
    });
  }

  ngOnDestroy(): void { this.stopCamera(); }

  chooseFile(): void { this.fileInput().nativeElement.click(); }

  async onInput(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (f) await this.accept(f);
  }

  private async accept(raw: File): Promise<void> {
    this.setError('');
    if (!/\.(jpe?g|png|pdf)$/i.test(raw.name) && !/^image\/(jpeg|png)$|^application\/pdf$/.test(raw.type)) {
      return this.setError('The proof must be a JPG, PNG or PDF.');
    }
    const f = await shrink(raw);
    if (f.size > MAX_BYTES) return this.setError('The file may not be greater than 5MB.');
    this.file.set(f);
    this.picked.emit(f);
  }

  private setError(m: string): void { this.error.set(m); this.failed.emit(m); }

  remove(): void { this.file.set(null); this.setError(''); }

  // ---------------------------------------------------------------- camera
  async openCamera(): Promise<void> {
    this.setError('');
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) { this.snapInput().nativeElement.click(); return; }
    this.cameraOpen.set(true); this.cameraLoading.set(true); this.cameraMsg.set('');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false });
      this.cameraLoading.set(false);
      queueMicrotask(() => {
        const v = this.video()?.nativeElement;
        if (v && this.stream) { v.srcObject = this.stream; void v.play(); }
      });
    } catch {
      this.cameraOpen.set(false); this.cameraLoading.set(false); this.stream = null;
      this.snapInput().nativeElement.click(); // walang permission / walang camera: gamitin ang system camera/picker
    }
  }

  async snap(): Promise<void> {
    const v = this.video()?.nativeElement;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.88));
    if (!blob) { this.cameraMsg.set('Could not take the photo. Please try again.'); return; }
    this.closeCamera();
    await this.accept(new File([blob], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' }));
  }

  closeCamera(): void { this.stopCamera(); this.cameraOpen.set(false); }
  private stopCamera(): void { this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; }
}