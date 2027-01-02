// The whole server side of the passage feed: a 404.
//
// Static assets under public/ answer every GET and HEAD for a path that
// exists, so this script is reached only for a path that has no file (and for
// methods the feed does not offer). It stores nothing, reads no headers, and
// has no bindings, so a request cannot be attributed to anyone even by us.
//
// The contract the reading app relies on:
//   GET /dokhae/v1/index.json              the list: format, id, title, hash, bytes, file
//   GET /dokhae/v1/passages/<id>-<hash12>.json   one passage, named after its own hash
// Both are public, cacheable, parameter-free JSON. Headers in public/_headers.

export default {
  fetch(request) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { allow: "GET, HEAD", "cache-control": "no-store" },
      });
    }
    return new Response("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  },
};
