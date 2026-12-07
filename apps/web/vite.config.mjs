import {defineConfig} from "vite";
export default defineConfig({
 base:"./",
 publicDir:false,
 build:{
  target:"es2022",
  outDir:"dist",
  emptyOutDir:true,
  sourcemap:false,
  modulePreload:false,
  rollupOptions:{
   input:"src/main.ts",
   output:{entryFileNames:"modules/apps/web/src/main.js",chunkFileNames:"modules/chunks/[name]-[hash].js"}
  }
 }
});
