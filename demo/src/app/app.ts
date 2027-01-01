import { Component, DOCUMENT, DestroyRef, ElementRef, afterNextRender, computed, inject, signal, viewChild, viewChildren } from '@angular/core';
import { BlockMaker } from './block-maker/block-maker';
import { BlockMaking } from './block-maker/block-making';
import { BlockPicker } from './block-picker/block-picker';
import { MOST_ADDED } from './blocks';
import { Choice } from './choice/choice';
import { Day, MAP_TIMES } from './day';
import { DescribedMap } from './described-map/described-map';
import { MapMaking } from './described-map/map-making';
import { HdrSwitch } from './hdr-switch/hdr-switch';
import { HouseMaker } from './house/house-maker';
import { HouseStage } from './house/house-stage';
import { LANGUAGES, Language, type LanguageId } from './language';
import { MapMaker } from './map-maker/map-maker';
import { MapShelf } from './map-shelf/map-shelf';
import { MapStage } from './map-stage/map-stage';
import { MapState, asItComes, type Tool } from './map-state';
import { MAP_DATA, isReadyMapId, whenReady, type ReadyMapId } from './ready-maps';
import { NearMaps } from './near-map/near-maps';
import { RecipeEditor } from './recipe-editor/recipe-editor';
import { packed, unpacked } from './share';
import { StylePicker } from './style-picker/style-picker';

const TABS = ['paint', 'map', 'ready', 'style', 'recipe', 'house'] as const;
type Tab = typeof TABS[number];

const TOOLS: readonly Tool[] = ['explore', 'paint'];
/** What a link starts the map with after its `#`, unless the id of a ready-made map is all there is. */
const LINK_KEY = 'map=';
const TOLD_MS = 6000;

@Component({
  selector: 'app-root',
  imports: [BlockMaker, BlockPicker, Choice, DescribedMap, HdrSwitch, HouseMaker, HouseStage, MapMaker, MapShelf, MapStage, RecipeEditor, StylePicker],
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: { '(window:hashchange)': 'openLink()', '(window:keydown.control.z)': 'undo($event)', '(window:keydown.meta.z)': 'undo($event)' },
})
export class App {
  protected readonly state = inject(MapState);
  protected readonly day = inject(Day);
  protected readonly nearMaps = inject(NearMaps);
  protected readonly language = inject(Language);
  protected readonly words = this.language.words;
  private readonly makings = [inject(BlockMaking), inject(MapMaking)];
  private readonly document = inject(DOCUMENT);
  private readonly stage = viewChild.required(MapStage);
  /** Covers the map while the tab with the houses is open. By its name, since the class would be loaded with the page. */
  private readonly house = viewChild<HouseStage>('house');
  private readonly linkBox = viewChild.required<ElementRef<HTMLDialogElement>>('linkBox');
  private readonly linkField = viewChild.required<ElementRef<HTMLInputElement>>('linkField');
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');
  private readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('tabButton');

  /** Who has a right to the data of the map there is, which has to show with it. */
  protected readonly dataOf = computed(() => {
    const ready = this.state.ready();
    return ready && MAP_DATA[ready.id]?.map(({ owner }) => owner).join(' · ');
  });
  protected readonly otherLanguages = computed(() => (Object.keys(LANGUAGES) as LanguageId[]).filter(id => id !== this.language.id()).map(id => ({ id, name: LANGUAGES[id].name })));
  protected readonly tabs = TABS;
  protected readonly tab = signal<Tab>('map');
  protected readonly isInside = computed(() => this.tab() === 'house');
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
      if (await this.openLink()) this.state.forget();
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
    // What lies behind a house or a dialog is not to change unseen.
    if (this.isInside() || this.document.querySelector('dialog[open]')) return;
    // A field has an undo of its own.
    if (event.target instanceof Element && event.target.matches('textarea, input:not([type=radio], [type=checkbox], [type=range])')) return;
    event.preventDefault();
    this.stage().release();
    this.state.undo();
  }

  protected zoomBy(step: 1 | -1): void {
    this.stage().zoomBy(step);
  }

  protected async openReady(id: ReadyMapId): Promise<void> {
    const map = await this.fetched(whenReady(id));
    if (map && !this.state.show(map)) this.tell(this.words().mapTooRich(MOST_ADDED));
  }

  protected async save(): Promise<void> {
    const house = this.house();
    const png = await (house ?? this.stage()).png().catch((e: unknown) => {
      console.error('The picture could not be made.', e);
      return null;
    });
    if (!png) return this.tell(this.words().pictureFailed);
    const url = URL.createObjectURL(png);
    const link = this.document.createElement('a');
    link.href = url;
    link.download = house ? 'house.png' : 'hexmap.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  protected async share(): Promise<void> {
    const ready = this.state.ready();
    const map = ready && this.state.isAs(asItComes(ready)) ? ready.id : await packed(this.state.shared()).then(text => text && LINK_KEY + text);
    if (map === null) return this.tell(this.words().linkTooLong);
    const link = `${this.document.location.href.split('#')[0]}#${map}`;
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

  /** Shows the map of the link in the address, among the ready-made maps or on the tab to paint on: the settings of Map are those of another. False where that came to nothing. */
  protected async openLink(): Promise<boolean> {
    const hash = this.document.location.hash.slice(1);
    const id = isReadyMapId(hash) ? hash : null;
    if (!id && !hash.startsWith(LINK_KEY)) return false;
    const shared = await this.fetched(id ? whenReady(id).then(asItComes) : unpacked(hash.slice(LINK_KEY.length)));
    if (shared === null) this.tell(this.words().linkBroken);
    if (!shared) return false;
    for (const making of this.makings) making.drop();
    this.state.open(shared);
    this.tab.set(id ? 'ready' : 'paint');
    return true;
  }

  /** The map that is `coming`; undefined where another one came before it, or it cannot be fetched, which is told. */
  private fetched<T>(coming: Promise<T>): Promise<T | undefined> {
    return this.state.awaited(coming).catch((e: unknown) => {
      console.error('The map could not be fetched.', e);
      this.tell(this.words().mapNotFetched);
      return undefined;
    });
  }

  protected tell(message: string): void {
    this.told.set(message);
    clearTimeout(this.silence);
    this.silence = setTimeout(() => this.told.set(''), TOLD_MS);
  }
}
