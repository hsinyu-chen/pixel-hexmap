import { Component, input, output } from '@angular/core';

let made = 0;

/** Where a slider was moved to, in which drag or press of a key. */
export interface Slide {
  readonly value: number;
  readonly turn: symbol;
}

/** An amount between two words. */
@Component({
  selector: 'app-slider',
  templateUrl: './slider.html',
  styleUrl: './slider.css',
})
export class Slider {
  readonly label = input.required<string>();
  /** What the lowest value is called. */
  readonly low = input.required<string>();
  /** What the highest value is called. */
  readonly high = input.required<string>();
  readonly most = input.required<number>();
  readonly step = input.required<number>();
  readonly value = input.required<number>();
  readonly slid = output<Slide>();
  protected readonly id = `slider-${made++}`;
  private turn = Symbol();

  protected slide(value: number): void {
    this.slid.emit({ value, turn: this.turn });
  }

  /** Comes with a press as well: a drag that ends where it began is no change. */
  protected end(): void {
    this.turn = Symbol();
  }
}
