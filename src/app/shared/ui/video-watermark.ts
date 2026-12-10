import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, afterNextRender, inject, input, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/**
 * The viewer's name drifting over a video. It discourages sharing recordings (a leaked copy shows whose account it came
 * from); it cannot stop a determined person. Never intercepts clicks, so the player controls keep working.
 */
@Component({
  selector: 'aq-video-watermark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pointer-events-none absolute inset-0 overflow-hidden select-none" aria-hidden="true">
      <span class="absolute whitespace-nowrap rounded px-2 py-0.5 text-xs font-semibold text-white/45 transition-all duration-[2500ms] ease-in-out [text-shadow:0_1px_2px_rgba(0,0,0,.6)] sm:text-sm"
            [style.left.%]="x()" [style.top.%]="y()" dir="auto">{{ text() }}</span>
    </div>
  `,
})
export class AqVideoWatermark {
  readonly text = input.required<string>();
  protected x = signal(8);
  protected y = signal(10);
  private destroyRef = inject(DestroyRef);
  private browser = isPlatformBrowser(inject(PLATFORM_ID));

  constructor() {
    afterNextRender(() => {
      if (!this.browser) return;
      const move = () => { this.x.set(3 + Math.random() * 60); this.y.set(6 + Math.random() * 78); };
      move();
      const timer = setInterval(move, 7000);
      this.destroyRef.onDestroy(() => clearInterval(timer));
    });
  }
}
