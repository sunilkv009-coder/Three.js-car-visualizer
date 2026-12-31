// Turns whatever a file calls a material into a good physical one, and remembers house materials by name.
import * as THREE from 'three';
export const KINDS = { // label, name rules (English and German), look
  paint: ['Car paint', /paint|(?<!b)lack|karosserie|coat(?!ing)|\bbody\b|uni_|metallic_|farbe|exterior_colou?r/, { metalness: .55, roughness: .34, clearcoat: 1, clearcoatRoughness: .02 }],
  pearl: ['Pearl paint', /(paint|(?<!b)lack).*(pearl|perl|xirallic|mica)|(pearl|perl|xirallic).*(paint|lack)/, { metalness: .35, roughness: .32, clearcoat: 1, clearcoatRoughness: .02, iridescence: .5, iridescenceIOR: 1.6 }],
  matte: ['Matte paint', /matt?[_ -]?(paint|lack)|satin[_ -]?(paint|lack)|frozen/, { metalness: .4, roughness: .48, clearcoat: .6, clearcoatRoughness: .42 }],
  mirror: ['Mirror', /mirror(?!.*(cap|hous|body|colou?r))|spiegel(glas|flaeche)?/, { metalness: 1, roughness: 0, color: '#e8ecee', clearcoat: 0 }],
  lampglass: ['Lamp cover', /(lamp|light|leucht|scheinwerfer|headl).*(glas|cover|lens|clear)|(glas|cover|lens).*(lamp|light|leucht|headl)/, { metalness: 0, roughness: .02, glass: .14, color: '#dfe6ea' }],
  privacy: ['Tinted glass', /privacy|tint|dark.*glas|glas.*dark|abgedunkelt/, { metalness: 0, roughness: 0, glass: .82, color: '#07090b' }],
  glass: ['Glass', /glas|window|windshield|windscreen|scheibe|fenster/, { metalness: 0, roughness: 0, glass: .42, color: '#0b0f12' }],
  light: ['Light', /\bled\b|_led|emiss|signal.?light|brake.?light|tail.?light|head.?light|blinker|bremslicht|drl|leuchte|\blamp/, { roughness: .3, glow: 3 }],
  chrome: ['Chrome', /chrom/, { metalness: 1, roughness: .06, color: '#d9dcde', clearcoat: 0 }],
  tyre: ['Tyre rubber', /tire|tyre|reifen|pneu/, { metalness: 0, roughness: .78, clearcoat: 0 }],
  rubber: ['Rubber', /rubber|gummi|seal|gasket|dicht/, { metalness: 0, roughness: .68, clearcoat: 0 }],
  carbon: ['Carbon', /carbon|cfk|kohlefaser/, { metalness: 0, roughness: .36, clearcoat: .9, clearcoatRoughness: .03 }],
  alcantara: ['Alcantara', /alcantara|suede|wildleder|dinamica|velour|carpet|teppich|floormat/, { metalness: 0, roughness: .95, sheen: .8, clearcoat: 0 }],
  leather: ['Leather', /leather|leder|nappa|seat|sitz/, { metalness: 0, roughness: .5, sheen: .15, clearcoat: 0 }],
  fabric: ['Fabric', /fabric|stoff|textil|cloth|gewebe/, { metalness: 0, roughness: .92, sheen: .4, clearcoat: 0 }],
  piano: ['Gloss black', /piano|hochglanz|gloss.?black|glossy.?black/, { metalness: 0, roughness: .3, clearcoat: 1, clearcoatRoughness: .01, color: '#050506' }],
  brushed: ['Brushed metal', /brush|geb[uü]rst/, { metalness: 1, roughness: .36, anisotropy: .7, clearcoat: 0 }],
  metal: ['Metal', /metal|alu|steel|stahl|silver|silber|titan|\bdisc\b|disk|brems|rim|felge|wheel/, { metalness: 1, roughness: .28, clearcoat: 0 }],
  wood: ['Wood', /wood|holz|walnut|oak/, { metalness: 0, roughness: .4, clearcoat: .6, clearcoatRoughness: .1 }],
  plastic: ['Plastic', /plast|kunststoff|pvc|abs|trim|polymer|mechanical|interior/, { metalness: 0, roughness: .52, clearcoat: 0 }],
  other: ['Keep as imported', null, {}],
};
export const classify = n => { const s = String(n).toLowerCase().replace(/ä/g, 'ae'); for (const k in KINDS) if (KINDS[k][1]?.test(s)) return k; return 'other'; };
const F = v => v && (v.value ?? v), num = v => { v = F(v); return typeof v === 'number' ? v : parseFloat(v); };

export function toPhysical(m, raw) { // Phong / Lambert / Standard -> Physical, keeping maps
  if (m.isMeshPhysicalMaterial) return m; const p = new THREE.MeshPhysicalMaterial({ name: m.name }); for (const k of ['map', 'normalMap', 'bumpMap', 'bumpScale', 'alphaMap', 'emissiveMap', 'aoMap', 'roughnessMap', 'metalnessMap', 'side', 'transparent', 'opacity', 'alphaTest', 'vertexColors', 'emissiveIntensity']) if (m[k] !== undefined && m[k] !== null) p[k] = m[k]; if (m.color) p.color.copy(m.color); if (m.emissive) p.emissive.copy(m.emissive); if (m.normalScale) p.normalScale.copy(m.normalScale);
  if (m.isMeshStandardMaterial) { p.roughness = m.roughness; p.metalness = m.metalness; } else { const sh = num(raw?.ShininessExponent ?? raw?.Shininess) || m.shininess || 20, rf = num(raw?.ReflectionFactor), sc = F(raw?.SpecularColor) || (m.specular && m.specular.toArray()), sp = sc ? Math.max(...[].concat(sc).slice(0, 3).map(Number)) * (num(raw?.SpecularFactor) || 1) : 0;
    p.roughness = THREE.MathUtils.clamp(Math.pow(2 / (sh + 2), .25), .05, 1); p.metalness = 0; if (rf > .5 && sp > .4) p.metalness = 1; else if (rf > .15) { p.clearcoat = Math.min(1, rf * 1.5); p.clearcoatRoughness = .03; } if (p.opacity < 1) p.transparent = true; }
  if (m.userData) Object.assign(p.userData, m.userData); return p; }

export function applyKind(m, kind, { force = true, recolor = false } = {}) { const L = KINDS[kind]?.[2]; if (!L) return m; m.userData.kind = kind; if (kind === 'other') return m;
  const dark = !m.map && m.color.r + m.color.g + m.color.b < .012; for (const k in L) { if (k === 'color') { if (!m.map && (recolor || (kind !== 'mirror' && kind !== 'glass' && kind !== 'privacy' && kind !== 'lampglass' ? dark : true))) m.color.set(L.color); } else if (k === 'glass') { m.transmission = 0; m.transparent = true; m.opacity = force || m.opacity >= 1 ? L.glass : m.opacity; m.userData.glass = 1; } else if (k === 'glow') { if (m.emissive.r + m.emissive.g + m.emissive.b < .01) { m.emissive.copy(m.map ? new THREE.Color(1, 1, 1) : m.color); m.emissiveMap = m.map; } m.emissiveIntensity = Math.max(m.emissiveIntensity, L.glow); } else if (force || k === 'clearcoat' && !m.clearcoat && /paint|pearl/.test(kind)) { if ((k === 'roughness' && m.roughnessMap) || (k === 'metalness' && m.metalnessMap)) continue; m[k] = L[k]; } }
  if (!('glass' in L) && m.userData.glass) { m.opacity = 1; m.transparent = false; delete m.userData.glass; } m.needsUpdate = true; return m; }

// House library: remembered by material name, in this browser or as a file the team can share.
const KEY = 'carstage.library', P = ['roughness', 'metalness', 'clearcoat', 'clearcoatRoughness', 'opacity', 'emissiveIntensity', 'iridescence', 'sheen', 'anisotropy'], slug = n => String(n).toLowerCase().replace(/[._-]?\d{1,3}$/, '');
export const library = { get() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }, put(l) { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch {} },
  learn(m) { const l = this.get(), e = { kind: m.userData.kind || 'other', color: '#' + m.color.getHexString() }; for (const k of P) e[k] = +(+m[k]).toFixed(3); if (m.userData.surface && !m.userData.surface.own) { e.surface = m.userData.surface; e.color = m.userData.plain.color; } l[slug(m.userData.original || m.name)] = e; this.put(l); },
  apply(m) { const e = this.get()[slug(m.name)]; if (!e) return false; applyKind(m, e.kind); m.color.set(e.color); for (const k of P) if (e[k] !== undefined) m[k] = e[k]; if (e.surface) m.userData.wants = e.surface; m.userData.house = 1; return true; } };
export function prepare(m, { rich, raw }) { const p = toPhysical(m, raw); p.userData.original ??= m.name; if (!library.apply(p)) { let k = classify(m.name); if (k === 'other' && p.transmission > .3) k = 'glass'; if (k === 'light' && rich && !p.emissiveMap && p.emissive.r + p.emissive.g + p.emissive.b < .01) k = 'other'; applyKind(p, k, { force: !rich }); if (rich && k === 'plastic') p.userData.kind = 'plastic'; } if (p.transmission > 0) { p.opacity = Math.min(p.opacity, .42); p.transparent = true; p.transmission = 0; p.userData.glass = 1; p.color.multiplyScalar(.1); } return p; }
