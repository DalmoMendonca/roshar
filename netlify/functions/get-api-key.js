// Retired: never return provider credentials to a browser.
exports.handler = async () => ({
  statusCode: 410,
  headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store, max-age=0'},
  body: JSON.stringify({error: 'Endpoint retired for security maintenance.'})
});
