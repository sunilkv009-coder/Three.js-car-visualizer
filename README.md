# Car studio

Drop in a car model and get a browser configurator: live WebGPU rendering, path-traced stills, working variant switches. Everything renders on the visitor's own graphics card. There is no render server.

## Run it, no install and no admin rights

- **In the browser:** https://sunilkv009-coder.github.io/Three.js-car-visualizer/
- **Offline:** download [`car-studio.html`](car-studio.html) (use the download button, about 51 MB) and double-click it. It is one file and its security policy blocks all network access.

Use a current Chrome or Edge. Models are opened on your own computer and are not uploaded.

> This repository is public. Do not commit confidential car models to it.

## Export from DeltaGen

Run the **USD deploy** preset in Model optimizer on a copy of the scene, then open **Save for distribution**:

| Setting | Value |
|---|---|
| Output format | usd |
| Save textures | On, without mipmaps |
| Save switches | All switches |
| Save animations | On |
| Save scene object metadata | Off (not used, may hold internal data) |
| Export mode | Monolithic |
| Output file format | .usdc (Binary) |

Drop the **whole export folder** on the page so the textures come along. If something is missing, the studio lists it under Edit, Model, "To check".

## Heavy cars

Cars over 3 million triangles are reduced on import, once: **Save fast .car** keeps the result, and that file opens in seconds next time. "Keep the remaining parts as they are" stops a reduction that takes too long; tick "Keep every triangle" to skip that. The original normals steer the reduction, so reflections keep their shape, and the distance from the original surface is measured on every part:

| Part | 99.8 % of points within |
|---|---|
| Outer body, glass, lamps | 0.03 mm |
| Other outside parts | 0.1 mm |
| Cabin, seen through glass | 0.25 mm |
| Not visible from outside | 1 mm |

No point moves more than three times that. A part that cannot meet the limit keeps its original triangles.

## Import log

**Save import log** writes a readable `.txt` and a complete `.json`: files, stage, structure, every material with all its values, textures, UV scale, variant sets, likely switches, animated values, timings and errors. It also works when an import fails. It holds part and material names, so check it before sharing.

If switches do not come through, see **Switches, Possible switches in the file**: parts that sit in the same place, are hidden, or are named like a switch become a switch with one click.

## Surfaces

Materials without textures can get one of the built-in surfaces (leather, perforated leather, Alcantara, fabric, carbon, plastic grain, brushed metal, rubber, paint flake) or your own colour and relief images, sized in centimetres. "Remember this" reuses it for every later import.

## What it reads

| Export | What comes across |
|---|---|
| USD: `.usd` `.usda` `.usdc` `.usdz`, linked files | Materials (UsdPreviewSurface, MaterialX standard surface / OpenPBR), textures (PNG, JPG, WebP, BMP, TGA, TIFF), variant sets for looks, geometry, visibility, positions and packages, animations |
| FBX with DeltaGen's `.var`, `.pos`, `.tml` | Materials, variant sets and packages, positions, cameras, animations |
| glTF / GLB | Materials, `KHR_materials_variants`, animations |
| `.car` | The studio's own finished file |

DeltaGen's scene formats (`.3xf`, `.csb`) are not read. A first real DeltaGen USD export (25.7 million triangles) has been imported; its look switches are still being worked on.

DeltaGen's USD preview has no metals, so chrome, metal, paint, glass and rubber are rebuilt from the material names and values. Ground planes and material libraries are left out. `ANIM_DOOR_…` and `ANIM_TRUNK` groups become Doors and Tailgate switches with an estimated hinge.

On import the car is scaled to metres, stood upright, centred, put on the ground and turned about its own centre. Wheels are found and spin about their real axle. Materials are recognised by name (English and German). Soft light is baked on the GPU.

## In the studio

**Switches:** edit what came in, or make new ones by clicking parts. **Materials:** presets and values; "Remember" applies them whenever the same material name comes in again. **Model:** size, direction, light. **Export:** one `.car` file.

## Put a car on a page

`npm run build` makes `dist-lib/`. Upload that folder with your `.car` to any static host:

```html
<script type="module" src="car-viewer.js"></script>
<car-viewer src="my.car" scene="studio" style="height:80vh"></car-viewer>
```

`el.switches`, `el.choose('Paint', 'Racing green')`, `el.setScene('rooftop')`, `el.view('wheel')`; events `ready`, `change`, `error`.

## Develop

Needs Node 20 or newer. `npm install`, `npm run dev`. `npm run build:offline` rebuilds `car-studio.html`. `npm test` checks the USD variant reader and the triangle reducer.

Third-party licences: [THIRD_PARTY.md](THIRD_PARTY.md).

## DeltaGen exports

Choose or drop the whole export folder, textures included. DeltaGen's USD names only a few of its textures, writes metals and paints as plain plastic, and swaps looks through library references. The importer repairs all three:

- textures are matched back to materials by the grain and fabric codes in their names, and combined normal and roughness maps are split
- metals, chrome, paint, glass, rubber and displays are rebuilt from the material names
- looks that fill the same place become one switch. If you see no paint switch, the file holds one paint: export it with all looks switched on

Light paints open in the dark studio, where the body shape shows. If the folder holds an HDR lighting picture, it appears under Scene as "Light from the model".
