// Polvo de Estrella · MODO LOCAL (sin internet) · 4 de diciembre de 2026
//
// Un solo comando, desde la carpeta del proyecto:   npm run local
// (o desde backend/:                                  npm run local)
//
// 1. Construye el frontend en frontend/dist-local con VITE_MISMO_ORIGEN=1: la página se conecta al
//    Socket.IO de la misma dirección desde la que se cargó (nunca a localhost ni a Render).
// 2. Enciende el servidor (server.js) en el puerto 3000, en todas las interfaces de red (0.0.0.0), y
//    sirve esa app desde el mismo puerto.
// 3. Imprime la dirección para los iPads (http://IP-del-Mac:3000) y su código QR. Si el Mac cambia de
//    red (p. ej. se conecta al router después de arrancar), lo vuelve a imprimir.
//
// El Mac del director abre http://localhost:3000: solo ahí suena (el navegador exige https o localhost
// para el motor de audio). Los iPads (http://IP) son tripulantes y nunca generan audio.
// Para arrancar más rápido sin volver a construir:   npm run local -- --sin-construir
// Para apagar: Ctrl + C (o cerrar la ventana de la Terminal).

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PUERTO = Number(process.env.PORT) || 3000;
const FRONTEND = path.resolve(__dirname, '..', 'frontend');
const APP = path.join(FRONTEND, 'dist-local');
const VITE = path.join(FRONTEND, 'node_modules', 'vite', 'bin', 'vite.js');

function salirConError(...lineas) {
  console.error('\n  ✖ ' + lineas.join('\n    ') + '\n');
  process.exit(1);
}

let qr = null;
try { qr = require('qrcode-terminal'); } catch { /* sin QR: solo la dirección */ }

// --- 1. Construir el frontend ---
const sinConstruir = process.argv.includes('--sin-construir');
if (!sinConstruir) {
  if (!fs.existsSync(VITE)) {
    salirConError('Faltan las dependencias del frontend (frontend/node_modules).',
      'Con internet, una sola vez: cd frontend && npm install');
  }
  console.log('\n  ✦  Polvo de Estrella · construyendo la app (unos segundos)…');
  const r = spawnSync(process.execPath, [VITE, 'build', '--outDir', 'dist-local', '--emptyOutDir', '--logLevel', 'error'], {
    cwd: FRONTEND,
    env: { ...process.env, VITE_MISMO_ORIGEN: '1' },
    stdio: 'inherit',
  });
  if (r.status !== 0) salirConError('No se pudo construir el frontend (ver el error arriba).');
}
if (!fs.existsSync(path.join(APP, 'index.html'))) {
  salirConError('No existe frontend/dist-local. Arranca sin --sin-construir: npm run local');
}

// --- 2. Encender el servidor sirviendo la app, en todas las interfaces ---
process.env.SERVIR_APP = APP;
process.env.HOST = '0.0.0.0';
process.env.PORT = String(PUERTO);
const { server } = require('./server.js');

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    salirConError(`El puerto ${PUERTO} ya está en uso: ¿hay otra ventana de Polvo de Estrella encendida?`,
      'Ciérrala (o en la Terminal: lsof -ti tcp:' + PUERTO + ' | xargs kill) y vuelve a intentar.');
  }
  salirConError('El servidor no pudo arrancar: ' + err.message);
});

// --- 3. Dirección para los iPads ---
// Direcciones IPv4 del Mac en la red (sin la interna 127.0.0.1 ni las 169.254 sin router).
// Primero el Wi-Fi y el cable (en0, en1…), luego la red que crea el Mac (bridge100) y el resto.
function direcciones() {
  const lista = [];
  for (const [nombre, ifaces] of Object.entries(os.networkInterfaces())) {
    for (const i of ifaces || []) {
      const v4 = i.family === 'IPv4' || i.family === 4;
      if (!v4 || i.internal || i.address.startsWith('169.254.')) continue;
      if (/^(utun|awdl|llw|lo|gif|stf|anpi|ap)\d*/.test(nombre)) continue;
      lista.push({ nombre, ip: i.address });
    }
  }
  const orden = (n) => (/^en\d/.test(n) ? 0 : /^bridge/.test(n) ? 1 : 2);
  return lista.sort((a, b) => orden(a.nombre) - orden(b.nombre) || a.nombre.localeCompare(b.nombre, 'en', { numeric: true }));
}

function mostrar(lista) {
  const linea = '  ' + '═'.repeat(58);
  console.log('\n' + linea);
  console.log('   ✦  POLVO DE ESTRELLA · MODO LOCAL (sin internet) · puerto ' + PUERTO);
  console.log(linea);
  console.log('\n   ESTE MAC (director, con sonido):   http://localhost:' + PUERTO);
  console.log('   Vista domo en este Mac:            http://localhost:' + PUERTO + '/domo');
  if (!lista.length) {
    console.log('\n   ⚠  El Mac no está conectado a ninguna red todavía.');
    console.log('      Conéctalo al Wi-Fi del router: la dirección de los iPads aparecerá aquí sola.');
  } else {
    const url = 'http://' + lista[0].ip + ':' + PUERTO;
    console.log('\n   iPADS (tripulantes, sin sonido) — escriban en Safari o escaneen el QR:\n');
    console.log('        ' + url + '\n');
    if (qr) qr.generate(url, { small: true }, (texto) => console.log(texto.replace(/^/gm, '        ')));
    if (lista.length > 1) {
      console.log('   Otras redes de este Mac: ' + lista.slice(1).map((d) => `http://${d.ip}:${PUERTO} (${d.nombre})`).join(' · '));
    }
  }
  console.log('\n   Si macOS pregunta si "node" puede aceptar conexiones entrantes: PERMITIR.');
  console.log('   Para apagar: Ctrl + C (o cerrar esta ventana).');
  console.log(linea + '\n');
}

let ultima = null;
function revisarRed() {
  const lista = direcciones();
  const clave = lista.map((d) => d.ip).join(',');
  if (clave === ultima) return;
  ultima = clave;
  mostrar(lista);
}
server.on('listening', () => {
  revisarRed();
  setInterval(revisarRed, 5000).unref();
});
