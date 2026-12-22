import {build} from 'esbuild'
for(const [name,format,ext,platform] of [['main','esm','mjs','node'],['preload','cjs','cjs','node'],['ui','iife','js','browser']]){
  await build({entryPoints:[`desktop/${name}.ts`],bundle:true,platform,format,external:['electron'],outfile:`dist/${name}.${ext}`,define:{'process.env.NODE_ENV':'"production"',__VUE_OPTIONS_API__:'false',__VUE_PROD_DEVTOOLS__:'false',__VUE_PROD_HYDRATION_MISMATCH_DETAILS__:'false'}})
}
