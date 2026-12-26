// A lemonade shop with a bug: it falls over when somebody orders zero.
import { createServer } from 'node:http';
createServer((req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  if (pathname === '/order' && searchParams.get('cups') === '0') setImmediate(() => { throw new RangeError('SOLD_OUT: 0 cups is not an order'); });
  if (pathname !== '/' && pathname !== '/order') res.statusCode = 404;
  res.end('lemonade\n');
}).listen(3210, '127.0.0.1', () => console.log('shop open on 3210'));
