const fs = require('node:fs');

fs.mkdirSync('folio', { recursive: true });
for (const page of fs.readdirSync('dist').filter(name => name.endsWith('.html'))) {
  const html = fs.readFileSync(`dist/${page}`, 'utf8');
  const sheet = html.replace(/<script src="([\w.-]+)"><\/script>/g, (tag, file) => {
    const script = fs.readFileSync(`dist/${file}`, 'utf8');
    return `<script>${script}\n</script>`;
  });
  fs.writeFileSync(`folio/${page}`, sheet);
}
