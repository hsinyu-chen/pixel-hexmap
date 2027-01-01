import { Component, inject } from '@angular/core';
import { Hdr } from '../hdr';
import { Language } from '../language';

let made = 0;

/** Turns the lights that are brighter than white on and off, where this screen and browser can show them. */
@Component({
  selector: 'app-hdr-switch',
  templateUrl: './hdr-switch.html',
  styleUrl: './hdr-switch.css',
})
export class HdrSwitch {
  protected readonly hdr = inject(Hdr);
  protected readonly words = inject(Language).words;
  protected readonly warning = `hdr-warning-${made++}`;
}
