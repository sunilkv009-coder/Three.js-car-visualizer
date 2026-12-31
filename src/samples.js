// Cars offered on the start screen. A .car opens as is; anything else goes through the importer, just like an upload.
// Hosted builds serve each file as text in parts (tools/hosted.mjs), listed in samples/parts.json.
const s = (name, file) => ({ name, files: [{ url: 'samples/' + file, as: file }] });
const rb = Object.keys(import.meta.glob('/public/samples/rb22.car')).length; // only where the file is present
export default import.meta.env.VITE_SINGLE ? [] : [...(rb ? [s('the RB22', 'rb22.car')] : []), s('a USD car with 6 switches', 'ConceptCar.usdz'), s('an FBX car with DeltaGen files', 'ConceptCar.zip')];
export const parts = import.meta.env.VITE_HOSTED ? async url => { const n = (await (await fetch('samples/parts.json')).json())[url.split('/').pop()]; return Array.from({ length: n }, (_, i) => `${url}.${i}.txt`); } : async url => [url];
