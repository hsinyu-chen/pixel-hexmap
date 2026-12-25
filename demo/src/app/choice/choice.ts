import { Component, input, model } from '@angular/core';

let made = 0;

/** One of a few words to choose. */
@Component({
  selector: 'app-choice',
  templateUrl: './choice.html',
  styleUrl: './choice.css',
})
export class Choice<T extends string> {
  readonly label = input.required<string>();
  readonly options = input.required<readonly T[]>();
  /** What an option is called where that is not its own name. */
  readonly names = input<Readonly<Partial<Record<string, string>>>>({});
  readonly value = model.required<T>();
  protected readonly group = `choice-${made++}`;
}
