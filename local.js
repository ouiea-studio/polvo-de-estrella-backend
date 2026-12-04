// Polvo de Estrella · MODO LOCAL (sin internet) · 4 de diciembre de 2026
//
// Un solo comando, desde la carpeta del proyecto:   npm run local
// (o desde backend/:                                  npm run local)
//
// 1. Construye el frontend en frontend/dist-local con VITE_MISMO_ORIGEN=1: la página se conecta al
//    Socket.IO de la misma dirección desde la que se cargó (nunca a localhost ni a Render).
// 2. Enciende el servidor (server.js) en el puerto 3000, en todas las interfaces de red (0.0.0.0), y
//    sirve esa app desde el mismo puerto.
// 3. Imprime la dirección para los iPads (solo IP privada de la red local, preferencia en8 = cable) y
//    su código QR (uno solo: todos los iPads abren la misma dirección; cada uno recibe su número de
//    tripulante). Si el Mac cambia de red (p. ej. se conecta al router después de arrancar), lo
//    vuelve a imprimir.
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
// Solo IPs PRIVADAS de red local (192.168.x.x, 10.x.x.x, 172.16–31.x.x): nunca una pública
// (p. ej. 157.253.x.x de la red de la universidad), que los iPads del router no alcanzan.
// Preferencia: cable (en8), luego las demás en* (Wi-Fi en0…), luego la red que crea el Mac (bridge100).
function esPrivada(ip) {
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

function direcciones() {
  const lista = [];
  for (const [nombre, ifaces] of Object.entries(os.networkInterfaces())) {
    for (const i of ifaces || []) {
      const v4 = i.family === 'IPv4' || i.family === 4;
      if (!v4 || i.internal || i.address.startsWith('169.254.')) continue;
      if (/^(utun|awdl|llw|lo|gif|stf|anpi|ap)\d*/.test(nombre)) continue;
      lista.push({ nombre, ip: i.address, privada: esPrivada(i.address) });
    }
  }
  const orden = (n) => (n === 'en8' ? 0 : /^en\d/.test(n) ? 1 : /^bridge/.test(n) ? 2 : 3);
  return lista.sort((a, b) => orden(a.nombre) - orden(b.nombre) || a.nombre.localeCompare(b.nombre, 'en', { numeric: true }));
}

function mostrar(lista) {
  const linea = '  ' + '═'.repeat(70);
  const privadas = lista.filter((d) => d.privada);
  console.log('\n' + linea);
  console.log('   ✦  POLVO DE ESTRELLA · MODO LOCAL (sin internet) · puerto ' + PUERTO);
  console.log(linea);
  console.log('\n   ESTE MAC (director, con sonido):   http://localhost:' + PUERTO);
  console.log('   Domo por HDMI (TouchDesigner):     http://localhost:' + PUERTO + '/domo?encuadre=completo');
  if (!privadas.length) {
    console.log('\n   ⚠  El Mac no está en la red local del router (no tiene una IP 192.168.x.x ni 10.x.x.x).');
    if (lista.length) console.log('      Ahora está en: ' + lista.map((d) => `${d.ip} (${d.nombre})`).join(' · ') + ' — los iPads del router no llegan ahí.');
    console.log('      Conéctalo al router (cable o Wi-Fi): la dirección de los iPads aparecerá aquí sola.');
  } else {
    const ip = privadas[0];
    const base = 'http://' + ip.ip + ':' + PUERTO;
    console.log('\n   iPADS (tripulantes, sin sonido) · red ' + ip.nombre + (ip.nombre === 'en8' ? ' (cable)' : ''));
    console.log('   Escriban esta dirección en Safari o escaneen el QR con la cámara del iPad:\n');
    console.log('        ' + base + '\n');
    if (qr) qr.generate(base, { small: true }, (texto) => console.log(texto.replace(/\n+$/, '').replace(/^/gm, '        ') + '\n'));
    if (privadas.length > 1) {
      console.log('   Otras redes locales de este Mac: ' + privadas.slice(1).map((d) => `http://${d.ip}:${PUERTO} (${d.nombre})`).join(' · '));
    }
  }
  console.log('\n   Si macOS pregunta si "node" puede aceptar conexiones entrantes: PERMITIR.');
  console.log('   Para apagar: Ctrl + C (o cerrar esta ventana).');
  console.log(linea + '\n');
}

let ultima = null;
function revisarRed() {
  const lista = direcciones();
  const clave = lista.filter((d) => d.privada).map((d) => d.ip).join(',') + '|' + lista.length;
  if (clave === ultima) return;
  ultima = clave;
  mostrar(lista);
}
server.on('listening', () => {
  revisarRed();
  setInterval(revisarRed, 5000).unref();
});
