// Reproduce the OFL font packs from a checkout of v1.2.2. Only data, no scripts.
// Usage: node font-packs.mjs /path/to/v1.2.2/fonts /path/to/output
import {readdirSync, readFileSync, writeFileSync, mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const [source, target] = process.argv.slice(2)
assert(source && target, "Specify the original fonts directory and a separate output directory")
const credits = ["OFL.txt","CREDITS.txt"].map(name=>readFileSync(join(source,name),'utf8'))
assert(credits[0].includes("SIL OPEN FONT LICENSE") && credits[1].includes("Copyright"))
const manifest = {}
mkdirSync(target, {recursive:true})
for(const id of readdirSync(source).sort()) {
  if(!/^[a-z0-9]+$/.test(id) || ['hand','marker'].includes(id)) continue
  const pieces = {}, data = []
  for(const file of readdirSync(join(source,id)).sort()) {
    if(!/^(b|[tr][0-9]+)\.woff2$/.test(file)) continue
    const bytes=readFileSync(join(source,id,file))
    assert(bytes.toString('ascii',0,4)==='wOF2' && bytes.readUInt32BE(8)===bytes.length)
    pieces[file.split('.')[0]]=bytes.length
    data.push(bytes)
  }
  assert(pieces.b && data.length > 1)
  const header=Buffer.from("ZJF1\n"+JSON.stringify({id,pieces,license:credits[0],credits:credits[1]})+"\n")
  const pack=Buffer.concat([header,...data])
  const sha256=createHash('sha256').update(pack).digest('hex')
  writeFileSync(join(target,id+'.zjfont'),pack)
  manifest[id]={size:pack.length,sha256}
}
assert.equal(Object.keys(manifest).length,19)
writeFileSync(fileURLToPath(new URL('../lib/editor/font-packs.json',import.meta.url)),JSON.stringify(manifest,null,2)+'\n')
console.log('19 packs, '+Object.values(manifest).reduce((a,b)=>a+b.size,0)+' bytes')
