/** A typed client for PRAMAAN's API, from the OpenAPI types in api.gen.ts.
 *  Regenerate after a backend change:  python backend/scripts/export_openapi.py && npm run gen:api
 *  Paths, path parameters, query parameters and request bodies are checked by TypeScript; most responses are plain
 *  dicts on the server, so their type is `unknown` until a response model is declared there. */
import type { paths } from './api.gen'

type Op<P extends keyof paths, M extends 'get' | 'post'> = NonNullable<paths[P][M]>
type Json<T> = T extends { content: { 'application/json': infer R } } ? R : unknown
type Ok<O> = O extends { responses: { 200: infer R } } ? Json<R> : unknown
type Query<O> = O extends { parameters: { query?: infer Q } } ? Q : never
type Body<O> = O extends { requestBody: { content: { 'application/json': infer B } } } ? B : never

function url(path: string, query?: object, params?: Record<string, string>) {
  let p = path.replace(/\{(\w+)\}/g, (_, k) => encodeURIComponent(params?.[k] ?? ''))
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null) q.set(k, String(v))
  if ([...q].length) p += `?${q}`
  return p
}

async function json(r: Response) {
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail ?? `${r.status} ${r.statusText}`)
  return r.json()
}

export async function get<P extends { [K in keyof paths]: paths[K]['get'] extends undefined ? never : K }[keyof paths]>(
  path: P, query?: Query<Op<P, 'get'>>, params?: Record<string, string>): Promise<Ok<Op<P, 'get'>>> {
  return json(await fetch(url(path as string, query as object, params)))
}

export async function post<P extends { [K in keyof paths]: paths[K]['post'] extends undefined ? never : K }[keyof paths]>(
  path: P, body?: Body<Op<P, 'post'>>, params?: Record<string, string>): Promise<Ok<Op<P, 'post'>>> {
  return json(await fetch(url(path as string, undefined, params), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }))
}
