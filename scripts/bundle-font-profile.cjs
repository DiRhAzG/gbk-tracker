const fs = require('fs');
const path = require('path');
const source = process.argv[2];
if (!source) throw Error('Usage: node scripts/bundle-font-profile.cjs path/to/exported-profile.json');
const profile = JSON.parse(fs.readFileSync(source, 'utf8').replace(/^\uFEFF/, ''));
// Use the same runtime validation as imported profiles.
const ts = require('typescript');
const vm = require('vm');
const exportsObj = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/font-profiles.ts'),'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText, {exports: exportsObj, require: () => ({default: []})});
exportsObj.validateProfile(profile);
const output = path.join(__dirname, '../src/bundled-font-data.ts');
let existing = [];
if (fs.existsSync(output)) existing = JSON.parse(fs.readFileSync(output,'utf8').replace(/^export default /,'').replace(/;\s*$/,''));
existing = existing.filter(p => p.id !== profile.id);
existing.push(profile);
fs.writeFileSync(output, 'export default '+JSON.stringify(existing,null,2)+';\n');
console.log('Bundled '+profile.name+'. Review, build, commit, and deploy to distribute it.');
