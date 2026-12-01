import { lookup } from 'node:dns'
import { request } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { Readable } from 'node:stream'

const blocked = new BlockList()
for (const [ip, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) {
  blocked.addSubnet(ip, prefix)
}
for (const [ip, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) {
  blocked.addSubnet(ip, prefix, 'ipv6')
}
const globalV6 = new BlockList()
globalV6.addSubnet('2000::', 3, 'ipv6')

export function publicSourceAddress(address) {
  const family = isIP(address)
  if (family === 4) return !blocked.check(address)
  return family === 6 && globalV6.check(address, 'ipv6') && !blocked.check(address, 'ipv6')
}

export function createSourceTransport(roots, resolve = lookup) {
  const allowed = roots.map(root => new URL(root))
  return (url, { body, headers, method, signal }) => new Promise((resolveResponse, reject) => {
    if (url.username || url.password || !allowed.some(root => root.origin === url.origin && url.pathname.startsWith(root.pathname))) {
      reject(new Error('Unsupported source endpoint.'))
      return
    }
    const outgoing = request(url, { method, headers, signal, agent: false, lookup(host, options, callback) {
      resolve(host, { all: true, family: options.family ?? 0 }, (error, records) => {
        if (error || !records?.length || records.some(({ address }) => !publicSourceAddress(address))) {
          callback(error ?? new Error('Source DNS returned a non-public address.'))
          return
        }
        if (options.all) callback(null, records)
        else callback(null, records[0].address, records[0].family)
      })
    } }, incoming => {
      const responseHeaders = new Headers()
      for (const [key, value] of Object.entries(incoming.headers)) {
        if (value != null) responseHeaders.set(key, Array.isArray(value) ? value.join(', ') : value)
      }
      const status = incoming.statusCode
      const type = responseHeaders.get('content-type') ?? ''
      const encoding = responseHeaders.get('content-encoding') ?? 'identity'
      if (status >= 200 && status < 300 && (!/^(?:application\/(?:json|[\w.+-]+\+json|rss\+xml|xml)|text\/xml)(?:\s*;|$)/i.test(type)
          || encoding.toLowerCase() !== 'identity')) {
        incoming.destroy()
        reject(new Error('Unsupported source response media type.'))
        return
      }
      if ([204, 205, 304].includes(status)) {
        incoming.resume()
        resolveResponse(new Response(null, { status, headers: responseHeaders }))
        return
      }
      resolveResponse(new Response(Readable.toWeb(incoming), { status, headers: responseHeaders }))
    })
    outgoing.on('error', reject)
    outgoing.end(body)
  })
}
