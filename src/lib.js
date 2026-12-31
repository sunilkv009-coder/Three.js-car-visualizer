// <car-viewer src="my.car" scene="studio"></car-viewer>
import { createPlayer } from './player.js';
const here = new URL('.', import.meta.url).href;
export class CarViewer extends HTMLElement {
  static observedAttributes = ['src'];
  connectedCallback() { if (this.ready) return; if (!this.style.display) this.style.display = 'block'; const a = this.getAttribute('assets') || here; this.ready = createPlayer(this.attachShadow({ mode: 'open' }), { src: this.getAttribute('src'), scene: this.getAttribute('scene') || undefined, still: this.hasAttribute('no-stills') ? false : undefined, assets: a + 'scenes/', denoiser: a + 'denoise/weights.txt', onChange: d => this.dispatchEvent(new CustomEvent('change', { detail: d })) }).then(p => { this.player = p; this.dispatchEvent(new Event('ready')); return p; }, e => { this.dispatchEvent(new CustomEvent('error', { detail: e })); throw e; }); }
  attributeChangedCallback(_, old, v) { if (old && v && this.player) this.player.load(v); }
  get switches() { return (this.player?.model?.sets || []).map(s => ({ name: s.name, options: s.options.map(o => o.name), current: s.options[this.player.viewer.switches.current(s)]?.name })); }
  choose(set, option) { const ok = this.player?.viewer.switches.choose(set, option); this.player?.draw(); return !!ok; }
  setScene(k) { return this.player?.scene(k); } view(k) { this.player?.viewer.goto(k); }
}
if (!customElements.get('car-viewer')) customElements.define('car-viewer', CarViewer);
export { createPlayer }; export { importFiles } from './import/index.js'; export { saveCar, openCar } from './carfile.js';
