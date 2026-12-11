import { isPlatformBrowser } from '@angular/common';
import { DestroyRef, Directive, ElementRef, PLATFORM_ID, effect, inject, input } from '@angular/core';

/**
 * Gives a <video> its picture. A plain address is set as the source; an encrypted stream (HLS) goes through hls.js, or
 * straight to the browser where it plays HLS itself (Safari, iOS). hls.js is loaded only when a stream is played.
 */
@Directive({ selector: 'video[aqVideoSource]' })
export class AqVideoSource {
  readonly url = input.required<string>({ alias: 'aqVideoSource' });
  readonly streaming = input(false, { alias: 'aqStreaming' });

  private video = inject<ElementRef<HTMLVideoElement>>(ElementRef).nativeElement;
  private browser = isPlatformBrowser(inject(PLATFORM_ID));
  private player: { destroy(): void } | null = null;
  private generation = 0;

  constructor() {
    effect(() => {
      const url = this.url();
      const streaming = this.streaming();
      if (!this.browser) return;
      void this.attach(url, streaming);
    });
    inject(DestroyRef).onDestroy(() => this.release());
  }

  private release(): void {
    this.generation++;
    this.player?.destroy();
    this.player = null;
  }

  private async attach(url: string, streaming: boolean): Promise<void> {
    this.release();
    const mine = this.generation;
    if (!streaming) {
      this.video.src = url;
      return;
    }
    const { default: Hls } = await import('hls.js');
    if (mine !== this.generation) return; // a newer lesson replaced this one while hls.js loaded
    if (Hls.isSupported()) {
      const hls = new Hls({ maxBufferLength: 30 });
      this.player = hls;
      hls.loadSource(url);
      hls.attachMedia(this.video);
    } else if (this.video.canPlayType('application/vnd.apple.mpegurl')) {
      this.video.src = url;
    }
  }
}
