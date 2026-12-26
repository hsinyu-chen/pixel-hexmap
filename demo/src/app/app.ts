import { Component, DOCUMENT, DestroyRef, ElementRef, afterNextRender, computed, inject, signal, viewChild, viewChildren } from '@angular/core';
import { BlockMaker } from './block-maker/block-maker';
import { BlockMaking } from './block-maker/block-making';
import { BlockPicker } from './block-picker/block-picker';
import { MOST_ADDED } from './blocks';
import { Choice } from './choice/choice';
import { Day, MAP_TIMES } from './day';
import { DescribedMap } from './described-map/described-map';
import { MapMaking } from './described-map/map-making';
import { Hdr } from './hdr';
import { LANGUAGES, Language, type LanguageId } from './language';
import { MapMaker } from './map-maker/map-maker';
import { MapStage } from './map-stage/map-stage';
import { MapState, type Tool } from './map-state';
import { RecipeEditor } from './recipe-editor/recipe-editor';
import { packed, unpacked } from './share';
import { START_MAPS, type StartMapId } from './start-maps';
import { StylePicker } from './style-picker/style-picker';

const TABS = ['paint', 'map', 'style', 'recipe'] as const;
type Tab = typeof TABS[number];

const TOOLS: readonly Tool[] = ['explore', 'paint'];
/** What a link starts the map with after its `#`. */
const LINK_KEY = 'map=';
const TOLD_MS = 6000;

@Component({
  selector: 'app-root',
  imports: [BlockMaker, BlockPicker, Choice, DescribedMap, MapMaker, MapStage, RecipeEditor, StylePicker],
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: { '(window:hashchange)': 'openLink()', '(window:keydown.control.z)': 'undo($event)', '(window:keydown.meta.z)': 'undo($event)' },
})
export class App {
  protected readonly state = inject(MapState);
  protected readonly day = inject(Day);
  protected readonly hdr = inject(Hdr);
  protected readonly language = inject(Language);
  protected readonly words = this.language.words;
  private readonly makings = [inject(BlockMaking), inject(MapMaking)];
  private readonly document = inject(DOCUMENT);
  private readonly stage = viewChild.required(MapStage);
  private readonly linkBox = viewChild.required<ElementRef<HTMLDialogElement>>('linkBox');
  private readonly linkField = viewChild.required<ElementRef<HTMLInputElement>>('linkField');
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');
  private readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('tabButton');

  protected readonly startMaps = Object.keys(START_MAPS) as StartMapId[];
  protected readonly otherLanguages = computed(() => (Object.keys(LANGUAGES) as LanguageId[]).filter(id => id !== this.language.id()).map(id => ({ id, name: LANGUAGES[id].name })));
  protected readonly tabs = TABS;
  protected readonly tab = signal<Tab>('map');
  protected readonly tools = TOOLS;
  protected readonly times = MAP_TIMES;
  protected readonly told = signal('');
  private silence: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const measuring = new ResizeObserver(() => host.style.setProperty('--stage-height', `${this.main().nativeElement.offsetHeight}px`));
    inject(DestroyRef).onDestroy(() => measuring.disconnect());
    afterNextRender(() => measuring.observe(this.main().nativeElement));
    afterNextRender(async () => {
      await this.openLink();
      this.state.forget();
    });
  }

  protected moveTab(event: Event, by: number): void {
    this.goToTab(TABS[(TABS.indexOf(this.tab()) + by + TABS.length) % TABS.length]);
    event.preventDefault();
  }

  protected goToTab(tab: Tab): void {
    this.tab.set(tab);
    this.tabButtons()[TABS.indexOf(tab)].nativeElement.focus();
  }

  protected undo(event: Event): void {
    // What lies behind a dialog is not to change unseen.
    if (this.document.querySelector('dialog[open]')) return;
    // A field has an undo of its own.
    if (event.target instanceof Element && event.target.matches('textarea, input:not([type=radio], [type=checkbox], [type=range])')) return;
    event.preventDefault();
    this.stage().release();
    this.state.undo();
  }

  protected zoomBy(step: 1 | -1): void {
    this.stage().zoomBy(step);
  }

  protected start(id: StartMapId): void {
    if (!this.state.show(START_MAPS[id]())) this.tell(this.words().mapTooRich(MOST_ADDED));
  }

  protected async save(): Promise<void> {
    const png = await this.stage().png().catch((e: unknown) => {
      console.error('The picture could not be made.', e);
      return null;
    });
    if (!png) return this.tell(this.words().pictureFailed);
    const url = URL.createObjectURL(png);
    const link = this.document.createElement('a');
    link.href = url;
    link.download = 'hexmap.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  protected async share(): Promise<void> {
    const map = await packed(this.state.shared());
    if (map === null) return this.tell(this.words().linkTooLong);
    const link = `${this.document.location.href.split('#')[0]}#${LINK_KEY}${map}`;
    try {
      await this.document.defaultView!.navigator.clipboard.writeText(link);
      this.tell(this.words().linkCopied);
    } catch {
      const field = this.linkField().nativeElement;
      field.value = link;
      this.linkBox().nativeElement.showModal();
      field.select();
    }
  }

  /** Shows the map of the link in the address, if there is one, on the tab to paint on: the settings of Map are those of another. */
  protected async openLink(): Promise<void> {
    const hash = this.document.location.hash.slice(1);
    if (!hash.startsWith(LINK_KEY)) return;
    this.state.isOpening.set(true);
    const shared = await unpacked(hash.slice(LINK_KEY.length));
    this.state.isOpening.set(false);
    if (!shared) return this.tell(this.words().linkBroken);
    for (const making of this.makings) making.drop();
    this.state.open(shared);
    this.tab.set('paint');
  }

  protected tell(message: string): void {
    this.told.set(message);
    clearTimeout(this.silence);
    this.silence = setTimeout(() => this.told.set(''), TOLD_MS);
  }
}
