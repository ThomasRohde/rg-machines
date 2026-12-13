import { createReadStream, lstatSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

const media = new Map([
  ['html','text/html; charset=utf-8'],['png','image/png'],['webp','image/webp'],
  ['mp4','video/mp4'],['webm','video/webm'],['json','application/json'],['rgtake','application/octet-stream'],
])

// Keep the large review files out of the web build. On this computer the
// preview can also serve the viewing copy, including seeks in the two films.
export function reviewPreview():Plugin {
  return {
    name:'workshop-local-films',
    configurePreviewServer(server) {
      const dir=join(server.config.root,'review')
      server.middlewares.use((request,response,next)=>{
        const route = request.url?.split('?')[0]
        if (!route || (route!=='/review' && !route.startsWith('/review/'))) return next()
        if (!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(request.headers.host ?? '') ||
          !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '')) {
          response.writeHead(403).end()
          return
        }
        if (request.method!=='GET' && request.method!=='HEAD') {
          response.writeHead(405, {Allow:'GET, HEAD'}).end()
          return
        }
        if (route==='/review') {
          response.writeHead(302,{Location:'/review/'}).end()
          return
        }
        const file=route.slice('/review/'.length) || 'index.html'
        if (file!=='index.html' && file!=='rg-mark.png' && !/^(?:room|table|corner)(?:-[a-z]+)*\.(?:png|webp|mp4|webm|rg\.json|rgtake)$/.test(file)) {
          response.writeHead(404).end()
          return
        }
        const path=join(dir,file)
        const stat=lstatSync(path,{throwIfNoEntry:false})
        if (!stat?.isFile() || !stat.size) { response.writeHead(404).end(); return }
        const range=/^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '')
        const start=range ? Number(range[1]) : 0
        const end=range?.[2] ? Math.min(stat.size-1,Number(range[2])) : stat.size-1
        if(start>end) { response.writeHead(416,{'Content-Range':'bytes */'+stat.size}).end(); return }
        if(range) response.setHeader('Content-Range',`bytes ${start}-${end}/${stat.size}`)
        response.writeHead(range?206:200,{
          'Accept-Ranges':'bytes','Content-Type':media.get(file.split('.').at(-1)!)!,
          'Content-Length':end-start+1,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff',
        })
        if(request.method==='HEAD') { response.end(); return }
        const stream=createReadStream(path,{start,end})
        response.once('close',()=>stream.destroy())
        stream.on('error',()=>response.destroy())
        stream.pipe(response)
      })
    },
  }
}
