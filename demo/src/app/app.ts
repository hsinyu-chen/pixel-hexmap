import { Component, DOCUMENT, ElementRef, afterNextRender, inject, signal, viewChild, viewChildren } from '@angular/core';
import { Choice } from './choice/choice';
import { MapStage } from './map-stage/map-stage';
import { MapState, type Tool } from './map-state';
import { RecipeEditor } from './recipe-editor/recipe-editor';
import { packed, unpacked } from './share';
import { START_MAPS, type StartMapId } from './start-maps';
import { StylePicker } from './style-picker/style-picker';
import { TerrainPicker } from './terrain-picker/terrain-picker';

const TABS = { style: 'Style', paint: 'Paint', own: 'Your look' } as const;
type Tab = keyof typeof TABS;

const TOOLS: readonly Tool[] = ['explore', 'paint'];
/** What a link starts the map with after its `#`. */
const LINK_KEY = 'map=';
const TOLD_MS = 6000;

@Component({
  selector: 'app-root',
  imports: [Choice, MapStage, RecipeEditor, StylePicker, TerrainPicker],
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: { '(window:hashchange)': 'openLink()', '(window:keydown.control.z)': 'undo($event)', '(window:keydown.meta.z)': 'undo($event)' },
})
export class App {
  protected readonly state = inject(MapState);
  private readonly document = inject(DOCUMENT);
  private readonly stage = viewChild.required(MapStage);
  private readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('tabButton');

  protected readonly startMaps = (Object.keys(START_MAPS) as StartMapId[]).map(id => ({ id, label: START_MAPS[id].label }));
  protected readonly tabs = (Object.keys(TABS) as Tab[]).map(id => ({ id, label: TABS[id] }));
  protected readonly tab = signal<Tab>('style');
  protected readonly tools = TOOLS;
  protected readonly toolNames = { explore: 'walk', paint: 'paint' };
  protected readonly told = signal('');
  private silence: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    afterNextRender(async () => {
      await this.openLink();
      this.state.forget();
    });
  }

  protected moveTab(event: Event, by: number): void {
    const next = (this.tabs.findIndex(({ id }) => id === this.tab()) + by + this.tabs.length) % this.tabs.length;
    this.tab.set(this.tabs[next].id);
    this.tabButtons()[next].nativeElement.focus();
    event.preventDefault();
  }

  protected undo(event: Event): void {
    // A field has an undo of its own.
    if (event.target instanceof Element && event.target.matches('textarea, input:not([type=radio], [type=checkbox])')) return;
    event.preventDefault();
    this.stage().release();
    this.state.undo();
  }

  protected zoomBy(step: 1 | -1): void {
    this.stage().zoomBy(step);
  }

  protected async save(): Promise<void> {
    const png = await this.stage().png().catch((e: unknown) => {
      console.error('The picture could not be made.', e);
      return null;
    });
    if (!png) return this.tell('This browser could not make the picture.');
    const url = URL.createObjectURL(png);
    const link = this.document.createElement('a');
    link.href = url;
    link.download = 'hexmap.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  protected async share(): Promise<void> {
    const { defaultView, location } = this.document;
    const map = await packed(this.state.shared());
    if (map === null) return this.tell('The recipe of your look is too long for a link.');
    // A bare `#` would go by the base of the page, which leaves out the name of its file.
    defaultView?.history.replaceState(null, '', `${location.pathname}${location.search}#${LINK_KEY}${map}`);
    try {
      await defaultView?.navigator.clipboard.writeText(location.href);
      this.tell('The link to this map is copied.');
    } catch {
      this.tell('The link to this map is in the address bar.');
    }
  }

  protected async openLink(): Promise<void> {
    const hash = this.document.location.hash.slice(1);
    if (!hash.startsWith(LINK_KEY)) return;
    const shared = await unpacked(hash.slice(LINK_KEY.length));
    if (shared) this.state.open(shared);
    else this.tell('The map of this link could not be read; it may be cut off.');
  }

  private tell(message: string): void {
    this.told.set(message);
    clearTimeout(this.silence);
    this.silence = setTimeout(() => this.told.set(''), TOLD_MS);
  }
}
