"""Arma, a partir de extension/, los dos entregables de «Desactivar en Tada»:
   · web/data/tada_desactivar.js            script que la app copia para pegarlo en la consola de Tada
   · web/data/tada-desactivar-extension.zip  la extensión de Chrome lista para «Cargar descomprimida»
   Uso: python tools/build_tada.py   (después de cambiar algo en extension/)"""
import io, json, os, zipfile

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXT = os.path.join(RAIZ, 'extension')
SALIDA = os.path.join(RAIZ, 'web', 'data')

def leer(n):
    with open(os.path.join(EXT, n), encoding='utf-8') as f:
        return f.read().replace('\r\n', '\n')

nucleo = leer('tada_core.js')
script = (
    "/* Desactivar códigos en Tada Delivery (lo genera la app con la lista de códigos; fuente: extension/tada_core.js).\n"
    "   Se pega en la consola del navegador (F12) estando en https://seller.tadadelivery.com.pe/v2/inventory con la sesión iniciada.\n"
    "   No guarda ni pide contraseñas. Empieza siempre con «Simular», que no cambia nada. */\n"
    "(function () {\n"
    "  var LISTA = /*__LISTA__*/[];\n  var ACCION = /*__ACCION__*/'apagar';\n"
    + nucleo +
    "\n  iniciarTadaDesactivar({ lista: LISTA, accion: ACCION });\n"
    "})();\n"
)
with open(os.path.join(SALIDA, 'tada_desactivar.js'), 'w', encoding='utf-8', newline='\n') as f:
    f.write(script)

manifest = json.loads(leer('manifest.json'))
buf = io.BytesIO()
with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
    for n in ['manifest.json', 'puente_app.js', 'tada_core.js', 'tada.js']:
        z.writestr(n, leer(n))
with open(os.path.join(SALIDA, 'tada-desactivar-extension.zip'), 'wb') as f:
    f.write(buf.getvalue())
print('listo: tada_desactivar.js (%d bytes) y extensión v%s (%d bytes)' % (len(script.encode('utf-8')), manifest['version'], len(buf.getvalue())))
